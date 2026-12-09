import { agreger } from '../../src/coeur/agregation.js';
import { traduireAxe, type ResultatsAxe } from '../../src/coeur/axe.js';
import { codeLisible } from '../../src/coeur/affichage.js';
import { construireReferentiel, type FichierCorrespondance, type FichierReferentiel } from '../../src/coeur/referentiel.js';
import type { Constat, ElementInfo, Referentiel, ResultatCritere, Statut, ZoneManuelle } from '../../src/types.js';

interface PaquetReferentiels {
  defaut: string;
  versions: Record<string, { ref: FichierReferentiel; corr: FichierCorrespondance }>;
}

const LIBELLES: Record<Statut, string> = { NC: 'Non conforme', AV: 'À vérifier', C: 'Conforme', NA: 'Non applicable' };
const RANG: Record<Statut, number> = { NC: 0, AV: 1, C: 2, NA: 3 };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Petit utilitaire de création d'éléments, sans innerHTML (le contenu vient de pages tierces). */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...enfants: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const e of enfants) if (e) el.append(e);
  return el;
}

const badge = (s: Statut) => h('span', { class: `statut statut-${s}` }, LIBELLES[s]);

let referentiel: Referentiel;
let ongletId: number;

async function chargerReferentiel(): Promise<Referentiel> {
  const paquet = (await (await fetch(chrome.runtime.getURL('referentiels.json'))).json()) as PaquetReferentiels;
  const { ref, corr } = paquet.versions[paquet.defaut];
  return construireReferentiel(ref, corr);
}

async function ongletCible(): Promise<chrome.tabs.Tab> {
  const param = new URLSearchParams(location.search).get('onglet');
  if (param) return chrome.tabs.get(Number(param));
  const [onglet] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!onglet) throw new Error('Aucun onglet actif.');
  return onglet;
}

function etat(message: string) {
  $('etat').textContent = message;
}

async function executer<T>(func: (...args: any[]) => T | Promise<T>, args: unknown[] = []): Promise<T> {
  const injection = { target: { tabId: ongletId }, func, args } as unknown as chrome.scripting.ScriptInjection<[], T>;
  const [r] = await chrome.scripting.executeScript(injection);
  return r.result as T;
}

async function analyser() {
  const bouton = $<HTMLButtonElement>('analyser');
  bouton.disabled = true;
  etat('Analyse en cours…');
  try {
    const onglet = await ongletCible();
    if (!onglet.id || !onglet.url || !/^(https?|file):/.test(onglet.url)) {
      throw new Error('Cette page ne peut pas être analysée (seules les pages http, https et file le peuvent).');
    }
    ongletId = onglet.id;
    await chrome.scripting.executeScript({
      target: { tabId: ongletId },
      files: ['page/axe.min.js', 'page/axe-fr.js', 'page/surligneur.js'],
    });
    await executer(() => (window as any).__a11yc.effacer());
    const [maison] = await chrome.scripting.executeScript({ target: { tabId: ongletId }, files: ['page/controles-maison.js'] });
    const { constats, zones } = maison.result as { constats: Constat[]; zones: ZoneManuelle[] };
    const regles = Object.keys(referentiel.correspondanceAxe);
    const resultatsAxe = await executer(async (runOnly: string[]) => {
      const r = await (window as any).axe.run(document, {
        runOnly: { type: 'rule', values: runOnly },
        resultTypes: ['violations', 'incomplete', 'passes'],
      });
      const garder = (l: any[]) =>
        l.map((x) => ({ id: x.id, help: x.help, nodes: x.nodes.map((n: any) => ({ target: n.target, html: n.html })) }));
      return { violations: garder(r.violations), incomplete: garder(r.incomplete), passes: garder(r.passes) };
    }, [regles]);
    const tous = [...constats, ...traduireAxe(resultatsAxe as ResultatsAxe, referentiel)];
    const criteres = agreger(referentiel, tous, zones);
    afficher(onglet, criteres, zones);
    const nc = criteres.filter((c) => c.statut === 'NC').length;
    etat(`Analyse terminée : ${nc} critère(s) non conforme(s), ${zones.length} zone(s) à examiner.`);
  } catch (e) {
    etat(`Échec de l'analyse : ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    bouton.disabled = false;
  }
}

async function montrer(el: ElementInfo, libelle: string, type: string, retour: HTMLElement) {
  const r = await executer(
    (sel: string, lib: string, t: string) => (window as any).__a11yc.montrer(sel, lib, t),
    [el.selecteur, libelle, type],
  );
  $('effacer').hidden = false;
  retour.textContent = r?.trouve ? (r.visible ? '' : 'Élément présent mais invisible à l’écran.') : 'Élément introuvable : la page a changé, relancez l’analyse.';
}

async function toutMontrer(liste: { selecteur: string; libelle: string; type: string }[]) {
  const n = await executer((l: unknown) => (window as any).__a11yc.toutMontrer(l), [liste]);
  $('effacer').hidden = false;
  etat(`${n} élément(s) encadré(s) dans la page.`);
}

function ligneElement(el: ElementInfo, libelle: string, type: string, n: number): HTMLElement {
  const retour = h('span', { class: 'introuvable', role: 'status' });
  const bouton = h('button', { type: 'button', 'aria-label': `Montrer l’élément ${n} dans la page : ${libelle}` }, 'Montrer');
  bouton.addEventListener('click', () => montrer(el, libelle, type, retour));
  return h('div', { class: 'element' }, bouton, h('div', {}, h('code', {}, codeLisible(el.html)), retour));
}

function blocConstat(c: Constat): HTMLElement {
  const bloc = h(
    'div',
    { class: 'constat' },
    badge(c.statut),
    ' ',
    c.message,
    ' ',
    h('span', { class: 'source' }, `(${c.source} : ${c.regle})`),
  );
  c.elements.slice(0, 50).forEach((el, i) => bloc.append(ligneElement(el, `${c.critere} ${c.message}`, c.statut, i + 1)));
  if (c.elements.length > 50) bloc.append(h('p', {}, `… et ${c.elements.length - 50} autre(s).`));
  return bloc;
}

function blocCritere(c: ResultatCritere): HTMLElement {
  const anomalies = c.constats.filter((k) => k.statut === 'NC' || k.statut === 'AV');
  const resume = h(
    'summary',
    {},
    badge(c.statut),
    ' ',
    h('strong', {}, c.id),
    ' ',
    c.titre,
    c.zones ? ` (${c.zones} zone(s))` : '',
  );
  const details = h('details', {}, resume);
  details.append(h('p', {}, h('a', { href: c.lien, target: '_blank', rel: 'noopener' }, `Critère ${c.id} sur le site du RGAA`)));
  const elements = anomalies.flatMap((k) => k.elements.map((e) => ({ selecteur: e.selecteur, libelle: `${c.id} ${k.message}`, type: k.statut })));
  if (elements.length > 1) {
    const tout = h('button', { type: 'button', class: 'secondaire' }, `Encadrer les ${elements.length} éléments`);
    tout.addEventListener('click', () => toutMontrer(elements));
    details.append(tout);
  }
  anomalies.forEach((k) => details.append(blocConstat(k)));
  if (!anomalies.length) details.append(h('p', {}, c.zones ? 'Voir les zones à examiner ci-dessous.' : 'Aucune anomalie détectée automatiquement.'));
  return h('li', { 'data-statut': c.statut }, details);
}

function blocZone(z: ZoneManuelle, i: number): HTMLElement {
  const libelle = `Zone ${i + 1} · ${z.criteres.join(', ')}`;
  const dl = h('dl');
  for (const [k, v] of Object.entries(z.details)) dl.append(h('dt', {}, k), h('dd', {}, k === 'plan' ? h('pre', {}, v) : v));
  return h(
    'li',
    {},
    h('strong', {}, `${z.type} · critère(s) ${z.criteres.join(', ')}`),
    h('p', {}, z.consigne),
    z.element ? ligneElement(z.element, libelle, 'zone', i + 1) : null,
    dl,
  );
}

function afficher(onglet: chrome.tabs.Tab, criteres: ResultatCritere[], zones: ZoneManuelle[]) {
  $('resultats').hidden = false;
  $('page').textContent = `${onglet.title ?? ''} — ${onglet.url ?? ''}`;
  const synthese = $('synthese');
  synthese.replaceChildren(
    ...(['NC', 'AV', 'C', 'NA'] as Statut[]).map((s) => h('li', {}, badge(s), ` ${criteres.filter((c) => c.statut === s).length}`)),
  );
  $('criteres').replaceChildren(...[...criteres].sort((a, b) => RANG[a.statut] - RANG[b.statut]).map(blocCritere));
  $('zones').replaceChildren(...zones.map(blocZone));
  $('nb-zones').textContent = `(${zones.length})`;
  const avecElement = zones.flatMap((z, i) => (z.element ? [{ selecteur: z.element.selecteur, libelle: `Zone ${i + 1}`, type: 'zone' }] : []));
  $('tout-zones').onclick = () => toutMontrer(avecElement);
  filtrer();
}

function filtrer() {
  const voir = $<HTMLInputElement>('voir-c').checked;
  for (const li of Array.from($('criteres').children) as HTMLElement[]) {
    li.hidden = !voir && (li.dataset.statut === 'C' || li.dataset.statut === 'NA');
  }
}

async function demarrer() {
  referentiel = await chargerReferentiel();
  $('version').textContent = referentiel.version;
  $('analyser').addEventListener('click', analyser);
  $('voir-c').addEventListener('change', filtrer);
  $('effacer').addEventListener('click', async () => {
    await executer(() => (window as any).__a11yc.effacer());
    $('effacer').hidden = true;
    etat('Cadres effacés.');
  });
}

demarrer().catch((e) => etat(`Erreur au démarrage : ${e instanceof Error ? e.message : String(e)}`));

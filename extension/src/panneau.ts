import { agreger } from '../../src/coeur/agregation.js';
import { traduireAxe, type ResultatsAxe } from '../../src/coeur/axe.js';
import { codeLisible } from '../../src/coeur/affichage.js';
import { construireReferentiel, type FichierCorrespondance, type FichierReferentiel } from '../../src/coeur/referentiel.js';
import type { Constat, ElementInfo, Referentiel, ResultatCritere, Statut, ZoneManuelle } from '../../src/types.js';
import type { Requete, Reponse } from './messages.js';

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

/** Dans les outils de développement, le panneau audite l'onglet inspecté. */
const devtools = (chrome as any).devtools?.inspectedWindow as typeof chrome.devtools.inspectedWindow | undefined;

/** Onglet à auditer. Les outils de développement n'ont pas accès à l'API tabs : on passe par l'arrière-plan. */
async function ongletCible(): Promise<number> {
  const param = new URLSearchParams(location.search).get('onglet');
  if (param) return Number(param);
  if (devtools) return devtools.tabId;
  const [onglet] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!onglet?.id) throw new Error('Aucun onglet actif.');
  return onglet.id;
}

function etat(message: string) {
  $('etat').textContent = message;
}

async function envoyer<T>(req: Requete): Promise<T> {
  const r = (await chrome.runtime.sendMessage(req)) as Reponse<T> | undefined;
  if (!r) throw new Error('L’extension ne répond pas. Rechargez-la.');
  if (!r.ok) throw new Error(r.erreur);
  return r.valeur;
}

async function analyser() {
  const bouton = $<HTMLButtonElement>('analyser');
  bouton.disabled = true;
  etat('Analyse en cours…');
  try {
    ongletId = await ongletCible();
    const r = await envoyer<{ maison: { constats: Constat[]; zones: ZoneManuelle[] }; axe: ResultatsAxe; titre: string; url: string }>({
      type: 'analyser',
      tabId: ongletId,
      regles: Object.keys(referentiel.correspondanceAxe),
    });
    const { constats, zones } = r.maison;
    const tous = [...constats, ...traduireAxe(r.axe, referentiel)];
    const criteres = agreger(referentiel, tous, zones);
    afficher(r.titre, r.url, criteres, zones);
    const nc = criteres.filter((c) => c.statut === 'NC').length;
    etat(`Analyse terminée : ${nc} critère(s) non conforme(s), ${zones.length} zone(s) à examiner.`);
  } catch (e) {
    etat(`Échec de l'analyse : ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    bouton.disabled = false;
  }
}

async function montrer(el: ElementInfo, libelle: string, type: string, retour: HTMLElement) {
  let r: { trouve: boolean; visible?: boolean } | undefined;
  try {
    r = await envoyer({ type: 'montrer', tabId: ongletId, selecteur: el.selecteur, libelle, statut: type });
  } catch (e) {
    retour.textContent = `Impossible de montrer l’élément : ${e instanceof Error ? e.message : String(e)}`;
    return;
  }
  $('effacer').hidden = false;
  retour.textContent = r?.trouve ? (r.visible ? '' : 'Élément présent mais invisible à l’écran.') : 'Élément introuvable : la page a changé, relancez l’analyse.';
}

async function toutMontrer(liste: { selecteur: string; libelle: string; type: string }[]) {
  const n = await envoyer<number>({ type: 'toutMontrer', tabId: ongletId, liste });
  $('effacer').hidden = false;
  etat(`${n} élément(s) encadré(s) dans la page.`);
}

function ligneElement(el: ElementInfo, libelle: string, type: string, n: number): HTMLElement {
  const retour = h('span', { class: 'introuvable', role: 'status' });
  const bouton = h('button', { type: 'button', 'aria-label': `Montrer l’élément ${n} dans la page : ${libelle}` }, 'Montrer');
  bouton.addEventListener('click', () => montrer(el, libelle, type, retour));
  const boutons = h('div', { class: 'boutons' }, bouton);
  if (devtools) {
    // Ouvre l'élément dans l'inspecteur (onglet Éléments / Inspecteur).
    const inspecter = h('button', { type: 'button', 'aria-label': `Inspecter l’élément ${n} : ${libelle}` }, 'Inspecter');
    inspecter.addEventListener('click', () => {
      devtools.eval(`inspect(document.querySelector(${JSON.stringify(el.selecteur)}))`);
    });
    boutons.append(inspecter);
  }
  return h('div', { class: 'element' }, boutons, h('div', {}, h('code', {}, codeLisible(el.html)), retour));
}

/** Lien ouvert dans un nouvel onglet à côté de la page auditée, sans la remplacer. */
function lienExterne(url: string, texte: string): HTMLAnchorElement {
  const a = h('a', { href: url, target: '_blank', rel: 'noopener' }, texte);
  a.addEventListener('click', (e) => {
    e.preventDefault();
    envoyer({ type: 'ouvrirLien', tabId: ongletId, url }).catch(() => window.open(url, '_blank', 'noopener'));
  });
  return a;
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
  details.append(h('p', {}, lienExterne(c.lien, `Critère ${c.id} sur le site du RGAA (nouvel onglet)`)));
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

function afficher(titre: string, url: string, criteres: ResultatCritere[], zones: ZoneManuelle[]) {
  $('resultats').hidden = false;
  $('page').textContent = `${titre} — ${url}`;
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
    await envoyer({ type: 'effacer', tabId: ongletId }).catch(() => undefined);
    $('effacer').hidden = true;
    etat('Cadres effacés.');
  });
}

demarrer().catch((e) => etat(`Erreur au démarrage : ${e instanceof Error ? e.message : String(e)}`));

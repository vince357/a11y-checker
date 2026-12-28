import { agreger, statutEnsemble } from '../../src/coeur/agregation.js';
import { assembler, type AnalyseCadre } from '../../src/coeur/cadres.js';
import { codeLisible, VERIFICATION } from '../../src/coeur/affichage.js';
import { construireReferentiel, type FichierCorrespondance, type FichierImpacts, type FichierReferentiel } from '../../src/coeur/referentiel.js';
import type { Constat, Couverture, ElementInfo, Referentiel, ResultatCritere, Statut, ZoneManuelle } from '../../src/types.js';
import type { Requete, Reponse } from './messages.js';
import {
  celluleGrille, cleDePage, clesDesZones, criteresNcParZones, criteresNonConformes, csvCriteres, csvZones, GRILLES, grilleAudit, pageVide, statutFinal, suggestion, tauxConformite, TYPES_IMAGE,
  type FormatGrille, type QualificationPage, type Nature, type Verdict,
} from '../../src/coeur/qualification.js';

interface PaquetReferentiels {
  defaut: string;
  versions: Record<string, { ref: FichierReferentiel; corr: FichierCorrespondance; impacts?: FichierImpacts; libelles: Record<string, string> }>;
}

const LIBELLES: Record<Statut, string> = { NC: 'Non conforme', AV: 'À vérifier', C: 'Conforme', NA: 'Non applicable', NT: 'Non testé' };
const STATUTS: Statut[] = ['NC', 'AV', 'NT', 'C', 'NA'];
/** Statuts affichés, mémorisés d'une session à l'autre. */
let statutsVisibles = new Set<Statut>(STATUTS);
const COUVERTURES = Object.keys(VERIFICATION) as Couverture[];
/** Types de vérification affichés (automatique, semi-automatique…), mémorisés eux aussi. */
let verifsVisibles = new Set<Couverture>(COUVERTURES);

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

/** Dernière analyse affichée et qualification de l'auditeur pour cette page. */
let analyse: { criteres: ResultatCritere[]; zones: ZoneManuelle[]; cles: string[] } | undefined;
let qualif: QualificationPage;

async function chargerQualification(url: string, titre: string): Promise<QualificationPage> {
  const cle = cleDePage(url);
  const stock = (await chrome.storage.local.get(cle))[cle] as QualificationPage | undefined;
  return stock ? { ...stock, titre } : pageVide(url.split('#')[0], titre);
}

let minuterie: ReturnType<typeof setTimeout> | undefined;
/** Enregistre la qualification (immédiatement, ou après une courte pause pendant la saisie d'une note). */
function enregistrer(differe = false) {
  qualif.maj = new Date().toISOString();
  clearTimeout(minuterie);
  const ecrire = () => chrome.storage.local.set({ [cleDePage(qualif.url)]: qualif }).then(() => majAvancement());
  if (differe) minuterie = setTimeout(ecrire, 400);
  else void ecrire();
}

async function chargerReferentiel(): Promise<Referentiel> {
  const paquet = (await (await fetch(chrome.runtime.getURL('referentiels.json'))).json()) as PaquetReferentiels;
  const { ref, corr, impacts, libelles } = paquet.versions[paquet.defaut];
  return construireReferentiel(ref, corr, impacts, libelles);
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
    const r = await envoyer<{ analyses: AnalyseCadre[]; titre: string; url: string }>({
      type: 'analyser',
      tabId: ongletId,
      regles: Object.keys(referentiel.correspondanceAxe),
    });
    const { constats, zones, cadres } = assembler(r.analyses, referentiel);
    const criteres = agreger(referentiel, constats, zones);
    qualif = await chargerQualification(r.url, r.titre);
    analyse = { criteres, zones, cles: clesDesZones(zones) };
    afficher(r.titre, r.url, criteres, zones);
    $('cadres').hidden = !cadres.analyses && !cadres.inaccessibles;
    $('cadres').textContent = [
      cadres.analyses ? `${cadres.analyses} iframe(s) analysée(s).` : '',
      cadres.inaccessibles ? `Attention : ${cadres.inaccessibles} iframe(s) inaccessible(s), à vérifier à la main.` : '',
    ].filter(Boolean).join(' ');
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
    r = await envoyer({ type: 'montrer', tabId: ongletId, selecteur: el.selecteur, cadre: el.cadre, libelle, statut: type });
  } catch (e) {
    retour.textContent = `Impossible de montrer l’élément : ${e instanceof Error ? e.message : String(e)}`;
    return;
  }
  $('effacer').hidden = false;
  retour.textContent = r?.trouve ? (r.visible ? '' : 'Élément présent mais invisible à l’écran.') : 'Élément introuvable : la page a changé, relancez l’analyse.';
}

async function toutMontrer(liste: { selecteur: string; cadre?: number; libelle: string; type: string }[]) {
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
      const options = el.urlCadre ? { frameURL: el.urlCadre } : undefined;
      devtools.eval(`inspect(document.querySelector(${JSON.stringify(el.selecteur)}))`, options as any);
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

let compteurChamps = 0;

/** Groupe de boutons radio accessible (fieldset + legend). */
function groupeRadio<V extends string>(
  legende: string,
  options: [V, string][],
  valeur: V,
  surChangement: (v: V) => void,
): HTMLFieldSetElement {
  const nom = `champ-${++compteurChamps}`;
  const fs = h('fieldset', { class: 'radios' }, h('legend', {}, legende));
  for (const [v, libelle] of options) {
    const id = `${nom}-${v || 'vide'}`;
    const input = h('input', { type: 'radio', name: nom, id, value: v });
    input.checked = v === valeur;
    input.addEventListener('change', () => input.checked && surChangement(v));
    fs.append(h('span', {}, input, h('label', { for: id }, libelle)));
  }
  return fs;
}

function champNote(valeur: string, libelle: string, surSaisie: (v: string) => void): HTMLElement {
  const id = `champ-${++compteurChamps}`;
  const zone = h('textarea', { id, rows: '2' });
  zone.value = valeur;
  zone.addEventListener('input', () => surSaisie(zone.value));
  return h('div', { class: 'note' }, h('label', { for: id }, libelle), zone);
}

const OPTIONS_VERDICT: [Verdict, string][] = [['', 'Non tranché'], ['C', 'Conforme'], ['NC', 'Non conforme'], ['NA', 'Non applicable']];

/** Critère affiché dans le panneau de détail, s'il y en a un. */
let critereOuvert: string | undefined;

/** Statut final, décisions sur les critères et verdicts de zone compris. */
let ncParZones = new Set<string>();
const final = (c: ResultatCritere): Statut => statutFinal(c, qualif, ncParZones);

/** Met à jour la ligne du tableau (et l'en-tête du détail) après une décision de l'auditeur. */
function majLigne(c: ResultatCritere) {
  const statut = final(c);
  const auto = statut !== c.statut ? ` (auto : ${LIBELLES[c.statut]})` : '';
  for (const cible of Array.from(document.querySelectorAll<HTMLElement>(`[data-statut-de="${c.id}"]`))) {
    cible.replaceChildren(badge(statut), auto ? h('span', { class: 'auto' }, auto) : '');
  }
  const tr = document.querySelector<HTMLElement>(`tr[data-critere="${c.id}"]`);
  if (tr) tr.dataset.statut = statut;
  if (c.id === critereOuvert) document.querySelector<HTMLElement>('#detail .resume-detail')?.setAttribute('data-statut', statut);
}

function blocDecisionCritere(c: ResultatCritere): HTMLElement {
  const q = (qualif.criteres[c.id] ??= { statut: '', note: '' });
  return h(
    'div',
    { class: 'decision' },
    groupeRadio(`Votre décision pour le critère ${c.id}`, OPTIONS_VERDICT, q.statut, (v) => {
      q.statut = v;
      majLigne(c);
      majSuggestion();
      majSynthese();
      enregistrer();
    }),
    champNote(q.note, `Note sur le critère ${c.id} (constat)`, (v) => {
      q.note = v;
      enregistrer(true);
    }),
    champNote(q.correction ?? '', `Correction à apporter pour le critère ${c.id}`, (v) => {
      q.correction = v;
      enregistrer(true);
    }),
  );
}

/** Après un verdict de zone : recalcule les critères visés, et propose de conclure s'ils sont tous conformes. */
function majApresZone(z: ZoneManuelle) {
  if (!analyse) return;
  ncParZones = criteresNcParZones(analyse.zones, qualif);
  for (const c of analyse.criteres.filter((c) => z.criteres.includes(c.id))) majLigne(c);
  majSuggestion();
  majSynthese();
}

/** Dans le détail d'un critère : bouton pour confirmer le statut que ses zones permettent de conclure. */
function majSuggestion() {
  const bloc = document.getElementById('suggestion');
  const c = analyse?.criteres.find((k) => k.id === critereOuvert);
  if (!bloc || !c) return;
  const propose = suggestion(c, analyse!.zones, qualif);
  if (!propose) return bloc.replaceChildren();
  const confirmer = h('button', { type: 'button' }, `Confirmer « ${LIBELLES[propose]} »`);
  confirmer.addEventListener('click', () => {
    qualif.criteres[c.id].statut = propose;
    enregistrer();
    majSynthese();
    afficherDetail(c);
  });
  bloc.replaceChildren(h('p', {}, 'Toutes les zones de ce critère sont jugées. ', confirmer));
}

/** Choix des critères non conformes, quand la zone en concerne plusieurs. */
function choixCriteres(z: ZoneManuelle, q: QualificationPage['zones'][string]): HTMLElement {
  const bloc = h('div');
  if (q.verdict !== 'NC' || z.criteres.length < 2) return bloc;
  const retenus = new Set(criteresNonConformes(z, q));
  const fs = h('fieldset', { class: 'radios' }, h('legend', {}, 'Critère(s) non conforme(s)'));
  const aide = h('p', { class: 'a-preciser' }, 'Précisez au moins un critère : sans cela, le verdict ne change aucun statut.');
  aide.hidden = retenus.size > 0;
  for (const id of z.criteres) {
    const idChamp = `champ-${++compteurChamps}`;
    const input = h('input', { type: 'checkbox', id: idChamp });
    input.checked = retenus.has(id);
    input.addEventListener('change', () => {
      if (input.checked) retenus.add(id);
      else retenus.delete(id);
      q.nc = [...retenus];
      aide.hidden = retenus.size > 0;
      majApresZone(z);
      enregistrer();
    });
    fs.append(h('span', {}, input, h('label', { for: idChamp }, id)));
  }
  bloc.append(fs, aide);
  return bloc;
}

function blocQualificationZone(z: ZoneManuelle, i: number, li: HTMLElement): HTMLElement {
  const cle = analyse!.cles[i];
  const q = (qualif.zones[cle] ??= { nature: '', verdict: '', note: '' });
  const maj = () => {
    li.dataset.qualifiee = q.verdict ? 'oui' : 'non';
    li.dataset.statut = q.verdict || 'AV';
  };
  maj();
  const bloc = h('div', { class: 'decision' });
  const choix = h('div');
  const majChoix = () => choix.replaceChildren(choixCriteres(z, q));
  majChoix();
  if (TYPES_IMAGE.includes(z.type)) {
    const natures: [Nature, string][] = [['', 'Non qualifiée'], ['decorative', 'Décorative'], ['information', 'Porteuse d’information']];
    bloc.append(
      groupeRadio(`Nature de l’image, zone ${i + 1}`, natures, q.nature, (v) => {
        q.nature = v;
        majChoix();
        majApresZone(z);
        enregistrer();
      }),
    );
  }
  bloc.append(
    groupeRadio(`Verdict, zone ${i + 1}`, OPTIONS_VERDICT.slice(0, 3), q.verdict, (v) => {
      q.verdict = v;
      if (v !== 'NC') delete q.nc;
      maj();
      majChoix();
      majApresZone(z);
      enregistrer();
    }),
    choix,
    champNote(q.note, `Note sur la zone ${i + 1}`, (v) => {
      q.note = v;
      enregistrer(true);
    }),
  );
  return bloc;
}

type Outil = 'styles' | 'zoom' | 'tabulation';
const OUTILS: Record<Outil, { actif: string; inactif: string }> = {
  styles: { actif: 'Styles de la page désactivés : vérifiez que l’information reste présente et compréhensible (10.2, 10.3).', inactif: 'Styles de la page rétablis.' },
  zoom: { actif: 'Page zoomée à 200 % : vérifiez que le texte reste lisible, sans chevauchement ni perte (10.4).', inactif: 'Zoom rétabli à 100 %.' },
  tabulation: { actif: 'éléments numérotés dans l’ordre de tabulation (en orange : tabindex positif). Vérifiez que l’ordre suit la logique de la page (12.8).', inactif: 'Ordre de tabulation masqué.' },
};
/** Outils proposés dans le critère concerné, en plus de la barre d'outils. */
const OUTIL_DU_CRITERE: Record<string, Outil> = { '10.2': 'styles', '10.3': 'styles', '10.4': 'zoom', '12.8': 'tabulation' };

async function basculerOutil(outil: Outil) {
  const bouton = $<HTMLButtonElement>(`outil-${outil}`);
  try {
    ongletId ??= await ongletCible();
    const r = await envoyer<boolean | number>({ type: 'outil', tabId: ongletId, outil });
    const actif = r !== false;
    bouton.setAttribute('aria-pressed', String(actif));
    etat(actif ? (typeof r === 'number' ? `${r} ${OUTILS[outil].actif}` : OUTILS[outil].actif) : OUTILS[outil].inactif);
  } catch (e) {
    etat(`Outil indisponible : ${e instanceof Error ? e.message : String(e)}`);
  }
}

function majSynthese() {
  if (!analyse) return;
  const finals = analyse.criteres.map((c) => final(c));
  for (const s of STATUTS) {
    const compte = document.querySelector(`#filtres [data-compte="${s}"]`);
    if (compte) compte.textContent = String(finals.filter((f) => f === s).length);
  }
  const taux = tauxConformite(finals);
  const restants = finals.filter((f) => f === 'AV' || f === 'NT').length;
  $('taux').replaceChildren(
    ...(taux === undefined
      ? ['Taux de conformité : pas encore de critère conforme ou non conforme.']
      : [
          'Taux de conformité : ',
          h('strong', {}, `${taux.toLocaleString('fr-FR')} %`),
          restants ? h('span', { class: 'provisoire' }, ` provisoire, ${restants} critère(s) encore à vérifier ou non testé(s)`) : '',
        ]),
  );
  majNavigation();
  filtrer();
}

/** Thématiques (navigation et tableau) : statut d'ensemble, critères non conformes et nombre de critères tranchés. */
function majNavigation() {
  if (!analyse) return;
  const themes = [...new Set(analyse.criteres.map((c) => c.theme))];
  $('navigation-liste').replaceChildren(
    ...themes.map((t, i) => {
      const finals = analyse!.criteres.filter((c) => c.theme === t).map((c) => final(c));
      const nc = finals.filter((f) => f === 'NC').length;
      const tranches = finals.filter((f) => f === 'C' || f === 'NC' || f === 'NA').length;
      const statut = statutEnsemble(finals);
      const entete = document.querySelector<HTMLElement>(`#theme-${i + 1} .ligne-theme th`);
      if (entete) {
        entete.dataset.statut = statut;
        entete.querySelector('.statut-theme')?.replaceChildren(badge(statut));
      }
      const a = h('a', { href: `#theme-${i + 1}` }, `${i + 1}. ${t}`);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const cible = document.getElementById(`theme-${i + 1}`)!;
        cible.scrollIntoView({ block: 'start' });
        cible.querySelector<HTMLElement>('th')?.focus({ preventScroll: true });
      });
      return h(
        'li',
        { 'data-statut': statut, title: LIBELLES[statut] },
        a,
        h('span', { class: 'visuellement-cache' }, ` : ${LIBELLES[statut]},`),
        h('span', { class: 'compte' }, ` ${tranches}/${finals.length}`),
        nc ? h('span', { class: 'compte-nc' }, ` ${nc} NC`) : null,
      );
    }),
  );
}

function majAvancement() {
  if (!analyse) return;
  const faites = analyse.cles.filter((k) => qualif.zones[k]?.verdict).length;
  $('avancement').textContent = `${faites} zone(s) qualifiée(s) sur ${analyse.zones.length} · enregistré automatiquement`;
}

function telecharger(nom: string, contenu: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: nom });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function nomFichier(suffixe: string): string {
  let hote = 'page';
  try {
    const u = new URL(qualif.url);
    hote = `${u.hostname || 'fichier'}${u.pathname}`.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60);
  } catch { /* URL inattendue : nom générique */ }
  return `rgaa-${hote}-${suffixe}-${new Date().toISOString().slice(0, 10)}.csv`;
}

function blocConstat(c: Constat): HTMLElement {
  const bloc = h(
    'div',
    { class: `constat constat-${c.statut}` },
    h('p', {}, badge(c.statut), ' ', c.message, ' ', h('span', { class: 'source' }, `(${c.source} : ${c.regle})`)),
  );
  c.elements.slice(0, 50).forEach((el, i) => bloc.append(ligneElement(el, `${c.critere} ${c.message}`, c.statut, i + 1)));
  if (c.elements.length > 50) bloc.append(h('p', {}, `… et ${c.elements.length - 50} autre(s).`));
  return bloc;
}

const anomaliesDe = (c: ResultatCritere) => c.constats.filter((k) => k.statut === 'NC' || k.statut === 'AV');

/** Une ligne du tableau des critères. Le bouton du numéro ouvre le détail à droite. */
function ligneCritere(c: ResultatCritere): HTMLTableRowElement {
  const nbElements = anomaliesDe(c).reduce((n, k) => n + Math.max(1, k.elements.length), 0);
  const ouvrir = h('button', { type: 'button', class: 'ouvrir', 'aria-controls': 'detail', 'aria-label': `Critère ${c.id} : afficher le détail` }, c.id);
  ouvrir.addEventListener('click', () => afficherDetail(c));
  const tr = h(
    'tr',
    { 'data-critere': c.id, 'data-statut': final(c), 'data-verif': c.couverture },
    h('th', { scope: 'row' }, ouvrir),
    h('td', { 'data-statut-de': c.id }),
    h('td', { class: 'intitule' }, c.titre),
    h('td', {}, h('span', { class: `verif verif-${c.couverture}`, title: VERIFICATION[c.couverture].detail }, VERIFICATION[c.couverture].libelle)),
    h('td', { class: 'nombre' }, nbElements ? String(nbElements) : ''),
    h('td', { class: 'nombre' }, c.zones ? String(c.zones) : ''),
  );
  tr.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('button, a')) afficherDetail(c);
  });
  return tr;
}

/** Détail d'un critère, dans la colonne de droite : décision, anomalies, zones, impact, tests. */
function afficherDetail(c: ResultatCritere) {
  critereOuvert = c.id;
  for (const tr of Array.from(document.querySelectorAll<HTMLElement>('#criteres tr[data-critere]'))) {
    const choisi = tr.dataset.critere === c.id;
    tr.classList.toggle('choisi', choisi);
    tr.querySelector('.ouvrir')?.setAttribute('aria-expanded', String(choisi));
  }
  const detail = $('detail');
  const titre = h('h2', { id: 'titre-detail', tabindex: '-1' }, `Critère ${c.id}`);
  const anomalies = anomaliesDe(c);
  detail.replaceChildren(
    h(
      'div',
      { class: 'resume-detail' },
      h('div', { class: 'entete-detail' }, titre, h('span', { 'data-statut-de': c.id }), h('span', { class: `verif verif-${c.couverture}` }, VERIFICATION[c.couverture].libelle)),
      h('p', { class: 'intitule-detail' }, c.titre),
    ),
    h('p', { class: 'verif-detail' }, h('strong', {}, `Vérification : ${VERIFICATION[c.couverture].libelle}. `), VERIFICATION[c.couverture].detail),
    blocDecisionCritere(c),
    h('div', { id: 'suggestion', role: 'status' }),
    boutonCopieCritere(c),
  );
  majLigne(c);
  majSuggestion();
  const outil = OUTIL_DU_CRITERE[c.id];
  if (outil) {
    const b = h('button', { type: 'button', class: 'secondaire' }, `${$(`outil-${outil}`).textContent} (${$(`outil-${outil}`).title.replace(/^Critères? /, '')})`);
    b.addEventListener('click', () => basculerOutil(outil));
    detail.append(h('p', {}, b));
  }
  if (c.impact) {
    detail.append(
      h(
        'div',
        { class: 'impact' },
        h('p', {}, h('strong', {}, 'Personnes impactées : '), c.impact.publics.join(' ; ') + '.'),
        h('p', {}, h('strong', {}, 'Exemple : '), c.impact.exemple),
      ),
    );
  }
  const elements = anomalies.flatMap((k) => k.elements.map((e) => ({ selecteur: e.selecteur, cadre: e.cadre, libelle: `${c.id} ${k.message}`, type: k.statut })));
  if (elements.length > 1) {
    const tout = h('button', { type: 'button', class: 'secondaire' }, `Encadrer les ${elements.length} éléments`);
    tout.addEventListener('click', () => toutMontrer(elements));
    detail.append(h('p', {}, tout));
  }
  anomalies.forEach((k) => detail.append(blocConstat(k)));
  const zones = analyse!.zones.map((z, i) => ({ z, i })).filter(({ z }) => z.criteres.includes(c.id));
  if (zones.length) {
    detail.append(h('h3', {}, `Zones à examiner (${zones.length})`), h('ol', { class: 'liste' }, ...zones.map(({ z, i }) => blocZone(z, i))));
  }
  if (!anomalies.length && !zones.length) {
    const texte =
      c.statut === 'NT'
        ? c.couverture === 'nc-seulement'
          ? 'Aucune non-conformité détectée automatiquement, mais l’outil ne peut pas conclure : à vérifier à la main.'
          : 'Critère non testé par l’outil : à vérifier entièrement à la main.'
        : c.statut === 'NA'
          ? (c.constats.find((k) => k.statut === 'NA')?.message ?? 'Critère sans objet dans cette page.')
          : c.statut === 'AV'
            ? 'L’outil n’a rien repéré, mais cela ne prouve pas que le critère est respecté ou sans objet : à vérifier à la main.'
            : 'Aucune anomalie détectée automatiquement.';
    detail.append(h('p', {}, texte));
  }
  if (c.tests && Object.keys(c.tests).length) {
    const liste = h('ul', { class: 'tests' });
    for (const [n, texte] of Object.entries(c.tests)) liste.append(h('li', {}, h('strong', { class: 'numero-test' }, n), ' ', h('span', { class: 'texte-test' }, texte)));
    detail.append(h('details', { class: 'tests-officiels' }, h('summary', {}, `Tests officiels (${Object.keys(c.tests).length})`), liste));
  }
  detail.append(h('p', {}, lienExterne(c.lien, `Critère ${c.id} sur le site du RGAA (nouvel onglet)`)));
  detail.scrollTop = 0;
  // En vue large, le détail est à côté du tableau ; en vue étroite, dessous : on y descend.
  titre.focus({ preventScroll: !matchMedia('(max-width: 899px)').matches });
}

function blocZone(z: ZoneManuelle, i: number): HTMLElement {
  const libelle = `Zone ${i + 1} · ${z.criteres.join(', ')}`;
  const dl = h('dl');
  for (const [k, v] of Object.entries(z.details)) if (v) dl.append(h('dt', {}, k), h('dd', {}, k === 'plan' ? h('pre', {}, v) : v));
  const li = h(
    'li',
    { value: String(i + 1) },
    h('strong', {}, `${z.type} · critère(s) ${z.criteres.join(', ')}${z.details['iframe'] ? ' · dans une iframe' : ''}`),
    h('p', {}, z.consigne),
    z.element ? ligneElement(z.element, libelle, 'zone', i + 1) : null,
    dl,
  );
  li.append(blocQualificationZone(z, i, li));
  return li;
}

function afficherZones() {
  if (!analyse) return;
  $('zones').replaceChildren(...analyse.zones.map(blocZone));
}

/** Onglets Critères / Zones (motif ARIA tablist, flèches gauche et droite). */
function preparerOnglets() {
  const onglets = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const choisir = (o: HTMLButtonElement) => {
    for (const x of onglets) {
      const actif = x === o;
      x.setAttribute('aria-selected', String(actif));
      x.tabIndex = actif ? 0 : -1;
      $(x.getAttribute('aria-controls')!).hidden = !actif;
    }
    if (o.id === 'onglet-zones') afficherZones();
    else if (critereOuvert) {
      const c = analyse?.criteres.find((k) => k.id === critereOuvert);
      if (c) afficherDetail(c);
    }
  };
  for (const [n, o] of onglets.entries()) {
    o.addEventListener('click', () => choisir(o));
    o.addEventListener('keydown', (e) => {
      const pas = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!pas) return;
      const suivant = onglets[(n + pas + onglets.length) % onglets.length];
      suivant.focus();
      choisir(suivant);
    });
  }
}

function afficher(titre: string, url: string, criteres: ResultatCritere[], zones: ZoneManuelle[]) {
  $('resultats').hidden = false;
  $('exports').hidden = false;
  $('page').textContent = `${titre} — ${url}`;
  ncParZones = criteresNcParZones(zones, qualif);
  const themes = [...new Set(criteres.map((c) => c.theme))];
  const tableau = $('criteres');
  tableau.querySelectorAll('tbody').forEach((t) => t.remove());
  tableau.append(
    ...themes.map((t, i) =>
      h(
        'tbody',
        { id: `theme-${i + 1}`, class: 'theme' },
        h('tr', { class: 'ligne-theme' }, h('th', { colspan: '6', scope: 'colgroup', tabindex: '-1' }, `${i + 1}. ${t} `, h('span', { class: 'statut-theme' }))),
        ...criteres.filter((c) => c.theme === t).map(ligneCritere),
      ),
    ),
  );
  for (const c of criteres) majLigne(c);
  $('nb-zones').textContent = `(${zones.length})`;
  afficherZones();
  const avecElement = zones.flatMap((z, i) => (z.element ? [{ selecteur: z.element.selecteur, cadre: z.element.cadre, libelle: `Zone ${i + 1}`, type: 'zone' }] : []));
  $('tout-zones').onclick = () => toutMontrer(avecElement);
  const ouvert = criteres.find((c) => c.id === critereOuvert);
  if (ouvert) afficherDetail(ouvert);
  else $('detail').replaceChildren(h('p', { class: 'consigne' }, 'Choisissez un critère dans le tableau pour afficher ses anomalies, ses tests et votre décision.'));
  majSynthese();
  majAvancement();
}

function filtrer() {
  for (const tbody of Array.from(document.querySelectorAll<HTMLElement>('#criteres tbody.theme'))) {
    let visibles = 0;
    for (const tr of Array.from(tbody.querySelectorAll<HTMLElement>('tr[data-critere]'))) {
      tr.hidden = !statutsVisibles.has(tr.dataset.statut as Statut) || !verifsVisibles.has(tr.dataset.verif as Couverture);
      if (!tr.hidden) visibles++;
    }
    tbody.hidden = visibles === 0;
  }
}

/** Puces de filtre : statuts (avec leur nombre) et types de vérification, mémorisés. */
async function preparerFiltres() {
  const reglages = await chrome.storage.local.get(['reglages:statuts', 'reglages:verifs']);
  if (reglages['reglages:statuts']) statutsVisibles = new Set(reglages['reglages:statuts'] as Statut[]);
  if (reglages['reglages:verifs']) verifsVisibles = new Set(reglages['reglages:verifs'] as Couverture[]);
  const puce = <V extends string>(id: string, valeur: V, ensemble: Set<V>, cle: string, contenu: (Node | string)[], classe: string, titre = '') => {
    const input = h('input', { type: 'checkbox', id });
    input.checked = ensemble.has(valeur);
    input.addEventListener('change', () => {
      if (input.checked) ensemble.add(valeur);
      else ensemble.delete(valeur);
      void chrome.storage.local.set({ [cle]: [...ensemble] });
      filtrer();
    });
    return h('span', { class: `puce ${classe}` }, input, h('label', { for: id, ...(titre ? { title: titre } : {}) }, ...contenu));
  };
  $('filtres').replaceChildren(
    h('legend', {}, 'Statut'),
    ...STATUTS.map((s) => puce(`voir-${s}`, s, statutsVisibles, 'reglages:statuts', [LIBELLES[s], ' ', h('span', { class: 'compte', 'data-compte': s }, '')], `puce-${s}`)),
  );
  $('filtres-verif').replaceChildren(
    h('legend', {}, 'Vérification'),
    ...COUVERTURES.map((v) => puce(`verif-${v}`, v, verifsVisibles, 'reglages:verifs', [VERIFICATION[v].libelle], `puce-verif puce-verif-${v}`, VERIFICATION[v].detail)),
  );
}

/**
 * Copie dans le presse-papiers. Dans les outils de développement, l'API Clipboard est souvent refusée :
 * on retombe sur execCommand, puis, en dernier recours, on affiche le texte à copier à la main.
 */
async function copier(texte: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch { /* on essaie autrement */ }
  const zone = $<HTMLTextAreaElement>('presse-papiers');
  zone.value = texte;
  zone.hidden = false;
  zone.select();
  const ok = document.execCommand('copy');
  if (ok) zone.hidden = true;
  return ok;
}

/** Grille d'audit choisie par l'auditeur, mémorisée. */
let formatGrille: FormatGrille = 'accessiblement';

async function preparerGrille() {
  const cle = 'reglages:grille';
  const memorise = (await chrome.storage.local.get(cle))[cle] as FormatGrille | undefined;
  if (memorise && memorise in GRILLES) formatGrille = memorise;
  const choix = $<HTMLSelectElement>('format-grille');
  choix.replaceChildren(...(Object.keys(GRILLES) as FormatGrille[]).map((f) => h('option', { value: f }, GRILLES[f].libelle)));
  choix.value = formatGrille;
  choix.addEventListener('change', () => {
    formatGrille = choix.value as FormatGrille;
    void chrome.storage.local.set({ [cle]: formatGrille });
  });
}

/** Copie toute la page, ou un seul critère, et dit dans quelle cellule coller. */
async function copierPourGrille(c?: ResultatCritere) {
  if (!analyse) return;
  const ok = await copier(grilleAudit(analyse.criteres, analyse.zones, qualif, formatGrille, c?.id));
  const ou = `cellule ${celluleGrille(formatGrille, c ? analyse.criteres.findIndex((k) => k.id === c.id) : 0)}`;
  const quoi = c ? `Critère ${c.id} copié` : `Résultats des ${analyse.criteres.length} critères copiés`;
  etat(
    ok
      ? `${quoi}. Dans l’onglet de la page (P01…), sélectionnez la ${ou} et collez.`
      : `Copie refusée par le navigateur : sélectionnez le texte affiché et copiez-le (Cmd+C), puis collez en ${ou}.`,
  );
}

function boutonCopieCritere(c: ResultatCritere): HTMLElement {
  const b = h('button', { type: 'button', class: 'secondaire' }, 'Copier ce critère pour la grille');
  b.addEventListener('click', () => copierPourGrille(c));
  return h('p', {}, b);
}

async function demarrer() {
  referentiel = await chargerReferentiel();
  $('version').textContent = referentiel.version;
  $('analyser').addEventListener('click', analyser);
  await preparerFiltres();
  preparerOnglets();
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-outil]'))) {
    b.addEventListener('click', () => basculerOutil(b.dataset.outil as Outil));
  }
  await preparerGrille();
  $('copier-grille').addEventListener('click', () => copierPourGrille());
  $('export-criteres').addEventListener('click', () => {
    if (analyse) telecharger(nomFichier('criteres'), csvCriteres(analyse.criteres, analyse.zones, qualif));
  });
  $('export-zones').addEventListener('click', () => {
    if (analyse) telecharger(nomFichier('zones'), csvZones(analyse.zones, qualif));
  });
  const oublier = $<HTMLButtonElement>('oublier');
  oublier.addEventListener('click', async () => {
    if (!analyse) return;
    if (oublier.dataset.confirmer !== 'oui') {
      oublier.dataset.confirmer = 'oui';
      oublier.textContent = 'Confirmer : effacer ma qualification de cette page';
      return;
    }
    delete oublier.dataset.confirmer;
    oublier.textContent = 'Effacer ma qualification de cette page';
    await chrome.storage.local.remove(cleDePage(qualif.url));
    qualif = pageVide(qualif.url, qualif.titre);
    afficher(qualif.titre, qualif.url, analyse.criteres, analyse.zones);
    etat('Qualification effacée pour cette page.');
  });
  $('effacer').addEventListener('click', async () => {
    await envoyer({ type: 'effacer', tabId: ongletId }).catch(() => undefined);
    $('effacer').hidden = true;
    etat('Cadres effacés.');
  });
}

demarrer().catch((e) => etat(`Erreur au démarrage : ${e instanceof Error ? e.message : String(e)}`));

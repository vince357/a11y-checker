import type { ResultatCritere, Statut, ZoneManuelle } from '../types.js';
import { VERIFICATION, codeLisible } from './affichage.js';

/** Nature d'une image, telle que l'auditeur la qualifie. */
export type Nature = 'decorative' | 'information' | '';
/** Verdict de l'auditeur ; '' = pas encore tranché. */
export type Verdict = 'C' | 'NC' | 'NA' | '';

export interface QualificationZone {
  nature: Nature;
  verdict: Verdict;
  note: string;
  /** Critères non conformes, quand le verdict est NC et que la zone en concerne plusieurs. */
  nc?: string[];
}
export interface QualificationCritere {
  statut: Verdict;
  /** Ce que l’auditeur constate. */
  note: string;
  /** Ce qu’il faut corriger : colonne « Modifications à apporter » des grilles d’audit. */
  correction?: string;
}

/** Qualification d'une page, mémorisée par URL. */
export interface QualificationPage {
  url: string;
  titre: string;
  maj: string;
  criteres: Record<string, QualificationCritere>;
  zones: Record<string, QualificationZone>;
}

export const LIBELLES_STATUT: Record<Statut, string> = {
  NC: 'Non conforme',
  AV: 'À vérifier',
  C: 'Conforme',
  NA: 'Non applicable',
  NT: 'Non testé',
};
export const LIBELLES_NATURE: Record<Exclude<Nature, ''>, string> = {
  decorative: 'Décorative',
  information: 'Porteuse d’information',
};

export const TYPES_IMAGE: ZoneManuelle['type'][] = ['image', 'svg', 'image-fond'];

export function pageVide(url: string, titre: string): QualificationPage {
  return { url, titre, maj: new Date().toISOString(), criteres: {}, zones: {} };
}

/** URL sans ancre : deux ancres de la même page partagent la même qualification. */
export function cleDePage(url: string): string {
  return `page:${url.split('#')[0]}`;
}

/** Hachage court et stable (FNV-1a), pour identifier une zone d'une analyse à l'autre. */
function hacher(texte: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Identifiant d'une zone, indépendant de l'ordre dans la page : son type et son code HTML
 * (ou ses détails pour les zones sans élément). Deux zones identiques sont numérotées.
 */
export function clesDesZones(zones: ZoneManuelle[]): string[] {
  const vus = new Map<string, number>();
  return zones.map((z) => {
    const base = `${z.type}:${hacher(z.element?.html ?? JSON.stringify(z.details))}`;
    const n = (vus.get(base) ?? 0) + 1;
    vus.set(base, n);
    return n === 1 ? base : `${base}:${n}`;
  });
}

const echapper = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** CSV au format attendu par Excel en français : séparateur « ; », BOM UTF-8, fins de ligne CRLF. */
export function versCsv(lignes: string[][]): string {
  return '﻿' + lignes.map((l) => l.map(echapper).join(';')).join('\r\n') + '\r\n';
}

/** La zone est-elle jugée non conforme pour ce critère ? Tant que l'auditeur n'a pas précisé, pour tous les siens. */
function concerne(z: ZoneManuelle, q: QualificationZone | undefined, id: string): boolean {
  if (q?.verdict !== 'NC') return false;
  const nc = criteresNonConformes(z, q);
  return nc.length === 0 || nc.includes(id);
}

const LIBELLES_VERDICT: Record<Verdict, string> = { C: 'Conforme', NC: 'Non conforme', NA: 'Non applicable', '': '' };

/** Une image a-t-elle déjà une alternative ? (détail renseigné par les contrôles maison) */
const aUneAlternative = (z: ZoneManuelle) => !['', '(aucune)', undefined].includes(z.details['alternative']);

/**
 * Critères qu'un verdict « non conforme » de l'auditeur rend non conformes. Une zone vise souvent plusieurs
 * critères : on retient ceux qu'il a cochés, à défaut celui que la nature de l'image désigne. Si rien ne
 * permet de choisir, la liste est vide et l'auditeur doit préciser.
 */
export function criteresNonConformes(z: ZoneManuelle, q: QualificationZone | undefined): string[] {
  if (q?.verdict !== 'NC') return [];
  if (q.nc) return q.nc.filter((id) => z.criteres.includes(id));
  if (z.criteres.length === 1) return z.criteres;
  if (!TYPES_IMAGE.includes(z.type) || !q.nature) return [];
  const vise = q.nature === 'decorative' ? '1.2' : aUneAlternative(z) ? '1.3' : '1.1';
  return z.criteres.includes(vise) ? [vise] : [];
}

/** Critères rendus non conformes par au moins une zone jugée par l'auditeur. */
export function criteresNcParZones(zones: ZoneManuelle[], q: QualificationPage): Set<string> {
  const cles = clesDesZones(zones);
  return new Set(zones.flatMap((z, i) => criteresNonConformes(z, q.zones[cles[i]])));
}

/**
 * Statut final d'un critère : la décision de l'auditeur sur le critère prime, puis une zone qu'il a
 * jugée non conforme, puis le résultat automatique.
 */
export function statutFinal(c: ResultatCritere, q: QualificationPage, ncParZones: Set<string> = new Set()): Statut {
  return q.criteres[c.id]?.statut || (ncParZones.has(c.id) ? 'NC' : c.statut);
}

/**
 * Statut à proposer quand toutes les zones d'un critère « à vérifier » sont jugées conformes :
 * C, ou NA si aucune image n'est de la nature que vise le critère. L'auditeur confirme.
 */
export function suggestion(c: ResultatCritere, zones: ZoneManuelle[], q: QualificationPage): 'C' | 'NA' | undefined {
  if (c.statut !== 'AV' || q.criteres[c.id]?.statut || c.constats.some((k) => k.statut === 'AV')) return undefined;
  const cles = clesDesZones(zones);
  const siennes = zones.map((z, i) => ({ z, qz: q.zones[cles[i]] })).filter(({ z }) => z.criteres.includes(c.id));
  if (!siennes.length || !siennes.every(({ z, qz }) => qz?.verdict === 'C' || (criteresNonConformes(z, qz).length && !criteresNonConformes(z, qz).includes(c.id)))) return undefined;
  const horsSujet = c.id === '1.2' ? 'information' : ['1.1', '1.3'].includes(c.id) ? 'decorative' : undefined;
  return horsSujet && siennes.every(({ qz }) => qz?.nature === horsSujet) ? 'NA' : 'C';
}

/** Une ligne par critère : pour reporter dans la grille d'audit. */
export function csvCriteres(criteres: ResultatCritere[], zones: ZoneManuelle[], q: QualificationPage): string {
  const cles = clesDesZones(zones);
  const ncParZones = criteresNcParZones(zones, q);
  const entete = [
    'URL', 'Titre de la page', 'Date', 'Critère', 'Thème', 'Intitulé', 'Vérification',
    'Statut automatique', 'Décision auditeur', 'Statut final',
    'Anomalies automatiques', 'Zones à examiner', 'Zones non conformes', 'Zones non qualifiées', 'Notes', 'Correction',
    'Personnes impactées', 'Exemple d’impact',
  ];
  const lignes = criteres.map((c) => {
    const lesZones = zones.map((z, i) => ({ z, q: q.zones[cles[i]] })).filter(({ z }) => z.criteres.includes(c.id));
    const anomalies = c.constats.filter((k) => k.statut === 'NC').reduce((n, k) => n + Math.max(1, k.elements.length), 0);
    const notes = [
      q.criteres[c.id]?.note,
      ...lesZones.filter(({ q }) => q?.note).map(({ z, q }) => `[${z.type}] ${q!.note}`),
    ].filter(Boolean);
    return [
      q.url, q.titre, q.maj.slice(0, 10), c.id, c.theme, c.titre, VERIFICATION[c.couverture].libelle,
      LIBELLES_STATUT[c.statut], LIBELLES_VERDICT[q.criteres[c.id]?.statut ?? ''], LIBELLES_STATUT[statutFinal(c, q, ncParZones)],
      String(anomalies), String(lesZones.length),
      String(lesZones.filter(({ z, q }) => concerne(z, q, c.id)).length),
      String(lesZones.filter(({ q }) => !q?.verdict).length),
      notes.join(' | '), q.criteres[c.id]?.correction ?? '',
      c.impact?.publics.join(' ; ') ?? '', c.impact?.exemple ?? '',
    ];
  });
  return versCsv([entete, ...lignes]);
}

/** Une ligne par zone examinée à la main. */
export function csvZones(zones: ZoneManuelle[], q: QualificationPage): string {
  const cles = clesDesZones(zones);
  const entete = ['URL', 'Zone', 'Type', 'Critères', 'Code', 'Nature', 'Verdict', 'Note'];
  const lignes = zones.map((z, i) => {
    const qz = q.zones[cles[i]];
    return [
      q.url, String(i + 1), z.type, z.criteres.join(', '),
      z.element?.html ?? Object.entries(z.details).map(([k, v]) => `${k} : ${v}`).join(' / '),
      qz?.nature ? LIBELLES_NATURE[qz.nature] : '', LIBELLES_VERDICT[qz?.verdict ?? ''], qz?.note ?? '',
    ];
  });
  return versCsv([entete, ...lignes]);
}

/** Taux de conformité RGAA : critères conformes / (conformes + non conformes), sur les statuts finaux. */
export function tauxConformite(statuts: Statut[]): number | undefined {
  const c = statuts.filter((s) => s === 'C').length;
  const nc = statuts.filter((s) => s === 'NC').length;
  return c + nc ? Math.round((c / (c + nc)) * 1000) / 10 : undefined;
}

/** Les grilles n'acceptent que C, NC, NA et NT : « à vérifier » n'est pas tranché, donc NT. */
const STATUT_GRILLE: Record<Statut, string> = { C: 'C', NC: 'NC', NA: 'NA', NT: 'NT', AV: 'NT' };

export type FormatGrille = 'accessiblement' | 'access42' | 'dinum';
type ColonneGrille = 'statut' | 'derogation' | 'publics' | 'correction' | 'constat' | 'constatEtCorrection';

/**
 * Grilles d'audit prises en charge. Dans toutes, un onglet par page (P01, P02…), le critère 1.1 en ligne 4 et
 * les colonnes à remplir côte à côte, à partir de « Statut ». Elles diffèrent par la première colonne et par
 * celles qui suivent. Hors dérogation, la colonne Dérogation vaut « N » dans la grille de la DINUM, rien ailleurs.
 */
export const GRILLES: Record<FormatGrille, { libelle: string; colonne: string; derogation: string; colonnes: ColonneGrille[] }> = {
  accessiblement: { libelle: 'Accessiblement', colonne: 'E', derogation: '', colonnes: ['statut', 'derogation', 'publics', 'correction', 'constat'] },
  access42: { libelle: 'Access42', colonne: 'E', derogation: '', colonnes: ['statut', 'derogation', 'constatEtCorrection'] },
  dinum: { libelle: 'Officielle (DINUM)', colonne: 'D', derogation: 'N', colonnes: ['statut', 'derogation', 'constatEtCorrection'] },
};
const PREMIERE_LIGNE = 4;

/** Cellule où coller les résultats, à partir du rang du critère dans le référentiel (0 : le 1.1, donc toute la page). */
export const celluleGrille = (format: FormatGrille, rang = 0): string => `${GRILLES[format].colonne}${PREMIERE_LIGNE + rang}`;

/**
 * Texte d'une cellule dans un bloc séparé par des tabulations. Les tableurs acceptent plusieurs lignes dans une
 * cellule si elle est entre guillemets. Un texte qui commence par = + - ou @ serait lu comme une formule.
 */
function cellule(v: string): string {
  let t = v.replace(/\t+/g, ' ').replace(/\r\n?/g, '\n').trim();
  if (/^[=+@-]/.test(t)) t = t.startsWith('- ') ? `•${t.slice(1)}` : `'${t}`;
  return /["\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Nombre d'éléments cités en exemple pour chaque anomalie, et longueur maximale de leur code. */
const EXEMPLES = 3;
const LONGUEUR_CODE = 160;

function extrait(html: string): string {
  const code = codeLisible(html).replace(/\s+/g, ' ').replace(/data:[^"']{40,}/g, 'data:…').trim();
  return code.length > LONGUEUR_CODE ? `${code.slice(0, LONGUEUR_CODE)}…` : code;
}

/** Le constat : les notes de l'auditeur, puis chaque anomalie avec quelques exemples. */
function constat(c: ResultatCritere, final: Statut, notes: string[]): string {
  // Les anomalies automatiques ne sont reprises que si le critère reste non conforme.
  const anomalies = new Map<string, { nombre: number; codes: string[] }>();
  for (const k of final === 'NC' ? c.constats.filter((k) => k.statut === 'NC') : []) {
    const a = anomalies.get(k.message) ?? { nombre: 0, codes: [] };
    a.nombre += Math.max(1, k.elements.length);
    a.codes.push(...k.elements.map((e) => extrait(e.html)).filter(Boolean));
    anomalies.set(k.message, a);
  }
  // axe-core et les contrôles maison signalent souvent les mêmes éléments : leur code n'est cité qu'une fois.
  const dejaCites = new Set<string>();
  const blocs = [...anomalies].map(([message, { nombre, codes }]) => {
    const cites = codes.every((code) => dejaCites.has(code)) ? [] : codes.slice(0, EXEMPLES);
    codes.forEach((code) => dejaCites.add(code));
    const reste = nombre - cites.length;
    return [
      nombre > 1 ? `${message} (${nombre} éléments)` : message,
      ...cites.map((code) => `- ${code}`),
      ...(cites.length && reste > 0 ? [`- … et ${reste} autre${reste > 1 ? 's' : ''}`] : []),
    ].join('\n');
  });
  return [...notes, ...blocs].join('\n\n');
}

/**
 * Bloc à coller dans la grille d'audit, à la cellule que donne celluleGrille : une ligne par critère, dans
 * l'ordre du référentiel, avec les colonnes de GRILLES. Celles qui précèdent le statut (thématique, critère,
 * intitulé) ne sont pas touchées. Avec `seulement`, un seul critère.
 */
export function grilleAudit(
  criteres: ResultatCritere[], zones: ZoneManuelle[], q: QualificationPage, format: FormatGrille = 'accessiblement', seulement?: string,
): string {
  const cles = clesDesZones(zones);
  const ncParZones = criteresNcParZones(zones, q);
  return criteres
    .filter((c) => !seulement || c.id === seulement)
    .map((c) => {
      const final = statutFinal(c, q, ncParZones);
      const notes = [
        q.criteres[c.id]?.note,
        ...zones
          .map((z, i) => ({ z, qz: q.zones[cles[i]] }))
          .filter(({ z, qz }) => z.criteres.includes(c.id) && concerne(z, qz, c.id) && qz!.note)
          .map(({ qz }) => qz!.note),
      ].map((n) => n?.trim()).filter(Boolean) as string[];
      const leConstat = constat(c, final, notes);
      const correction = q.criteres[c.id]?.correction?.trim() ?? '';
      const valeurs: Record<ColonneGrille, string> = {
        statut: STATUT_GRILLE[final],
        derogation: GRILLES[format].derogation,
        publics: final === 'NC' ? (c.impact?.publics.join(', ') ?? '') : '',
        correction,
        constat: leConstat,
        constatEtCorrection: [leConstat, correction && `Correction : ${correction}`].filter(Boolean).join('\n\n'),
      };
      return GRILLES[format].colonnes.map((k) => cellule(valeurs[k])).join('\t');
    })
    .join('\r\n');
}

import type { ResultatCritere, Statut, ZoneManuelle } from '../types.js';
import { VERIFICATION } from './affichage.js';

/** Nature d'une image, telle que l'auditeur la qualifie. */
export type Nature = 'decorative' | 'information' | '';
/** Verdict de l'auditeur ; '' = pas encore tranché. */
export type Verdict = 'C' | 'NC' | 'NA' | '';

export interface QualificationZone {
  nature: Nature;
  verdict: Verdict;
  note: string;
}
export interface QualificationCritere {
  statut: Verdict;
  note: string;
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

const LIBELLES_VERDICT: Record<Verdict, string> = { C: 'Conforme', NC: 'Non conforme', NA: 'Non applicable', '': '' };

/** Statut final d'un critère : la décision de l'auditeur prime sur le résultat automatique. */
export function statutFinal(c: ResultatCritere, q: QualificationPage): Statut {
  return q.criteres[c.id]?.statut || c.statut;
}

/** Une ligne par critère : pour reporter dans la grille d'audit. */
export function csvCriteres(criteres: ResultatCritere[], zones: ZoneManuelle[], q: QualificationPage): string {
  const cles = clesDesZones(zones);
  const entete = [
    'URL', 'Titre de la page', 'Date', 'Critère', 'Thème', 'Intitulé', 'Vérification',
    'Statut automatique', 'Décision auditeur', 'Statut final',
    'Anomalies automatiques', 'Zones à examiner', 'Zones non conformes', 'Zones non qualifiées', 'Notes',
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
      LIBELLES_STATUT[c.statut], LIBELLES_VERDICT[q.criteres[c.id]?.statut ?? ''], LIBELLES_STATUT[statutFinal(c, q)],
      String(anomalies), String(lesZones.length),
      String(lesZones.filter(({ q }) => q?.verdict === 'NC').length),
      String(lesZones.filter(({ q }) => !q?.verdict).length),
      notes.join(' | '),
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

/** La grille officielle n'accepte que C, NC, NA et NT : « à vérifier » n'est pas tranché, donc NT. */
const STATUT_GRILLE: Record<Statut, string> = { C: 'C', NC: 'NC', NA: 'NA', NT: 'NT', AV: 'NT' };

const cellule = (v: string) => v.replace(/[\t\r\n]+/g, ' ').trim();

/**
 * Bloc à coller dans la grille d'audit officielle du RGAA (kit d'audit de la DINUM), onglet de la page
 * (P01, P02…), cellule D4 : une ligne par critère, dans l'ordre du référentiel, avec les colonnes
 * Statut, Dérogation (toujours « N ») et Modifications à apporter. Les colonnes Thématique, Critère
 * et Recommandation de la grille, calculées par des formules, ne sont pas écrasées.
 */
export function grilleAudit(criteres: ResultatCritere[], zones: ZoneManuelle[], q: QualificationPage): string {
  const cles = clesDesZones(zones);
  return criteres
    .map((c) => {
      const final = statutFinal(c, q);
      const anomalies = new Map<string, number>();
      for (const k of c.constats.filter((k) => k.statut === 'NC')) {
        anomalies.set(k.message, (anomalies.get(k.message) ?? 0) + Math.max(1, k.elements.length));
      }
      const notes = [
        q.criteres[c.id]?.note,
        ...zones
          .map((z, i) => ({ z, qz: q.zones[cles[i]] }))
          .filter(({ z, qz }) => z.criteres.includes(c.id) && qz?.verdict === 'NC' && qz.note)
          .map(({ qz }) => qz!.note),
      ].filter(Boolean) as string[];
      // Les anomalies automatiques ne sont reprises que si le critère reste non conforme.
      const auto = final === 'NC' ? [...anomalies].map(([m, n]) => (n > 1 ? `${m} (${n})` : m)) : [];
      return [STATUT_GRILLE[final], 'N', cellule([...notes, ...auto].join(' ; '))].join('\t');
    })
    .join('\r\n');
}

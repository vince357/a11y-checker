/**
 * Statuts RGAA : Conforme, Non conforme, Non applicable, À vérifier (l'outil a repéré des éléments
 * à examiner) et Non testé (critère hors du champ de l'outil, à traiter entièrement à la main).
 */
export type Statut = 'C' | 'NC' | 'NA' | 'AV' | 'NT';

/**
 * auto : un test suffit à conclure ; partielle : prouve une NC, pas la conformité ; manuelle : repérage ;
 * nc-seulement : peut prouver une NC, sinon rien (le critère reste non testé) ; aucune : non testé.
 */
export type Couverture = 'auto' | 'partielle' | 'manuelle' | 'nc-seulement' | 'aucune';

export interface Critere {
  id: string;
  theme: string;
  titre: string;
  couverture: Couverture;
  /** Tests officiels du critère : identifiant (ex. « 1.1.1 ») -> énoncé. */
  tests?: Record<string, string>;
  /** Personnes impactées par une non-conformité, et un exemple concret (pour le rapport oral). */
  impact?: { publics: string[]; exemple: string };
}

export interface Referentiel {
  version: string;
  nom: string;
  officiel: boolean;
  urlBase: string;
  criteres: Critere[];
  /** Règle axe-core -> identifiants de critères RGAA. */
  correspondanceAxe: Record<string, string[]>;
  /** Règle axe -> rôle ARIA -> critères, quand le critère dépend du rôle de l'élément. */
  reorientationsAxe: Record<string, Record<string, string[]>>;
  /** Intitulés français des règles axe-core. */
  libellesAxe: Record<string, string>;
  /** Règles axe dont une violation donne « à vérifier » et non « non conforme ». */
  axeSeulementAVerifier: string[];
}

export interface ElementInfo {
  selecteur: string;
  html: string;
  /** Iframe qui contient l'élément : numéro et adresse. Absent pour la page elle-même. */
  cadre?: number;
  urlCadre?: string;
  /** Capture PNG de l'élément, encodée en base64. */
  capture?: string;
}

/** Un résultat élémentaire produit par un moteur (axe-core ou contrôle maison). */
export interface Constat {
  critere: string;
  statut: Statut;
  source: 'axe' | 'maison';
  regle: string;
  message: string;
  elements: ElementInfo[];
}

/** Une zone que l'auditeur doit examiner à la main. */
export interface ZoneManuelle {
  type: 'image' | 'image-fond' | 'svg' | 'titre-page' | 'plan-titres' | 'cadre' | 'media' | 'tableau' | 'tableau-mise-en-forme';
  criteres: string[];
  consigne: string;
  element?: ElementInfo;
  details: Record<string, string>;
}

export interface ResultatCritere extends Critere {
  statut: Statut;
  lien: string;
  constats: Constat[];
  zones: number;
}

export interface ResultatPage {
  url: string;
  titre: string;
  date: string;
  referentiel: string;
  criteres: ResultatCritere[];
  zones: ZoneManuelle[];
  cadres?: { analyses: number; inaccessibles: number };
  erreur?: string;
}

export interface ResultatAudit {
  outil: string;
  referentiel: string;
  date: string;
  pages: ResultatPage[];
}

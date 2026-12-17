import type { Critere, Referentiel } from '../types.js';

export interface FichierReferentiel {
  version: string;
  nom: string;
  officiel: boolean;
  urlBase: string;
  criteres: Critere[];
}

/** impacts.json : publics (clé -> libellé) et, par critère, les clés des publics touchés et un exemple. */
export interface FichierImpacts {
  publics: Record<string, string>;
  criteres: Record<string, { publics: string[]; exemple: string }>;
}

export interface FichierCorrespondance {
  regles: Record<string, string[]>;
  seulementAVerifier?: { regles: string[] };
}

/** Assemble et valide un référentiel à partir de ses deux fichiers JSON (sans accès disque : partagé CLI / extension). */
export function construireReferentiel(ref: FichierReferentiel, corr: FichierCorrespondance, impacts?: FichierImpacts): Referentiel {
  const ids = new Set(ref.criteres.map((c) => c.id));
  for (const [regle, criteres] of Object.entries(corr.regles)) {
    for (const id of criteres) {
      if (!ids.has(id)) throw new Error(`correspondance-axe : la règle ${regle} vise le critère ${id}, absent du référentiel ${ref.version}`);
    }
  }
  return {
    version: ref.version,
    nom: ref.nom,
    officiel: ref.officiel,
    urlBase: ref.urlBase,
    criteres: ref.criteres.map((c) => {
      const i = impacts?.criteres[c.id];
      return i ? { ...c, impact: { publics: i.publics.map((p) => impacts!.publics[p] ?? p), exemple: i.exemple } } : c;
    }),
    correspondanceAxe: corr.regles,
    axeSeulementAVerifier: corr.seulementAVerifier?.regles ?? [],
  };
}

export function lienCritere(ref: Referentiel, critere: Critere): string {
  return `${ref.urlBase}#${critere.id}`;
}

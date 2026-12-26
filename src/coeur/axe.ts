import type { Constat, Referentiel, Statut } from '../types.js';

/** Forme minimale des résultats axe-core dont on a besoin (sérialisable, pour l'extension). */
export interface ResultatAxe {
  id: string;
  help: string;
  nodes: { target: unknown[]; html: string }[];
}
export interface ResultatsAxe {
  violations: ResultatAxe[];
  incomplete: ResultatAxe[];
  passes: ResultatAxe[];
}

export const OPTIONS_AXE_TYPES = ['violations', 'incomplete', 'passes'] as const;

const nettoyer = (html: string) => html.replace(/\s*data-a11yc="\d+"/g, '');

function selecteur(target: unknown[]): string {
  // Une cible simple est ['sélecteur'] ; iframes et shadow DOM donnent des tableaux imbriqués.
  return target.map((t) => (Array.isArray(t) ? t.join(' ') : String(t))).join(' ');
}

/** Traduit les résultats axe-core en constats RGAA, selon la table de correspondance du référentiel. */
export function traduireAxe(resultats: ResultatsAxe, ref: Referentiel): Constat[] {
  const constats: Constat[] = [];
  const ajouter = (liste: ResultatAxe[], statut: Statut) => {
    for (const r of liste) {
      const parCritere = new Map<string, ResultatAxe['nodes']>();
      for (const n of r.nodes) {
        const role = /^<[^>]*?\srole\s*=\s*["']?([\w-]+)/i.exec(n.html)?.[1]?.toLowerCase() ?? '';
        for (const id of ref.reorientationsAxe[r.id]?.[role] ?? ref.correspondanceAxe[r.id] ?? []) parCritere.set(id, [...(parCritere.get(id) ?? []), n]);
      }
      for (const [critere, noeuds] of parCritere) {
        constats.push({
          critere,
          statut: statut === 'NC' && ref.axeSeulementAVerifier.includes(r.id) ? 'AV' : statut,
          source: 'axe',
          regle: r.id,
          message: ref.libellesAxe[r.id] ?? r.help,
          elements: noeuds.map((n) => ({ selecteur: selecteur(n.target), html: nettoyer(n.html) })),
        });
      }
    }
  };
  ajouter(resultats.violations, 'NC');
  ajouter(resultats.incomplete, 'AV');
  ajouter(resultats.passes, 'C');
  return constats;
}

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Critere, Referentiel } from './types.js';

const DOSSIER = fileURLToPath(new URL('../referentiels/', import.meta.url));

/**
 * Charge un référentiel versionné depuis referentiels/rgaa-<version>/.
 * Ajouter une version du RGAA = ajouter un dossier, sans toucher au moteur.
 */
export async function chargerReferentiel(version?: string): Promise<Referentiel> {
  const index = JSON.parse(await readFile(path.join(DOSSIER, 'index.json'), 'utf8')) as {
    defaut: string;
    versions: string[];
  };
  const v = version ?? index.defaut;
  if (!index.versions.includes(v)) {
    throw new Error(`Version du RGAA inconnue : ${v}. Versions disponibles : ${index.versions.join(', ')}`);
  }
  const dossier = path.join(DOSSIER, `rgaa-${v}`);
  const ref = JSON.parse(await readFile(path.join(dossier, 'referentiel.json'), 'utf8')) as Omit<
    Referentiel,
    'correspondanceAxe'
  >;
  const corr = JSON.parse(await readFile(path.join(dossier, 'correspondance-axe.json'), 'utf8')) as {
    regles: Record<string, string[]>;
    seulementAVerifier?: { regles: string[] };
  };
  const ids = new Set(ref.criteres.map((c) => c.id));
  for (const [regle, criteres] of Object.entries(corr.regles)) {
    for (const id of criteres) {
      if (!ids.has(id)) throw new Error(`correspondance-axe : la règle ${regle} vise le critère ${id}, absent du référentiel ${v}`);
    }
  }
  return { ...ref, correspondanceAxe: corr.regles, axeSeulementAVerifier: corr.seulementAVerifier?.regles ?? [] };
}

export function lienCritere(ref: Referentiel, critere: Critere): string {
  return `${ref.urlBase}#${critere.id}`;
}

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Referentiel } from './types.js';
import { construireReferentiel, type FichierCorrespondance, type FichierImpacts, type FichierReferentiel } from './coeur/referentiel.js';

const require = createRequire(import.meta.url);

/**
 * Intitulés français des règles axe-core. On les applique nous-mêmes : axe.configure({ locale }) compile
 * des gabarits avec Function(), que Firefox interdit dans une extension.
 */
async function libellesAxe(): Promise<Record<string, string>> {
  const fr = JSON.parse(await readFile(require.resolve('axe-core/locales/fr.json'), 'utf8')) as { rules: Record<string, { help: string }> };
  return Object.fromEntries(Object.entries(fr.rules).map(([id, r]) => [id, r.help]));
}

export const DOSSIER_REFERENTIELS = fileURLToPath(new URL('../referentiels/', import.meta.url));

export interface IndexReferentiels {
  defaut: string;
  versions: string[];
}

export async function lireIndex(): Promise<IndexReferentiels> {
  return JSON.parse(await readFile(path.join(DOSSIER_REFERENTIELS, 'index.json'), 'utf8')) as IndexReferentiels;
}

export async function lireFichiers(
  version: string,
): Promise<{ ref: FichierReferentiel; corr: FichierCorrespondance; impacts?: FichierImpacts; libelles: Record<string, string> }> {
  const dossier = path.join(DOSSIER_REFERENTIELS, `rgaa-${version}`);
  const impacts = await readFile(path.join(dossier, 'impacts.json'), 'utf8').catch(() => undefined);
  return {
    ref: JSON.parse(await readFile(path.join(dossier, 'referentiel.json'), 'utf8')),
    corr: JSON.parse(await readFile(path.join(dossier, 'correspondance-axe.json'), 'utf8')),
    libelles: await libellesAxe(),
    impacts: impacts ? JSON.parse(impacts) : undefined,
  };
}

/**
 * Charge un référentiel versionné depuis referentiels/rgaa-<version>/.
 * Ajouter une version du RGAA = ajouter un dossier, sans toucher au moteur.
 */
export async function chargerReferentiel(version?: string): Promise<Referentiel> {
  const index = await lireIndex();
  const v = version ?? index.defaut;
  if (!index.versions.includes(v)) {
    throw new Error(`Version du RGAA inconnue : ${v}. Versions disponibles : ${index.versions.join(', ')}`);
  }
  const { ref, corr, impacts, libelles } = await lireFichiers(v);
  return construireReferentiel(ref, corr, impacts, libelles);
}

export { lienCritere } from './coeur/referentiel.js';

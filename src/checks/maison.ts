import { readFile } from 'node:fs/promises';
import type { Frame } from 'playwright';
import type { ResultatMaison } from '../coeur/cadres.js';

const SCRIPT = new URL('../../scripts-page/controles-maison.js', import.meta.url);
let source: string | undefined;

/**
 * Contrôles « maison » écrits pour coller au RGAA là où axe-core est plus permissif
 * ou muet, et repérage des zones à examiner à la main (scripts-page/controles-maison.js).
 *
 * Tout s'exécute dans la page en une passe. Chaque élément signalé reçoit un attribut
 * data-a11yc pour pouvoir le capturer ensuite.
 */
export async function lancerControlesMaison(cadre: Frame): Promise<ResultatMaison> {
  source ??= await readFile(SCRIPT, 'utf8');
  return cadre.evaluate(source) as Promise<ResultatMaison>;
}

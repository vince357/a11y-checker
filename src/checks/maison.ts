import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import type { Constat, ZoneManuelle } from '../types.js';

const SCRIPT = new URL('../../scripts-page/controles-maison.js', import.meta.url);
let source: string | undefined;

/**
 * Contrôles « maison » écrits pour coller au RGAA là où axe-core est plus permissif
 * ou muet, et repérage des zones à examiner à la main (scripts-page/controles-maison.js).
 *
 * Tout s'exécute dans la page en une passe. Chaque élément signalé reçoit un attribut
 * data-a11yc pour pouvoir le capturer ensuite.
 */
export async function lancerControlesMaison(page: Page): Promise<{ constats: Constat[]; zones: ZoneManuelle[] }> {
  source ??= await readFile(SCRIPT, 'utf8');
  return page.evaluate(source) as Promise<{ constats: Constat[]; zones: ZoneManuelle[] }>;
}

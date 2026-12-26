import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import type { Frame } from 'playwright';
import type { ResultatsAxe } from '../coeur/axe.js';

const require = createRequire(import.meta.url);
const LANCEUR = new URL('../../scripts-page/lancer-axe.js', import.meta.url);
let source: string | undefined;

export const cheminAxe = () => require.resolve('axe-core/axe.min.js');

/** Injecte axe-core dans un document (aucun accès réseau) et renvoie ses résultats bruts. */
export async function lancerAxe(cadre: Frame, regles: string[]): Promise<ResultatsAxe> {
  source ??= `${await readFile(cheminAxe(), 'utf8')}\n;${await readFile(LANCEUR, 'utf8')}`;
  await cadre.evaluate(source);
  return (await cadre.evaluate(`window.__a11ycAxe(${JSON.stringify(regles)})`)) as ResultatsAxe;
}

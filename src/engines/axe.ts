import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import type { Constat, Referentiel } from '../types.js';
import { traduireAxe, type ResultatsAxe } from '../coeur/axe.js';

const require = createRequire(import.meta.url);
let sourceAxe: string | undefined;

/** Script qui configure axe-core en français (partagé avec l'extension). */
export async function scriptLocaleFr(): Promise<string> {
  const fr = await readFile(require.resolve('axe-core/locales/fr.json'), 'utf8');
  return `window.axe.configure({ locale: ${fr} });\n`;
}

export const cheminAxe = () => require.resolve('axe-core/axe.min.js');

async function source(): Promise<string> {
  sourceAxe ??= `${await readFile(cheminAxe(), 'utf8')}\n;${await scriptLocaleFr()}`;
  return sourceAxe;
}

/** Injecte axe-core dans la page (aucun accès réseau) et traduit ses résultats en constats RGAA. */
export async function lancerAxe(page: Page, ref: Referentiel): Promise<Constat[]> {
  await page.addScriptTag({ content: await source() });
  const regles = Object.keys(ref.correspondanceAxe);
  const resultats = (await page.evaluate(async (runOnly) => {
    // @ts-expect-error axe est injecté dans la page
    return window.axe.run(document, { runOnly: { type: 'rule', values: runOnly }, resultTypes: ['violations', 'incomplete', 'passes'] });
  }, regles)) as ResultatsAxe;
  return traduireAxe(resultats, ref);
}

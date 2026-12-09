import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright';
import type { AxeResults, Result } from 'axe-core';
import type { Constat, Referentiel } from '../types.js';

const require = createRequire(import.meta.url);
let sourceAxe: string | undefined;

/** axe-core + sa traduction française, livrée avec le paquet. */
async function source(): Promise<string> {
  if (!sourceAxe) {
    const axe = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
    const fr = await readFile(require.resolve('axe-core/locales/fr.json'), 'utf8');
    sourceAxe = `${axe}\n;window.axe.configure({ locale: ${fr} });`;
  }
  return sourceAxe;
}

/** Injecte axe-core dans la page (aucun accès réseau) et traduit ses résultats en constats RGAA. */
export async function lancerAxe(page: Page, ref: Referentiel): Promise<Constat[]> {
  await page.addScriptTag({ content: await source() });
  const regles = Object.keys(ref.correspondanceAxe);
  const resultats = (await page.evaluate(async (runOnly) => {
    // @ts-expect-error axe est injecté dans la page
    return window.axe.run(document, { runOnly: { type: 'rule', values: runOnly }, resultTypes: ['violations', 'incomplete', 'passes'] });
  }, regles)) as AxeResults;

  const constats: Constat[] = [];
  const ajouter = (liste: Result[], statut: Constat['statut']) => {
    for (const r of liste) {
      for (const critere of ref.correspondanceAxe[r.id] ?? []) {
        constats.push({
          critere,
          statut: statut === 'NC' && ref.axeSeulementAVerifier.includes(r.id) ? 'AV' : statut,
          source: 'axe',
          regle: r.id,
          message: r.help,
          elements: r.nodes.map((n) => ({
            selecteur: n.target.map(String).join(' '),
            html: n.html.replace(/\s*data-a11yc="\d+"/, ''),
          })),
        });
      }
    }
  };
  ajouter(resultats.violations, 'NC');
  ajouter(resultats.incomplete, 'AV');
  ajouter(resultats.passes, 'C');
  return constats;
}

import type { Browser } from 'playwright';
import { capturerElement, chargerPage } from './navigateur.js';
import { lancerAxe } from './engines/axe.js';
import { lancerControlesMaison } from './checks/maison.js';
import { agreger } from './coeur/agregation.js';
import type { Referentiel, ResultatPage } from './types.js';

export interface OptionsAudit {
  captures: boolean;
  /** Nombre maximal de captures par page, pour garder un rapport léger. */
  maxCaptures: number;
}

export async function auditerPage(
  navigateur: Browser,
  url: string,
  ref: Referentiel,
  options: OptionsAudit,
): Promise<ResultatPage> {
  const date = new Date().toISOString();
  const page = await chargerPage(navigateur, url);
  try {
    const maison = await lancerControlesMaison(page);
    const axe = await lancerAxe(page, ref);
    const constats = [...maison.constats, ...axe];

    if (options.captures) {
      let restant = options.maxCaptures;
      const aCapturer = [
        ...maison.zones.flatMap((z) => (z.element ? [z.element] : [])),
        ...constats.filter((c) => c.statut === 'NC').flatMap((c) => c.elements),
      ];
      for (const el of aCapturer) {
        if (el.selecteur === 'html' || el.selecteur === 'body') continue;
        if (restant-- <= 0) break;
        el.capture = await capturerElement(page, el.selecteur);
      }
    }

    return {
      url,
      titre: await page.title(),
      date,
      referentiel: ref.version,
      criteres: agreger(ref, constats, maison.zones),
      zones: maison.zones,
    };
  } finally {
    await page.context().close();
  }
}

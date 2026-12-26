import type { Browser, Frame } from 'playwright';
import { capturerElement, chargerPage } from './navigateur.js';
import { lancerAxe } from './engines/axe.js';
import { lancerControlesMaison } from './checks/maison.js';
import { agreger } from './coeur/agregation.js';
import { assembler, type AnalyseCadre } from './coeur/cadres.js';
import type { Referentiel, ResultatPage } from './types.js';

export interface OptionsAudit {
  captures: boolean;
  /** Nombre maximal de captures par page, pour garder un rapport léger. */
  maxCaptures: number;
}

async function analyserDocument(doc: Frame, cadre: number, regles: string[]): Promise<AnalyseCadre> {
  const maison = await lancerControlesMaison(doc);
  const axe = maison.infos.masque ? { violations: [], incomplete: [], passes: [] } : await lancerAxe(doc, regles);
  return { cadre, maison, axe };
}

/** Une iframe qui ne finit jamais de charger ne doit pas bloquer l'audit. */
function delai<T>(promesse: Promise<T>, ms: number): Promise<T> {
  let minuterie: ReturnType<typeof setTimeout>;
  const limite = new Promise<never>((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new Error('document trop long à analyser')), ms);
  });
  return Promise.race([promesse, limite]).finally(() => clearTimeout(minuterie));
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
    const documents = page.frames();
    const regles = Object.keys(ref.correspondanceAxe);
    const analyses: AnalyseCadre[] = [];
    for (const [cadre, doc] of documents.entries()) {
      try {
        analyses.push(await delai(analyserDocument(doc, cadre, regles), cadre ? 15_000 : 120_000));
      } catch (e) {
        if (cadre === 0) throw e; // une iframe illisible est comptée comme inaccessible, pas une page
      }
    }
    const { constats, zones, cadres } = assembler(analyses, ref);

    if (options.captures) {
      let restant = options.maxCaptures;
      const aCapturer = [
        ...zones.flatMap((z) => (z.element ? [z.element] : [])),
        ...constats.filter((c) => c.statut === 'NC').flatMap((c) => c.elements),
      ];
      for (const el of aCapturer) {
        if (el.selecteur === 'html' || el.selecteur === 'body') continue;
        if (restant-- <= 0) break;
        el.capture = await capturerElement(documents[el.cadre ?? 0], el.selecteur);
      }
    }

    return {
      url,
      titre: await page.title(),
      date,
      referentiel: ref.version,
      criteres: agreger(ref, constats, zones),
      zones,
      cadres,
    };
  } finally {
    await page.context().close();
  }
}

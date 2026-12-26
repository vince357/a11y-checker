import { chromium, type Browser, type Frame, type Page } from 'playwright';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Ouvre Chromium en mode headless. A11Y_CHROME_PATH permet d'utiliser un Chrome déjà installé. */
export async function ouvrirNavigateur(): Promise<Browser> {
  const executablePath = process.env.A11Y_CHROME_PATH || undefined;
  return chromium.launch({ headless: true, executablePath });
}

/** Accepte une URL http(s), file:// ou un chemin vers un fichier HTML local. */
export function normaliserCible(cible: string): string {
  if (/^(https?|file):\/\//i.test(cible)) return cible;
  const chemin = path.resolve(cible);
  if (!existsSync(chemin)) throw new Error(`Fichier introuvable : ${chemin}`);
  return pathToFileURL(chemin).href;
}

/** Charge la page et attend la fin du rendu JavaScript (sites React, Vue, etc.). */
export async function chargerPage(navigateur: Browser, url: string): Promise<Page> {
  // bypassCSP : les pages à politique de sécurité stricte refuseraient l'injection d'axe-core et des contrôles.
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR', bypassCSP: true });
  const page = await contexte.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
  return page;
}

/** Capture un élément marqué par son sélecteur ; renvoie undefined s'il est invisible. */
export async function capturerElement(cadre: Frame, selecteur: string): Promise<string | undefined> {
  try {
    const loc = cadre.locator(selecteur).first();
    if (!(await loc.isVisible())) return undefined;
    const png = await loc.screenshot({ timeout: 3_000, animations: 'disabled' });
    return png.toString('base64');
  } catch {
    return undefined;
  }
}

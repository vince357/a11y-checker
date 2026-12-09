// Teste l'extension dans un vrai Chromium : analyse de la page d'exemple et bouton « Montrer ».
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext, type Page } from 'playwright';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(racine, 'extension-dist', 'chrome');
let serveur: Server;
let contexte: BrowserContext;
let page: Page;
let panneau: Page;

before(async () => {
  assert.ok(existsSync(dist), 'lancer « npm run extension » avant ce test');
  serveur = createServer(async (_req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(await readFile(path.join(racine, 'test/fixtures/page-exemple.html')));
  }).listen(0);
  const port = (serveur.address() as { port: number }).port;
  contexte = await chromium.launchPersistentContext('', {
    // Le Chromium de Playwright (canal « chromium ») accepte les extensions en mode headless.
    ...(process.env.A11Y_CHROME_PATH ? { executablePath: process.env.A11Y_CHROME_PATH } : { channel: 'chromium' }),
    headless: true,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  let [worker] = contexte.serviceWorkers();
  worker ??= await contexte.waitForEvent('serviceworker');
  const idExtension = new URL(worker.url()).host;
  page = await contexte.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  const ongletId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'http://127.0.0.1/*' }))[0]?.id);
  panneau = await contexte.newPage();
  await panneau.goto(`chrome-extension://${idExtension}/panneau.html?onglet=${ongletId}`);
});
after(async () => {
  await contexte?.close();
  serveur?.close();
});

test('analyse l’onglet et affiche les non-conformités', async () => {
  await panneau.getByRole('button', { name: 'Analyser cet onglet' }).click();
  await panneau.getByText(/Analyse terminée/).waitFor({ timeout: 30_000 });
  const etat = await panneau.locator('#etat').textContent();
  assert.match(etat ?? '', /7 critère\(s\) non conforme\(s\), 6 zone\(s\)/);
});

test('« Montrer » encadre l’élément dans la page', async () => {
  await panneau.locator('li[data-statut="NC"] summary', { hasText: '2.1' }).click();
  await panneau.getByRole('button', { name: /Montrer l’élément 1 dans la page : 2\.1/ }).first().click();
  await page.locator('[data-a11yc-calque]').first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('[data-a11yc-calque]').count(), 1);
  const focus = await page.evaluate(() => document.activeElement?.tagName);
  assert.equal(focus, 'IFRAME', 'le cadre reçoit le focus');
});

test('le lien vers le RGAA s’ouvre dans un nouvel onglet sans quitter la page auditée', async () => {
  const urlAvant = page.url();
  const nouvelOnglet = contexte.waitForEvent('page');
  await panneau.getByRole('link', { name: /Critère 2\.1 sur le site du RGAA/ }).click();
  const onglet = await nouvelOnglet; // (son contenu peut être une page d'erreur hors ligne)
  assert.notEqual(onglet, page);
  assert.equal(page.url(), urlAvant);
  await onglet.close();
});

test('la qualification d’une zone est mémorisée et exportée en CSV', async () => {
  const zone = panneau.locator('#zones > li').nth(1); // première image
  await zone.getByRole('radio', { name: 'Porteuse d’information' }).check();
  await zone.getByRole('radio', { name: 'Non conforme' }).check();
  await zone.getByRole('textbox', { name: /Note sur la zone 2/ }).fill('Graphique : alternative à fournir');
  await panneau.getByText(/1 zone\(s\) qualifiée\(s\) sur 6/).waitFor();
  await panneau.waitForTimeout(600); // enregistrement différé de la note

  // Nouvelle analyse : la qualification revient.
  await panneau.getByRole('button', { name: 'Analyser cet onglet' }).click();
  await panneau.getByText(/Analyse terminée/).waitFor();
  const zone2 = panneau.locator('#zones > li').nth(1);
  assert.equal(await zone2.getByRole('radio', { name: 'Non conforme' }).isChecked(), true);
  assert.equal(await zone2.getByRole('textbox').inputValue(), 'Graphique : alternative à fournir');

  const telechargement = panneau.waitForEvent('download');
  await panneau.getByRole('button', { name: 'Exporter les zones (CSV)' }).click();
  const fichier = await telechargement;
  assert.match(fichier.suggestedFilename(), /^rgaa-127-0-0-1-zones-\d{4}-\d{2}-\d{2}\.csv$/);
  const contenu = await readFile(await fichier.path(), 'utf8');
  assert.match(contenu, /Porteuse d’information;Non conforme;Graphique : alternative à fournir/);
});

test('la décision sur un critère change la synthèse', async () => {
  await panneau.locator('#voir-c').check();
  const critere = panneau.locator('#criteres > li', { hasText: '8.6' });
  await critere.locator('summary').click();
  await critere.getByRole('radio', { name: 'Conforme', exact: true }).check();
  assert.equal(await critere.getAttribute('data-statut'), 'C');
  assert.match((await critere.locator('summary').textContent()) ?? '', /auto : À vérifier/);
  await panneau.screenshot({ path: path.join(racine, 'rapports', 'extension-qualification.png'), fullPage: true }).catch(() => undefined);
});

test('« Encadrer toutes les zones » numérote les zones', async () => {
  await panneau.getByRole('button', { name: 'Encadrer toutes les zones' }).click();
  await panneau.getByText(/élément\(s\) encadré\(s\)/).waitFor();
  assert.ok((await page.locator('[data-a11yc-calque]').count()) >= 4);
  await page.screenshot({ path: path.join(racine, 'rapports', 'extension-page.png'), fullPage: true }).catch(() => undefined);
  await panneau.screenshot({ path: path.join(racine, 'rapports', 'extension-panneau.png'), fullPage: true }).catch(() => undefined);
});

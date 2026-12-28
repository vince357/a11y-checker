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
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
/** Pages propres à certains tests ; toute autre adresse renvoie la page d'exemple. */
const PAGES: Record<string, string> = {
  '/cadres': `<!DOCTYPE html><html lang="fr"><title>Cadres</title><main><h1>Cadres</h1><p style="height:1500px">x</p>
    <iframe title="Formulaire" src="/interieur" width="300" height="200"></iframe><iframe title="Local" srcdoc="<p>texte</p>"></iframe>
    <div id="hote"></div><script>hote.attachShadow({ mode: 'open' }).innerHTML = '<img id="ombre" src="${PIXEL}" width="40" height="40">';</script></main></html>`,
  '/interieur': '<!DOCTYPE html><html lang="fr"><title>Intérieur</title><p style="height:600px">y</p><input id="nu" type="text"></html>',
};
let serveur: Server;
let contexte: BrowserContext;
let page: Page;
let panneau: Page;

before(async () => {
  assert.ok(existsSync(dist), 'lancer « npm run extension » avant ce test');
  serveur = createServer(async (req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (PAGES[req.url!]) return void res.end(PAGES[req.url!]);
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
  await panneau.getByRole('button', { name: 'Critère 2.1 : afficher le détail' }).click();
  assert.equal(await panneau.locator('tr[data-critere="2.1"]').getAttribute('data-statut'), 'NC');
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
  await panneau.getByRole('tab', { name: /Zones à examiner/ }).click();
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
  await panneau.getByRole('button', { name: 'CSV zones' }).click();
  const fichier = await telechargement;
  assert.match(fichier.suggestedFilename(), /^rgaa-127-0-0-1-zones-\d{4}-\d{2}-\d{2}\.csv$/);
  const contenu = await readFile(await fichier.path(), 'utf8');
  assert.match(contenu, /Porteuse d’information;Non conforme;Graphique : alternative à fournir/);
});

test('la décision sur un critère change la synthèse', async () => {
  await panneau.getByRole('tab', { name: 'Critères' }).click();
  const ligne = panneau.locator('tr[data-critere="8.6"]');
  await panneau.getByRole('button', { name: 'Critère 8.6 : afficher le détail' }).click();
  await panneau.getByRole('group', { name: 'Votre décision pour le critère 8.6' }).getByRole('radio', { name: 'Conforme', exact: true }).check();
  assert.equal(await ligne.getAttribute('data-statut'), 'C');
  assert.match((await ligne.locator('[data-statut-de]').textContent()) ?? '', /auto : À vérifier/);
  await panneau.screenshot({ path: path.join(racine, 'rapports', 'extension-qualification.png'), fullPage: true }).catch(() => undefined);
});

test('un verdict de zone change le statut du critère, après choix du critère visé', async () => {
  const ligne = (id: string) => panneau.locator(`tr[data-critere="${id}"]`);
  // La première image a été jugée « porteuse d'information, non conforme » plus haut : alternative vide, donc 1.1.
  await panneau.getByRole('tab', { name: /Zones à examiner/ }).click();
  const image = panneau.locator('#zones > li').nth(1);
  const choix = image.getByRole('group', { name: 'Critère(s) non conforme(s)' });
  assert.equal(await choix.getByRole('checkbox', { name: '1.1' }).isChecked(), true);
  assert.equal(await ligne('1.2').getAttribute('data-statut'), 'AV');
  await choix.getByRole('checkbox', { name: '1.2' }).check();
  assert.equal(await ligne('1.2').getAttribute('data-statut'), 'NC');
  await choix.getByRole('checkbox', { name: '1.2' }).uncheck();
  assert.equal(await ligne('1.2').getAttribute('data-statut'), 'AV');
  // 1.3 : toutes ses zones jugées conformes, l'outil propose de conclure.
  const zones13 = panneau.locator('#zones > li').filter({ hasText: /critère\(s\) .*1\.3/ });
  for (const z of await zones13.all()) await z.getByRole('radio', { name: 'Conforme', exact: true }).check();
  assert.equal(await ligne('1.3').getAttribute('data-statut'), 'AV', 'proposé, pas imposé');
  await panneau.getByRole('tab', { name: 'Critères' }).click();
  await panneau.getByRole('button', { name: 'Critère 1.3 : afficher le détail' }).click();
  await panneau.getByRole('button', { name: 'Confirmer « Conforme »' }).click();
  assert.equal(await ligne('1.3').getAttribute('data-statut'), 'C');
});

test('le fond des thématiques et des critères suit leur statut', async () => {
  const fond = (sel: string) => panneau.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const [ROUGE, VERT] = ['rgb(253, 236, 234)', 'rgb(231, 245, 234)'];
  const theme = panneau.locator('#theme-2 .ligne-theme th');
  assert.equal(await theme.getAttribute('data-statut'), 'NC');
  assert.equal(await fond('#theme-2 .ligne-theme th'), ROUGE);
  assert.equal(await fond('#navigation-liste > li:nth-child(2)'), ROUGE);
  assert.equal(await fond('tr[data-critere="2.1"]'), ROUGE);
  // L'auditeur juge tous les critères de la thématique conformes : elle passe au vert.
  const decider = async (id: string, choix: string) => {
    await panneau.getByRole('button', { name: `Critère ${id} : afficher le détail` }).click();
    await panneau.getByRole('group', { name: `Votre décision pour le critère ${id}` }).getByRole('radio', { name: choix, exact: true }).check();
  };
  for (const id of ['2.1', '2.2']) await decider(id, 'Conforme');
  assert.match((await theme.textContent()) ?? '', /Conforme$/);
  for (const sel of ['#theme-2 .ligne-theme th', '#navigation-liste > li:nth-child(2)', 'tr[data-critere="2.1"]', '#detail .resume-detail']) {
    assert.equal(await fond(sel), VERT, sel);
  }
  for (const id of ['2.1', '2.2']) await decider(id, 'Non tranché');
  assert.equal(await fond('#theme-2 .ligne-theme th'), ROUGE);
});

test('les 106 critères sont affichés par thématique, filtrables, et copiables pour la grille', async () => {
  assert.equal(await panneau.locator('#criteres tr[data-critere]').count(), 106);
  assert.equal(await panneau.locator('#navigation-liste > li').count(), 13);
  assert.match((await panneau.locator('#taux').textContent()) ?? '', /Taux de conformité : [\d,]+ %/);
  // Masquer les non testés
  await panneau.getByRole('checkbox', { name: 'Non testé' }).uncheck();
  assert.equal(await panneau.locator('#criteres tr[data-statut="NT"]:visible').count(), 0);
  await panneau.getByRole('checkbox', { name: 'Non testé' }).check();
  assert.ok((await panneau.locator('#criteres tr[data-statut="NT"]:visible').count()) > 50);
  // Copie pour la grille : une ligne par critère, Statut / Dérogation / Modifications
  await contexte.grantPermissions(['clipboard-read', 'clipboard-write']);
  await panneau.getByRole('button', { name: 'Copier pour la grille d’audit' }).click();
  await panneau.getByText(/Résultats des 106 critères copiés|Copie refusée/).waitFor();
  const texte = await panneau.evaluate(async () =>
    (document.getElementById('presse-papiers') as HTMLTextAreaElement).value || navigator.clipboard.readText(),
  );
  const lignes = texte.split('\r\n');
  assert.equal(lignes.length, 106);
  assert.match(lignes[0], /^NC\t\tPersonnes [^\t]+\t\t.+/, '1.1 non conforme, avec l’anomalie');
  assert.ok(lignes.every((l) => /^(C|NC|NA|NT)\t\t[^\t]*\t[^\t]*\t[^\t]*$/.test(l)));
  await panneau.getByText(/sélectionnez la cellule E4 et collez|collez en cellule E4/).waitFor();


  // Un seul critère, depuis son détail ; la grille choisie change la cellule et la colonne Dérogation.
  await panneau.getByRole('combobox', { name: 'Grille' }).selectOption('dinum');
  await panneau.getByRole('button', { name: 'Critère 2.1 : afficher le détail' }).click();
  await panneau.getByRole('button', { name: 'Copier ce critère pour la grille' }).click();
  await panneau.getByText(/sélectionnez la cellule D13 et collez|collez en cellule D13/).waitFor();
  const seul = await panneau.evaluate(async () =>
    (document.getElementById('presse-papiers') as HTMLTextAreaElement).value || navigator.clipboard.readText(),
  );
  assert.match(seul, /^(C|NC|NA|NT)\tN\t/);
  assert.ok(!seul.includes('\r\n'));
  await panneau.getByRole('combobox', { name: 'Grille' }).selectOption('accessiblement');
});

test('« Encadrer toutes les zones » numérote les zones', async () => {
  await panneau.getByRole('tab', { name: /Zones à examiner/ }).click();
  await panneau.getByRole('button', { name: 'Encadrer toutes les zones' }).click();
  await panneau.getByText(/élément\(s\) encadré\(s\)/).waitFor();
  assert.ok((await page.locator('[data-a11yc-calque]').count()) >= 4);
  await page.screenshot({ path: path.join(racine, 'rapports', 'extension-page.png'), fullPage: true }).catch(() => undefined);
  await panneau.getByRole('tab', { name: 'Critères' }).click();
});

test('le critère affiche les personnes impactées et le type de vérification', async () => {
  await panneau.getByRole('button', { name: 'Critère 2.1 : afficher le détail' }).click();
  const critere = panneau.locator('#detail');
  await critere.getByText('Personnes impactées :').waitFor();
  assert.match((await critere.locator('.impact').textContent()) ?? '', /lecteur d'écran/);
  assert.match((await critere.locator('.verif-detail').textContent()) ?? '', /Automatique/);
  // Vue « outils de développement ancrés en bas » : large et peu haute.
  await panneau.setViewportSize({ width: 1440, height: 420 });
  await panneau.screenshot({ path: path.join(racine, 'rapports', 'extension-panneau.png') }).catch(() => undefined);
  // Vue « panneau latéral » : étroite.
  await panneau.setViewportSize({ width: 420, height: 900 });
  await panneau.screenshot({ path: path.join(racine, 'rapports', 'extension-etroit.png') }).catch(() => undefined);
  await panneau.setViewportSize({ width: 1280, height: 720 });
});

test('outils de l’auditeur : styles, ordre de tabulation, zoom', async () => {
  const fond = () => page.evaluate(() => getComputedStyle(document.querySelector('.bandeau')!).backgroundImage);
  assert.notEqual(await fond(), 'none');
  await panneau.getByRole('button', { name: 'Désactiver les CSS' }).click();
  await panneau.getByText(/Styles de la page désactivés/).waitFor();
  assert.equal(await fond(), 'none');
  await panneau.getByRole('button', { name: 'Désactiver les CSS' }).click();
  await panneau.getByText(/Styles de la page rétablis/).waitFor();
  assert.notEqual(await fond(), 'none');

  await panneau.getByRole('button', { name: 'Ordre de tabulation' }).click();
  await panneau.getByText(/éléments numérotés dans l’ordre de tabulation/).waitFor();
  assert.ok((await page.locator('div[data-a11yc-tab]').count()) >= 4, 'lien, cadre, champ, bouton');
  assert.equal(await panneau.getByRole('button', { name: 'Ordre de tabulation' }).getAttribute('aria-pressed'), 'true');
  await page.screenshot({ path: path.join(racine, 'rapports', 'extension-tabulation.png') }).catch(() => undefined);
  await panneau.getByRole('button', { name: 'Ordre de tabulation' }).click();
  await panneau.getByText(/Ordre de tabulation masqué/).waitFor();
  assert.equal(await page.locator('[data-a11yc-tab]').count(), 0);

  await panneau.getByRole('button', { name: 'Zoom 200 %' }).click();
  await panneau.getByText(/Page zoomée à 200 %|Outil indisponible/).waitFor();
  const message = (await panneau.locator('#etat').textContent()) ?? '';
  assert.match(message, /zoomée à 200 %/, message);
  await panneau.getByRole('button', { name: 'Zoom 200 %' }).click();
  await panneau.getByText(/Zoom rétabli/).waitFor();
});

test('iframes et shadow DOM : analysés, et « Montrer » y encadre l’élément', async () => {
  const idExtension = new URL(panneau.url()).host;
  const origine = new URL(page.url()).origin;
  const cible = await contexte.newPage();
  await cible.goto(`${origine}/cadres`);
  const id = await panneau.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)?.id, `${origine}/cadres`);
  const vue = await contexte.newPage();
  await vue.goto(`chrome-extension://${idExtension}/panneau.html?onglet=${id}`);
  await vue.getByRole('button', { name: 'Analyser cet onglet' }).click();
  await vue.getByText(/Analyse terminée/).waitFor({ timeout: 30_000 });
  assert.equal(await vue.locator('#cadres').textContent(), '2 iframe(s) analysée(s).');
  const montrer = async (critere: string) => {
    assert.equal(await vue.locator(`tr[data-critere="${critere}"]`).getAttribute('data-statut'), 'NC', critere);
    await vue.getByRole('button', { name: `Critère ${critere} : afficher le détail` }).click();
    await vue.locator('#detail .constat-NC').getByRole('button', { name: /^Montrer/ }).first().click();
  };
  await montrer('11.1');
  const interieur = cible.frames().find((f) => f.url().endsWith('/interieur'))!;
  await interieur.locator('[data-a11yc-calque]').first().waitFor({ state: 'attached' });
  assert.equal(await interieur.evaluate(() => document.activeElement?.id), 'nu');
  await montrer('1.1');
  await cible.mainFrame().locator('body > [data-a11yc-calque]').first().waitFor({ state: 'attached' });
  assert.equal(await interieur.locator('[data-a11yc-calque]').count(), 0, 'le cadre précédent est effacé dans l’iframe');
  await vue.close();
  await cible.close();
});

test('l’icône de l’extension guide vers l’onglet RGAA des outils de développement', async () => {
  const idExtension = new URL(panneau.url()).host;
  const ongletId = Number(new URL(panneau.url()).searchParams.get('onglet'));
  const aide = await contexte.newPage();
  await aide.goto(`chrome-extension://${idExtension}/aide.html`);
  await aide.getByText('Les outils de développement ne sont pas ouverts.').waitFor();
  assert.match((await aide.locator('#message').textContent()) ?? '', /onglet « RGAA »/);
  await aide.close();
  // La page devtools.html se connecte à l'arrière-plan : on simule son ouverture.
  const ouverts = await panneau.evaluate(async (tabId) => {
    chrome.runtime.connect({ name: `devtools:${tabId}` });
    await new Promise((r) => setTimeout(r, 200));
    return chrome.runtime.sendMessage({ type: 'devtoolsOuverts', tabId });
  }, ongletId);
  assert.deepEqual(ouverts, { ok: true, valeur: true });
});

// Teste l'extension dans un vrai Firefox, piloté par geckodriver (protocole WebDriver, sans dépendance).
// Ignoré si Firefox ou geckodriver manquent. Chemins : A11Y_FIREFOX_PATH et A11Y_GECKODRIVER_PATH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dossierCI = process.env.GECKOWEBDRIVER; // défini sur les machines de GitHub Actions
const gecko = process.env.A11Y_GECKODRIVER_PATH ?? (dossierCI ? path.join(dossierCI, 'geckodriver') : 'geckodriver');
const firefox = process.env.A11Y_FIREFOX_PATH;
const disponible = spawnSync(gecko, ['--version']).status === 0 && (firefox ? existsSync(firefox) : spawnSync('firefox', ['--version']).status === 0);

test('Firefox : analyse, « Montrer », CSS et ordre de tabulation', { skip: !disponible && 'Firefox ou geckodriver absent', timeout: 120_000 }, async () => {
  const dist = path.join(racine, 'extension-dist', 'firefox');
  const id = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8')).browser_specific_settings.gecko.id as string;
  const uuid = '11111111-2222-4333-8444-555555555555';
  const exemple = await readFile(path.join(racine, 'test/fixtures/page-exemple.html'));
  const serveur: Server = createServer((_req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(exemple);
  }).listen(0);
  const port = 4700 + (process.pid % 1000);
  const pilote = spawn(gecko, ['--port', String(port), '--websocket-port', '0', '--allow-system-access'], { stdio: 'ignore' });
  const appel = async (methode: string, chemin: string, corps?: unknown): Promise<any> => {
    const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { method: methode, headers: { 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
    const { value } = (await r.json()) as { value: any };
    if (value?.error) throw new Error(`${value.error} : ${value.message}`);
    return value;
  };
  let session = '';
  try {
    for (let essai = 0; ; essai++) {
      try {
        if ((await appel('GET', '/status')).ready) break;
      } catch (e) {
        if (essai > 50) throw e;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    const options = { args: ['-headless'], prefs: { 'extensions.webextensions.uuids': JSON.stringify({ [id]: uuid }) }, ...(firefox ? { binary: firefox } : {}) };
    session = `/session/${(await appel('POST', '/session', { capabilities: { alwaysMatch: { 'moz:firefoxOptions': options } } })).sessionId}`;
    await appel('POST', `${session}/moz/addon/install`, { path: dist, temporary: true });
    const js = (script: string, ...args: unknown[]) => appel('POST', `${session}/execute/async`, { script: `const fin = arguments[arguments.length - 1]; (async (...args) => { ${script} })(...arguments).then(fin, (e) => fin('ERREUR ' + e.message));`, args });
    /** Clique dans le panneau, puis attend un message d'état. */
    const cliquer = (selecteur: string, attendu: string) =>
      js(
        `document.querySelector(args[0]).click();
         const etat = document.getElementById('etat');
         for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); if (new RegExp(args[1]).test(etat.textContent)) break; }
         return etat.textContent;`,
        selecteur,
        attendu,
      );

    const page = await appel('GET', `${session}/window`);
    await appel('POST', `${session}/url`, { url: `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/` });
    const { handle } = await appel('POST', `${session}/window/new`, { type: 'tab' });
    await appel('POST', `${session}/window`, { handle });
    await appel('POST', `${session}/url`, { url: `moz-extension://${uuid}/panneau.html` });
    const onglet = await js(`return (await browser.tabs.query({})).find((t) => (t.url || '').startsWith('http:')).id;`);
    await appel('POST', `${session}/url`, { url: `moz-extension://${uuid}/panneau.html?onglet=${onglet}` });
    await js(`for (let i = 0; i < 50 && !document.getElementById('filtres').children.length; i++) await new Promise((r) => setTimeout(r, 100));`);

    assert.match(await cliquer('#analyser', 'terminée|Échec'), /7 critère\(s\) non conforme\(s\)/);
    assert.match(
      await js(`document.querySelector('tr[data-critere="1.1"] .ouvrir').click(); return document.querySelector('#detail .constat').textContent;`),
      /Image/,
      'intitulés en français',
    );
    const retour = await js(
      `document.querySelector('tr[data-critere="2.1"] .ouvrir').click();
       [...document.querySelectorAll('#detail button')].find((b) => b.textContent === 'Montrer').click();
       await new Promise((r) => setTimeout(r, 800));
       return document.querySelector('#detail .introuvable').textContent;`,
    );
    assert.equal(retour, '', '« Montrer » trouve l’élément');
    assert.match(await cliquer('#outil-tabulation', 'tabulation|indisponible'), /^\d+ éléments numérotés/);
    assert.match(await cliquer('#outil-styles', 'Styles|indisponible'), /désactivés/);

    await appel('POST', `${session}/window`, { handle: page });
    const dansLaPage = await js(
      `return { calque: document.querySelectorAll('[data-a11yc-tab]').length, fond: getComputedStyle(document.querySelector('.bandeau')).backgroundImage };`,
    );
    assert.ok(dansLaPage.calque >= 4, 'pastilles de tabulation dessinées');
    assert.equal(dansLaPage.fond, 'none', 'styles vraiment désactivés');
  } finally {
    if (session) await appel('DELETE', session).catch(() => undefined);
    pilote.kill();
    serveur.close();
  }
});

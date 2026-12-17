// Construit l'extension pour Chrome et Firefox à partir du même code :
//   extension-dist/chrome   → chrome://extensions, « Charger l'extension non empaquetée »
//   extension-dist/firefox  → about:debugging, « Charger un module complémentaire temporaire » (manifest.json)
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireFichiers, lireIndex } from '../src/referentiel.js';
import { cheminAxe, scriptLocaleFr } from '../src/engines/axe.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ext = path.join(racine, 'extension');
const paquet = JSON.parse(await readFile(path.join(racine, 'package.json'), 'utf8'));
// La version de l'extension est celle de package.json (une seule source de vérité).
const base = { ...JSON.parse(await readFile(path.join(ext, 'manifest.json'), 'utf8')), version: paquet.version };

const NAVIGATEURS = {
  chrome: {
    ...base,
    minimum_chrome_version: '116',
    permissions: [...base.permissions, 'sidePanel'],
    background: { service_worker: 'fond.js' },
    side_panel: { default_path: 'panneau.html' },
  },
  firefox: {
    ...base,
    background: { scripts: ['fond.js'] },
    sidebar_action: {
      default_title: 'Pré-audit RGAA',
      default_panel: 'panneau.html',
      default_icon: 'icones/icone-32.png',
      open_at_install: false,
    },
    browser_specific_settings: { gecko: { id: 'a11y-checker@vince357.github.io', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } } },
  },
};

const index = await lireIndex();
const versions: Record<string, unknown> = {};
for (const v of index.versions) versions[v] = await lireFichiers(v);
const referentiels = JSON.stringify({ defaut: index.defaut, versions });
const axeFr = await scriptLocaleFr();

for (const [nom, manifeste] of Object.entries(NAVIGATEURS)) {
  const sortie = path.join(racine, 'extension-dist', nom);
  await rm(sortie, { recursive: true, force: true });
  await mkdir(path.join(sortie, 'page'), { recursive: true });
  await build({
    entryPoints: {
      panneau: path.join(ext, 'src/panneau.ts'),
      fond: path.join(ext, 'src/fond.ts'),
      devtools: path.join(ext, 'src/devtools.ts'),
      aide: path.join(ext, 'src/aide.ts'),
    },
    outdir: sortie,
    bundle: true,
    format: 'iife',
    target: ['chrome116', 'firefox140'],
    // Pas de keepNames : les fonctions passées à scripting.executeScript doivent rester autonomes.
    keepNames: false,
    logLevel: 'warning',
  });
  await writeFile(path.join(sortie, 'manifest.json'), JSON.stringify(manifeste, null, 2));
  for (const f of ['panneau.html', 'panneau.css', 'devtools.html', 'aide.html', 'aide.css']) await cp(path.join(ext, f), path.join(sortie, f));
  await cp(path.join(ext, 'icones'), path.join(sortie, 'icones'), { recursive: true });
  await cp(cheminAxe(), path.join(sortie, 'page/axe.min.js'));
  await writeFile(path.join(sortie, 'page/axe-fr.js'), axeFr);
  for (const f of ['controles-maison.js', 'surligneur.js']) await cp(path.join(racine, 'scripts-page', f), path.join(sortie, 'page', f));
  await writeFile(path.join(sortie, 'referentiels.json'), referentiels);
  // Licences : la nôtre et celles d'axe-core (MPL-2.0), livrées avec l'extension.
  await mkdir(path.join(sortie, 'licences'), { recursive: true });
  await cp(path.join(racine, 'LICENSE'), path.join(sortie, 'licences', 'a11y-checker-0BSD.txt'));
  await cp(path.join(racine, 'COMPOSANTS-TIERS.md'), path.join(sortie, 'licences', 'COMPOSANTS-TIERS.md'));
  const dossierAxe = path.dirname(cheminAxe());
  await cp(path.join(dossierAxe, 'LICENSE'), path.join(sortie, 'licences', 'axe-core-MPL-2.0.txt'));
  await cp(path.join(dossierAxe, 'LICENSE-3RD-PARTY.txt'), path.join(sortie, 'licences', 'axe-core-composants-tiers.txt'));
  console.log(`Extension ${nom} : ${sortie}`);
}

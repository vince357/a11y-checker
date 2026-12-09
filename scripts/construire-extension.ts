// Construit l'extension Chrome dans extension-dist/ (à charger via chrome://extensions, « Charger l'extension non empaquetée »).
import { build } from 'esbuild';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireFichiers, lireIndex } from '../src/referentiel.js';
import { cheminAxe, scriptLocaleFr } from '../src/engines/axe.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const sortie = path.join(racine, 'extension-dist');
const ext = path.join(racine, 'extension');

await rm(sortie, { recursive: true, force: true });
await mkdir(path.join(sortie, 'page'), { recursive: true });

await build({
  entryPoints: { panneau: path.join(ext, 'src/panneau.ts'), fond: path.join(ext, 'src/fond.ts') },
  outdir: sortie,
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  // Pas de keepNames : les fonctions passées à chrome.scripting.executeScript doivent rester autonomes.
  keepNames: false,
  logLevel: 'warning',
});

for (const f of ['manifest.json', 'panneau.html', 'panneau.css']) await cp(path.join(ext, f), path.join(sortie, f));
await cp(cheminAxe(), path.join(sortie, 'page/axe.min.js'));
await writeFile(path.join(sortie, 'page/axe-fr.js'), await scriptLocaleFr());
for (const f of ['controles-maison.js', 'surligneur.js']) await cp(path.join(racine, 'scripts-page', f), path.join(sortie, 'page', f));

const index = await lireIndex();
const versions: Record<string, unknown> = {};
for (const v of index.versions) versions[v] = await lireFichiers(v);
await writeFile(path.join(sortie, 'referentiels.json'), JSON.stringify({ defaut: index.defaut, versions }));

console.log(`Extension construite dans ${sortie}`);

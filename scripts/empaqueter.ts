// Construit les deux extensions puis les empaquette dans paquets/ :
//   a11y-checker-chrome-<version>.zip   → à décompresser puis « Charger l'extension non empaquetée »
//   a11y-checker-firefox-<version>.xpi  → non signé ; signé par Mozilla lors d'une publication (voir docs/PUBLIER.md)
import { execFileSync } from 'node:child_process';
import { readFile, rename, rm, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error web-ext ne fournit pas de types
import webExt from 'web-ext';

const racine = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(await readFile(path.join(racine, 'package.json'), 'utf8')) as { version: string };
const paquets = path.join(racine, 'paquets');

execFileSync(process.execPath, ['--import', 'tsx', path.join(racine, 'scripts/construire-extension.ts')], { stdio: 'inherit' });
await rm(paquets, { recursive: true, force: true });
await mkdir(paquets, { recursive: true });

for (const [navigateur, extension] of [['chrome', 'zip'], ['firefox', 'xpi']] as const) {
  const nom = `a11y-checker-${navigateur}-${version}`;
  const { extensionPath } = await webExt.cmd.build(
    { sourceDir: path.join(racine, 'extension-dist', navigateur), artifactsDir: paquets, filename: `${nom}.zip`, overwriteDest: true },
    { shouldExitProgram: false },
  );
  await rename(extensionPath, path.join(paquets, `${nom}.${extension}`));
  console.log(`Paquet ${navigateur} : paquets/${nom}.${extension}`);
}

#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chargerReferentiel } from './referentiel.js';
import { normaliserCible, ouvrirNavigateur } from './navigateur.js';
import { auditerPage } from './audit.js';
import { rapportHtml } from './report/html.js';
import type { ResultatAudit, ResultatPage } from './types.js';

const VERSION = (JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

const AIDE = `Usage : npm run audit -- [options] <url|fichier.html> [...]

Options :
  --liste <fichier>     fichier texte, une URL ou un chemin par ligne (échantillon de pages)
  --rgaa <version>      version du référentiel (défaut : version officielle)
  --sortie <dossier>    dossier des rapports (défaut : ./rapports)
  --sans-captures       ne pas capturer les éléments signalés
  -h, --help            afficher cette aide
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      liste: { type: 'string' },
      rgaa: { type: 'string' },
      sortie: { type: 'string', default: 'rapports' },
      'sans-captures': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const cibles = [...positionals];
  if (values.liste) {
    const lignes = (await readFile(values.liste, 'utf8')).split('\n').map((l) => l.trim());
    cibles.push(...lignes.filter((l) => l && !l.startsWith('#')));
  }
  if (values.help || cibles.length === 0) {
    process.stdout.write(AIDE);
    process.exit(values.help ? 0 : 1);
  }

  const ref = await chargerReferentiel(values.rgaa);
  const navigateur = await ouvrirNavigateur();
  const pages: ResultatPage[] = [];
  try {
    for (const cible of cibles) {
      let url = cible;
      process.stderr.write(`Analyse de ${cible}… `);
      try {
        url = normaliserCible(cible);
        const r = await auditerPage(navigateur, url, ref, { captures: !values['sans-captures'], maxCaptures: 60 });
        pages.push(r);
        const nc = r.criteres.filter((c) => c.statut === 'NC').map((c) => c.id);
        process.stderr.write(`${nc.length} critère(s) non conforme(s)${nc.length ? ` (${nc.join(', ')})` : ''}, ${r.zones.length} zone(s) à examiner\n`);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        pages.push({ url, titre: '', date: new Date().toISOString(), referentiel: ref.version, criteres: [], zones: [], erreur: message });
        process.stderr.write(`échec : ${message}\n`);
      }
    }
  } finally {
    await navigateur.close();
  }

  const audit: ResultatAudit = { outil: `a11y-checker ${VERSION}`, referentiel: ref.version, date: new Date().toISOString(), pages };
  await mkdir(values.sortie!, { recursive: true });
  const base = path.join(values.sortie!, `pre-audit-${audit.date.replace(/[:.]/g, '-')}`);
  await writeFile(`${base}.json`, JSON.stringify(audit, null, 2));
  await writeFile(`${base}.html`, rapportHtml(audit));
  process.stderr.write(`\nRapport : ${base}.html\n`);
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? e.stack : e}\n`);
  process.exit(1);
});

// Importe les 106 critères et leurs tests depuis le JSON officiel publié par la DINUM
// (https://github.com/DISIC/RGAA, dossier v4.1/JSON/criteres.json, Licence Ouverte 2.0).
//
//   npx tsx scripts/importer-referentiel.ts <chemin/vers/criteres.json> [version]
//
// La couverture déjà attribuée à un critère (auto, partielle, manuelle) est conservée :
// seul le texte officiel (thème, intitulé, tests) est remplacé. Les critères nouveaux arrivent
// avec la couverture « aucune » : l'outil ne les teste pas, ils s'affichent « non testé ».
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DOSSIER_REFERENTIELS } from '../src/referentiel.js';
import type { Critere } from '../src/types.js';

interface CritereOfficiel {
  criterium: { number: number; title: string; tests: Record<string, string | string[]> };
}
interface FichierOfficiel {
  topics: { number: number; topic: string; criteria: CritereOfficiel[] }[];
}

/** Retire la syntaxe Markdown du référentiel : liens vers le glossaire et code entre accents graves. */
export function texteBrut(md: string): string {
  return md
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const [source, version = '4.1.2'] = process.argv.slice(2);
if (!source) {
  console.error('Usage : tsx scripts/importer-referentiel.ts <criteres.json> [version]');
  process.exit(1);
}

const officiel = JSON.parse(await readFile(source, 'utf8')) as FichierOfficiel;
const cible = path.join(DOSSIER_REFERENTIELS, `rgaa-${version}`, 'referentiel.json');
const actuel = JSON.parse(await readFile(cible, 'utf8')) as { criteres: Critere[] } & Record<string, unknown>;
const couverture = new Map(actuel.criteres.map((c) => [c.id, c.couverture]));

const criteres: Critere[] = officiel.topics.flatMap((t) =>
  t.criteria.map(({ criterium: c }) => {
    const id = `${t.number}.${c.number}`;
    const tests = Object.fromEntries(
      Object.entries(c.tests).map(([n, v]) => [
        `${id}.${n}`,
        Array.isArray(v) ? [texteBrut(v[0]), ...v.slice(1).map((x) => `• ${texteBrut(x)}`)].join('\n') : texteBrut(v),
      ]),
    );
    return { id, theme: t.topic, titre: texteBrut(c.title), couverture: couverture.get(id) ?? 'aucune', tests };
  }),
);

const sortie = {
  ...actuel,
  note:
    "Les 106 critères du RGAA et leurs tests, importés du JSON officiel (scripts/importer-referentiel.ts). 'couverture' : auto = un test automatique suffit à conclure ; partielle = l'automate peut prouver une non-conformité mais pas la conformité ; manuelle = repérage seulement ; aucune = non testé par l'outil.",
  source: {
    nom: 'RGAA 4.1, critères et tests (DINUM)',
    url: 'https://github.com/DISIC/RGAA/blob/master/v4.1/JSON/criteres.json',
    licence: 'Licence Ouverte 2.0 (Etalab)',
    import: new Date().toISOString().slice(0, 10),
  },
  criteres,
};
await writeFile(cible, JSON.stringify(sortie, null, 2) + '\n');
console.log(`${criteres.length} critères écrits dans ${cible}`);

// Contrôles maison ajoutés en v0.6 : un cas non conforme par critère, sur une page dédiée.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import { ouvrirNavigateur, normaliserCible } from '../src/navigateur.js';
import { chargerReferentiel } from '../src/referentiel.js';
import { auditerPage } from '../src/audit.js';
import type { ResultatPage } from '../src/types.js';

let navigateur: Browser;
let resultat: ResultatPage;

before(async () => {
  navigateur = await ouvrirNavigateur();
  const ref = await chargerReferentiel();
  const url = normaliserCible(fileURLToPath(new URL('./fixtures/page-v06.html', import.meta.url)));
  resultat = await auditerPage(navigateur, url, ref, { captures: false });
});
after(() => navigateur?.close());

const statut = (id: string) => resultat.criteres.find((c) => c.id === id)?.statut;
const regles = (id: string) => resultat.criteres.find((c) => c.id === id)?.constats.filter((k) => k.statut === 'NC').map((k) => k.regle) ?? [];

test('non-conformités binaires ajoutées en v0.6', () => {
  const attendus: [string, string][] = [
    ['1.9', 'figure-legende'],
    ['5.8', 'tableau-mise-en-forme-semantique'],
    ['6.1', 'lien-nom-visible'],
    ['8.2', 'id-dupliques'],
    ['8.8', 'lang-invalide'],
    ['8.10', 'dir-invalide'],
    ['9.2', 'main-multiple'],
    ['10.1', 'balises-presentation'],
    ['10.1', 'attributs-presentation'],
    ['11.6', 'regroupement-sans-legende'],
    ['11.8', 'optgroup-sans-label'],
    ['11.9', 'bouton-nom-visible'],
  ];
  for (const [id, regle] of attendus) {
    assert.equal(statut(id), 'NC', `critère ${id}`);
    assert.ok(regles(id).includes(regle), `${id} : règle ${regle} (trouvé : ${regles(id).join(', ')})`);
  }
});

test('zones et listes à examiner', () => {
  const types = resultat.zones.map((z) => z.type);
  for (const t of ['tableau', 'tableau-mise-en-forme', 'media']) assert.ok(types.includes(t as never), t);
  const tableau = resultat.zones.find((z) => z.type === 'tableau')!;
  assert.ok(tableau.criteres.includes('5.1'), 'tableau complexe → 5.1');
  assert.ok(tableau.criteres.includes('5.5'), 'tableau titré → 5.5');
  for (const id of ['4.1', '5.3', '9.4', '12.8', '13.3', '8.7', '12.7']) assert.equal(statut(id), 'AV', `critère ${id}`);
});

test('« nc-seulement » sans non-conformité reste non testé', () => {
  assert.equal(statut('13.8'), 'NT');
  assert.equal(statut('10.8'), 'NT');
});

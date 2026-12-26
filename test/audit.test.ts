import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import { ouvrirNavigateur, normaliserCible } from '../src/navigateur.js';
import { chargerReferentiel } from '../src/referentiel.js';
import { auditerPage } from '../src/audit.js';
import { rapportHtml } from '../src/report/html.js';
import type { ResultatPage } from '../src/types.js';

let navigateur: Browser;
let resultat: ResultatPage;

before(async () => {
  navigateur = await ouvrirNavigateur();
  const ref = await chargerReferentiel();
  const url = normaliserCible(fileURLToPath(new URL('./fixtures/page-exemple.html', import.meta.url)));
  resultat = await auditerPage(navigateur, url, ref, { captures: true, maxCaptures: 20 });
});
after(() => navigateur?.close());

const statut = (id: string) => resultat.criteres.find((c) => c.id === id)?.statut;

test('détecte les non-conformités binaires', () => {
  assert.equal(statut('8.3'), 'NC', 'langue absente');
  assert.equal(statut('1.1'), 'NC', 'image sans alt');
  assert.equal(statut('2.1'), 'NC', 'cadre sans titre');
  assert.equal(statut('6.2'), 'NC', 'lien vide');
  assert.equal(statut('11.1'), 'NC', 'champ sans étiquette');
  assert.equal(statut('11.9'), 'NC', 'bouton vide');
  assert.equal(statut('10.4'), 'AV', 'user-scalable=no n’empêche pas le zoom d’un navigateur de bureau');
});

test('valide ce qui est conforme', () => {
  assert.equal(statut('8.1'), 'C');
  assert.equal(statut('8.5'), 'C');
});

test('repère les zones à examiner à la main', () => {
  const types = resultat.zones.map((z) => z.type);
  assert.ok(types.includes('image'), 'images à qualifier');
  assert.ok(types.includes('svg'), 'SVG à qualifier');
  assert.ok(types.includes('image-fond'), 'image de fond sous du texte');
  assert.ok(types.includes('plan-titres'));
  assert.equal(statut('1.2'), 'AV');
  assert.ok(resultat.zones.some((z) => z.element?.capture), 'au moins une capture');
});

test('produit un rapport HTML', () => {
  const html = rapportHtml({ outil: 'test', referentiel: '4.1.2', date: new Date().toISOString(), pages: [resultat] });
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /Non conforme/);
});

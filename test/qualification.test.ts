import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleDePage, clesDesZones, csvCriteres, csvZones, pageVide, statutFinal } from '../src/coeur/qualification.js';
import type { ResultatCritere, ZoneManuelle } from '../src/types.js';

const zones: ZoneManuelle[] = [
  { type: 'image', criteres: ['1.2', '1.1'], consigne: '', element: { selecteur: '[data-a11yc="1"]', html: '<img alt="">' }, details: {} },
  { type: 'image', criteres: ['1.2', '1.1'], consigne: '', element: { selecteur: '[data-a11yc="2"]', html: '<img alt="">' }, details: {} },
  { type: 'titre-page', criteres: ['8.6'], consigne: '', details: { titre: 'Accueil' } },
];
const critere = (id: string, statut: ResultatCritere['statut']): ResultatCritere => ({
  id, theme: 'Images', titre: `Critère ${id}`, couverture: 'partielle', statut, lien: '', constats: [], zones: 0,
});

test('les clés de zones sont stables et distinguent les doublons', () => {
  const cles = clesDesZones(zones);
  assert.equal(new Set(cles).size, 3);
  assert.deepEqual(clesDesZones(zones), cles);
  assert.deepEqual(clesDesZones([...zones].reverse()).reverse().slice(2), cles.slice(2));
});

test('la clé de page ignore l’ancre', () => {
  assert.equal(cleDePage('https://a.fr/p#x'), cleDePage('https://a.fr/p'));
});

test('la décision de l’auditeur prime sur le statut automatique', () => {
  const q = pageVide('https://a.fr/', 'A');
  const c = critere('1.2', 'AV');
  assert.equal(statutFinal(c, q), 'AV');
  q.criteres['1.2'] = { statut: 'C', note: '' };
  assert.equal(statutFinal(c, q), 'C');
});

test('export CSV au format Excel français', () => {
  const q = pageVide('https://a.fr/', 'Accueil');
  const cles = clesDesZones(zones);
  q.zones[cles[0]] = { nature: 'information', verdict: 'NC', note: 'Graphique sans alternative ; à corriger' };
  q.criteres['1.1'] = { statut: 'NC', note: '' };
  const csv = csvCriteres([critere('1.1', 'AV'), critere('8.6', 'AV')], zones, q);
  assert.ok(csv.startsWith('﻿'));
  const lignes = csv.slice(1).trim().split('\r\n');
  assert.equal(lignes.length, 3);
  const l11 = lignes[1].split(';');
  assert.equal(l11[3], '1.1');
  assert.equal(l11[7], 'Non conforme');
  assert.equal(l11[10], '2'); // zones à examiner
  assert.equal(l11[11], '1'); // zones non conformes
  assert.equal(l11[12], '1'); // zones non qualifiées
  assert.match(lignes[1], /"\[image\] Graphique sans alternative ; à corriger"$/);
  const z = csvZones(zones, q).slice(1).trim().split('\r\n');
  assert.equal(z.length, 4);
  assert.match(z[1], /Porteuse d’information;Non conforme;/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleDePage, clesDesZones, criteresNcParZones, csvCriteres, csvZones, grilleAudit, pageVide, statutFinal, suggestion, tauxConformite } from '../src/coeur/qualification.js';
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
  assert.equal(l11[8], 'Non conforme');
  assert.equal(l11[6], 'Semi-automatique');
  assert.equal(l11[11], '2'); // zones à examiner
  assert.equal(l11[12], '1'); // zones non conformes
  assert.equal(l11[13], '1'); // zones non qualifiées
  assert.match(lignes[1], /"\[image\] Graphique sans alternative ; à corriger";;$/);
  const z = csvZones(zones, q).slice(1).trim().split('\r\n');
  assert.equal(z.length, 4);
  assert.match(z[1], /Porteuse d’information;Non conforme;/);
});

test('un verdict de zone non conforme rend le critère visé non conforme, jusque dans la grille', () => {
  const q = pageVide('https://a.fr/', 'A');
  const cles = clesDesZones(zones);
  const final = (id: string) => statutFinal(critere(id, 'AV'), q, criteresNcParZones(zones, q));
  q.zones[cles[2]] = { nature: '', verdict: 'NC', note: 'Titre identique partout' };
  assert.equal(final('8.6'), 'NC');
  assert.equal(grilleAudit([critere('8.6', 'AV')], zones, q), 'NC\tN\tTitre identique partout');
  // Zone à plusieurs critères : rien tant que l'auditeur n'a pas précisé, puis selon la nature ou son choix.
  q.zones[cles[0]] = { nature: '', verdict: 'NC', note: '' };
  assert.deepEqual([final('1.1'), final('1.2')], ['AV', 'AV']);
  q.zones[cles[0]].nature = 'information';
  assert.deepEqual([final('1.1'), final('1.2')], ['NC', 'AV']);
  q.zones[cles[0]].nc = ['1.2'];
  assert.deepEqual([final('1.1'), final('1.2')], ['AV', 'NC']);
  q.criteres['1.2'] = { statut: 'C', note: '' };
  assert.equal(final('1.2'), 'C', 'la décision sur le critère prime');
});

test('toutes les zones conformes : le statut est proposé, pas imposé', () => {
  const q = pageVide('https://a.fr/', 'A');
  const cles = clesDesZones(zones);
  assert.equal(suggestion(critere('1.2', 'AV'), zones, q), undefined);
  for (const k of cles.slice(0, 2)) q.zones[k] = { nature: 'decorative', verdict: 'C', note: '' };
  assert.equal(suggestion(critere('1.2', 'AV'), zones, q), 'C');
  assert.equal(suggestion(critere('1.1', 'AV'), zones, q), 'NA', 'aucune image porteuse d’information');
  assert.equal(statutFinal(critere('1.2', 'AV'), q, criteresNcParZones(zones, q)), 'AV');
  const c = critere('1.2', 'AV');
  c.constats = [{ critere: '1.2', statut: 'AV', source: 'maison', regle: 'x', message: '', elements: [] }];
  assert.equal(suggestion(c, zones, q), undefined, 'il reste des éléments à vérifier hors des zones');
});

test('taux de conformité : C / (C + NC)', () => {
  assert.equal(tauxConformite(['C', 'C', 'NC', 'NA', 'NT', 'AV']), 66.7);
  assert.equal(tauxConformite(['NA', 'NT']), undefined);
});

test('copie pour la grille : AV devient NT, la note de l’auditeur passe en « modifications à apporter »', () => {
  const q = pageVide('https://a.fr/', 'A');
  const a = critere('1.1', 'NC');
  a.constats = [{ critere: '1.1', statut: 'NC', source: 'maison', regle: 'x', message: 'Image sans alt', elements: [{ selecteur: 'a', html: '' }, { selecteur: 'b', html: '' }] }];
  q.criteres['1.2'] = { statut: '', note: 'Logo\tà\nrevoir' };
  const texte = grilleAudit([a, critere('1.2', 'AV'), critere('1.3', 'NT')], [], q);
  assert.equal(texte, 'NC\tN\tImage sans alt (2)\r\nNT\tN\tLogo à revoir\r\nNT\tN\t');
});

test('chaque critère a ses personnes impactées et un exemple', async () => {
  const { chargerReferentiel } = await import('../src/referentiel.js');
  const ref = await chargerReferentiel();
  assert.equal(ref.criteres.length, 106);
  for (const c of ref.criteres) {
    assert.ok(c.impact && c.impact.publics.length && c.impact.exemple.length > 30, `critère ${c.id}`);
    assert.ok(c.impact.publics.every((p) => p.startsWith('Personnes')), `libellés du critère ${c.id}`);
  }
});

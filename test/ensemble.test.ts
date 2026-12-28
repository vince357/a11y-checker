// Statut d'ensemble d'une thématique, qui décide de sa couleur de fond.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statutEnsemble } from '../src/coeur/agregation.js';

test('statut d’ensemble d’une thématique', () => {
  assert.equal(statutEnsemble(['C', 'C']), 'C');
  assert.equal(statutEnsemble(['C', 'NA']), 'C', 'les non applicables ne comptent pas');
  assert.equal(statutEnsemble(['C', 'AV', 'NT', 'NC']), 'NC', 'une non-conformité suffit');
  assert.equal(statutEnsemble(['C', 'NT', 'AV']), 'AV');
  assert.equal(statutEnsemble(['C', 'NT', 'NA']), 'NT');
  assert.equal(statutEnsemble(['NA', 'NA']), 'NA');
});

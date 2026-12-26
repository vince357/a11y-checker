// Fiabilité des statuts : chaque cas piège est une page minuscule dont le statut attendu vient du RGAA.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser } from 'playwright';
import { ouvrirNavigateur } from '../src/navigateur.js';
import { chargerReferentiel } from '../src/referentiel.js';
import { auditerPage } from '../src/audit.js';
import type { Referentiel, ResultatPage } from '../src/types.js';
import { cas } from './cas-pieges.js';

let navigateur: Browser;
let ref: Referentiel;
let dossier: string;

before(async () => {
  navigateur = await ouvrirNavigateur();
  ref = await chargerReferentiel();
  dossier = await mkdtemp(path.join(os.tmpdir(), 'a11yc-'));
});
after(async () => {
  await navigateur?.close();
  if (dossier) await rm(dossier, { recursive: true, force: true });
});

const auditer = async (nom: string, html: string) => {
  const fichier = path.join(dossier, `${nom}.html`);
  await writeFile(fichier, html);
  return auditerPage(navigateur, pathToFileURL(fichier).href, ref, { captures: false, maxCaptures: 0 });
};
const critere = (r: ResultatPage, id: string) => r.criteres.find((c) => c.id === id)!;

test('cas pièges', { concurrency: 4 }, async (t) => {
  await Promise.all(
    cas.map(([id, description, html, numero, attendus]) =>
      t.test(`${numero} ${description}`, async () => {
        const c = critere(await auditer(id, html), numero);
        assert.ok(attendus.includes(c.statut), `${id} : ${c.statut} au lieu de ${attendus.join(' ou ')} (${c.constats.map((k) => `${k.statut} ${k.regle}`).join(', ')})`);
      }),
    ),
  );
});

test('iframes : même site, autre site et inaccessible', async () => {
  const doc = (corps: string) => `<!DOCTYPE html><html lang="fr"><title>x</title><body><main>${corps}</main></body></html>`;
  const lienVide = '<a href="/x" style="display:inline-block;width:20px;height:20px"></a>';
  const serveur: Server = createServer((req, res) => {
    const hote = req.headers.host!;
    const autre = hote.replace('127.0.0.1', 'localhost');
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const pages: Record<string, string> = {
      '/meme': doc(`<a href="/a">A</a><iframe title="f" src="/vide"></iframe>`),
      '/tiers': doc(`<a href="/a">A</a><iframe title="f" src="http://${autre}/vide"></iframe>`),
      '/sain': doc(`<a href="/a">A</a><iframe title="f" src="/ok"></iframe>`),
      '/technique': doc(`<a href="/a">A</a><iframe title="f" src="/vide" style="display:none"></iframe>`),
      '/vide': doc(lienVide),
      '/ok': doc('<a href="/b">B</a>'),
    };
    res.end(pages[req.url!] ?? doc(''));
  }).listen(0);
  try {
    const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
    const statut = async (chemin: string) => {
      const r = await auditerPage(navigateur, base + chemin, ref, { captures: false, maxCaptures: 0 });
      return { r, c: critere(r, '6.2') };
    };
    const meme = await statut('/meme');
    assert.equal(meme.c.statut, 'NC', 'lien vide dans une iframe du site');
    assert.ok(meme.c.constats.some((k) => k.statut === 'NC' && k.elements[0]?.cadre), 'l’élément est rattaché à son iframe');
    assert.equal((await statut('/tiers')).c.statut, 'AV', 'contenu tiers : à apprécier');
    const sain = await statut('/sain');
    assert.equal(sain.c.statut, 'C');
    assert.deepEqual(sain.r.cadres, { analyses: 1, inaccessibles: 0 });
    assert.equal(critere(sain.r, '5.6').statut, 'NA', 'aucun tableau, ni dans la page ni dans l’iframe');
    assert.equal((await statut('/technique')).c.statut, 'C', 'une iframe masquée ne compte pas');
  } finally {
    serveur.close();
  }
});

test('iframe inaccessible : ni « conforme » ni « non applicable »', async () => {
  const { assembler } = await import('../src/coeur/cadres.js');
  const { agreger } = await import('../src/coeur/agregation.js');
  const vide = { violations: [], incomplete: [], passes: [] };
  const constats = [
    { critere: '6.2', statut: 'C' as const, source: 'maison' as const, regle: 'x', message: '', elements: [] },
    { critere: '5.6', statut: 'NA' as const, source: 'maison' as const, regle: 'absence', message: 'Aucun tableau.', elements: [] },
    { critere: '8.5', statut: 'C' as const, source: 'maison' as const, regle: 'titre-page', message: '', elements: [] },
  ];
  const a = assembler([{ cadre: 0, axe: vide, maison: { constats, zones: [], infos: { url: '', origine: 'a', cadresEnfants: 1, masque: false } } }], ref);
  const statuts = Object.fromEntries(agreger(ref, a.constats, a.zones).map((c) => [c.id, c.statut]));
  assert.deepEqual([statuts['6.2'], statuts['5.6'], statuts['8.5']], ['AV', 'AV', 'C']);
  assert.equal(a.cadres.inaccessibles, 1);
});

test('la clé d’une zone ne change pas quand une image est ajoutée ailleurs dans la page', async () => {
  const { clesDesZones } = await import('../src/coeur/qualification.js');
  const px = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const bloc = `<div style="background:url(${px});width:200px;height:90px"><img src="${px}" width="60" height="60" alt="Dans le bloc"> texte</div>`;
  const cle = async (nom: string, avant: string) => {
    const r = await auditer(nom, `<!DOCTYPE html><html lang="fr"><title>a</title><main>${avant}${bloc}</main></html>`);
    return clesDesZones(r.zones)[r.zones.findIndex((z) => z.type === 'image-fond')];
  };
  assert.equal(await cle('cle-1', ''), await cle('cle-2', `<img src="${px}" width="60" height="60" alt="Nouvelle">`));
});

import { codeLisible, VERIFICATION } from '../coeur/affichage.js';
import type { ResultatAudit, ResultatCritere, ResultatPage, Statut, ZoneManuelle, ElementInfo } from '../types.js';

const LIBELLES: Record<Statut, string> = {
  NC: 'Non conforme',
  AV: 'À vérifier',
  C: 'Conforme',
  NA: 'Non applicable',
  NT: 'Non testé',
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function badge(statut: Statut): string {
  return `<span class="statut statut-${statut}">${LIBELLES[statut]}</span>`;
}

function element(el: ElementInfo, legende: string): string {
  const capture = el.capture
    ? `<img src="data:image/png;base64,${el.capture}" alt="Capture : ${esc(legende)}" class="capture">`
    : '';
  return `<figure>${capture}<figcaption><code>${esc(codeLisible(el.html))}</code></figcaption></figure>`;
}

function critere(c: ResultatCritere): string {
  const anomalies = c.constats.filter((k) => k.statut === 'NC' || k.statut === 'AV');
  const detail = anomalies.length
    ? `<ul>${anomalies
        .map(
          (k) =>
            `<li>${badge(k.statut)} ${esc(k.message)} <small>(${k.source} : ${esc(k.regle)})</small>${
              k.elements.length ? `<div class="elements">${k.elements.slice(0, 10).map((e) => element(e, k.message)).join('')}</div>` : ''
            }</li>`,
        )
        .join('')}</ul>`
    : '';
  return `<tr class="ligne-${c.statut}">
    <th scope="row"><a href="${esc(c.lien)}">${esc(c.id)}</a></th>
    <td>${esc(c.titre)} <small class="verif">${VERIFICATION[c.couverture].libelle}</small>${detail}${
      c.statut === 'NC' && c.impact ? `<p><strong>Personnes impactées :</strong> ${esc(c.impact.publics.join(' ; '))}.<br><strong>Exemple :</strong> ${esc(c.impact.exemple)}</p>` : ''
    }</td>
    <td>${badge(c.statut)}${c.zones ? `<br><small>${c.zones} zone(s) à examiner</small>` : ''}</td>
  </tr>`;
}

function zone(z: ZoneManuelle, i: number): string {
  const details = Object.entries(z.details)
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'plan' ? `<pre>${esc(v)}</pre>` : esc(v)}</dd>`)
    .join('');
  return `<li class="zone">
    <h4>Zone ${i + 1} · ${esc(z.type)} · critère(s) ${z.criteres.join(', ')}</h4>
    <p>${esc(z.consigne)}</p>
    ${z.element ? element(z.element, `zone ${i + 1}`) : ''}
    <dl>${details}</dl>
  </li>`;
}

function page(p: ResultatPage, n: number): string {
  if (p.erreur) return `<section><h2>Page ${n} : ${esc(p.url)}</h2><p role="alert">Erreur : ${esc(p.erreur)}</p></section>`;
  const compte = (s: Statut) => p.criteres.filter((c) => c.statut === s).length;
  return `<section aria-labelledby="p${n}">
  <h2 id="p${n}">Page ${n} : ${esc(p.titre || '(sans titre)')}</h2>
  <p><a href="${esc(p.url)}">${esc(p.url)}</a> · analysée le ${new Date(p.date).toLocaleString('fr-FR')}</p>
  ${p.cadres?.inaccessibles ? `<p class="avertissement">${p.cadres.inaccessibles} iframe(s) n’ont pas pu être analysées : à vérifier à la main.</p>` : ''}
  <ul class="synthese">
    <li>${badge('NC')} ${compte('NC')}</li><li>${badge('AV')} ${compte('AV')}</li>
    <li>${badge('C')} ${compte('C')}</li><li>${badge('NA')} ${compte('NA')}</li><li>${badge('NT')} ${compte('NT')}</li>
  </ul>
  <h3>Critères</h3>
  <table>
    <caption>Résultats par critère, RGAA ${esc(p.referentiel)}</caption>
    <thead><tr><th scope="col">Critère</th><th scope="col">Intitulé et anomalies</th><th scope="col">Statut</th></tr></thead>
    <tbody>${[...p.criteres].sort(ordre).map(critere).join('')}</tbody>
  </table>
  <h3>Zones à examiner manuellement (${p.zones.length})</h3>
  <ol class="zones">${p.zones.map(zone).join('')}</ol>
</section>`;
}

const RANG: Record<Statut, number> = { NC: 0, AV: 1, C: 2, NA: 3, NT: 4 };
const ordre = (a: ResultatCritere, b: ResultatCritere) => RANG[a.statut] - RANG[b.statut];

export function rapportHtml(audit: ResultatAudit): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pré-audit RGAA ${esc(audit.referentiel)} – ${audit.pages.length} page(s)</title>
<style>
  body { font: 1rem/1.5 system-ui, sans-serif; max-width: 72rem; margin: 0 auto; padding: 1rem; color: #1a1a1a; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #999; padding: .5rem; vertical-align: top; text-align: left; }
  caption { text-align: left; font-weight: bold; padding: .5rem 0; }
  .statut { display: inline-block; padding: 0 .4rem; border-radius: .25rem; font-weight: bold; white-space: nowrap; }
  .statut-NC { background: #ffe0e0; color: #8a0000; border: 1px solid #8a0000; }
  .statut-AV { background: #fff2cc; color: #5c4400; border: 1px solid #5c4400; }
  .statut-C { background: #e0f5e0; color: #145214; border: 1px solid #145214; }
  .statut-NA { background: #eee; color: #333; border: 1px solid #555; }
  .statut-NT { background: #fff; color: #333; border: 1px dashed #555; }
  .ligne-NC { background: #fff0f0; } .ligne-AV { background: #fff8e1; } .ligne-C { background: #eefaee; } .ligne-NA { background: #f3f3f3; }
  .synthese { display: flex; gap: 1.5rem; list-style: none; padding: 0; }
  .capture { max-width: 100%; max-height: 240px; border: 2px dashed #8a0000; display: block; }
  figure { margin: .5rem 0; }
  code { font-size: .85rem; word-break: break-all; }
  .zone { border-top: 1px solid #ccc; padding: .5rem 0; }
  dt { font-weight: bold; } dd { margin: 0 0 .25rem 1rem; }
  .avertissement { border-left: 4px solid #5c4400; padding-left: 1rem; }
  a { color: #0645ad; }
  :focus-visible { outline: 3px solid #0645ad; outline-offset: 2px; }
</style>
</head>
<body>
<header>
  <h1>Pré-audit RGAA ${esc(audit.referentiel)}</h1>
  <p class="avertissement">Rapport automatique de première passe. Il ne remplace pas un audit complet :
  seuls les critères vérifiables par un automate sont tranchés, le reste est signalé « à vérifier ».</p>
</header>
<main>
${audit.pages.map((p, i) => page(p, i + 1)).join('\n')}
</main>
<footer><p>${esc(audit.outil)} · ${new Date(audit.date).toLocaleString('fr-FR')}</p></footer>
</body>
</html>`;
}

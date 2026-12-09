// Script exécuté DANS la page auditée (JavaScript navigateur pur, non compilé).
// Écrit en JS et non en TS : l'outillage TS injecte des helpers (__name) absents de la page.
// Renvoie { constats, zones } ; voir src/types.ts pour la forme des objets.
(() => {
  const constats = [];
  const zones = [];
  let compteur = 0;
  // Repartir de zéro à chaque analyse (l'extension peut relancer l'analyse sur la même page).
  for (const el of Array.from(document.querySelectorAll('[data-a11yc]'))) el.removeAttribute('data-a11yc');

  const marquer = (el) => {
    let id = el.getAttribute('data-a11yc');
    if (!id) {
      id = String(++compteur);
      el.setAttribute('data-a11yc', id);
    }
    const html = el.outerHTML.replace(/\s*data-a11yc="\d+"/, '');
    return { selecteur: `[data-a11yc="${id}"]`, html: html.length > 400 ? html.slice(0, 400) + '…' : html };
  };
  const visible = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  const masqueAT = (el) => el.closest('[aria-hidden="true"]') !== null;
  const constat = (c) => constats.push({ ...c, source: 'maison' });

  // 8.1 — Type de document
  const dt = document.doctype;
  constat({
    critere: '8.1',
    statut: dt && dt.name.toLowerCase() === 'html' ? 'C' : 'NC',
    regle: 'doctype',
    message: dt ? `Type de document déclaré : <!DOCTYPE ${dt.name}>` : 'Aucun type de document (<!DOCTYPE html>) déclaré.',
    elements: [],
  });

  // 8.3 — Langue par défaut
  const html = document.documentElement;
  const lang = (html.getAttribute('lang') || html.getAttribute('xml:lang') || '').trim();
  constat({
    critere: '8.3',
    statut: lang ? 'C' : 'NC',
    regle: 'langue-defaut',
    message: lang ? `Langue par défaut déclarée : « ${lang} ».` : 'Aucune langue par défaut sur l’élément <html>.',
    elements: [],
  });

  // 8.5 / 8.6 — Titre de page
  const titre = document.title.trim();
  constat({
    critere: '8.5',
    statut: titre ? 'C' : 'NC',
    regle: 'titre-page',
    message: titre ? 'La page a un titre.' : 'La page n’a pas de titre (<title> absent ou vide).',
    elements: [],
  });
  if (titre) {
    zones.push({
      type: 'titre-page',
      criteres: ['8.6'],
      consigne: 'Vérifier que le titre décrit le contenu de la page et permet de la distinguer des autres pages du site.',
      details: { titre },
    });
  }

  // 2.1 — Cadres sans titre (le RGAA exige l'attribut title, pas seulement un nom accessible)
  for (const f of Array.from(document.querySelectorAll('iframe, frame'))) {
    const t = (f.getAttribute('title') || '').trim();
    constat({
      critere: '2.1',
      statut: t ? 'C' : 'NC',
      regle: 'cadre-title',
      message: t ? `Cadre titré : « ${t} ».` : 'Cadre sans attribut title.',
      elements: [marquer(f)],
    });
  }

  // 1.1 / 1.2 / 1.3 — Images <img> et role="img"
  for (const img of Array.from(document.querySelectorAll('img, [role="img"]:not(svg), input[type="image"], area'))) {
    const el = marquer(img);
    const aAlt = img.hasAttribute('alt');
    const alt = (img.getAttribute('alt') || '').trim();
    const ariaLabel = (img.getAttribute('aria-label') || '').trim();
    const decorativeARIA = masqueAT(img) || ['presentation', 'none'].includes(img.getAttribute('role') || '');
    const src = img.currentSrc || img.getAttribute('src') || '';
    const dansLien = img.closest('a, button') !== null;
    const details = { src, alt: aAlt ? `« ${alt} »` : '(absent)' };
    if (ariaLabel) details['aria-label'] = ariaLabel;
    if (dansLien) details['contexte'] = 'image dans un lien ou un bouton';

    if (img.tagName === 'IMG' && !aAlt && !decorativeARIA && !ariaLabel) {
      constat({ critere: '1.1', statut: 'NC', regle: 'img-sans-alt', message: 'Image <img> sans attribut alt.', elements: [el] });
      continue;
    }
    if (!visible(img)) continue;
    if (alt === '' && !ariaLabel) {
      zones.push({
        type: 'image',
        criteres: dansLien ? ['1.1', '6.2'] : ['1.2', '1.1'],
        consigne: dansLien
          ? 'Image à alternative vide dans un lien : vérifier que le lien garde un intitulé.'
          : 'Alternative vide : vérifier que l’image est bien décorative. Si elle porte une information, c’est une non-conformité 1.1.',
        element: el,
        details,
      });
    } else {
      zones.push({
        type: 'image',
        criteres: ['1.3', '1.2'],
        consigne: 'Alternative renseignée : vérifier qu’elle est pertinente, ou que l’image n’est pas en fait décorative (1.2).',
        element: el,
        details,
      });
    }
  }

  // SVG en ligne
  for (const svg of Array.from(document.querySelectorAll('svg'))) {
    if (svg.parentElement?.closest('svg') || !visible(svg) || masqueAT(svg)) continue;
    const r = svg.getBoundingClientRect();
    if (r.width < 8 && r.height < 8) continue;
    const nom = (svg.getAttribute('aria-label') || svg.querySelector(':scope > title')?.textContent || '').trim();
    zones.push({
      type: 'svg',
      criteres: ['1.1', '1.2', '1.3'],
      consigne: svg.getAttribute('role') === 'img'
        ? 'SVG avec role="img" : vérifier la pertinence de son alternative.'
        : 'SVG sans role="img" ni aria-hidden : décoratif (ajouter aria-hidden="true") ou porteur d’information (role="img" et alternative) ?',
      element: marquer(svg),
      details: { role: svg.getAttribute('role') || '(aucun)', alternative: nom || '(aucune)' },
    });
  }

  // Images de fond CSS — le cas qu'aucun moteur automatique ne traite
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none' || !bg.includes('url(') || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) continue;
    const texte = el.innerText?.trim() || '';
    zones.push({
      type: 'image-fond',
      criteres: texte ? ['1.1', '3.2'] : ['1.1'],
      consigne: texte
        ? 'Image de fond sous du texte : vérifier qu’elle n’apporte pas d’information, et mesurer le contraste du texte sur l’image (3.2).'
        : 'Image de fond CSS : si elle porte une information, il faut une alternative accessible.',
      element: marquer(el),
      details: { url: bg.slice(0, 200), texte: texte.slice(0, 120) || '(aucun)' },
    });
  }

  // 9.1 — Plan des titres
  const titres = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')).filter(
    (h) => visible(h) && !masqueAT(h),
  );
  if (titres.length === 0) {
    constat({ critere: '9.1', statut: 'AV', regle: 'aucun-titre', message: 'Aucun titre dans la page : vérifier que le contenu n’en nécessite pas.', elements: [] });
  } else {
    const plan = titres
      .map((h) => {
        const n = h.getAttribute('aria-level') || h.tagName.replace(/^H/, '') || '?';
        return `${'  '.repeat(Math.max(0, Number(n) - 1))}h${n} ${(h.textContent || '').trim().slice(0, 80)}`;
      })
      .join('\n');
    zones.push({
      type: 'plan-titres',
      criteres: ['9.1'],
      consigne: 'Vérifier que la hiérarchie des titres est pertinente et que chaque titre décrit sa section.',
      details: { plan },
    });
  }

  return { constats, zones };
})()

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

  // ───────────────────────── v0.6 : critères supplémentaires ─────────────────────────
  // Principe : NC seulement quand le texte du RGAA est enfreint sans ambiguïté ; sinon on liste
  // les éléments à examiner (constat « à vérifier ») pour que l'auditeur n'ait plus qu'à juger.
  const MAX = 200;
  const lister = (critere, regle, message, els) => {
    if (!els.length) return;
    constat({ critere, statut: 'AV', regle, message: `${message} (${els.length})`, elements: els.slice(0, MAX).map(marquer) });
  };
  const nonConformes = (critere, regle, message, els) => {
    if (!els.length) return false;
    constat({ critere, statut: 'NC', regle, message: `${message} (${els.length})`, elements: els.slice(0, MAX).map(marquer) });
    return true;
  };
  const conforme = (critere, regle, message) => constat({ critere, statut: 'C', regle, message, elements: [] });
  const tous = (sel, racine = document) => Array.from(racine.querySelectorAll(sel));
  const texte = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const normaliser = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /** Nom accessible quand il est imposé par ARIA (aria-labelledby, aria-label), sinon null. */
  const nomAria = (el) => {
    const ids = (el.getAttribute('aria-labelledby') || '').trim();
    if (ids) {
      const t = ids.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(texte).join(' ').trim();
      if (t) return t;
    }
    const l = (el.getAttribute('aria-label') || '').trim();
    return l || null;
  };
  /** Le nom accessible contient-il l'intitulé visible ? (tests 6.1.5, 11.2.5, 11.9.2) */
  const nomContientVisible = (el, visible) => {
    const nom = nomAria(el);
    if (nom === null || !normaliser(visible)) return true;
    return normaliser(nom).includes(normaliser(visible));
  };

  // 1.9 — Images légendées : <figure role="figure|group" aria-label="légende"> + <figcaption>
  for (const fig of tous('figure')) {
    const legende = fig.querySelector(':scope > figcaption');
    const image = fig.querySelector('img, input[type="image"], [role="img"], svg, object[type^="image/"], embed[type^="image/"], canvas');
    if (!legende || !image || !visible(fig)) continue;
    const role = fig.getAttribute('role');
    const label = (fig.getAttribute('aria-label') || '').trim();
    const manque = [];
    if (role !== 'figure' && role !== 'group') manque.push('role="figure" ou "group"');
    if (!label) manque.push('aria-label reprenant la légende');
    else if (normaliser(label) !== normaliser(texte(legende))) manque.push('aria-label identique à la légende');
    constat({
      critere: '1.9',
      statut: manque.length ? 'NC' : 'C',
      regle: 'figure-legende',
      message: manque.length ? `Image légendée : il manque sur <figure> ${manque.join(', ')}.` : 'Image légendée correctement reliée à sa légende.',
      elements: [marquer(fig)],
    });
  }

  // 2.2 — Pertinence du titre de chaque cadre titré
  for (const f of tous('iframe[title], frame[title]')) {
    const t = f.getAttribute('title').trim();
    if (!t) continue;
    zones.push({ type: 'cadre', criteres: ['2.2'], consigne: 'Vérifier que le titre du cadre décrit son contenu.', element: marquer(f), details: { titre: t, src: (f.getAttribute('src') || '(srcdoc)').slice(0, 200) } });
  }

  // 4.x — Médias temporels : vidéo, audio, lecteurs intégrés
  const LECTEURS = /youtube(-nocookie)?\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly|peertube|soundcloud\.com|spotify\.com|ted\.com|deezer\.com|acast|ausha|podcast/i;
  for (const m of [...tous('video, audio'), ...tous('iframe, embed, object').filter((e) => LECTEURS.test(e.getAttribute('src') || e.getAttribute('data') || ''))]) {
    const audio = m.tagName === 'AUDIO' || /soundcloud|spotify|deezer|acast|ausha|podcast/i.test(m.getAttribute('src') || '');
    zones.push({
      type: 'media',
      criteres: audio ? ['4.1', '4.2', '4.10', '4.11', '4.13'] : ['4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '4.10', '4.11', '4.13'],
      consigne: audio
        ? 'Média audio : transcription textuelle (4.1, 4.2), pas de son déclenché automatiquement (4.10), contrôle au clavier (4.11) et compatibilité avec les technologies d’assistance (4.13).'
        : 'Média vidéo : transcription ou audiodescription (4.1, 4.2), sous-titres (4.3, 4.4), audiodescription (4.5, 4.6), identification du média (4.7), pas de son automatique (4.10), contrôle au clavier (4.11), compatibilité (4.13).',
      element: marquer(m),
      details: { source: (m.currentSrc || m.getAttribute('src') || m.getAttribute('data') || '').slice(0, 200) || '(sources internes)', pistes: m.tagName === 'VIDEO' ? String(m.querySelectorAll('track').length) + ' piste(s) <track>' : '' },
    });
  }

  // 5.x — Tableaux
  const tablesMiseEnForme = tous('table[role="presentation"], table[role="none"]');
  const tablesDonnees = tous('table').filter((t) => !tablesMiseEnForme.includes(t) && visible(t));
  if (tablesMiseEnForme.length) {
    const fautifs = tablesMiseEnForme.filter(
      (t) =>
        (t.getAttribute('summary') || '').trim() ||
        t.querySelector('caption, th, thead, tfoot, colgroup, [role="rowheader"], [role="columnheader"], td[scope], td[headers], td[axis]'),
    );
    if (!nonConformes('5.8', 'tableau-mise-en-forme-semantique', 'Tableau de mise en forme utilisant des éléments de tableau de données (caption, th, thead, tfoot, colgroup, summary, scope, headers…)', fautifs)) {
      conforme('5.8', 'tableau-mise-en-forme-semantique', 'Aucun tableau de mise en forme n’utilise d’élément propre aux tableaux de données.');
    }
    for (const t of tablesMiseEnForme.filter(visible)) {
      zones.push({ type: 'tableau-mise-en-forme', criteres: ['5.3'], consigne: 'Tableau de mise en forme : vérifier que le contenu reste compréhensible une fois linéarisé (lu cellule par cellule).', element: marquer(t), details: { cellules: String(t.querySelectorAll('td').length) } });
    }
  }
  for (const t of tablesDonnees) {
    const titre = t.querySelector(':scope > caption') ? texte(t.querySelector(':scope > caption')) : nomAria(t) || (t.getAttribute('title') || '').trim();
    const entetes = t.querySelectorAll('th, [role="columnheader"], [role="rowheader"]').length;
    const complexe =
      t.querySelector('th[headers], td[headers], th[colspan], th[rowspan], th[scope="colgroup"], th[scope="rowgroup"]') !== null ||
      (t.tHead && t.tHead.rows.length > 1);
    const criteres = entetes ? ['5.6', '5.7'] : ['5.6', '5.3'];
    if (titre) criteres.push('5.4', '5.5');
    if (complexe) criteres.push('5.1');
    if (t.hasAttribute('aria-describedby')) criteres.push('5.2');
    zones.push({
      type: 'tableau',
      criteres,
      consigne: entetes
        ? `Tableau de données${complexe ? ' complexe (résumé obligatoire, 5.1)' : ''} : vérifier que chaque en-tête est déclaré et correctement associé à ses cellules${titre ? ', et que le titre est pertinent' : ''}.`
        : 'Tableau sans aucune cellule d’en-tête : si c’est un tableau de données, ses en-têtes manquent (5.6) ; si c’est un tableau de mise en forme, il doit avoir role="presentation" (5.3).',
      element: marquer(t),
      details: { titre: titre || '(aucun)', 'en-têtes': String(entetes), lignes: String(t.rows.length) },
    });
  }

  // 6.1 — Intitulé des liens : nom accessible contenant l'intitulé visible, puis liste à juger
  const liens = tous('a[href], [role="link"]').filter((a) => visible(a) && !masqueAT(a));
  nonConformes('6.1', 'lien-nom-visible', 'Lien dont le nom accessible (aria-label, aria-labelledby) ne contient pas l’intitulé visible', liens.filter((a) => !nomContientVisible(a, a.innerText || '')));
  lister('6.1', 'liens-a-verifier', 'Liens : vérifier que chaque intitulé, seul ou avec son contexte, indique la destination', liens);

  // 7.1 / 7.5 — Composants JavaScript et messages de statut
  lister('7.1', 'composants-aria', 'Composants interactifs ARIA : vérifier rôle, nom, état et comportement au clavier', tous('[role="tablist"], [role="tab"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="menubar"], [role="combobox"], [role="listbox"], [role="slider"], [role="switch"], [role="tree"], [role="grid"], [aria-expanded], [aria-haspopup]:not([aria-haspopup="false"])').filter(visible));
  lister('7.5', 'messages-statut', 'Zones de messages de statut : vérifier que chaque message est restitué (role status, alert, log, progressbar)', tous('[role="status"], [role="alert"], [role="log"], [role="progressbar"], [aria-live]:not([aria-live="off"])'));

  // 8.2 — Code valide : identifiants dupliqués (le reste passe par le validateur du W3C)
  const parId = new Map();
  for (const el of tous('[id]')) {
    const id = el.id;
    if (!id) continue;
    parId.set(id, [...(parId.get(id) || []), el]);
  }
  const doublons = [...parId.values()].filter((l) => l.length > 1).flat();
  nonConformes('8.2', 'id-dupliques', 'Attributs id en double : le code n’est pas valide', doublons);

  // 8.7 / 8.8 — Changements de langue
  const langPage = (html.getAttribute('lang') || '').trim().toLowerCase().split('-')[0];
  const avecLang = tous('[lang], [xml\\:lang]', document.body);
  const langValide = (v) => {
    try {
      return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(v) && Intl.getCanonicalLocales(v).length === 1;
    } catch {
      return false;
    }
  };
  lister('8.7', 'changements-langue', 'Passages dont la langue est indiquée : vérifier qu’ils sont tous signalés, et qu’aucun passage en langue étrangère n’a été oublié', avecLang.filter((e) => (e.getAttribute('lang') || '').toLowerCase().split('-')[0] !== langPage));
  if (!avecLang.length) {
    constat({ critere: '8.7', statut: 'AV', regle: 'changements-langue', message: 'Aucun changement de langue indiqué : vérifier qu’aucun passage n’est en langue étrangère.', elements: [] });
  } else if (!nonConformes('8.8', 'lang-invalide', 'Code de langue invalide', avecLang.filter((e) => !langValide((e.getAttribute('lang') || e.getAttribute('xml:lang') || '').trim())))) {
    conforme('8.8', 'lang-invalide', 'Les codes de langue sont bien formés : vérifier qu’ils sont pertinents.');
  }

  // 8.10 — Sens de lecture
  const avecDir = tous('[dir]', document.body);
  if (avecDir.length && !nonConformes('8.10', 'dir-invalide', 'Attribut dir avec une valeur autre que rtl ou ltr', avecDir.filter((e) => !['rtl', 'ltr'].includes(e.getAttribute('dir').trim().toLowerCase())))) {
    lister('8.10', 'dir-a-verifier', 'Changements du sens de lecture : vérifier leur pertinence', avecDir);
  }

  // 9.2 — Structure : un seul <main> visible, puis zones d'en-tête, navigation et pied
  const mains = tous('main, [role="main"]').filter(visible);
  if (mains.length === 0) {
    constat({ critere: '9.2', statut: 'NC', regle: 'main-absent', message: 'Aucune zone de contenu principal structurée par une balise <main> visible.', elements: [] });
  } else if (mains.length > 1) {
    nonConformes('9.2', 'main-multiple', 'Plusieurs balises <main> visibles', mains);
  }
  lister('9.2', 'regions', 'Zones de la page : vérifier que l’en-tête est dans <header>, les navigations principale et secondaires dans <nav> (et seulement elles), le pied dans <footer>', tous('header, nav, main, footer, [role="banner"], [role="navigation"], [role="main"], [role="contentinfo"]').filter(visible));

  // 9.3 / 9.4 — Listes et citations
  lister('9.3', 'listes', 'Listes : vérifier qu’elles sont bien balisées, et qu’aucun contenu présenté comme une liste n’a été oublié', tous('ul, ol, dl, [role="list"]').filter(visible));
  lister('9.4', 'citations', 'Citations : vérifier qu’elles sont balisées avec <q> ou <blockquote>', tous('q, blockquote').filter(visible));

  // 10.1 — Balises et attributs de présentation
  const balisesPresentation = tous('basefont, big, blink, center, font, marquee, s, strike, tt', document.body);
  const ATTRS = ['align', 'alink', 'background', 'bgcolor', 'border', 'cellpadding', 'cellspacing', 'char', 'charoff', 'clear', 'compact', 'color', 'frameborder', 'hspace', 'link', 'marginheight', 'marginwidth', 'text', 'valign', 'vlink', 'vspace'];
  const horsSvg = (e) => !e.closest('svg, math');
  const attributsPresentation = [
    ...tous(ATTRS.map((a) => `[${a}]`).join(', '), document.body),
    ...tous('[size]:not(select):not(input)', document.body),
    ...tous('[width]:not(img):not(object):not(embed):not(canvas):not(svg):not(iframe):not(video):not(source):not(input), [height]:not(img):not(object):not(embed):not(canvas):not(svg):not(iframe):not(video):not(source):not(input)', document.body),
  ].filter(horsSvg);
  nonConformes('10.1', 'balises-presentation', 'Balises de présentation (font, center, big, s, strike, tt…)', balisesPresentation);
  nonConformes('10.1', 'attributs-presentation', 'Attributs de présentation (align, bgcolor, border, width, height…)', [...new Set(attributsPresentation)]);

  // 11.x — Formulaires
  const champs = tous('input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"]), select, textarea, [role="textbox"], [role="combobox"], [role="listbox"], [role="searchbox"], [role="spinbutton"], [role="slider"], [role="checkbox"], [role="radio"], [role="switch"]').filter((c) => visible(c) || ['checkbox', 'radio'].includes(c.type));
  const etiquette = (c) => {
    const labels = c.labels ? Array.from(c.labels) : [];
    return labels.map((l) => l.innerText || '').join(' ').trim();
  };
  if (champs.length) {
    nonConformes('11.2', 'champ-nom-visible', 'Champ dont le nom accessible (aria-label, aria-labelledby) ne contient pas l’étiquette visible', champs.filter((c) => !nomContientVisible(c, etiquette(c))));
    lister('11.2', 'etiquettes', 'Étiquettes : vérifier que chacune indique la fonction exacte du champ', champs);
    lister('11.3', 'etiquettes-coherentes', 'Champs : vérifier que les champs de même fonction ont la même étiquette, dans la page et sur le site', champs);
    lister('11.4', 'etiquettes-accolees', 'Champs : vérifier que chaque étiquette est visuellement accolée à son champ', champs);
    lister('11.10', 'controle-saisie', 'Champs : vérifier l’indication des champs obligatoires et des formats attendus, avant la saisie et en cas d’erreur', champs);
    lister('11.11', 'suggestions', 'Contrôle de saisie : vérifier que des exemples ou suggestions de correction sont proposés en cas d’erreur', champs);
    lister('11.12', 'donnees-sensibles', 'Formulaires : si ils transmettent des données personnelles, financières ou juridiques, vérifier qu’on peut les modifier, vérifier ou confirmer', tous('form').filter((f) => champs.some((c) => f.contains(c))));
    const PERSO = /(^|[^a-z])(nom|name|prenom|first|last|family|given|mail|courriel|tel|phone|mobile|adresse|address|street|rue|postal|zip|cp|ville|city|pays|country|naissance|birth|bday|societe|company|organization)([^a-z]|$)/i;
    lister('11.13', 'autocomplete-manquant', 'Champs qui semblent recueillir des données personnelles sans attribut autocomplete : vérifier s’il en faut un', champs.filter((c) => c.tagName !== 'SELECT' && !c.getAttribute('autocomplete') && (['email', 'tel'].includes(c.type) || PERSO.test(`${c.name || ''} ${c.id || ''} ${etiquette(c)}`))));
    // 11.5 — Cases et boutons radio de même nom hors de tout regroupement
    const parNom = new Map();
    for (const c of champs.filter((c) => ['radio', 'checkbox'].includes(c.type) && c.name)) parNom.set(c.name, [...(parNom.get(c.name) || []), c]);
    const isoles = [...parNom.values()].filter((l) => l.length > 1 && !l[0].closest('fieldset, [role="group"], [role="radiogroup"]')).flat();
    lister('11.5', 'regroupements-manquants', 'Cases à cocher ou boutons radio de même nom, non regroupés (fieldset ou role="group") : vérifier s’ils doivent l’être', isoles);
    lister('11.5', 'regroupements', 'Regroupements de champs : vérifier que les champs de même nature sont regroupés', tous('fieldset, [role="group"], [role="radiogroup"]').filter((g) => champs.some((c) => g.contains(c))));
  }
  // 11.6 / 11.7 — Légendes des regroupements
  const groupes = tous('fieldset, [role="group"], [role="radiogroup"]').filter((g) => champs.some((c) => g.contains(c)));
  if (groupes.length) {
    const sansLegende = groupes.filter((g) =>
      g.tagName === 'FIELDSET' ? !(g.querySelector(':scope > legend') && texte(g.querySelector(':scope > legend'))) : !nomAria(g),
    );
    if (!nonConformes('11.6', 'regroupement-sans-legende', 'Regroupement de champs sans légende (legend, aria-label ou aria-labelledby)', sansLegende)) {
      conforme('11.6', 'regroupement-sans-legende', 'Chaque regroupement de champs a une légende.');
    }
    lister('11.7', 'legendes', 'Légendes des regroupements : vérifier leur pertinence', groupes.filter((g) => !sansLegende.includes(g)));
  }
  // 11.8 — Listes de choix
  const selects = tous('select').filter(visible);
  if (selects.length) {
    nonConformes('11.8', 'optgroup-sans-label', 'Groupe d’options (optgroup) sans attribut label', tous('optgroup').filter((o) => !(o.getAttribute('label') || '').trim()));
    lister('11.8', 'listes-choix', 'Listes de choix : vérifier que les options de même nature sont regroupées (optgroup) avec un label pertinent', selects);
  }
  // 11.9 — Nom accessible des boutons contenant l'intitulé visible
  const boutons = tous('button, [role="button"], input[type="submit"], input[type="reset"], input[type="button"]').filter((b) => visible(b) && !masqueAT(b));
  nonConformes('11.9', 'bouton-nom-visible', 'Bouton dont le nom accessible (aria-label, aria-labelledby) ne contient pas l’intitulé visible', boutons.filter((b) => !nomContientVisible(b, b.tagName === 'INPUT' ? b.value : b.innerText || '')));
  lister('11.9', 'boutons', 'Boutons : vérifier que chaque intitulé est pertinent', boutons);

  // 12.7 / 12.8 — Lien d'évitement et ordre de tabulation
  const focusables = tous('a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])').filter(visible);
  const evitement = focusables.slice(0, 5).filter((a) => a.tagName === 'A' && /^#./.test(a.getAttribute('href') || ''));
  constat({
    critere: '12.7',
    statut: 'AV',
    regle: 'lien-evitement',
    message: evitement.length
      ? 'Lien(s) d’accès rapide parmi les premiers éléments focalisables : vérifier qu’un lien mène au contenu principal et fonctionne.'
      : 'Aucun lien d’accès rapide (ancre interne) parmi les cinq premiers éléments focalisables : vérifier la présence d’un lien d’évitement vers le contenu principal.',
    elements: evitement.map(marquer),
  });
  lister('12.8', 'tabindex-positif', 'Éléments avec tabindex positif, qui modifient l’ordre de tabulation : vérifier qu’il reste cohérent', tous('[tabindex]').filter((e) => Number(e.getAttribute('tabindex')) > 0));

  // 13.3 — Documents bureautiques en téléchargement
  const BUREAUTIQUE = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv|epub)(\?|#|$)/i;
  lister('13.3', 'documents-telechargement', 'Documents bureautiques en téléchargement : vérifier qu’ils sont accessibles ou qu’une version accessible existe', liens.filter((a) => a.hasAttribute('download') || BUREAUTIQUE.test(a.getAttribute('href') || '')));

  return { constats, zones };
})()

// Script exécuté DANS chaque document audité, page et iframes (JavaScript navigateur pur, non compilé).
// Écrit en JS et non en TS : l'outillage TS injecte des helpers (__name) absents de la page.
// Renvoie { constats, zones, infos } ; voir src/types.ts pour la forme des objets.
//
// Statuts émis : NC (le texte du RGAA est enfreint sans ambiguïté), AV (à juger), C (prouvé),
// NA (aucun élément concerné dans le DOM, y compris masqué). Sans constat, un critère reste « à vérifier ».
(() => {
  const constats = [];
  const zones = [];
  let compteur = 0;

  // ───────────────────────── Utilitaires ─────────────────────────
  /** Le document et tous ses shadow DOM ouverts. */
  const racines = [document];
  for (let i = 0; i < racines.length; i++) {
    for (const el of racines[i].querySelectorAll('*')) if (el.shadowRoot) racines.push(el.shadowRoot);
  }
  /** Tous les éléments correspondants : dans la page et ses shadow DOM, ou dans le seul élément donné. */
  const tous = (sel, racine = document) =>
    racine === document || racine === document.body
      ? [racine, ...racines.slice(1)].flatMap((r) => (r ? Array.from(r.querySelectorAll(sel)) : []))
      : Array.from(racine.querySelectorAll(sel));
  // Repartir de zéro à chaque analyse (l'extension peut relancer l'analyse sur la même page).
  for (const el of tous('[data-a11yc]')) el.removeAttribute('data-a11yc');

  /** Sélecteur stable d'un élément ; axe-core s'en sert aussi (voir lancer-axe.js). */
  const reperer = (el) => {
    if (el === document.documentElement) return 'html';
    if (el === document.body) return 'body';
    let id = el.getAttribute('data-a11yc');
    if (!id) {
      id = String(++compteur);
      el.setAttribute('data-a11yc', id);
    }
    return `[data-a11yc="${id}"]`;
  };
  window.__a11ycReperer = reperer;
  const marquer = (el) => {
    const selecteur = reperer(el);
    // Les marqueurs des descendants sont retirés aussi : le code sert de clé aux notes de l'auditeur.
    const html = el.outerHTML.replace(/\s*data-a11yc="\d+"/g, '');
    return { selecteur, html: html.length > 400 ? html.slice(0, 400) + '…' : html };
  };
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
    // Boîte vide mais contenu affiché : display: contents, enfants positionnés ou flottants.
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') return false;
    const plage = document.createRange();
    plage.selectNodeContents(el);
    return Array.from(plage.getClientRects()).some((b) => b.width > 0 && b.height > 0);
  };
  const masqueAT = (el) => el.closest('[aria-hidden="true"]') !== null;
  const constat = (c) => constats.push({ ...c, source: 'maison' });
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
  const aVerifier = (critere, regle, message) => constat({ critere, statut: 'AV', regle, message, elements: [] });
  /** « Non applicable » : seulement quand l'absence est prouvée, éléments masqués compris. */
  const sansObjet = (criteres, preuve, message) => {
    if (preuve) for (const critere of criteres) constat({ critere, statut: 'NA', regle: 'absence', message, elements: [] });
  };
  const existe = (sel) => tous(sel).length > 0;
  const texte = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const normaliser = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /** Texte complet, avec une espace entre deux nœuds : « Titre » et « Résumé » de deux blocs ne se collent pas. */
  const texteEspace = (el) => {
    const morceaux = [];
    const parcours = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = parcours.nextNode(); n; n = parcours.nextNode()) morceaux.push(n.data);
    return morceaux.join(' ').replace(/\s+/g, ' ').trim();
  };
  /** Nom accessible quand il est imposé par ARIA (aria-labelledby, aria-label), sinon null. */
  const nomAria = (el) => {
    const l = (el.getAttribute('aria-label') || '').trim();
    const ids = (el.getAttribute('aria-labelledby') || '').trim();
    if (ids) {
      const racine = el.getRootNode();
      const t = ids
        .split(/\s+/)
        .map((id) => (racine.getElementById ? racine.getElementById(id) : null))
        .filter(Boolean)
        .map((cible) => (cible.getAttribute('aria-label') || '').trim() || texteEspace(cible))
        .join(' ')
        .trim();
      if (t) return t;
    }
    return l || null;
  };
  const POLICE_ICONES = /icon|symbol|awesome|glyph/i;
  /** Texte réellement affiché : sans les textes réservés aux lecteurs d'écran, les icônes ni les options. */
  const texteVisible = (el) => {
    if (/^(SELECT|TEXTAREA|SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || el.getAttribute('aria-hidden') === 'true') return '';
    const s = getComputedStyle(el);
    if (s.display === 'none') return '';
    const r = el.getBoundingClientRect();
    const reduit = s.position === 'absolute' && (r.width <= 2 || r.height <= 2 || r.right < 0 || r.bottom + window.scrollY < 0 || /inset\((50|100)%/.test(s.clipPath) || /^rect\((0|1)px/.test(s.clip));
    if (reduit || POLICE_ICONES.test(s.fontFamily)) return '';
    return Array.from(el.childNodes)
      .map((n) => (n.nodeType === 3 ? (s.visibility === 'hidden' ? '' : n.data) : n.nodeType === 1 ? texteVisible(n) : ''))
      .join(' ');
  };
  /**
   * Le nom accessible contient-il l'intitulé visible ? (tests 6.1.5, 11.2.5, 11.9.2)
   * La comparaison ignore casse, ponctuation et espaces, mais respecte les limites de mots du nom
   * (« Notifications » n'est pas dans « Notification settings ») ; un caractère seul est un symbole (cas particulier).
   */
  const nomContientVisible = (el, intitule) => {
    const nom = nomAria(el);
    if (nom === null) return true;
    const v = normaliser(intitule).replace(/ /g, '');
    if (v.length <= 1) return true;
    const mots = normaliser(nom).split(' ');
    return mots.some((_, debut) => {
      let suite = '';
      for (let i = debut; i < mots.length && suite.length < v.length; i++) suite += mots[i];
      return suite === v;
    });
  };

  // ───────────────────────── Éléments obligatoires ─────────────────────────
  // 8.1 — Type de document
  const dt = document.doctype;
  constat({
    critere: '8.1',
    statut: dt && dt.name.toLowerCase() === 'html' ? 'C' : 'NC',
    regle: 'doctype',
    message: dt ? `Type de document déclaré : <!DOCTYPE ${dt.name}>` : 'Aucun type de document (<!DOCTYPE html>) déclaré.',
    elements: [],
  });
  const estHtml5 = !dt || (!dt.publicId && (!dt.systemId || dt.systemId === 'about:legacy-compat'));

  // 8.3 — Langue par défaut : sur <html>, ou à défaut sur un parent de chaque texte
  const html = document.documentElement;
  const langHtml = (html.getAttribute('lang') || '').trim();
  const langXml = (html.getAttribute('xml:lang') || '').trim();
  const lang = langHtml || langXml;
  if (langHtml || (langXml && !estHtml5)) conforme('8.3', 'langue-defaut', `Langue par défaut déclarée : « ${lang} ».`);
  else if (langXml) aVerifier('8.3', 'langue-defaut', `Langue déclarée par le seul attribut xml:lang (« ${langXml} ») : en HTML5, l’attribut lang est attendu.`);
  else {
    let couverts = 0;
    let sansLangue = 0;
    const textes = document.createTreeWalker(document.body || html, NodeFilter.SHOW_TEXT);
    for (let n = textes.nextNode(); n; n = textes.nextNode()) {
      const p = n.parentElement;
      if (!n.data.trim() || !p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName)) continue;
      if (p.closest('[lang]:not([lang=""])')) couverts++;
      else sansLangue++;
    }
    const ok = couverts > 0 && sansLangue === 0;
    constat({
      critere: '8.3',
      statut: ok ? 'C' : 'NC',
      regle: 'langue-defaut',
      message: ok ? 'Pas de langue sur l’élément <html>, mais chaque texte a un parent qui l’indique.' : 'Aucune langue par défaut sur l’élément <html>, ni sur les parents de chaque texte.',
      elements: [],
    });
    sansObjet(['8.4'], !ok, 'La page n’a pas de langue par défaut.');
  }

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
  sansObjet(['8.6'], !titre, 'La page n’a pas de titre.');

  // ───────────────────────── Cadres ─────────────────────────
  // 2.1 — Cadres sans titre (le RGAA exige l'attribut title, pas seulement un nom accessible)
  const cadres = tous('iframe, frame');
  for (const f of cadres) {
    const t = (f.getAttribute('title') || '').trim();
    const r = f.getBoundingClientRect();
    const technique = !visible(f) || (r.width <= 2 && r.height <= 2);
    constat({
      critere: '2.1',
      statut: t ? 'C' : technique ? 'AV' : 'NC',
      regle: 'cadre-title',
      message: t
        ? `Cadre titré : « ${t} ».`
        : technique
          ? 'Cadre masqué sans attribut title : vérifier qu’il n’est jamais affiché ni restitué.'
          : 'Cadre sans attribut title.',
      elements: [marquer(f)],
    });
  }
  sansObjet(['2.1', '2.2'], !cadres.length, 'La page n’a aucun cadre.');

  // ───────────────────────── Images ─────────────────────────
  const imagesMasqueesSansNom = [];
  const imagesIgnorees = [];
  // 1.1 / 1.2 / 1.3 — Images <img>, role="img", boutons images, zones réactives, <canvas>, <object> et <embed>
  const objetImage = (el) =>
    el.tagName === 'CANVAS' || (/^(OBJECT|EMBED)$/.test(el.tagName) && (/^image\//i.test(el.getAttribute('type') || '') || /\.(png|jpe?g|gif|svg|webp|avif)(\?|#|$)/i.test(el.getAttribute('data') || el.getAttribute('src') || '')));
  for (const img of tous('img, [role="img"]:not(svg), input[type="image"], area, canvas, object, embed')) {
    const objet = /^(CANVAS|OBJECT|EMBED)$/.test(img.tagName);
    if (objet && !objetImage(img)) continue;
    const aAlt = img.hasAttribute('alt');
    const alt = (img.getAttribute('alt') || '').trim();
    const imposee = nomAria(img);
    const title = (img.getAttribute('title') || '').trim();
    const nom = imposee || alt || title || (objet ? texte(img) : '');
    const ignoree = masqueAT(img) || ['presentation', 'none'].includes(img.getAttribute('role') || '');
    if (img.tagName !== 'AREA' && !visible(img)) {
      if (img.tagName === 'IMG' && !aAlt && !nom && !ignoree) imagesMasqueesSansNom.push(img);
      continue;
    }
    const lien = img.closest('a[href], button, [role="link"], [role="button"]');
    // Le lien a-t-il un intitulé sans cette image ?
    const lienSansIntitule =
      lien !== null && !nomAria(lien) && !texte(lien) && !Array.from(lien.querySelectorAll('img[alt], svg, [role="img"]')).some((i) => i !== img && (i.getAttribute('alt') || nomAria(i) || i.querySelector(':scope > title')));
    const src = img.currentSrc || img.getAttribute('src') || img.getAttribute('data') || '';
    const el = marquer(img);
    if (img.tagName === 'IMG' && !aAlt && !nom && !ignoree) {
      constat({ critere: '1.1', statut: 'NC', regle: 'img-sans-alt', message: 'Image <img> sans attribut alt ni autre alternative (si elle est décorative, la non-conformité relève du 1.2).', elements: [el] });
      continue;
    }
    if (ignoree) imagesIgnorees.push(img);
    const details = { src: src.slice(0, 200), alt: aAlt ? `« ${alt} »` : '(absent)', alternative: nom || '(aucune)' };
    if (lien) details['contexte'] = 'image dans un lien ou un bouton';
    zones.push({
      type: 'image',
      criteres: objet ? ['1.1', '1.2', '1.3'] : nom ? ['1.3', '1.2'] : lienSansIntitule && lien.matches('a, [role="link"]') ? ['1.1', '6.2'] : ['1.2', '1.1'],
      consigne: objet
        ? 'Image <canvas>, <object> ou <embed> : décorative (aria-hidden="true") ou porteuse d’information (role="img" et alternative, ou contenu alternatif) ?'
        : nom
          ? 'Alternative renseignée : vérifier qu’elle est pertinente, ou que l’image n’est pas en fait décorative (1.2).'
          : lienSansIntitule
            ? 'Image sans alternative, seule dans un lien ou un bouton : il lui faut une alternative qui serve d’intitulé.'
            : 'Alternative vide : vérifier que l’image est bien décorative. Si elle porte une information, c’est une non-conformité 1.1.',
      element: el,
      details,
    });
  }

  // SVG en ligne
  for (const svg of tous('svg')) {
    if (svg.parentElement?.closest('svg') || !visible(svg)) continue;
    if (masqueAT(svg)) {
      imagesIgnorees.push(svg);
      continue;
    }
    const r = svg.getBoundingClientRect();
    if (r.width < 8 && r.height < 8) continue;
    const nom = nomAria(svg) || (svg.querySelector(':scope > title')?.textContent || '').trim();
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
  lister('1.1', 'images-ignorees', 'Images masquées aux technologies d’assistance : vérifier qu’aucune ne porte une information', imagesIgnorees);
  lister('1.2', 'images-ignorees', 'Images masquées aux technologies d’assistance : vérifier qu’elles sont bien décoratives', imagesIgnorees);
  lister('1.1', 'images-cachees-sans-alt', 'Images non affichées et sans alternative (pixel de suivi, image chargée plus tard…) : à vérifier si elles peuvent s’afficher', imagesMasqueesSansNom);

  // Images de fond CSS — le cas qu'aucun moteur automatique ne traite
  let fonds = 0;
  for (const el of tous('*', document.body)) {
    const url = [null, '::before', '::after'].map((p) => getComputedStyle(el, p).backgroundImage).find((b) => b && b.includes('url('));
    if (!url) continue;
    fonds++;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) continue;
    const contenu = el.innerText?.trim() || '';
    zones.push({
      type: 'image-fond',
      criteres: contenu ? ['1.1', '3.2'] : ['1.1'],
      consigne: contenu
        ? 'Image de fond sous du texte : vérifier qu’elle n’apporte pas d’information, et mesurer le contraste du texte sur l’image (3.2).'
        : 'Image de fond CSS : si elle porte une information, il faut une alternative accessible.',
      element: marquer(el),
      details: { url: url.slice(0, 200), texte: contenu.slice(0, 120) || '(aucun)' },
    });
  }
  sansObjet(['1.1', '1.2', '1.3', '1.9'], !fonds && !existe('img, [role="img"], input[type="image"], area, svg, canvas, object, embed'), 'La page n’a aucune image.');

  // ───────────────────────── Titres ─────────────────────────
  // 9.1 — Plan des titres
  const titres = tous('h1, h2, h3, h4, h5, h6, [role="heading"]').filter((h) => visible(h) && !masqueAT(h));
  if (titres.length === 0) {
    aVerifier('9.1', 'aucun-titre', 'Aucun titre dans la page : vérifier que le contenu n’en nécessite pas.');
  } else {
    const plan = titres
      .map((h) => {
        const n = h.getAttribute('aria-level') || h.tagName.replace(/^H/, '') || '?';
        return `${'  '.repeat(Math.max(0, Number(n) - 1) || 0)}h${n} ${texte(h).slice(0, 80)}`;
      })
      .join('\n');
    zones.push({
      type: 'plan-titres',
      criteres: ['9.1'],
      consigne: 'Vérifier que la hiérarchie des titres est pertinente et que chaque titre décrit sa section.',
      details: { plan },
    });
  }

  // ───────────────────────── Critères supplémentaires ─────────────────────────
  // Principe : NC seulement quand le texte du RGAA est enfreint sans ambiguïté ; sinon on liste
  // les éléments à examiner (constat « à vérifier ») pour que l'auditeur n'ait plus qu'à juger.

  // 1.9 — Images légendées : <figure role="figure|group" aria-label="légende"> + <figcaption>
  for (const fig of tous('figure')) {
    const legende = fig.querySelector(':scope > figcaption');
    // Une icône masquée ou placée dans un bouton n'est pas l'image que la légende décrit.
    const image = Array.from(fig.querySelectorAll('img, input[type="image"], [role="img"], svg, object[type^="image/"], embed[type^="image/"], canvas')).find((i) => !masqueAT(i) && !i.closest('button, a[href], [role="button"]:not(img), figcaption') && visible(i));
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
  const estLecteur = (e) => LECTEURS.test(e.getAttribute('src') || e.getAttribute('data') || '');
  const CRITERES_MEDIA = ['4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '4.11', '4.13'];
  const autresCadres = tous('iframe, embed, object').filter((e) => visible(e) && !estLecteur(e) && !objetImage(e));
  for (const c of CRITERES_MEDIA) lister(c, 'cadres-media', 'Contenus intégrés non reconnus : vérifier s’il s’agit d’un lecteur vidéo ou audio', autresCadres);
  const facades = tous('lite-youtube, lite-vimeo, [class*="video" i], [class*="player" i], [data-video-id], [data-youtube-id]');
  sansObjet(CRITERES_MEDIA, !facades.length && !existe('video, audio, iframe, frame, embed, object, bgsound'), 'La page n’a aucun média ni contenu intégré.');
  lister('4.3', 'pistes-non-captions', 'Pistes <track> dont aucune n’a kind="captions" : le test 4.3.2 l’exige pour des sous-titres synchronisés', tous('video').filter((v) => v.querySelector('track:not([kind="chapters" i]):not([kind="metadata" i]):not([kind="descriptions" i])') && !v.querySelector('track[kind="captions" i]')));
  for (const m of [...tous('video, audio'), ...tous('iframe, embed, object').filter(estLecteur)]) {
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
        // Seulement ses propres éléments : un tableau de données peut être imbriqué dans une cellule.
        Array.from(t.querySelectorAll('caption, th, thead, tfoot, colgroup, [role="rowheader"], [role="columnheader"], td[scope], td[headers], td[axis]')).some((e) => e.closest('table') === t),
    );
    if (!nonConformes('5.8', 'tableau-mise-en-forme-semantique', 'Tableau de mise en forme utilisant des éléments de tableau de données (caption, th, thead, tfoot, colgroup, summary, scope, headers…)', fautifs)) {
      conforme('5.8', 'tableau-mise-en-forme-semantique', 'Aucun tableau de mise en forme n’utilise d’élément propre aux tableaux de données.');
    }
    for (const t of tablesMiseEnForme.filter(visible)) {
      zones.push({ type: 'tableau-mise-en-forme', criteres: ['5.3'], consigne: 'Tableau de mise en forme : vérifier que le contenu reste compréhensible une fois linéarisé (lu cellule par cellule).', element: marquer(t), details: { cellules: String(t.querySelectorAll('td').length) } });
    }
  }
  lister('5.8', 'tableaux-sans-role', 'Tableaux sans role="presentation" : si l’un sert à la mise en forme, il ne doit contenir ni caption, ni th, ni thead, ni scope…', tablesDonnees);
  sansObjet(['5.1', '5.2', '5.3', '5.4', '5.5', '5.6', '5.7', '5.8'], !existe('table, [role="table"], [role="grid"], [role="treegrid"]'), 'La page n’a aucun tableau.');
  for (const t of tous('[role="table"], [role="grid"], [role="treegrid"]').filter((t) => t.tagName !== 'TABLE' && visible(t))) {
    zones.push({
      type: 'tableau',
      criteres: ['5.6', '5.7', ...(nomAria(t) ? ['5.4', '5.5'] : [])],
      consigne: 'Tableau construit avec des rôles ARIA : vérifier que chaque en-tête a le rôle columnheader ou rowheader et que les cellules leur sont associées.',
      element: marquer(t),
      details: { titre: nomAria(t) || '(aucun)', 'en-têtes': String(t.querySelectorAll('[role="columnheader"], [role="rowheader"]').length), lignes: String(t.querySelectorAll('[role="row"]').length) },
    });
  }
  // 5.7.1 — En-têtes en ligne ET en colonne : scope, id ou rôle obligatoire (le cas particulier ne vaut que pour un seul axe)
  const enTetesNonAssocies = [];
  for (const t of tablesDonnees) {
    const lignes = Array.from(t.rows);
    const pleine = (c) => c.tagName === 'TH' || !texte(c);
    const enTeteColonnes = lignes.filter((l) => l.cells.length > 1 && Array.from(l.cells).every(pleine) && l.querySelector(':scope > th'));
    const enTeteLignes = lignes.filter((l) => !enTeteColonnes.includes(l) && l.cells.length > 1 && l.cells[0].tagName === 'TH' && Array.from(l.cells).slice(1).every((c) => c.tagName === 'TD'));
    if (!enTeteColonnes.length || !enTeteLignes.length) continue;
    const ths = [...enTeteColonnes.flatMap((l) => Array.from(l.cells)), ...enTeteLignes.map((l) => l.cells[0])];
    enTetesNonAssocies.push(...ths.filter((c) => c.tagName === 'TH' && texte(c) && !c.id && !c.hasAttribute('scope') && !['rowheader', 'columnheader'].includes(c.getAttribute('role'))));
  }
  nonConformes('5.7', 'th-sans-scope', 'Tableau à en-têtes de ligne et de colonne : en-tête <th> sans scope, id ni role', enTetesNonAssocies);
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
  nonConformes('6.1', 'lien-nom-visible', 'Lien dont le nom accessible (aria-label, aria-labelledby) ne contient pas l’intitulé visible', liens.filter((a) => !nomContientVisible(a, texteVisible(a))));
  lister('6.1', 'liens-a-verifier', 'Liens : vérifier que chaque intitulé, seul ou avec son contexte, indique la destination', liens);

  // 6.2 — Un title seul donne un nom, mais le test 6.2.1 demande un intitulé dans le lien
  lister('6.2', 'lien-title-seul', 'Liens sans contenu, nommés par leur seul attribut title : le test 6.2.1 demande un intitulé entre <a> et </a>', liens.filter((a) => !nomAria(a) && (a.getAttribute('title') || '').trim() && !texte(a) && !a.querySelector('img[alt]:not([alt=""]), svg title, [aria-label], [aria-labelledby], object, canvas, input')));
  sansObjet(['6.1', '6.2'], !existe('a[href], area[href], [role="link"]'), 'La page n’a aucun lien.');

  // 7.1 / 7.5 — Composants JavaScript et messages de statut
  lister('7.1', 'composants-aria', 'Composants interactifs ARIA : vérifier rôle, nom, état et comportement au clavier', tous('[role="tablist"], [role="tab"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="menubar"], [role="combobox"], [role="listbox"], [role="slider"], [role="switch"], [role="tree"], [role="grid"], [aria-expanded], [aria-haspopup]:not([aria-haspopup="false"])').filter(visible));
  lister('7.5', 'messages-statut', 'Zones de messages de statut : vérifier que chaque message est restitué (role status, alert, log, progressbar)', tous('[role="status"], [role="alert"], [role="log"], [role="progressbar"], [aria-live]:not([aria-live="off"])'));

  // 8.2 — Code valide : identifiants dupliqués (le reste passe par le validateur du W3C)
  const parId = new Map();
  for (const el of tous('[id]')) {
    const id = el.id;
    if (!id) continue;
    // Un même id est permis dans deux shadow DOM différents.
    const cle = `${racines.indexOf(el.getRootNode())}#${id}`;
    parId.set(cle, [...(parId.get(cle) || []), el]);
  }
  const doublons = [...parId.values()].filter((l) => l.length > 1).flat();
  nonConformes('8.2', 'id-dupliques', 'Attributs id en double : le code n’est pas valide', doublons);

  // 8.7 / 8.8 — Changements de langue
  const langPage = (lang || document.body?.getAttribute('lang') || '').trim().toLowerCase().split('-')[0];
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
    aVerifier('8.7', 'changements-langue', 'Aucun changement de langue indiqué : vérifier qu’aucun passage n’est en langue étrangère.');
    sansObjet(['8.8'], true, 'Aucun changement de langue n’est indiqué.');
  } else if (!nonConformes('8.8', 'lang-invalide', 'Code de langue invalide', avecLang.filter((e) => (e.getAttribute('lang') || e.getAttribute('xml:lang') || '').trim() && !langValide((e.getAttribute('lang') || e.getAttribute('xml:lang')).trim())))) {
    conforme('8.8', 'lang-invalide', 'Les codes de langue sont bien formés : vérifier qu’ils sont pertinents.');
  }

  // 8.10 — Sens de lecture
  const avecDir = tous('[dir]', document.body);
  if (avecDir.length && !nonConformes('8.10', 'dir-invalide', 'Attribut dir avec une valeur autre que rtl ou ltr', avecDir.filter((e) => !['rtl', 'ltr', 'auto'].includes(e.getAttribute('dir').trim().toLowerCase())))) {
    lister('8.10', 'dir-auto', 'Attribut dir="auto", valide en HTML mais hors des valeurs rtl et ltr citées par le RGAA : à apprécier', avecDir.filter((e) => e.getAttribute('dir').trim().toLowerCase() === 'auto'));
    lister('8.10', 'dir-a-verifier', 'Changements du sens de lecture : vérifier leur pertinence', avecDir.filter((e) => e.getAttribute('dir').trim().toLowerCase() !== 'auto'));
  }
  const ecritsDroiteGauche = tous('*', document.body).filter((e) => !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) && Array.from(e.childNodes).some((n) => n.nodeType === 3 && /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(n.data)));
  lister('8.10', 'droite-gauche-sans-dir', 'Textes en arabe ou en hébreu sans parent dir="rtl"', ecritsDroiteGauche.filter((e) => !e.closest('[dir="rtl" i], [dir="auto" i]')));
  sansObjet(['8.10'], !avecDir.length && !html.hasAttribute('dir') && !ecritsDroiteGauche.length, 'Aucun attribut dir et aucun texte qui se lit de droite à gauche.');

  // 9.2 — Structure : un seul <main> visible, puis zones d'en-tête, navigation et pied
  const mains = tous('main, [role="main"]').filter(visible);
  if (!estHtml5) {
    sansObjet(['9.2'], true, 'Le type de document déclaré n’est pas HTML5 (cas particulier du 9.2).');
  } else if (mains.length === 0) {
    constat({ critere: '9.2', statut: 'NC', regle: 'main-absent', message: 'Aucune zone de contenu principal structurée par une balise <main> visible.', elements: [] });
  } else if (mains.length > 1) {
    nonConformes('9.2', 'main-multiple', 'Plusieurs balises <main> visibles', mains);
  }
  if (estHtml5) lister('9.2', 'regions', 'Zones de la page : vérifier que l’en-tête est dans <header>, les navigations principale et secondaires dans <nav> (et seulement elles), le pied dans <footer>', tous('header, nav, main, footer, [role="banner"], [role="navigation"], [role="main"], [role="contentinfo"]').filter(visible));

  // 9.3 / 9.4 — Listes et citations
  lister('9.3', 'listes', 'Listes : vérifier qu’elles sont bien balisées, et qu’aucun contenu présenté comme une liste n’a été oublié', tous('ul, ol, dl, [role="list"]').filter(visible));
  lister('9.4', 'citations', 'Citations : vérifier qu’elles sont balisées avec <q> ou <blockquote>', tous('q, blockquote').filter(visible));
  const GUILLEMETS = /«[^»]{15,}»|“[^”]{15,}”|"[^"]{15,}"/;
  lister('9.4', 'guillemets', 'Textes entre guillemets hors de <q> et <blockquote> : vérifier s’il s’agit de citations', tous('p, li, dd, td, div, span', document.body).filter((e) => GUILLEMETS.test(texte(e)) && !e.closest('q, blockquote') && !Array.from(e.children).some((x) => GUILLEMETS.test(texte(x))) && visible(e)));

  // 10.1 — Balises et attributs de présentation
  const balisesPresentation = tous('basefont, big, blink, center, font, marquee, s, strike, tt', document.body);
  const ATTRS = ['align', 'alink', 'background', 'bgcolor', 'border', 'cellpadding', 'cellspacing', 'char', 'charoff', 'clear', 'compact', 'color', 'frameborder', 'hspace', 'link', 'marginheight', 'marginwidth', 'text', 'valign', 'vlink', 'vspace'];
  const horsSvg = (e) => !e.closest('svg, math');
  const attributsPresentation = [
    ...tous(ATTRS.map((a) => `[${a}]`).join(', '), document.body),
    ...tous('[size]:not(select)', document.body),
    ...tous('[width]:not(img):not(object):not(embed):not(canvas):not(svg):not(source), [height]:not(img):not(object):not(embed):not(canvas):not(svg):not(source)', document.body),
  ].filter((e) => horsSvg(e) && !e.localName.includes('-') && !(e instanceof HTMLUnknownElement)); // les attributs d'un composant web lui appartiennent
  nonConformes('10.1', 'balises-presentation', 'Balises de présentation (font, center, big, s, strike, tt…)', balisesPresentation);
  nonConformes('10.1', 'attributs-presentation', 'Attributs de présentation (align, bgcolor, border, width, height…)', [...new Set(attributsPresentation)]);

  // 11.x — Formulaires
  const champs = tous('input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"]), select, textarea, [role="textbox"], [role="combobox"], [role="listbox"], [role="searchbox"], [role="spinbutton"], [role="slider"], [role="checkbox"], [role="radio"], [role="switch"]').filter((c) => visible(c) || ['checkbox', 'radio'].includes(c.type));
  const etiquette = (c) => {
    const labels = c.labels ? Array.from(c.labels) : [];
    return labels.map(texteVisible).join(' ').trim();
  };
  const CHAMPS = 'input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"]), select, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="searchbox"], [role="spinbutton"], [role="slider"], [role="checkbox"], [role="radio"], [role="switch"], [role="progressbar"], progress, meter, output';
  const nbChamps = tous(CHAMPS).length;
  sansObjet(['11.1', '11.2', '11.3', '11.4', '11.5', '11.6', '11.7', '11.8', '11.10', '11.11', '11.12', '11.13'], !nbChamps, 'La page n’a aucun champ de formulaire.');
  sansObjet(['11.5', '11.6', '11.7'], nbChamps === 1, 'La page n’a qu’un champ de formulaire : aucun regroupement à faire.');
  if (champs.length) {
    const sansNom = champs.filter((c) => !nomAria(c) && !(c.getAttribute('title') || '').trim());
    nonConformes('11.1', 'placeholder-seul', 'Champ dont la seule indication est son placeholder, qui n’est pas une étiquette', sansNom.filter((c) => c.getAttribute('placeholder') && !(c.labels && c.labels.length)));
    lister('11.1', 'label-sans-for', 'Champs placés dans un <label> sans attribut for : le test 11.1.1 demande cet attribut', sansNom.filter((c) => c.labels && c.labels.length && !Array.from(c.labels).some((l) => l.htmlFor)));
    nonConformes('11.2', 'champ-nom-visible', 'Champ dont le nom accessible (aria-label, aria-labelledby) ne contient pas l’étiquette visible', champs.filter((c) => !nomContientVisible(c, etiquette(c))));
    lister('11.2', 'etiquettes', 'Étiquettes : vérifier que chacune indique la fonction exacte du champ', champs);
    lister('11.3', 'etiquettes-coherentes', 'Champs : vérifier que les champs de même fonction ont la même étiquette, dans la page et sur le site', champs);
    lister('11.4', 'etiquettes-accolees', 'Champs : vérifier que chaque étiquette est visuellement accolée à son champ', champs);
    lister('11.10', 'controle-saisie', 'Champs : vérifier l’indication des champs obligatoires et des formats attendus, avant la saisie et en cas d’erreur', champs);
    lister('11.11', 'suggestions', 'Contrôle de saisie : vérifier que des exemples ou suggestions de correction sont proposés en cas d’erreur', champs);
    lister('11.12', 'donnees-sensibles', 'Formulaires : si ils transmettent des données personnelles, financières ou juridiques, vérifier qu’on peut les modifier, vérifier ou confirmer', tous('form').filter((f) => champs.some((c) => f.contains(c))));
    const PERSO = /(^|[^a-z])(nom|name|prenom|first|last|family|given|mail|courriel|tel|phone|mobile|adresse|address|street|rue|postal|zip|cp|ville|city|pays|country|naissance|birth|bday|societe|company|organization)([^a-z]|$)/i;
    lister('11.13', 'autocomplete-manquant', 'Champs qui semblent recueillir des données personnelles sans attribut autocomplete utile (absent, on ou off) : vérifier s’il en faut un', champs.filter((c) => !/^(on|off)?$/i.test((c.getAttribute('autocomplete') || '').trim()) ? false : (['email', 'tel'].includes(c.type) || PERSO.test(`${c.name || ''} ${c.id || ''} ${etiquette(c)}`))));
    // 11.5 — Cases et boutons radio de même nom hors de tout regroupement
    const parNom = new Map();
    for (const c of champs.filter((c) => ['radio', 'checkbox'].includes(c.type) && c.name)) parNom.set(c.name, [...(parNom.get(c.name) || []), c]);
    const isoles = [...parNom.values()].filter((l) => l.length > 1 && !l[0].closest('fieldset, [role="group"], [role="radiogroup"]')).flat();
    const regroupe = (c) => c.closest('fieldset, [role="group"], [role="radiogroup"]') !== null;
    const casesIsolees = champs.filter((c) => (['radio', 'checkbox'].includes(c.type) || ['radio', 'checkbox'].includes(c.getAttribute('role'))) && !regroupe(c) && !isoles.includes(c));
    if (casesIsolees.length > 1) lister('11.5', 'cases-isolees', 'Cases à cocher ou boutons radio hors de tout regroupement : vérifier s’ils répondent à une même question', casesIsolees);
    if (isoles.length || casesIsolees.length > 1) lister('11.6', 'groupes-sans-legende', 'Cases ou boutons radio sans regroupement : s’ils répondent à une même question, vérifier qu’une légende leur est associée', [...isoles, ...casesIsolees]);
    lister('11.5', 'regroupements-manquants', 'Cases à cocher ou boutons radio de même nom, non regroupés (fieldset ou role="group") : vérifier s’ils doivent l’être', isoles);
    lister('11.5', 'regroupements', 'Regroupements de champs : vérifier que les champs de même nature sont regroupés', tous('fieldset, [role="group"], [role="radiogroup"]').filter((g) => champs.some((c) => g.contains(c))));
  }
  // 11.6 / 11.7 — Légendes des regroupements
  const groupes = tous('fieldset, [role="group"], [role="radiogroup"]').filter((g) => champs.some((c) => g.contains(c)));
  if (groupes.length) {
    const legende = (g) => {
      const l = g.tagName === 'FIELDSET' ? g.querySelector(':scope > legend') : null;
      return l ? texte(l) : '';
    };
    const champsDe = (g) => champs.filter((c) => g.contains(c));
    const sansLegende = groupes.filter((g) => !legende(g) && (g.tagName === 'FIELDSET' || !nomAria(g)));
    // Un seul champ n'est pas un regroupement ; un fieldset autour de tout le formulaire n'en est un que pour des cases.
    const aApprecier = sansLegende.filter((g) => {
      const cs = champsDe(g);
      const cases = cs.filter((c) => ['radio', 'checkbox'].includes(c.type));
      const formulaire = g.closest('form');
      return (
        cs.length < 2 ||
        nomAria(g) ||
        cs.every((c) => nomAria(c) || c.getAttribute('title') || c.getAttribute('aria-describedby')) ||
        (cases.length < 2 && (!formulaire || champsDe(formulaire).length === cs.length))
      );
    });
    const nc = sansLegende.filter((g) => !aApprecier.includes(g));
    if (!nonConformes('11.6', 'regroupement-sans-legende', 'Regroupement de champs sans légende (legend, ou aria-label et aria-labelledby avec role="group")', nc) && !aApprecier.length) {
      conforme('11.6', 'regroupement-sans-legende', 'Chaque regroupement de champs a une légende.');
    }
    lister('11.6', 'regroupement-a-apprecier', 'Regroupements sans legend qui n’en demandent peut-être pas (champ unique, formulaire entier, étiquettes complètes) ou nommés par ARIA', aApprecier);
    lister('11.7', 'legendes', 'Légendes des regroupements : vérifier leur pertinence', groupes.filter((g) => !sansLegende.includes(g) || nomAria(g)));
  }
  sansObjet(['11.7'], nbChamps > 1 && !existe('fieldset, [role="group"], [role="radiogroup"]'), 'Aucun regroupement de champs n’est déclaré, donc aucune légende.');
  // 11.8 — Listes de choix
  const selects = tous('select').filter(visible);
  if (selects.length) {
    nonConformes('11.8', 'optgroup-sans-label', 'Groupe d’options (optgroup) sans attribut label', tous('optgroup').filter((o) => !(o.getAttribute('label') || '').trim()));
    lister('11.8', 'listes-choix', 'Listes de choix : vérifier que les options de même nature sont regroupées (optgroup) avec un label pertinent', selects);
  }
  sansObjet(['11.8'], nbChamps > 0 && !existe('select, datalist, [role="listbox"], [role="combobox"]'), 'La page n’a aucune liste de choix.');
  // 11.9 — Nom accessible des boutons contenant l'intitulé visible
  const boutons = tous('button, [role="button"], input[type="submit"], input[type="reset"], input[type="button"]').filter((b) => visible(b) && !masqueAT(b));
  nonConformes('11.9', 'bouton-nom-visible', 'Bouton dont le nom accessible (aria-label, aria-labelledby) ne contient pas l’intitulé visible', boutons.filter((b) => !nomContientVisible(b, b.tagName === 'INPUT' ? b.value : texteVisible(b))));
  lister('11.9', 'boutons', 'Boutons : vérifier que chaque intitulé est pertinent', boutons);
  sansObjet(['11.9'], !existe('button, [role="button"], input[type="submit"], input[type="reset"], input[type="button"], input[type="image"]'), 'La page n’a aucun bouton.');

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
  lister('13.3', 'documents-telechargement', 'Documents bureautiques en téléchargement : vérifier qu’ils sont accessibles ou qu’une version accessible existe', liens.filter((a) => a.hasAttribute('download') || BUREAUTIQUE.test(a.getAttribute('href') || '') || /\b(pdf|docx?|word|xlsx?|excel|odt|ods|pptx?|powerpoint|epub)\b|t[ée]l[ée]charger/i.test(`${texte(a)} ${nomAria(a) || ''} ${a.getAttribute('title') || ''}`)));
  sansObjet(['13.3'], !existe('a[href], area[href], button, form, [role="link"], [role="button"]'), 'La page n’a aucun lien ni bouton de téléchargement.');

  return {
    constats,
    zones,
    infos: { url: location.href, origine: self.origin, cadresEnfants: window.length, masque: window !== window.top && (innerWidth <= 2 || innerHeight <= 2) },
  };
})()

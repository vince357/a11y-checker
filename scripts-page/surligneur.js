// Script exécuté DANS la page auditée par l'extension (JavaScript navigateur pur, non compilé).
// Met en évidence un élément signalé : défilement, cadre, étiquette et focus si possible.
(() => {
  if (window.__a11yc) return;
  const COULEURS = { NC: '#c00030', AV: '#b35900', C: '#147a14', NA: '#555', zone: '#5a2ca0' };
  const calques = [];

  const effacer = () => {
    while (calques.length) calques.pop().remove();
  };

  const encadrer = (el, libelle, couleur, numero) => {
    const r = el.getBoundingClientRect();
    const cadre = document.createElement('div');
    cadre.setAttribute('aria-hidden', 'true');
    cadre.dataset.a11ycCalque = '';
    Object.assign(cadre.style, {
      position: 'absolute',
      left: `${r.left + window.scrollX - 4}px`,
      top: `${r.top + window.scrollY - 4}px`,
      width: `${Math.max(r.width, 8) + 8}px`,
      height: `${Math.max(r.height, 8) + 8}px`,
      border: `3px solid ${couleur}`,
      outline: '2px solid #fff',
      boxShadow: `0 0 0 6px ${couleur}40`,
      borderRadius: '4px',
      zIndex: '2147483646',
      pointerEvents: 'none',
      boxSizing: 'border-box',
    });
    const etiquette = document.createElement('div');
    // En haut de page, l'étiquette passe à l'intérieur du cadre pour rester visible.
    const dedans = r.top + window.scrollY < 20;
    etiquette.textContent = numero ? `${numero}. ${libelle}` : libelle;
    Object.assign(etiquette.style, {
      position: 'absolute',
      left: '-3px',
      ...(dedans ? { top: '0' } : { bottom: '100%' }),
      background: couleur,
      color: '#fff',
      font: 'bold 12px/1.4 system-ui, sans-serif',
      padding: '1px 6px',
      whiteSpace: 'nowrap',
      maxWidth: '420px',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      borderRadius: '3px 3px 0 0',
    });
    cadre.append(etiquette);
    document.body.append(cadre);
    calques.push(cadre);
  };

  const trouver = (selecteur) => {
    try {
      const direct = document.querySelector(selecteur);
      if (direct) return direct;
      // Sinon, l'élément est peut-être dans un shadow DOM ouvert.
      const racines = [document];
      for (let i = 0; i < racines.length; i++) {
        for (const el of racines[i].querySelectorAll('*')) {
          if (!el.shadowRoot) continue;
          const trouve = el.shadowRoot.querySelector(selecteur);
          if (trouve) return trouve;
          racines.push(el.shadowRoot);
        }
      }
    } catch {
      // sélecteur inattendu
    }
    return null;
  };

  const focusable = (el) =>
    el.matches('a[href], button, input, select, textarea, iframe, [tabindex]:not([tabindex="-1"]), summary, [contenteditable="true"]') &&
    !el.disabled;

  // ── Outils de l'auditeur ──────────────────────────────────────────────
  /** Styles désactivés (10.2, 10.3) : feuilles de style, styles en ligne et feuilles adoptées. */
  let sansStyles = null;
  const basculerStyles = () => {
    effacer();
    if (sansStyles) {
      for (const f of sansStyles.feuilles) f.disabled = false;
      for (const [el, style] of sansStyles.enLigne) el.setAttribute('style', style);
      document.adoptedStyleSheets = sansStyles.adoptees;
      sansStyles = null;
      return false;
    }
    sansStyles = {
      feuilles: Array.from(document.styleSheets).filter((f) => !f.disabled),
      enLigne: Array.from(document.querySelectorAll('[style]'))
        .filter((el) => !el.closest('[data-a11yc-calque], [data-a11yc-tab]'))
        .map((el) => [el, el.getAttribute('style')]),
      adoptees: document.adoptedStyleSheets || [],
    };
    for (const f of sansStyles.feuilles) f.disabled = true;
    for (const [el] of sansStyles.enLigne) el.removeAttribute('style');
    document.adoptedStyleSheets = [];
    return true;
  };

  /** Ordre de tabulation (12.8) : pastilles numérotées et trajet du focus. */
  let calquesTab = [];
  const SELECTEUR_FOCUS = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, audio[controls], video[controls], [contenteditable=""], [contenteditable="true"], [tabindex]';
  const sequenceTabulation = () => {
    const els = Array.from(document.querySelectorAll(SELECTEUR_FOCUS)).filter((el) => {
      if (el.disabled || el.closest('[inert]') || el.closest('[data-a11yc-calque], [data-a11yc-tab]')) return false;
      const t = el.getAttribute('tabindex');
      if (t !== null && Number(t) < 0) return false;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.visibility !== 'hidden' && s.display !== 'none' && (r.width > 0 || r.height > 0);
    });
    const positifs = els.filter((el) => el.tabIndex > 0).sort((x, y) => x.tabIndex - y.tabIndex);
    return [...positifs, ...els.filter((el) => !(el.tabIndex > 0))];
  };
  const basculerTabulation = () => {
    if (calquesTab.length) {
      while (calquesTab.length) calquesTab.pop().remove();
      return false;
    }
    const sequence = sequenceTabulation();
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.dataset.a11ycTab = '';
    const largeur = document.documentElement.scrollWidth;
    const hauteur = document.documentElement.scrollHeight;
    Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', width: `${largeur}px`, height: `${hauteur}px`, pointerEvents: 'none', zIndex: '2147483645' });
    const points = [];
    sequence.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const x = r.left + window.scrollX;
      const y = r.top + window.scrollY;
      points.push(`${x + 11},${y + 11}`);
      const pastille = document.createElement('div');
      pastille.setAttribute('aria-hidden', 'true');
      pastille.dataset.a11ycTab = '';
      pastille.textContent = String(i + 1);
      pastille.title = el.tabIndex > 0 ? `tabindex="${el.tabIndex}"` : '';
      Object.assign(pastille.style, {
        position: 'absolute', left: `${x}px`, top: `${y}px`, minWidth: '22px', height: '22px', padding: '0 4px',
        borderRadius: '11px', boxSizing: 'border-box', background: el.tabIndex > 0 ? '#b35900' : '#0b57d0', color: '#fff',
        font: 'bold 12px/22px system-ui, sans-serif', textAlign: 'center', zIndex: '2147483646', pointerEvents: 'none',
        outline: '2px solid #fff',
      });
      document.body.append(pastille);
      calquesTab.push(pastille);
    });
    const trajet = document.createElementNS(svgNS, 'polyline');
    trajet.setAttribute('points', points.join(' '));
    trajet.setAttribute('fill', 'none');
    trajet.setAttribute('stroke', '#0b57d0');
    trajet.setAttribute('stroke-width', '2');
    trajet.setAttribute('stroke-dasharray', '6 4');
    trajet.setAttribute('opacity', '0.7');
    svg.append(trajet);
    document.body.append(svg);
    calquesTab.push(svg);
    return sequence.length;
  };

  window.__a11yc = {
    basculerStyles,
    basculerTabulation,
    /** Montre un seul élément. Renvoie false s'il est introuvable ou invisible. */
    montrer(selecteur, libelle, type) {
      effacer();
      const el = trouver(selecteur);
      if (!el) return { trouve: false };
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const visible = r.width > 0 || r.height > 0;
      if (visible) encadrer(el, libelle, COULEURS[type] || COULEURS.zone);
      if (focusable(el)) el.focus({ preventScroll: true });
      return { trouve: true, visible };
    },
    /** Montre plusieurs éléments à la fois, numérotés à partir de debut + 1. */
    toutMontrer(liste, debut = 0) {
      effacer();
      let n = debut;
      for (const { selecteur, libelle, type } of liste) {
        const el = trouver(selecteur);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        encadrer(el, libelle, COULEURS[type] || COULEURS.zone, ++n);
      }
      return n - debut;
    },
    effacer,
  };
})();

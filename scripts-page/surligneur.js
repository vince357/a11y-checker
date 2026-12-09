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
      return document.querySelector(selecteur);
    } catch {
      return null;
    }
  };

  const focusable = (el) =>
    el.matches('a[href], button, input, select, textarea, iframe, [tabindex]:not([tabindex="-1"]), summary, [contenteditable="true"]') &&
    !el.disabled;

  window.__a11yc = {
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
    /** Montre plusieurs éléments à la fois, numérotés. */
    toutMontrer(liste) {
      effacer();
      let n = 0;
      for (const { selecteur, libelle, type } of liste) {
        const el = trouver(selecteur);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        encadrer(el, libelle, COULEURS[type] || COULEURS.zone, ++n);
      }
      return n;
    },
    effacer,
  };
})();

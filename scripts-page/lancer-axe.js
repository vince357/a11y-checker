// Script exécuté DANS chaque document audité, après axe.min.js et controles-maison.js.
// Définit window.__a11ycAxe(regles) : lance axe-core sur ce seul document (chaque iframe est analysée
// à part) et renvoie des résultats sérialisables, repérés avec les mêmes sélecteurs que les contrôles maison.
(() => {
  window.__a11ycAxe = async (regles) => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'rule', values: regles },
      resultTypes: ['violations', 'incomplete', 'passes'],
      iframes: false,
      elementRef: true,
    });
    const noeud = (n, reperer) => ({ target: reperer && n.element && window.__a11ycReperer ? [window.__a11ycReperer(n.element)] : n.target, html: n.html });
    const garder = (liste, reperer) => liste.map((x) => ({ id: x.id, help: x.help, nodes: x.nodes.map((n) => noeud(n, reperer)) }));
    return { violations: garder(r.violations, true), incomplete: garder(r.incomplete, true), passes: garder(r.passes, false) };
  };
})();

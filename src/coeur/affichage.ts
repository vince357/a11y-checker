/**
 * Chrome échappe < et > dans les valeurs d'attribut quand il sérialise le DOM (outerHTML).
 * On les rétablit pour afficher un extrait de code lisible.
 */
export function codeLisible(html: string): string {
  return html.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

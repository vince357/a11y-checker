import type { Couverture } from '../types.js';
/**
 * Chrome échappe < et > dans les valeurs d'attribut quand il sérialise le DOM (outerHTML).
 * On les rétablit pour afficher un extrait de code lisible.
 */
export function codeLisible(html: string): string {
  return html.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** Ce que l'outil sait faire pour un critère : affiché pour que l'auditeur sache s'il doit intervenir. */
export const VERIFICATION: Record<Couverture, { libelle: string; detail: string }> = {
  auto: { libelle: 'Automatique', detail: 'L’outil conclut seul : conforme, non conforme ou non applicable.' },
  partielle: { libelle: 'Semi-automatique', detail: 'L’outil prouve les non-conformités qu’il trouve ; sans elles, votre validation est nécessaire.' },
  'nc-seulement': { libelle: 'Détection partielle', detail: 'L’outil ne repère que certaines non-conformités ; le reste du critère est à vérifier à la main.' },
  manuelle: { libelle: 'Assisté', detail: 'L’outil repère les éléments concernés ; leur jugement vous revient.' },
  aucune: { libelle: 'Manuel', detail: 'L’outil ne teste pas ce critère : intervention humaine entièrement.' },
};

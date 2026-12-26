import type { Constat, ElementInfo, Referentiel, ZoneManuelle } from '../types.js';
import { traduireAxe, type ResultatsAxe } from './axe.js';

/** Ce que controles-maison.js renvoie pour un document. */
export interface ResultatMaison {
  constats: Constat[];
  zones: ZoneManuelle[];
  infos: { url: string; origine: string; cadresEnfants: number; masque: boolean };
}

/** Analyse d'un document : la page elle-même (cadre 0) ou l'une de ses iframes. */
export interface AnalyseCadre {
  cadre: number;
  maison: ResultatMaison;
  axe: ResultatsAxe;
}

export interface Assemblage {
  constats: Constat[];
  zones: ZoneManuelle[];
  /** Nombre d'iframes analysées, et nombre d'iframes auxquelles l'outil n'a pas eu accès. */
  cadres: { analyses: number; inaccessibles: number };
}

/** Critères qui portent sur la page entière : ils se jugent sur le document principal, pas dans ses iframes. */
const CRITERES_DE_PAGE = new Set(['8.1', '8.3', '8.4', '8.5', '8.6', '9.2', '10.4', '12.7', '13.1', '13.9']);
/** L'existence des cadres se lit dans la page elle-même. */
const CRITERES_DES_CADRES = new Set(['2.1', '2.2']);

/**
 * Réunit l'analyse de la page et celle de ses iframes.
 *
 * - dans une iframe d'une autre origine (contenu tiers), une non-conformité devient « à vérifier » :
 *   l'auditeur décide si ce contenu relève du site ;
 * - un « non applicable » n'est gardé que si toutes les iframes le confirment et ont pu être lues.
 */
export function assembler(analyses: AnalyseCadre[], ref: Referentiel): Assemblage {
  const principal = analyses.find((a) => a.cadre === 0);
  if (!principal) throw new Error('la page n’a pas pu être analysée.');
  const cadres = analyses.filter((a) => a !== principal);
  const lus = cadres.filter((a) => !a.maison.infos.masque);
  // Chaque document annonce ses cadres enfants : la différence avec ceux analysés donne les inaccessibles.
  const attendus = analyses.reduce((n, a) => n + a.maison.infos.cadresEnfants, 0);
  const inaccessibles = Math.max(0, attendus - cadres.length);

  const constats = [...principal.maison.constats, ...traduireAxe(principal.axe, ref)];
  const zones = [...principal.maison.zones];
  const absences = lus.map((a) => new Set(a.maison.constats.filter((c) => c.statut === 'NA').map((c) => c.critere)));

  for (const a of lus) {
    const { url, origine } = a.maison.infos;
    const tiers = origine !== principal.maison.infos.origine;
    const situer = (el: ElementInfo): ElementInfo => ({ ...el, cadre: a.cadre, urlCadre: url });
    for (const c of [...a.maison.constats, ...traduireAxe(a.axe, ref)]) {
      if (CRITERES_DE_PAGE.has(c.critere) || c.statut === 'NA' || (c.statut === 'AV' && !c.elements.length)) continue;
      constats.push({
        ...c,
        statut: tiers && c.statut === 'NC' ? 'AV' : c.statut,
        message: `${tiers ? 'Dans une iframe d’un autre site' : 'Dans une iframe'} : ${c.message}`,
        elements: c.elements.map(situer),
      });
    }
    for (const z of a.maison.zones) {
      if (z.criteres.some((id) => CRITERES_DE_PAGE.has(id))) continue;
      zones.push({ ...z, element: z.element && situer(z.element), details: { ...z.details, iframe: url.slice(0, 200) } });
    }
  }

  const retenus = constats.flatMap((c): Constat[] => {
    if (c.statut !== 'NA' || CRITERES_DE_PAGE.has(c.critere)) return [c];
    if (!absences.every((s) => s.has(c.critere))) return [];
    if (inaccessibles && !CRITERES_DES_CADRES.has(c.critere)) {
      return [{ ...c, statut: 'AV', message: `${c.message} Mais ${inaccessibles} iframe(s) n’ont pas pu être analysées.` }];
    }
    return [c];
  });
  // Un « conforme » automatique ne tient pas non plus si une partie du contenu n'a pas été lue.
  if (inaccessibles) {
    for (const critere of ref.criteres.filter((c) => c.couverture === 'auto' && !CRITERES_DE_PAGE.has(c.id) && !CRITERES_DES_CADRES.has(c.id))) {
      if (retenus.some((c) => c.critere === critere.id && c.statut === 'C')) {
        retenus.push({ critere: critere.id, statut: 'AV', source: 'maison', regle: 'cadres-inaccessibles', message: `${inaccessibles} iframe(s) n’ont pas pu être analysées : à vérifier à la main.`, elements: [] });
      }
    }
  }
  return { constats: retenus, zones, cadres: { analyses: lus.length, inaccessibles } };
}

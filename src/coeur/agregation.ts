import type { Constat, Referentiel, ResultatCritere, Statut, ZoneManuelle } from '../types.js';
import { lienCritere } from './referentiel.js';

/**
 * Calcule le statut de chaque critère à partir des constats et des zones manuelles.
 *
 * - une non-conformité suffit à rendre le critère NC ;
 * - sinon, un doute (résultat incomplet ou zone à examiner) le passe en AV ;
 * - un critère n'est déclaré C automatiquement que si sa couverture est « auto » ;
 * - il n'est NA que si un contrôle a prouvé l'absence d'élément concerné (constat « NA ») ;
 * - si rien n'a été repéré, sans preuve d'absence, il reste AV : ne rien trouver ne prouve rien ;
 * - un critère que l'outil ne teste pas (couverture « aucune »), ou dont il ne sait prouver qu'une
 *   non-conformité (« nc-seulement ») sans en avoir trouvé, reste NT, non testé.
 */
export function agreger(ref: Referentiel, constats: Constat[], zones: ZoneManuelle[]): ResultatCritere[] {
  return ref.criteres.map((critere) => {
    const cs = constats.filter((c) => c.critere === critere.id);
    const nbZones = zones.filter((z) => z.criteres.includes(critere.id)).length;
    let statut: Statut;
    if (cs.some((c) => c.statut === 'NC')) statut = 'NC';
    else if (cs.some((c) => c.statut === 'AV') || nbZones > 0) statut = 'AV';
    else if (critere.couverture === 'nc-seulement' || critere.couverture === 'aucune') statut = 'NT';
    else if (cs.some((c) => c.statut === 'C')) statut = critere.couverture === 'auto' ? 'C' : 'AV';
    else if (cs.some((c) => c.statut === 'NA')) statut = 'NA';
    else statut = 'AV';
    return { ...critere, statut, lien: lienCritere(ref, critere), constats: cs, zones: nbZones };
  });
}

/**
 * Statut d'ensemble d'un groupe de critères (une thématique) :
 *
 * - un seul critère NC rend l'ensemble NC ;
 * - sinon, un critère à vérifier, puis un critère non testé, l'empêchent d'être conclu ;
 * - une fois tout tranché, il est C ; les critères NA ne comptent pas, sauf si tous le sont.
 */
export function statutEnsemble(statuts: Statut[]): Statut {
  return (['NC', 'AV', 'NT', 'C'] as const).find((s) => statuts.includes(s)) ?? 'NA';
}

# Comparatif avec RGAA Checker (Arneo)

[RGAA Checker](https://github.com/arneoio/rgaa-checker) (branche `release`, v0.28) est une extension
Chrome et Firefox de pré-audit RGAA, sous licence Apache-2.0. C'est l'outil de référence pour a11y-checker :
il doit faire au moins aussi bien.

**Pas de reprise de code.** Pour que tout a11y-checker reste sous 0BSD, rien n'est copié de RGAA Checker :
les contrôles sont réécrits à partir du texte du RGAA. Seules les idées de fonctionnalités sont reprises.

## Fonctionnalités (décembre 2026)

| Fonctionnalité | RGAA Checker | a11y-checker |
|---|---|---|
| Liste des 106 critères avec leurs tests | oui | oui (v0.5) |
| Critères traités | ~59 (dont environ la moitié en simple repérage) | 66 en v0.6 (7 automatiques, 19 semi-automatiques, 13 en détection partielle, 27 assistés) |
| Type de vérification affiché pour chaque critère | non | oui (v0.6) |
| Personnes impactées et exemple concret pour chaque critère | non | oui (v0.6.1) |
| Moteur | contrôles maison | axe-core (traduit) + contrôles maison |
| Interface | onglet des outils de développement | onglet des outils de développement + panneau latéral |
| Statuts | C, NC, NA, NT | C, NC, NA, NT, et « à vérifier » quand des éléments sont repérés |
| Taux de conformité | oui, seulement quand tout est évalué | oui, signalé provisoire tant qu'il reste des critères à traiter (v0.5) |
| Filtres par statut, navigation par thématique | oui | oui (v0.5) |
| Décision manuelle sur un critère, mémorisée par URL | oui | oui, avec une note |
| Qualification élément par élément (image décorative ou informative, verdict, note) | non | oui |
| Mise en avant des éléments d'un critère | oui, avec atténuation du reste de la page | « Montrer » et « Encadrer tous les éléments » |
| Ouvrir l'élément dans l'inspecteur | oui | oui |
| Export | presse-papiers vers la grille officielle (B4) | copie vers la grille Accessiblement ou Access42 (E4) ou officielle (D4), par page ou par critère, et deux exports CSV |
| Désactiver les CSS, zoom 200 % | oui | oui (v0.7) |
| Ordre de tabulation dessiné dans la page | non | oui (v0.7) |
| Synthèse multi-pages par domaine | oui | non : le travail reste page par page |
| Différences entre deux chargements | oui, dans la console | non |
| Rapport HTML d'archive (ligne de commande) | non | oui |

## Plan

1. **v0.5** : les 106 critères avec leurs tests, le statut NT, le taux de conformité, les filtres,
   la navigation par thématique et la copie vers la grille d'audit.
2. **v0.6** : une trentaine de critères vérifiés ou repérés (tableaux 5.x, langue et sens de lecture 8.2,
   8.7, 8.8, 8.10, structure 9.2 à 9.4, présentation 10.1, formulaires 11.x, téléchargements 13.3,
   légendes 1.9, cadres 2.2, médias 4.x, liens 6.1) et « tout surligner » pour chaque critère.
3. **v0.7** : outils d'auditeur (désactiver les CSS pour 10.2 et 10.3, zoom 200 % pour 10.4, ordre de
   tabulation et focus pour 10.7).

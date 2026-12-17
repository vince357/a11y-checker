# Composants tiers

Le code d'a11y-checker est sous licence [0BSD](LICENSE) : faites-en ce que vous voulez, sans obligation.

Les extensions embarquent un composant tiers, distribué **sans modification** sous sa propre licence :

| Composant | Fichier dans l'extension | Licence | Source |
|---|---|---|---|
| [axe-core](https://github.com/dequelabs/axe-core) (Deque Systems) | `page/axe.min.js`, traduction `page/axe-fr.js` | [MPL-2.0](https://www.mozilla.org/MPL/2.0/) | https://github.com/dequelabs/axe-core |

La licence MPL-2.0 s'applique fichier par fichier : elle couvre uniquement les fichiers d'axe-core,
pas le reste du projet. Son texte et celui des composants qu'axe-core inclut sont livrés dans chaque
extension, dossier `licences/`.

Les intitulés des critères et des tests proviennent du [RGAA](https://accessibilite.numerique.gouv.fr/),
référentiel publié par la DINUM, dans sa version JSON
([DISIC/RGAA, v4.1/JSON/criteres.json](https://github.com/DISIC/RGAA/blob/master/v4.1/JSON/criteres.json),
mise à jour du 6 février 2023), réutilisée sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
Les textes sont débarrassés de leur balisage Markdown, sans autre modification. Ce projet n'est ni affilié à la DINUM ni validé par elle.

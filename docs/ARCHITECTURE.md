# Architecture

## Principes

1. **Hors ligne.** Tout s'exécute sur la machine de l'auditeur : dans son navigateur pour l'extension,
   dans un Chromium headless piloté par Playwright pour la ligne de commande. axe-core est embarqué ;
   aucune donnée ne sort de la machine.
2. **DOM rendu, pas HTML brut.** Les pages sont chargées dans un vrai navigateur, qui exécute le
   JavaScript (React, Vue…). C'est ce qui permet les captures d'éléments.
3. **Le référentiel est une donnée, pas du code.** Chaque version du RGAA vit dans son dossier
   `referentiels/rgaa-<version>/`. Passer au RGAA 5 revient à ajouter un dossier et une table de correspondance.
4. **Pas de faux positifs.** Un critère n'est déclaré conforme automatiquement que si un test
   automatique suffit à conclure (`couverture: "auto"`). Dans le doute : « à vérifier ».
5. **Ne rien trouver ne prouve rien.** « Non applicable » n'est donné que si un contrôle a prouvé l'absence
   d'élément concerné, éléments masqués et iframes compris (constat `NA`). Sinon : « à vérifier ».

## Vue d'ensemble

```
cible (URL, fichier, liste)
   │
   ▼
navigateur.ts ── Playwright + Chromium headless, attente du rendu JS
   │
   ├─► checks/maison.ts ─► scripts-page/controles-maison.js   contrôles RGAA maison
   │                                                         + repérage des zones manuelles
   ├─► engines/axe.ts ── axe-core ─► correspondance-axe.json (intitulés traduits en français)
   │      (les deux moteurs passent sur la page et sur chacune de ses iframes)
   ▼
coeur/cadres.ts ── réunit la page et ses iframes
   │
   ▼
agregation.ts ── un statut par critère : NC > AV > C > NA, NT si l'outil ne teste pas le critère
   │
   ▼
report/html.ts ── rapport HTML autonome et accessible (+ export JSON)
```

## Deux interfaces, un seul cœur

- **Ligne de commande** (`src/cli.ts`) : Playwright, échantillons de pages, rapport HTML d'archive.
- **Extension Chrome et Firefox** (`extension/`) : panneau latéral ou onglet « RGAA » des outils de
  développement, bouton « Montrer » qui encadre l'élément dans la page. C'est l'outil de travail, page par page.

Dans l'extension, seul l'arrière-plan (`extension/src/fond.ts`) agit sur la page : le panneau lui envoie
des messages (`messages.ts`). C'est le seul chemin qui marche à l'identique dans le panneau latéral,
les outils de développement, Chrome et Firefox. Le build produit deux dossiers à partir d'un manifeste
commun : `side_panel` + service worker pour Chrome, `sidebar_action` + script d'arrière-plan pour Firefox.

Les deux partagent `src/coeur/` (référentiel, traduction axe, agrégation, sans dépendance à Node) et
les scripts de page `scripts-page/` (contrôles maison, surligneur), injectés tels quels.
`scripts/construire-extension.ts` assemble `extension-dist/` : panneau compilé avec esbuild,
axe-core, scripts de page, et tous les référentiels dans `referentiels.json` (avec les intitulés français
d'axe-core : `axe.configure({ locale })` compile des gabarits avec `Function()`, que Firefox interdit dans une extension).

## Modules

| Fichier | Rôle |
|---|---|
| `src/cli.ts` | Ligne de commande, boucle sur l'échantillon, écrit les rapports |
| `src/audit.ts` | Audit d'une page : moteurs, captures, agrégation |
| `src/navigateur.ts` | Lancement de Chromium, chargement, captures d'éléments |
| `src/referentiel.ts` | Chargement et validation d'une version du RGAA |
| `src/engines/axe.ts` | Exécution d'axe-core et traduction en constats RGAA |
| `src/checks/maison.ts` | Contrôles propres au RGAA (exécutés dans la page) |
| `src/coeur/agregation.ts` | Règles de calcul du statut d'un critère |
| `src/coeur/cadres.ts` | Réunion de la page et de ses iframes, iframes inaccessibles |
| `scripts-page/lancer-axe.js` | Lancement d'axe-core dans un document |
| `src/coeur/axe.ts` | Traduction des résultats axe en constats RGAA |
| `src/coeur/referentiel.ts` | Assemblage et validation d'un référentiel |
| `extension/src/panneau.ts` | Panneau latéral de l'extension |
| `src/coeur/qualification.ts` | Qualification de l'auditeur (clés de zones stables), taux de conformité, exports CSV et copie pour la grille d'audit |
| `referentiels/rgaa-<version>/impacts.json` | Personnes impactées et exemple concret, par critère (texte propre au projet, pas officiel) |
| `scripts/importer-referentiel.ts` | Import des 106 critères et de leurs tests depuis le JSON officiel de la DINUM |
| `scripts-page/surligneur.js` | Encadrement et focus des éléments dans la page |
| `src/report/html.ts` | Rapport HTML |
| `referentiels/` | Critères et correspondances, par version |

## Deux moteurs complémentaires

- **axe-core** couvre bien les cas génériques WCAG (noms accessibles, contrastes, ARIA). Une table
  `correspondance-axe.json` relie chaque règle axe aux critères RGAA. Les règles dont une violation ne
  suffit pas à conclure au sens du RGAA (par exemple `heading-order`) sont listées dans
  `seulementAVerifier` et donnent « à vérifier ». Quand le critère dépend du rôle ARIA de l'élément
  (un `role="link"` sans nom relève du 6.2, pas du 11.9), `reorientations` l'indique.
- **Les contrôles maison** collent au texte du RGAA là où axe est plus permissif (ex. 2.1 exige
  l'attribut `title` sur le cadre) et surtout **repèrent les zones manuelles**, ce qu'axe ne fait pas.

## Iframes

Chaque iframe est analysée à part, puis `coeur/cadres.ts` réunit les résultats :

- les critères de page (8.1, 8.3, 8.5, 9.2…) se jugent sur la page seule ;
- dans une iframe d'une autre origine, une non-conformité devient « à vérifier » : l'auditeur décide si ce contenu relève du site ;
- une iframe masquée ou de 2 pixels est ignorée ;
- si une iframe est inaccessible, l'interface le dit, et aucun critère de contenu n'est déclaré conforme ou non applicable.

## Verdicts de l'auditeur

Ordre de priorité du statut final : décision sur le critère, puis zone jugée non conforme, puis statut automatique.
Une zone vise souvent plusieurs critères : la nature de l'image en désigne un, sinon l'auditeur coche ceux qui sont
non conformes. Quand toutes les zones d'un critère sont jugées conformes, l'outil propose un statut, à confirmer.

## Cas pièges

`test/cas-pieges.ts` contient une page minuscule par cas, écrite d'après le texte du RGAA (tests, cas particuliers,
glossaire), avec le statut attendu. Tout faux positif ou faux négatif rencontré en audit doit y être ajouté.

## Zones à examiner manuellement (v0.1)

| Type | Critères | Ce qui est demandé à l'auditeur |
|---|---|---|
| `image` avec `alt=""` | 1.2, 1.1 | Confirmer qu'elle est décorative |
| `image` avec alternative | 1.3, 1.2 | Juger la pertinence de l'alternative |
| `svg` | 1.1, 1.2, 1.3 | Décoratif ou porteur d'information ? |
| `image-fond` | 1.1, 3.2 | Information portée par un fond CSS, contraste du texte sur image |
| `titre-page` | 8.6 | Pertinence du titre |
| `cadre` | 2.2 | Pertinence du titre du cadre |
| `media` | 4.1 à 4.7, 4.10, 4.11, 4.13 | Transcription, sous-titres, audiodescription, contrôles |
| `tableau` | 5.1, 5.2, 5.4 à 5.7 (5.3 sans en-tête) | En-têtes, titre, résumé des tableaux complexes |
| `tableau-mise-en-forme` | 5.3 | Linéarisation |

Pour les critères où il y a beaucoup d'éléments (liens, champs, listes…), les contrôles maison émettent
plutôt un constat « à vérifier » qui liste les éléments, avec le bouton « Encadrer les éléments ».
| `plan-titres` | 9.1 | Pertinence de la hiérarchie |

Chaque zone est accompagnée de la capture de l'élément et de son code.

## Mettre à jour le référentiel

`referentiel.json` contient les 106 critères et leurs tests, importés du JSON officiel publié par la DINUM
([DISIC/RGAA](https://github.com/DISIC/RGAA), Licence Ouverte 2.0) par `scripts/importer-referentiel.ts`.
Chaque critère porte une `couverture` : `auto`, `partielle`, `manuelle` ou `aucune` (non testé, statut NT).
Le script conserve les couvertures déjà attribuées.

1. Copier `referentiels/rgaa-4.1.2/` en `referentiels/rgaa-<nouvelle>/`, puis lancer
   `npx tsx scripts/importer-referentiel.ts <criteres.json> <nouvelle>`.
2. Mettre à jour `urlBase` et `correspondance-axe.json`.
3. Ajouter la version dans `referentiels/index.json` et changer `defaut` quand elle devient officielle.
4. Le chargement vérifie que la correspondance ne vise aucun critère absent de la version.

Les contrôles maison visent aujourd'hui des numéros du RGAA 4.1.2 en dur. Lors du passage au RGAA 5,
ils devront être rattachés à la version (étape prévue, pas encore faite).

## Interface

L'extension (Chrome et Firefox) est l'interface de travail, page par page : lien direct entre un message
et l'élément dans la page. La gestion d'un échantillon de pages reste manuelle, côté auditeur.
La ligne de commande est conservée pour un rapport d'archive, sans nouvel investissement.
Pas d'app macOS ; Safari demanderait Xcode.

## Pistes suivantes

- Couvrir davantage de critères (le RGAA en compte 106).
- Tests de contraste sur fond d'image par échantillonnage des pixels de la capture.
- États de page (menus, modales) et pages derrière authentification.
- Vérifier le format des ancres du site officiel (`#1.1`) pour les liens vers les critères.

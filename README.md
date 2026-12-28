# a11y-checker

Extension **Chrome et Firefox** de **pré-audit RGAA** (version 4.1.2) : elle analyse la page ouverte,
signale les critères qu'un automate peut trancher et repère les **zones à vérifier à la main**
(images décoratives ou porteuses d'information, SVG, images de fond sous du texte, titre de page,
plan des titres). Pour chaque anomalie, un bouton **Montrer** fait défiler la page jusqu'à l'élément
et l'encadre.

- Tout se passe dans votre navigateur : **aucune donnée n'est envoyée nulle part**.
- Fonctionne aussi sur les pages où vous êtes connecté, les maquettes locales et les applications JavaScript.
- Qualification sur place (décorative / porteuse d'information, verdict, note) et **export CSV**
  pour votre grille d'audit.

> Ce n'est pas un audit : tout ce qu'un automate ne peut pas prouver est classé « à vérifier ».
> L'outil est fait pour accélérer le travail d'un auditeur, pas pour le remplacer.

## Installer

Téléchargez les fichiers de la dernière version dans les
[**Releases**](https://github.com/vince357/a11y-checker/releases/latest).

### Firefox (fichier `.xpi`)

Ouvrez le fichier `a11y-checker-firefox-X.Y.Z.xpi` avec Firefox (ou glissez-le dans une fenêtre
Firefox), puis acceptez l'installation. Ensuite, dans `about:addons` → a11y-checker → **Permissions**,
autorisez l'accès à tous les sites : Firefox ne l'accorde pas d'office, et l'analyse en a besoin.

Si la release indique que le fichier n'est pas signé, chargez-le comme module temporaire :
`about:debugging#/runtime/this-firefox` → **Charger un module complémentaire temporaire**.

### Chrome, Edge, Brave… (fichier `.zip`)

L'extension n'est pas (encore) sur le Chrome Web Store, et Chrome n'installe pas d'extension
hors de sa boutique d'un simple clic. Il faut donc :

1. décompresser `a11y-checker-chrome-X.Y.Z.zip` dans un dossier que vous garderez ;
2. ouvrir `chrome://extensions` et activer le **Mode développeur** (en haut à droite) ;
3. cliquer sur **Charger l'extension non empaquetée** et choisir ce dossier ;
4. épingler l'extension (icône puzzle).

Pour analyser des fichiers locaux (`file://`), activez « Autoriser l'accès aux URL de fichier »
dans les détails de l'extension.

## Utiliser

### Ouvrir l'outil : l'onglet « RGAA » des outils de développement

L'outil vit dans un **onglet « RGAA » des outils de développement**, à côté d'Éléments (Inspecteur),
Console, Réseau… Une extension ne peut pas ouvrir les outils de développement elle-même : un clic
sur l'icône de l'extension affiche donc une petite fenêtre qui le rappelle, avec une alerte si les
outils de développement ne sont pas ouverts sur la page.

1. **Ouvrez les outils de développement** sur la page à auditer : **F12** (Windows, Linux),
   **⌥ ⌘ I** (Mac), ou clic droit dans la page → **Inspecter** (Firefox : « Inspecter »,
   aussi « Examiner l'élément » selon les versions).
2. **Choisissez l'onglet « RGAA »** dans leur barre d'onglets.
   - Chrome : il est placé après les onglets intégrés (Recorder, Lighthouse…). Si la fenêtre est
     étroite, il est caché derrière le bouton **»** à droite des onglets.
   - Firefox : il est après Réseau, Stockage, Accessibilité… ; s'il manque de place, derrière **»**.
   - Vous pouvez faire glisser l'onglet pour le rapprocher d'Éléments : le navigateur retient sa place.
3. **Ancrez les outils de développement en bas** pour avoir la vue la plus confortable :
   - Chrome : menu **⋮** des outils de développement → « Position d'ancrage » → en bas ;
   - Firefox : menu **…** des outils de développement → « Ancrer en bas ».

Si l'onglet « RGAA » n'apparaît pas : fermez puis rouvrez les outils de développement (ils ne
chargent les onglets des extensions qu'à leur ouverture), et vérifiez que l'extension est activée.

L'onglet présente trois colonnes : les thématiques à gauche, le tableau des critères au centre,
le détail du critère choisi à droite (décision, anomalies avec bouton **Montrer**, bouton
**Inspecter** qui ouvre l'élément dans l'inspecteur, zones à qualifier, personnes impactées, tests
officiels). Charte claire : vert pour conforme, rouge pour non conforme, orange pour à vérifier.

**Panneau latéral** (dépannage) : la fenêtre de l'icône propose aussi « Ouvrir plutôt le panneau
latéral », une vue plus étroite du même outil.

Cliquez sur **Analyser cet onglet**. Les **106 critères** du RGAA s'affichent par thématique, chacun
avec ses tests officiels et l'un de ces statuts : non conforme, à vérifier (l'outil a repéré des
éléments à examiner, ou n'a rien trouvé sans pouvoir conclure), non testé (critère hors du champ de l'outil), conforme,
non applicable (seulement si l'absence d'élément concerné est prouvée). Les **iframes** sont analysées aussi ; celles
auxquelles l'outil n'a pas accès sont signalées.
Chaque critère indique aussi ce que l'outil sait faire, pour voir d'un coup d'œil où intervenir :
**Automatique** (l'outil conclut seul), **Semi-automatique** (il prouve les non-conformités, la
conformité demande votre validation), **Détection partielle** (il ne repère que certaines
non-conformités), **Assisté** (il repère les éléments, vous jugez) et **Manuel** (non testé).
Chaque critère dit aussi **quelles personnes sont impactées** par une non-conformité, avec un
exemple concret à citer dans un rapport ou à l'oral (repris dans l'export CSV des critères).
Le fond de couleur suit le statut, pour les critères comme pour les thématiques : **rouge pâle** dès qu'un critère est non
conforme ; sinon **orange pâle** s'il en reste à vérifier ; sinon **blanc** s'il en reste de non testés ; **vert pâle** quand
tout est conforme (les non applicables ne comptent pas) ; **gris** si tout est non applicable.

L'outil traite 66 critères sur 106. Des cases à cocher filtrent par statut et par type de vérification. Le **taux de conformité** (C / (C + NC)) est recalculé à
chacune de vos décisions. Chaque anomalie et chaque zone a un bouton **Montrer**.

### Outils de l'auditeur

Trois boutons, en haut du panneau et dans les critères concernés :

- **Désactiver les CSS** (10.2, 10.3) : retire feuilles de style et styles en ligne, pour vérifier
  que l'information reste présente et compréhensible ; un second clic les rétablit ;
- **Zoom 200 %** (10.4) : zoome l'onglet audité à 200 %, puis le ramène à 100 % ;
- **Ordre de tabulation** (12.8) : numérote dans la page chaque élément focalisable dans l'ordre où
  la touche Tab les parcourt, relie les pastilles par un trajet, et signale en orange les `tabindex` positifs.

### Qualifier sur place et exporter

Dans chaque zone à examiner : **nature** de l'image (décorative / porteuse d'information), **verdict**
(conforme / non conforme) et **note**. Une zone jugée non conforme rend le critère non conforme ; si elle en concerne
plusieurs, cochez ceux qui sont en cause. Quand toutes les zones d'un critère sont conformes, l'outil propose de conclure. Dans chaque critère : **votre décision**, qui prime sur le statut
automatique, et une note. Tout est enregistré automatiquement, par page (URL sans ancre), dans le
stockage local du navigateur ; une nouvelle analyse de la même page retrouve la qualification.

**Copier pour la grille d'audit** copie les 106 critères, à coller d'un seul coup dans l'onglet de la page
(P01, P02…). Choisissez d'abord votre grille, le choix est mémorisé :

| Grille | Cellule où coller | Colonnes remplies |
|---|---|---|
| Accessiblement | **E4** | Statut, Dérogation, Personnes impactées, Modifications à apporter, Commentaire |
| Access42 | **E4** | Statut, Dérogation, Modifications à apporter |
| Officielle ([kit d'audit RGAA](https://accessibilite.numerique.gouv.fr/ressources/kit-audit/)) | **D4** | Statut, Dérogation, Modifications à apporter |

« À vérifier » devient NT tant que vous n'avez pas tranché. Le constat reprend vos notes, puis chaque anomalie
avec le code de trois éléments au plus ; la correction est celle que vous saisissez dans le critère. Le collage
remplace ce que ces colonnes contenaient déjà.

Dans le détail d'un critère, **Copier ce critère pour la grille** ne copie que sa ligne ; l'extension indique
la cellule où la coller.

Deux exports CSV (séparateur « ; », UTF-8, ouverts directement par Excel, importables dans Google Sheets) :

- **critères** : une ligne par critère, statut automatique, décision, statut final, nombre de zones
  non conformes ou non qualifiées, notes ;
- **zones** : une ligne par zone, avec son code, la nature, le verdict et la note.

## Développer

Le code est en TypeScript ; l'analyse repose sur [axe-core](https://github.com/dequelabs/axe-core)
et sur des contrôles écrits pour coller au texte du RGAA. Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Charger l'extension depuis le code source

```sh
npm install
npm run extension    # construit extension-dist/chrome et extension-dist/firefox
npm run paquets      # produit les fichiers à distribuer dans paquets/
```

#### Chrome

1. `chrome://extensions`, activer le **Mode développeur** ;
2. **Charger l'extension non empaquetée**, choisir `extension-dist/chrome` ;
3. épingler l'extension (icône puzzle).

Pour les fichiers locaux (`file://`) : « Autoriser l'accès aux URL de fichier » dans les détails de l'extension.

#### Firefox

1. `about:debugging#/runtime/this-firefox` → **Charger un module complémentaire temporaire** →
   choisir `extension-dist/firefox/manifest.json` ;
2. dans `about:addons` → a11y-checker → **Permissions**, autoriser l'accès à tous les sites
   (Firefox ne l'accorde pas d'office aux extensions MV3).

Un module temporaire disparaît au redémarrage de Firefox. Pour l'installer durablement sans le publier :
Firefox Developer Edition avec `xpinstall.signatures.required` à `false`, ou signature « non listée »
(jamais publiée) via `npx web-ext sign`.

#### Après une mise à jour du code

`npm run extension`, puis ↻ dans `chrome://extensions` ou « Recharger » dans `about:debugging`.

### Ligne de commande

Pour un rapport HTML d'archive, avec une capture de chaque élément signalé. Prérequis : Node.js 20 ou plus récent.

```sh
npm install          # installe aussi Chromium pour Playwright (~150 Mo)

# une page en ligne
npm run audit -- https://exemple.fr

# un fichier HTML local
npm run audit -- ./maquette/index.html

# un échantillon de pages (une URL ou un chemin par ligne, # pour commenter)
npm run audit -- --liste echantillon.txt

# le rapport est écrit dans rapports/
```

Options : `--rgaa <version>`, `--sortie <dossier>`, `--sans-captures`. Les pages analysées ne quittent
jamais la machine : axe-core est injecté depuis `node_modules`, sans appel réseau.

### Tests

```sh
npm test
```

La page `test/fixtures/page-exemple.html` contient des anomalies connues et sert de jeu de référence.
Les tests construisent l'extension et pilotent la version Chrome dans Chromium (analyse, « Montrer », liens).
`test/cas-pieges.ts` rassemble des cas pièges tirés du texte du RGAA. La version Firefox est testée aussi si Firefox et
geckodriver sont installés (sinon, `A11Y_FIREFOX_PATH` et `A11Y_GECKODRIVER_PATH`).
`npx web-ext lint -s extension-dist/firefox` vérifie la version Firefox.

### Publier une version

Voir [docs/PUBLIER.md](docs/PUBLIER.md).

## Licence

[0BSD](LICENSE) : faites-en ce que vous voulez, sans obligation ni garantie.
Les extensions embarquent axe-core, sous licence MPL-2.0 : voir [COMPOSANTS-TIERS.md](COMPOSANTS-TIERS.md).

Ce projet n'est ni affilié à la DINUM, qui publie le RGAA, ni validé par elle.

# a11y-checker

Outil personnel de **pré-audit RGAA**, qui tourne entièrement en local sur macOS.
Il fait une première passe sur une page (ou un échantillon de pages) et produit un rapport HTML :

- les critères **binaires** tranchés automatiquement (conforme / non conforme) ;
- les **zones à examiner à la main**, avec une capture de chaque élément (images à qualifier
  décoratives ou porteuses d'information, SVG, images de fond sous du texte, titre de page, plan des titres).

> Ce n'est pas un audit : tout ce qu'un automate ne peut pas prouver est classé « à vérifier ».

## Installation (une fois)

Prérequis : Node.js 20 ou plus récent (`brew install node`).

```sh
npm install          # installe aussi Chromium pour Playwright (~150 Mo)
```

## Utilisation

```sh
# une page en ligne
npm run audit -- https://exemple.fr

# un fichier HTML local
npm run audit -- ~/Sites/maquette/index.html

# un échantillon de pages (une URL ou un chemin par ligne, # pour commenter)
npm run audit -- --liste echantillon.txt

# puis ouvrir le rapport
open rapports/pre-audit-*.html
```

Options : `--rgaa <version>`, `--sortie <dossier>`, `--sans-captures`. Les pages analysées ne quittent
jamais la machine : axe-core est injecté depuis `node_modules`, sans appel réseau.

## Extension Chrome (analyse dans ton navigateur)

L'extension analyse l'onglet ouvert et, pour chaque anomalie ou zone à examiner, un bouton
**Montrer** fait défiler la page jusqu'à l'élément, l'encadre et lui donne le focus.
Elle fonctionne aussi sur les pages où tu es connecté. Rien ne sort de la machine.

```sh
npm run extension    # construit l'extension dans extension-dist/
```

Puis, une seule fois, dans Chrome :

1. ouvrir `chrome://extensions` et activer le **Mode développeur** (en haut à droite) ;
2. cliquer sur **Charger l'extension non empaquetée** et choisir le dossier `extension-dist` ;
3. épingler l'extension (icône puzzle), puis cliquer dessus : le panneau latéral s'ouvre.

Après une mise à jour du code : `npm run extension`, puis le bouton ↻ de l'extension dans `chrome://extensions`.
Pour analyser des fichiers locaux (`file://`), activer « Autoriser l'accès aux URL de fichier » dans les détails de l'extension.

## Tests

```sh
npm test
```

La page `test/fixtures/page-exemple.html` contient des anomalies connues et sert de jeu de référence.
Les tests construisent l'extension et la pilotent dans Chromium (analyse, bouton « Montrer »).

## Architecture

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

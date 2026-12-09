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

## Tests

```sh
npm test
```

La page `test/fixtures/page-exemple.html` contient des anomalies connues et sert de jeu de référence.

## Architecture

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

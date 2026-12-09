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

## Extension Chrome et Firefox (analyse dans ton navigateur)

L'extension analyse l'onglet ouvert et, pour chaque anomalie ou zone à examiner, un bouton
**Montrer** fait défiler la page jusqu'à l'élément, l'encadre et lui donne le focus.
Elle fonctionne aussi sur les pages où tu es connecté. Rien ne sort de la machine.

```sh
npm run extension    # construit extension-dist/chrome et extension-dist/firefox
```

**Deux façons d'ouvrir le panneau**, dans les deux navigateurs :

- **Panneau latéral** : clic sur l'icône de l'extension. Il se place à gauche ou à droite selon le réglage
  du navigateur (Chrome : Paramètres → Apparence → Position du panneau latéral ;
  Firefox : clic droit dans la barre latérale → « Déplacer la barre latérale »).
- **Onglet « RGAA » des outils de développement** (⌥⌘I) : il suit l'ancrage des outils de développement,
  **à gauche, à droite, en bas** ou dans une fenêtre séparée (menu ⋮ des outils de développement).
  Il ajoute un bouton **Inspecter** qui ouvre l'élément dans l'inspecteur.

### Qualifier sur place et exporter

Dans chaque zone à examiner : **nature** de l'image (décorative / porteuse d'information), **verdict**
(conforme / non conforme) et **note**. Dans chaque critère : **votre décision**, qui prime sur le statut
automatique, et une note. Tout est enregistré automatiquement, par page (URL sans ancre), dans le
stockage local du navigateur ; une nouvelle analyse de la même page retrouve la qualification.

Deux exports CSV (séparateur « ; », UTF-8, ouverts directement par Excel, importables dans Google Sheets) :

- **critères** : une ligne par critère, statut automatique, décision, statut final, nombre de zones
  non conformes ou non qualifiées, notes ;
- **zones** : une ligne par zone, avec son code, la nature, le verdict et la note.

### Installer dans Chrome (une fois)

1. `chrome://extensions`, activer le **Mode développeur** ;
2. **Charger l'extension non empaquetée**, choisir `extension-dist/chrome` ;
3. épingler l'extension (icône puzzle).

Pour les fichiers locaux (`file://`) : « Autoriser l'accès aux URL de fichier » dans les détails de l'extension.

### Installer dans Firefox

1. `about:debugging#/runtime/this-firefox` → **Charger un module complémentaire temporaire** →
   choisir `extension-dist/firefox/manifest.json` ;
2. dans `about:addons` → a11y-checker → **Permissions**, autoriser l'accès à tous les sites
   (Firefox ne l'accorde pas d'office aux extensions MV3).

Un module temporaire disparaît au redémarrage de Firefox. Pour l'installer durablement en restant privé :
Firefox Developer Edition avec `xpinstall.signatures.required` à `false`, ou signature « non listée »
(jamais publiée) via `npx web-ext sign`.

### Après une mise à jour du code

`npm run extension`, puis ↻ dans `chrome://extensions` ou « Recharger » dans `about:debugging`.

## Tests

```sh
npm test
```

La page `test/fixtures/page-exemple.html` contient des anomalies connues et sert de jeu de référence.
Les tests construisent l'extension et pilotent la version Chrome dans Chromium (analyse, « Montrer », liens).
`npx web-ext lint -s extension-dist/firefox` vérifie la version Firefox.

## Architecture

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

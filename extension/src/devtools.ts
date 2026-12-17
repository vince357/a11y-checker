// Ajoute un onglet « RGAA » dans les outils de développement (Chrome et Firefox).
// Les outils de développement s'ancrent à gauche, à droite, en bas ou dans une fenêtre séparée.
chrome.devtools.panels.create('RGAA', '/icones/icone-32.png', '/panneau.html');

// Signale à l'arrière-plan que les outils de développement sont ouverts sur cet onglet :
// la fenêtre de l'icône de l'extension s'en sert pour guider l'utilisateur.
// La connexion se ferme d'elle-même quand les outils de développement se ferment.
chrome.runtime.connect({ name: `devtools:${chrome.devtools.inspectedWindow.tabId}` });

// Fenêtre ouverte par l'icône de l'extension. L'outil s'utilise dans l'onglet « RGAA » des outils de
// développement, qu'une extension ne peut pas ouvrir elle-même : on explique comment faire,
// avec une alerte si les outils de développement ne sont pas ouverts sur la page.
import type { Requete, Reponse } from './messages.js';

const firefox = typeof (globalThis as any).browser?.sidebarAction?.open === 'function';
const mac = /Mac/i.test(navigator.platform || navigator.userAgent);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, texte?: string, ...enfants: (Node | string)[]) {
  const e = document.createElement(tag);
  if (texte) e.append(texte);
  e.append(...enfants);
  return e;
}
const touche = (t: string) => el('kbd', t);

async function demarrer() {
  const [onglet] = await chrome.tabs.query({ active: true, currentWindow: true });
  const r = (await chrome.runtime.sendMessage({ type: 'devtoolsOuverts', tabId: onglet?.id ?? -1 } satisfies Requete)) as Reponse<boolean> | undefined;
  const ouverts = r?.ok === true && r.valeur === true;
  const message = document.getElementById('message')!;
  const raccourci = mac ? [touche('⌥'), ' ', touche('⌘'), ' ', touche('I')] : [touche('F12')];
  const ancrage = firefox
    ? 'Pour l’avoir en bas de la fenêtre : menu « … » des outils de développement, « Ancrer en bas ».'
    : 'Pour l’avoir en bas de la fenêtre : menu ⋮ des outils de développement, « Position d’ancrage », en bas.';
  if (ouverts) {
    message.className = 'ok';
    message.append(
      el('p', 'Les outils de développement sont ouverts sur cette page.'),
      el('p', 'Choisissez l’onglet ', el('strong', '« RGAA »'), ' dans leur barre d’onglets (au besoin derrière le bouton », s’il n’y a pas la place).'),
      el('p', ancrage),
    );
  } else {
    message.className = 'alerte';
    message.append(
      el('p', '', el('strong', 'Les outils de développement ne sont pas ouverts.'), ' L’analyse se fait dans leur onglet « RGAA ».'),
      el(
        'ol',
        '',
        el('li', 'Ouvrez-les : ', ...raccourci, firefox ? ', ou clic droit dans la page, « Inspecter ».' : ', ou clic droit dans la page, « Inspecter ».'),
        el('li', 'Choisissez l’onglet ', el('strong', '« RGAA »'), ' (au besoin derrière le bouton »).'),
        el('li', ancrage),
      ),
    );
  }
  const bouton = document.getElementById('panneau') as HTMLButtonElement;
  bouton.addEventListener('click', async () => {
    // Doit rester dans le geste de l'utilisateur : pas d'attente avant l'ouverture.
    if (firefox) void (globalThis as any).browser.sidebarAction.open();
    else if (onglet?.id !== undefined) void (chrome as any).sidePanel.open({ tabId: onglet.id });
    window.close();
  });
}

void demarrer();

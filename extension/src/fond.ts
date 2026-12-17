// Arrière-plan de l'extension : injecte les scripts dans l'onglet audité et répond au panneau.
import type { Requete, Reponse } from './messages.js';

const SCRIPTS_PAGE = ['page/axe.min.js', 'page/axe-fr.js', 'page/surligneur.js'];

// Un clic sur l'icône ouvre une petite fenêtre (aide.html) qui guide vers l'onglet « RGAA »
// des outils de développement ; le panneau latéral reste accessible depuis cette fenêtre.
const api = chrome as any;
api.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false }).catch(() => undefined);

/** Onglets dont les outils de développement sont ouverts (la page devtools.html s'y connecte). */
const devtoolsOuverts = new Map<number, number>();
chrome.runtime.onConnect.addListener((port) => {
  const m = /^devtools:(\d+)$/.exec(port.name);
  if (!m) return;
  const tabId = Number(m[1]);
  devtoolsOuverts.set(tabId, (devtoolsOuverts.get(tabId) ?? 0) + 1);
  port.onDisconnect.addListener(() => {
    const n = (devtoolsOuverts.get(tabId) ?? 1) - 1;
    if (n > 0) devtoolsOuverts.set(tabId, n);
    else devtoolsOuverts.delete(tabId);
  });
});

async function executer<T>(tabId: number, func: (...args: any[]) => T | Promise<T>, args: unknown[] = []): Promise<T> {
  const injection = { target: { tabId }, func, args } as unknown as chrome.scripting.ScriptInjection<[], T>;
  const [r] = await chrome.scripting.executeScript(injection);
  return r?.result as T;
}

async function preparer(tabId: number) {
  await chrome.scripting.executeScript({ target: { tabId }, files: SCRIPTS_PAGE });
}

async function traiter(req: Requete): Promise<unknown> {
  switch (req.type) {
    case 'analyser': {
      const onglet = await chrome.tabs.get(req.tabId);
      if (!onglet.url || !/^(https?|file):/.test(onglet.url)) {
        throw new Error('cette page ne peut pas être analysée (seules les pages http, https et file le peuvent).');
      }
      await preparer(req.tabId);
      await executer(req.tabId, () => (window as any).__a11yc.effacer());
      const [maison] = await chrome.scripting.executeScript({ target: { tabId: req.tabId }, files: ['page/controles-maison.js'] });
      const axe = await executer(
        req.tabId,
        async (runOnly: string[]) => {
          const r = await (window as any).axe.run(document, {
            runOnly: { type: 'rule', values: runOnly },
            resultTypes: ['violations', 'incomplete', 'passes'],
          });
          const garder = (l: any[]) =>
            l.map((x) => ({ id: x.id, help: x.help, nodes: x.nodes.map((n: any) => ({ target: n.target, html: n.html })) }));
          return { violations: garder(r.violations), incomplete: garder(r.incomplete), passes: garder(r.passes) };
        },
        [req.regles],
      );
      return { maison: maison.result, axe, titre: onglet.title ?? '', url: onglet.url ?? '' };
    }
    case 'montrer':
      await preparer(req.tabId);
      return executer(req.tabId, (s: string, l: string, t: string) => (window as any).__a11yc.montrer(s, l, t), [
        req.selecteur,
        req.libelle,
        req.statut,
      ]);
    case 'toutMontrer':
      await preparer(req.tabId);
      return executer(req.tabId, (l: unknown) => (window as any).__a11yc.toutMontrer(l), [req.liste]);
    case 'outil': {
      if (req.outil === 'zoom') {
        // Zoom du navigateur à 200 % (10.4), ou retour à 100 %.
        const actuel = await chrome.tabs.getZoom(req.tabId);
        const cible = actuel >= 1.99 ? 1 : 2;
        await chrome.tabs.setZoom(req.tabId, cible);
        return cible === 2;
      }
      await preparer(req.tabId);
      return executer(req.tabId, (o: string) => (window as any).__a11yc[o === 'styles' ? 'basculerStyles' : 'basculerTabulation'](), [req.outil]);
    }
    case 'effacer':
      return executer(req.tabId, () => (window as any).__a11yc?.effacer());
    case 'devtoolsOuverts':
      return devtoolsOuverts.has(req.tabId);
    case 'ouvrirLien': {
      // Ouvre le lien dans un nouvel onglet, juste à côté de la page auditée, sans la remplacer.
      const voisin = req.tabId !== undefined ? await chrome.tabs.get(req.tabId).catch(() => undefined) : undefined;
      await chrome.tabs.create({ url: req.url, active: true, index: voisin ? voisin.index + 1 : undefined, windowId: voisin?.windowId });
      return true;
    }
  }
}

chrome.runtime.onMessage.addListener((req: Requete, _exp, repondre: (r: Reponse) => void) => {
  traiter(req)
    .then((valeur) => repondre({ ok: true, valeur }))
    .catch((e) => repondre({ ok: false, erreur: e instanceof Error ? e.message : String(e) }));
  return true; // réponse asynchrone
});

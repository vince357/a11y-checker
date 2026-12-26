// Arrière-plan de l'extension : injecte les scripts dans l'onglet audité et répond au panneau.
import type { Requete, Reponse } from './messages.js';
import type { AnalyseCadre, ResultatMaison } from '../../src/coeur/cadres.js';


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

/** Exécute une fonction dans un cadre de l'onglet (0 : la page elle-même). */
async function executer<T>(tabId: number, func: (...args: any[]) => T | Promise<T>, args: unknown[] = [], cadre = 0): Promise<T> {
  const injection = { target: { tabId, frameIds: [cadre] }, func, args } as unknown as chrome.scripting.ScriptInjection<[], T>;
  const [r] = await chrome.scripting.executeScript(injection);
  verifier(r);
  return r?.result as T;
}

/** Firefox ne rejette pas la promesse quand le script échoue : l'erreur est dans le résultat. */
function verifier(r: unknown) {
  const erreur = (r as { error?: unknown } | undefined)?.error;
  if (erreur) throw new Error(erreur instanceof Error || (erreur as Error).message ? (erreur as Error).message : String(erreur));
}

async function injecter(tabId: number, fichier: string, cadre = 0) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [cadre] }, files: [fichier] });
  verifier(r);
}
const preparer = (tabId: number, cadre = 0) => injecter(tabId, 'page/surligneur.js', cadre);

/** Efface les cadres dessinés dans la page et dans ses iframes. */
async function effacerPartout(tabId: number) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => (window as any).__a11yc?.effacer() });
}

/** Analyse un document. Renvoie undefined si une iframe refuse l'injection ou change pendant l'analyse. */
async function analyserCadre(tabId: number, cadre: number, maison: ResultatMaison | undefined, regles: string[]): Promise<AnalyseCadre | undefined> {
  try {
    if (!maison) throw new Error('les contrôles n’ont pas pu s’exécuter dans la page.');
    if (maison.infos.masque) return { cadre, maison, axe: { violations: [], incomplete: [], passes: [] } };
    await injecter(tabId, 'page/axe.min.js', cadre);
    await injecter(tabId, 'page/lancer-axe.js', cadre);
    const analyse = executer(tabId, (r: string[]) => (window as any).__a11ycAxe(r), [regles], cadre);
    // Une iframe bloquée ne doit pas bloquer toute l'analyse.
    const limite = new Promise<never>((_, rejeter) => setTimeout(() => rejeter(new Error('délai dépassé')), cadre ? 15_000 : 120_000));
    return { cadre, maison, axe: await Promise.race([analyse, limite]) };
  } catch (e) {
    if (cadre === 0) throw e;
    return undefined;
  }
}

async function traiter(req: Requete): Promise<unknown> {
  switch (req.type) {
    case 'analyser': {
      const onglet = await chrome.tabs.get(req.tabId);
      if (!onglet.url || !/^(https?|file):/.test(onglet.url)) {
        throw new Error('cette page ne peut pas être analysée (seules les pages http, https et file le peuvent).');
      }
      await effacerPartout(req.tabId);
      const maison = await chrome.scripting.executeScript({ target: { tabId: req.tabId, allFrames: true }, files: ['page/controles-maison.js'] });
      verifier(maison.find((r) => r.frameId === 0));
      const analyses = await Promise.all(
        maison.map((r) => analyserCadre(req.tabId, r.frameId, (r.result ?? undefined) as ResultatMaison | undefined, req.regles)),
      );
      return { analyses: analyses.filter(Boolean), titre: onglet.title ?? '', url: onglet.url ?? '' };
    }
    case 'montrer':
      await effacerPartout(req.tabId);
      await preparer(req.tabId, req.cadre);
      return executer(
        req.tabId,
        (s: string, l: string, t: string) => (window as any).__a11yc.montrer(s, l, t),
        [req.selecteur, req.libelle, req.statut],
        req.cadre,
      );
    case 'toutMontrer': {
      await effacerPartout(req.tabId);
      let total = 0;
      for (const cadre of new Set(req.liste.map((e) => e.cadre ?? 0))) {
        try {
          await preparer(req.tabId, cadre);
          total += await executer(
            req.tabId,
            (l: unknown, debut: number) => (window as any).__a11yc.toutMontrer(l, debut),
            [req.liste.filter((e) => (e.cadre ?? 0) === cadre), total],
            cadre,
          );
        } catch (e) {
          if (cadre === 0) throw e; // une iframe a pu être retirée depuis l'analyse
        }
      }
      return total;
    }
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
      return effacerPartout(req.tabId);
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

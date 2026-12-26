/** Messages du panneau vers l'arrière-plan, qui seul agit sur la page (même chemin dans Chrome et Firefox). */
export type Requete =
  | { type: 'analyser'; tabId: number; regles: string[] }
  | { type: 'montrer'; tabId: number; selecteur: string; cadre?: number; libelle: string; statut: string }
  | { type: 'toutMontrer'; tabId: number; liste: { selecteur: string; cadre?: number; libelle: string; type: string }[] }
  | { type: 'effacer'; tabId: number }
  | { type: 'outil'; tabId: number; outil: 'styles' | 'tabulation' | 'zoom' }
  | { type: 'ouvrirLien'; tabId?: number; url: string }
  | { type: 'devtoolsOuverts'; tabId: number };

export type Reponse<T = unknown> = { ok: true; valeur: T } | { ok: false; erreur: string };

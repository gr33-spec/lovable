"use client";

import { useEffect, useRef } from "react";

/**
 * RÈGLE DES RETOURS (Greg, 8 décembre 2026, check UX) : une fenêtre, une feuille ou un menu ouvert se ferme D'ABORD au
 * retour (flèche du navigateur, geste de retour du téléphone), sans quitter l'écran ; un second retour ramène à l'écran
 * d'avant.
 *
 * Ouvert, l'élément ajoute une étape à l'historique (même adresse). Le retour la retire et le ferme. Fermé autrement
 * (« Fermer », Échap, une action), l'étape est retirée en douce (`history.back()`). Plusieurs ouverts l'un sur l'autre : seul
 * le dernier se ferme à chaque retour. Pour quitter l'écran depuis l'élément (un lien), `quitter()` puis `router.replace` :
 * l'écran suivant remplace l'étape, et le retour ramène à l'écran d'avant.
 *
 * UN RETOUR = UNE SORTIE (Greg, 27 décembre 2026, iPhone : « Quitter » à toucher trois fois dans « Ma liste »). Cause : le
 * retour demandé par la page arrive un instant plus tard ; une feuille rouverte entre-temps empilait son étape sur celle qui
 * partait, et une étape fantôme restait (un retour pour rien, chaque fois). Maintenant : rien ne s'empile pendant qu'un retour
 * est en route ; une étape que plus personne ne tient est reprise par la feuille suivante ; et si le retour tombe malgré tout
 * sur une étape fantôme (un lien suivi depuis une feuille, la page rechargée par le téléphone), elle est sautée toute seule.
 */
interface Etape {
  marque: string;
  posee: boolean;
  reprise: boolean;
  fermer: () => void;
}
interface EtatHistorique {
  feuille?: unknown;
  /** Une étape que « Suivant » peut rouvrir (la carte de l'inscription) : jamais sautée. */
  reprise?: unknown;
  [cle: string]: unknown;
}
const pile: Etape[] = [];
/** Un retour demandé par la page, pas encore arrivé. */
let enRoute: number | null = null;
let derniere = 0;
/** Ce qui attend que ce retour soit arrivé (changer l'adresse de l'écran, une fenêtre à peine fermée). */
const ensuite: (() => void)[] = [];

const etat = (): EtatHistorique => (window.history.state ?? {}) as EtatHistorique;
/** Des marques qui montent toujours : la plus grande est la plus haute dans l'historique, même après un rechargement. */
const nouvelleMarque = () => String((derniere = Math.max(derniere + 1, Date.now())));
const tenue = (marque: unknown) => pile.some((e) => e.posee && e.marque === marque);
const fantome = (e: EtatHistorique) => typeof e.feuille === "string" && !tenue(e.feuille);

function reculer() {
  if (enRoute !== null) return;
  // Un retour qui n'arrive jamais (première page de l'onglet) ne bloque pas les feuilles suivantes.
  enRoute = window.setTimeout(arrive, 1000);
  window.history.back();
}
function arrive() {
  if (enRoute !== null) window.clearTimeout(enRoute);
  enRoute = null;
  for (const e of pile) if (!e.posee) poser(e);
  for (const f of ensuite.splice(0)) window.setTimeout(f, 0);
}
function poser(e: Etape) {
  if (enRoute !== null) return;
  const courant = etat();
  const suivant = { ...courant, feuille: e.marque, reprise: e.reprise || undefined };
  if (fantome(courant)) window.history.replaceState(suivant, "");
  else window.history.pushState(suivant, "");
  e.posee = true;
}
function retirer(e: Etape) {
  const i = pile.indexOf(e);
  if (i >= 0) pile.splice(i, 1);
  if (!e.posee) return;
  e.posee = false;
  // Juste après : une autre feuille ouverte dans le même geste reprend l'étape au lieu d'en ajouter une.
  queueMicrotask(() => {
    if (etat().feuille === e.marque && fantome(etat())) reculer();
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (enRoute !== null) window.clearTimeout(enRoute);
    enRoute = null;
    const courant = etat();
    const rang = typeof courant.feuille === "string" ? Number(courant.feuille) || 0 : 0;
    // Tout ce qui est au-dessus de l'étape où l'on arrive se ferme, la dernière ouverte d'abord.
    for (const e of [...pile].reverse()) {
      if (!e.posee || Number(e.marque) <= rang) continue;
      pile.splice(pile.indexOf(e), 1);
      e.posee = false;
      e.fermer();
    }
    if (fantome(courant) && !courant.reprise) reculer();
    else arrive();
  });
  // La navigation de Next réécrit parfois l'étape en cours sans sa marque : elle la garde tant que la feuille est ouverte.
  const reecrire = window.history.replaceState.bind(window.history);
  window.history.replaceState = (donnees: unknown, titre: string, url?: string | URL | null) => {
    const avant = etat();
    const memePage = url === undefined || url === null || new URL(url, window.location.href).href.split("#")[0] === window.location.href.split("#")[0];
    const garder = memePage && tenue(avant.feuille) && !(donnees as EtatHistorique | null)?.feuille;
    reecrire(garder ? { ...(donnees as object | null), feuille: avant.feuille, reprise: avant.reprise } : donnees, titre, url);
  };
}

/** Changer l'adresse de l'écran en fermant une fenêtre : après le retrait de son étape, sinon c'est elle qu'on réécrirait. */
export function apresLaFermeture(f: () => void): void {
  window.setTimeout(() => (enRoute === null ? f() : void ensuite.push(f)), 0);
}

/** La page rechargée alors qu'une feuille était ouverte : son étape ne sert plus, elle part. */
export function retirerLEtapeFantome(): void {
  if (fantome(etat()) && !etat().reprise && pile.length === 0) reculer();
}

/** « Retour » de l'écran : on quitte l'écran pour de bon, sans s'arrêter aux étapes posées par-dessus. */
export function quitterLEcran(): void {
  const n = pile.filter((e) => e.posee).length;
  for (const e of pile.splice(0)) e.posee = false;
  window.history.go(-(n + 1));
}

export function useFermerAuRetour(ouvert: boolean, onFermer: () => void, options?: { reprendre?: boolean }): { quitter: () => void } {
  const reprendre = options?.reprendre === true;
  const fermerRef = useRef(onFermer);
  const actif = useRef<Etape | null>(null);
  useEffect(() => {
    fermerRef.current = onFermer;
  });
  useEffect(() => {
    if (!ouvert) return;
    // « SUIVANT » DU NAVIGATEUR RÉPOND (recette « nouvel artisan », 25 décembre 2026 ; seulement avec `reprendre`, la carte
    // de l'inscription) : revenu sur son étape par « Suivant » ou après un rafraîchissement, l'élément la reprend telle quelle.
    const courant = etat();
    const deja = reprendre && fantome(courant) && courant.reprise === true;
    const e: Etape = { marque: deja ? (courant.feuille as string) : nouvelleMarque(), posee: deja, reprise: reprendre, fermer: () => fermerRef.current() };
    pile.push(e);
    actif.current = e;
    if (!deja) poser(e);
    return () => {
      retirer(e);
      if (actif.current === e) actif.current = null;
    };
  }, [ouvert, reprendre]);
  return {
    quitter: () => {
      const e = actif.current;
      actif.current = null;
      if (!e) return;
      const i = pile.indexOf(e);
      if (i >= 0) pile.splice(i, 1);
      e.posee = false;
    },
  };
}

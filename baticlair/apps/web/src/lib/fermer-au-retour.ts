"use client";

import { useEffect, useRef } from "react";

/**
 * RÈGLE DES RETOURS (Greg, 8 décembre 2026, check UX) : une fenêtre, une feuille ou un menu ouvert se ferme D'ABORD au
 * retour (flèche du navigateur, geste de retour du téléphone), sans quitter l'écran ; un second retour ramène à l'écran
 * d'avant. Avant : seule la carte « Créer » le faisait (`carte-creer.tsx`, même principe, gardé tel quel).
 *
 * Ouvert, l'élément ajoute une étape à l'historique (même adresse). Le retour la retire et le ferme. Fermé autrement
 * (« Fermer », Échap, une action), l'étape est retirée en douce (`history.back()`). Plusieurs ouverts l'un sur l'autre : seul
 * le dernier se ferme à chaque retour. Pour quitter l'écran depuis l'élément (un lien), `quitter()` puis `router.replace` :
 * l'écran suivant remplace l'étape, et le retour ramène à l'écran d'avant.
 *
 * L'étape est posée tout de suite (un retour aussitôt après l'ouverture ferme bien l'élément) ; une feuille ouverte dès
 * l'arrivée sur l'écran est remarquée un instant après, si la navigation a réécrit l'étape.
 */
const pile: string[] = [];

export function useFermerAuRetour(ouvert: boolean, onFermer: () => void): { quitter: () => void } {
  const fermerRef = useRef(onFermer);
  const actif = useRef<string | null>(null);
  useEffect(() => {
    fermerRef.current = onFermer;
  });
  useEffect(() => {
    if (!ouvert) return;
    const marque = Math.random().toString(36).slice(2);
    const etat = (window.history.state ?? {}) as Record<string, unknown>;
    window.history.pushState({ ...etat, feuille: marque }, "");
    pile.push(marque);
    actif.current = marque;
    const retour = () => {
      if (pile[pile.length - 1] !== marque) return;
      if ((window.history.state as { feuille?: string } | null)?.feuille === marque) return;
      pile.pop();
      actif.current = null;
      fermerRef.current();
    };
    window.addEventListener("popstate", retour);
    // Une feuille ouverte dès l'arrivée sur l'écran : la navigation peut réécrire l'étape juste après ; on la remarque.
    const minuterie = window.setTimeout(() => {
      if (actif.current !== marque) return;
      const courant = (window.history.state ?? {}) as Record<string, unknown>;
      if (courant.feuille !== marque) window.history.replaceState({ ...courant, feuille: marque }, "");
    }, 120);
    return () => {
      window.clearTimeout(minuterie);
      window.removeEventListener("popstate", retour);
      const i = pile.indexOf(marque);
      if (i >= 0) pile.splice(i, 1);
      if (actif.current === marque) {
        actif.current = null;
        if ((window.history.state as { feuille?: string } | null)?.feuille === marque) window.history.back();
      }
    };
  }, [ouvert]);
  return {
    quitter: () => {
      if (actif.current) {
        const i = pile.indexOf(actif.current);
        if (i >= 0) pile.splice(i, 1);
      }
      actif.current = null;
    },
  };
}

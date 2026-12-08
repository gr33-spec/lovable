"use client";

import { useEffect, useRef } from "react";

/**
 * RÈGLE DES RETOURS (Greg, 8 décembre 2026) : « Une fenêtre ou une feuille qui s'ouvre se ferme d'abord. » Tant que
 * `ouverte` est vrai, une étape est ajoutée à l'historique : le retour du téléphone ou du navigateur ferme la fenêtre au
 * lieu de quitter l'écran. Fermée autrement (croix, bouton), l'étape ajoutée est retirée, sans changer d'écran.
 */
export function useFermerAuRetour(ouverte: boolean, fermer: () => void): void {
  const surFermer = useRef(fermer);
  useEffect(() => {
    surFermer.current = fermer;
  });
  useEffect(() => {
    if (!ouverte) return;
    let parRetour = false;
    let posee = false;
    const retour = () => {
      parRetour = true;
      surFermer.current();
    };
    // Un instant après l'affichage : la navigation qui ouvre l'écran (feuille ouverte d'office) a fini d'écrire son adresse.
    const minuterie = window.setTimeout(() => {
      window.history.pushState({ ...(window.history.state as object | null), fenetreMobiiz: true }, "");
      posee = true;
      window.addEventListener("popstate", retour);
    }, 120);
    return () => {
      window.clearTimeout(minuterie);
      window.removeEventListener("popstate", retour);
      // Fermée par la croix : on retire l'étape ajoutée (sans changer d'écran). Jamais si l'écran a déjà changé d'adresse.
      if (posee && !parRetour && (window.history.state as { fenetreMobiiz?: boolean } | null)?.fenetreMobiiz) window.history.back();
    };
  }, [ouverte]);
}

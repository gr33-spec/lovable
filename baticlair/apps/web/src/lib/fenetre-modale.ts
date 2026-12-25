"use client";

import { useEffect, type RefObject } from "react";
import { figerLaPage } from "./figer-page";

const ATTEIGNABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * UNE FENÊTRE PAR-DESSUS L'ÉCRAN, AU CLAVIER (recette « abonnement » du 25 décembre 2026, D9 : « le focus n'entre pas dans
 * la fenêtre, Tab en sort, la page derrière défile »). Ouverte : la page derrière est figée (`figerLaPage`), le focus entre
 * dans la fenêtre (sur elle-même : rien n'est activé par mégarde), Tab et Maj + Tab y tournent, et à la fermeture le focus
 * revient là où il était. La fermeture (Échap, retour, croix) reste à l'écran qui l'ouvre.
 */
export function useFenetreModale(ouverte: boolean, ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!ouverte) return;
    const fenetre = ref.current;
    if (!fenetre) return;
    const rendre = figerLaPage();
    const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!fenetre.contains(document.activeElement)) fenetre.focus({ preventScroll: true });
    const visibles = () => [...fenetre.querySelectorAll<HTMLElement>(ATTEIGNABLES)].filter((e) => e.getClientRects().length > 0);
    const tab = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const liste = visibles();
      if (liste.length === 0) {
        e.preventDefault();
        return;
      }
      const premier = liste[0]!;
      const dernier = liste[liste.length - 1]!;
      const ici = document.activeElement;
      if (!fenetre.contains(ici) || ici === fenetre) {
        e.preventDefault();
        (e.shiftKey ? dernier : premier).focus();
      } else if (e.shiftKey && ici === premier) {
        e.preventDefault();
        dernier.focus();
      } else if (!e.shiftKey && ici === dernier) {
        e.preventDefault();
        premier.focus();
      }
    };
    document.addEventListener("keydown", tab);
    return () => {
      document.removeEventListener("keydown", tab);
      rendre();
      if (avant?.isConnected) avant.focus({ preventScroll: true });
    };
  }, [ouverte, ref]);
}

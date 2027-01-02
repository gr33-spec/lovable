"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * LE CLAVIER DANS UNE FENÊTRE (recette du 25 décembre 2026 : sur ordinateur, le focus restait sur la page derrière, Tab en
 * sortait, et Échap fermait deux fenêtres d'un coup). Un seul endroit pour toutes les fenêtres et feuilles :
 * - à l'ouverture, le focus entre dans la fenêtre : l'élément marqué `data-focus-ordinateur` sur un ordinateur (souris),
 *   sinon `data-focus-initial`, sinon le premier élément qui se touche (jamais un champ d'office sur téléphone : le clavier
 *   ne doit pas s'ouvrir tout seul) ;
 * - Tab et Maj+Tab tournent dans la fenêtre ;
 * - Échap ne ferme que la fenêtre du DESSUS (plusieurs ouvertes l'une sur l'autre : une à la fois) ;
 * - à la fermeture, le focus revient là où il était.
 *
 * Usage : `const ref = useRef<HTMLDivElement>(null); usePiegeAFocus(ref, { onEchap: onFermer });` puis `ref` sur l'élément
 * `role="dialog"`. `actif: false` tant que la fenêtre n'est pas affichée.
 */
const pile: symbol[] = [];

const FOCALISABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focalisables(racine: HTMLElement): HTMLElement[] {
  return [...racine.querySelectorAll<HTMLElement>(FOCALISABLES)].filter((e) => e.getClientRects().length > 0);
}

export function usePiegeAFocus(ref: RefObject<HTMLElement | null>, o: { actif?: boolean; onEchap?: () => void } = {}): void {
  const actif = o.actif ?? true;
  const echap = useRef(o.onEchap);
  useEffect(() => {
    echap.current = o.onEchap;
  });
  useEffect(() => {
    if (!actif) return;
    const racine = ref.current;
    if (!racine) return;
    const marque = Symbol("fenetre");
    pile.push(marque);
    const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!racine.contains(document.activeElement)) {
      const ordinateur = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
      const cible = (ordinateur ? racine.querySelector<HTMLElement>("[data-focus-ordinateur]") : null) ?? racine.querySelector<HTMLElement>("[data-focus-initial]") ?? focalisables(racine)[0] ?? null;
      cible?.focus({ preventScroll: true });
    }
    const touche = (e: KeyboardEvent) => {
      if (pile[pile.length - 1] !== marque) return;
      if (e.key === "Escape") {
        if (!echap.current) return;
        e.preventDefault();
        e.stopPropagation();
        echap.current();
        return;
      }
      if (e.key !== "Tab") return;
      const liste = focalisables(racine);
      if (!liste.length) {
        e.preventDefault();
        return;
      }
      const premier = liste[0]!;
      const dernier = liste[liste.length - 1]!;
      const courant = document.activeElement;
      if (!racine.contains(courant)) {
        e.preventDefault();
        (e.shiftKey ? dernier : premier).focus();
      } else if (e.shiftKey && courant === premier) {
        e.preventDefault();
        dernier.focus();
      } else if (!e.shiftKey && courant === dernier) {
        e.preventDefault();
        premier.focus();
      }
    };
    // En capture : la fenêtre du dessus répond avant tout autre écouteur de la page.
    document.addEventListener("keydown", touche, true);
    return () => {
      document.removeEventListener("keydown", touche, true);
      const i = pile.indexOf(marque);
      if (i >= 0) pile.splice(i, 1);
      if (avant && avant.isConnected) avant.focus({ preventScroll: true });
    };
  }, [actif, ref]);
}

"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * LES MENUS « ··· » (recette du 25 décembre 2026, ordinateur : plusieurs menus restaient ouverts en même temps, Échap et un
 * clic à côté ne les fermaient pas). Un seul endroit pour tous :
 * - un seul menu ouvert à la fois : en ouvrir un ferme les autres ;
 * - un clic (ou un toucher) en dehors de `ref` le ferme ; sur un autre bouton ou lien, seulement une fois ce clic fait :
 *   fermer dès l'appui décalait la page sous la souris, et le clic tombait à côté du second « ··· » ;
 * - Échap le ferme, lui seul : la fenêtre qui est dessous reste ouverte.
 *
 * Usage : `const zone = useRef<HTMLDivElement>(null); useMenuUnique(menu, () => setMenu(false), zone);` avec `zone` sur
 * l'élément qui contient le bouton « ··· » ET le menu.
 */
const OUVERTURE = "mobiiz:menu-ouvert";
const SE_CLIQUE = 'button, a[href], label, input, select, textarea, summary, [role="button"]';

export function useMenuUnique(ouvert: boolean, fermer: () => void, ref: RefObject<HTMLElement | null>): void {
  const fermeture = useRef(fermer);
  useEffect(() => {
    fermeture.current = fermer;
  });
  useEffect(() => {
    if (!ouvert) return;
    const moi = Symbol("menu");
    window.dispatchEvent(new CustomEvent(OUVERTURE, { detail: moi }));
    const autre = (e: Event) => {
      if ((e as CustomEvent<symbol>).detail !== moi) fermeture.current();
    };
    const dehors = (e: Event) => {
      // La vibration de l'iPhone (`lib/haptique.ts`) clique un interrupteur invisible : ce n'est pas un clic à côté.
      if (!e.isTrusted) return;
      const cible = e.target as Element;
      if (ref.current?.contains(cible)) return;
      if (e.type === "pointerdown" && cible.closest?.(SE_CLIQUE)) return;
      fermeture.current();
    };
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Avant la fenêtre du dessous (écouteur posé sur `window`, en capture) : Échap ne ferme que le menu.
      e.preventDefault();
      e.stopPropagation();
      fermeture.current();
    };
    window.addEventListener(OUVERTURE, autre);
    document.addEventListener("pointerdown", dehors);
    document.addEventListener("click", dehors, true);
    window.addEventListener("keydown", touche, true);
    return () => {
      window.removeEventListener(OUVERTURE, autre);
      document.removeEventListener("pointerdown", dehors);
      document.removeEventListener("click", dehors, true);
      window.removeEventListener("keydown", touche, true);
    };
  }, [ouvert, ref]);
}

"use client";

import { useEffect, type RefObject } from "react";

/**
 * Plein écran par-dessus l'app : l'en-tête et le menu derrière deviennent inertes (ni touchés, ni lus) tant qu'il est ouvert.
 * Dans la page : tout le reste (en-tête, bandeaux). Hors de la page : seulement le menu, jamais le guide de première visite ni
 * l'afficheur de fichiers, qui s'ouvrent par-dessus.
 */
export function useFondInerte(zone: RefObject<HTMLElement | null>, actif = true) {
  useEffect(() => {
    if (!actif) return;
    const inertes: HTMLElement[] = [];
    for (let el = zone.current; el && el !== document.body; el = el.parentElement) {
      for (const frere of Array.from(el.parentElement?.children ?? [])) {
        const dansLaPage = !!el.parentElement?.closest("main");
        const menu = frere.tagName === "NAV" || !!frere.querySelector?.('nav[aria-label="Navigation principale"]');
        if (frere !== el && frere instanceof HTMLElement && !frere.inert && frere.tagName !== "SCRIPT" && !(frere instanceof HTMLInputElement) && (dansLaPage || menu)) {
          frere.inert = true;
          inertes.push(frere);
        }
      }
    }
    return () => inertes.forEach((e) => (e.inert = false));
  });
}

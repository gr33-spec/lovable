"use client";

import { useEffect } from "react";

/**
 * L'APPARITION SOBRE DE LA LANDING (Greg, 12 décembre 2026, « comme les sites artisans ») : chaque bloc marqué
 * `data-apparait` glisse de quelques pixels et s'éclaire quand il entre à l'écran, une seule fois. Sans JavaScript, ou sous
 * « réduire les animations », tout est visible tout de suite (la classe `ml-anime` n'est posée qu'ici).
 */
export function ApparitionLanding() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const racine = document.querySelector<HTMLElement>(".ml");
    if (!racine) return;
    const blocs = Array.from(racine.querySelectorAll<HTMLElement>("[data-apparait]"));
    const hauteur = window.innerHeight;
    // Ce qui est déjà à l'écran au chargement ne bouge pas (pas de saut ni de décalage mesuré).
    for (const b of blocs) if (b.getBoundingClientRect().top < hauteur) b.dataset.vu = "";
    racine.classList.add("ml-anime");
    const obs = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.vu = "";
          obs.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    for (const b of blocs) if (!("vu" in b.dataset)) obs.observe(b);
    return () => obs.disconnect();
  }, []);
  return null;
}

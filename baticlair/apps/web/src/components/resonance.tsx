"use client";

import { useEffect, useId, useRef } from "react";
import { creerResonance, DEPART, FILAMENTS, image, type EtatResonance, type Resonance as Moteur } from "@/lib/resonance";

const depart = image(DEPART);
const COEUR = depart(0);
const TRACES = FILAMENTS.map((f) => ({ ...f, d: depart(f.k) }));

/**
 * L'ANIMATION DE LA CONVERSATION VOCALE, « RÉSONANCE » (Greg, 26 décembre 2026) : le dessin du fichier de Greg, à l'identique
 * (35 filaments, cœur, halo, lueur, dégradés dorés, deux jeux de couleurs) ; le mouvement est dans `lib/resonance.ts`.
 * `niveau` : l'intensité réelle de la voix en cours (0 à 1), `null` quand on ne la connaît pas.
 */
export function Resonance({ etat, niveau, theme, className = "" }: { etat: EtatResonance; niveau?: () => number | null; theme: "sombre" | "clair"; className?: string }) {
  const id = useId().replace(/[^\w-]/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const moteur = useRef<Moteur | null>(null);
  const etatVu = useRef(etat);
  const mesure = useRef(niveau);
  useEffect(() => {
    mesure.current = niveau;
  });
  useEffect(() => {
    const r = creerResonance(svg.current!, { state: etatVu.current });
    moteur.current = r;
    const suivre = window.setInterval(() => {
      if (document.hidden) return;
      const e = r.getState();
      r.setAudioLevel(e === "listen" || e === "speak" ? (mesure.current?.() ?? null) : null);
    }, 50);
    return () => {
      window.clearInterval(suivre);
      r.destroy();
      moteur.current = null;
    };
  }, []);
  useEffect(() => {
    etatVu.current = etat;
    moteur.current?.setState(etat);
  }, [etat]);
  return (
    <svg ref={svg} viewBox="0 0 720 280" aria-hidden="true" data-resonance="" data-theme-resonance={theme} className={`resonance ${className}`}>
      <defs>
        <linearGradient id={`${id}-fil`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0" stopColor="var(--gold-outer)" stopOpacity="0" />
          <stop offset=".13" stopColor="var(--gold-outer)" stopOpacity=".64" />
          <stop offset=".35" stopColor="var(--gold-soft)" />
          <stop offset=".52" stopColor="var(--gold-mid)" />
          <stop offset=".66" stopColor="var(--gold-hot)" />
          <stop offset=".83" stopColor="var(--gold-soft)" stopOpacity=".72" />
          <stop offset="1" stopColor="var(--gold-outer)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-coeur`}>
          <stop offset="0" stopColor="var(--gold-mid)" stopOpacity="0" />
          <stop offset=".23" stopColor="var(--gold-soft)" stopOpacity=".88" />
          <stop offset=".55" stopColor="var(--gold-hot)" />
          <stop offset=".79" stopColor="var(--gold-mid)" />
          <stop offset="1" stopColor="var(--gold-mid)" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}-halo`} x="-20%" y="-120%" width="140%" height="340%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="3.3" />
        </filter>
        <filter id={`${id}-lueur`} x="-20%" y="-140%" width="140%" height="380%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>
      {/* L'opacité est sur le TRAIT, plus sur l'élément : même image, mais Safari ne fabrique plus un calque par filament (deux
          fois plus rapide, `scripts/perf/resonance-safari.mjs`). */}
      <g fill="none" strokeLinecap="round">
        <path data-core="true" d={COEUR} stroke="var(--gold-mid)" strokeWidth="10" strokeOpacity=".3" filter={`url(#${id}-lueur)`} />
        <path data-core="true" d={COEUR} stroke={`url(#${id}-coeur)`} strokeWidth="6" strokeLinejoin="round" strokeOpacity=".55" filter={`url(#${id}-halo)`} />
        {TRACES.map((f) => (
          <path key={f.k} data-k={f.k.toFixed(5)} d={f.d} stroke={`url(#${id}-fil)`} strokeWidth={f.epaisseur} strokeLinejoin="round" strokeOpacity={f.opacite} vectorEffect="non-scaling-stroke" />
        ))}
        <path data-core="true" d={COEUR} stroke={`url(#${id}-coeur)`} strokeWidth="1.65" strokeLinejoin="round" strokeOpacity=".92" />
      </g>
    </svg>
  );
}

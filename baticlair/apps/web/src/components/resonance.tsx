"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { creerResonance, DEPART, FILAMENTS, image, type EtatResonance, type Resonance as Moteur } from "@/lib/resonance";
import { creerSoie } from "@/lib/resonance-soie";

const depart = image(DEPART);
const COEUR = depart(0);
const TRACES = FILAMENTS.map((f) => ({ ...f, d: depart(f.k) }));

type Dessin = "soie" | "fils";
/** La puce graphique n'a pas suivi : on ne la redemande plus avant le prochain chargement de l'appli. */
let sansSoie = false;
/** Pour les tests : le dessin voulu, sans regarder la puce graphique ni la vitesse. */
const impose = () => (window as unknown as { __dessinOnde?: Dessin }).__dessinOnde;

/**
 * L'ANIMATION DE LA CONVERSATION VOCALE, « RÉSONANCE » : l'onde en soie dorée (Greg, 27 décembre 2026, `lib/resonance-soie.ts`) ;
 * en secours, quand le téléphone ne suit pas, le dessin d'origine de Greg (35 filaments, 26 décembre). Le mouvement est dans
 * `lib/resonance.ts`. `niveau` : l'intensité réelle de la voix en cours (0 à 1), `null` quand on ne la connaît pas.
 */
export function Resonance({ etat, niveau, theme, className = "" }: { etat: EtatResonance; niveau?: () => number | null; theme: "sombre" | "clair"; className?: string }) {
  const [dessin, setDessin] = useState<Dessin>("soie");
  const place = useRef<HTMLSpanElement>(null);
  const moteur = useRef<Moteur | null>(null);
  const etatVu = useRef(etat);
  const mesure = useRef(niveau);
  useEffect(() => {
    mesure.current = niveau;
  });
  // Avant le premier affichage : jamais les filaments un instant, puis la soie.
  useLayoutEffect(() => {
    const enFils = () => {
      sansSoie = true;
      setDessin("fils");
    };
    const voulu = impose();
    const soie = dessin === "soie" && voulu !== "fils" && (voulu === "soie" || !sansSoie) ? creerSoie(place.current!, { clair: theme === "clair", force: voulu === "soie", surPerte: enFils }) : null;
    if (dessin === "soie" && !soie) {
      setDessin("fils");
      return;
    }
    const r = creerResonance(place.current!, {
      state: etatVu.current,
      ...(soie ? { dessin: soie.dessiner, ...(voulu ? {} : { onLenteur: () => void (soie.alleger() || enFils()) }) } : {}),
    });
    moteur.current = r;
    const suivre = window.setInterval(() => {
      if (document.hidden) return;
      const e = r.getState();
      r.setAudioLevel(e === "listen" || e === "speak" ? (mesure.current?.() ?? null) : null);
    }, 50);
    return () => {
      window.clearInterval(suivre);
      r.destroy();
      soie?.detruire();
      moteur.current = null;
    };
  }, [dessin, theme]);
  useEffect(() => {
    etatVu.current = etat;
    moteur.current?.setState(etat);
  }, [etat]);
  return (
    <span ref={place} aria-hidden="true" data-resonance="" data-dessin={dessin} data-theme-resonance={theme} className={`resonance ${className}`}>
      {dessin === "fils" ? <Filaments /> : null}
    </span>
  );
}

/** Le secours : le dessin du fichier de Greg, à l'identique (35 filaments, cœur, halo, lueur, dégradés dorés). */
function Filaments() {
  const id = useId().replace(/[^\w-]/g, "");
  return (
    <svg viewBox="0 0 720 280" className="block h-full w-full overflow-visible">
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

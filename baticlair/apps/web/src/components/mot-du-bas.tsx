"use client";

import { useEffect, useState } from "react";

/**
 * UN MOT EN BAS DE L'ÉCRAN (Greg, 27 décembre 2026) : dit en quittant un écran, il s'affiche sur le suivant, quelques secondes,
 * au-dessus du menu, sans rien bloquer.
 */
const EVENEMENT = "mobiiz:mot-du-bas";
export const dire = (texte: string): void => void window.dispatchEvent(new CustomEvent(EVENEMENT, { detail: texte }));

export function MotDuBas() {
  const [mot, setMot] = useState<{ texte: string; n: number } | null>(null);
  useEffect(() => {
    const entendre = (e: Event) => setMot((avant) => ({ texte: (e as CustomEvent<string>).detail, n: (avant?.n ?? 0) + 1 }));
    window.addEventListener(EVENEMENT, entendre);
    return () => window.removeEventListener(EVENEMENT, entendre);
  }, []);
  useEffect(() => {
    if (!mot) return;
    const t = window.setTimeout(() => setMot(null), 5000);
    return () => window.clearTimeout(t);
  }, [mot]);
  if (!mot) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-space)+var(--plus-space))] z-[60] flex justify-center px-4 lg:bottom-8 lg:pl-64">
      <p key={mot.n} className="feuille-monte max-w-md rounded-2xl bg-[#111111] px-4 py-3 text-center text-[15px] leading-snug font-semibold text-white shadow-float ring-1 ring-white/15">{mot.texte}</p>
    </div>
  );
}

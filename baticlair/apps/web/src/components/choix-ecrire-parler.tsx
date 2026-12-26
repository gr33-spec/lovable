"use client";

import { Keyboard, Mic, X } from "lucide-react";
import { useEffect } from "react";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { useTheme } from "@/lib/theme";

/**
 * ÉCRIRE OU PARLER (Greg, 26 décembre 2026 : « j'aimerais pouvoir choisir texte ou voix, pourtant ça m'envoie automatiquement
 * vers la voix »). Un panneau bas, la liste reste visible au-dessus : deux gros boutons, rien ne s'écoute tant qu'il n'a pas choisi.
 */
export function ChoixEcrireParler({ onEcrire, onParler, onFermer }: { onEcrire: () => void; onParler: () => void; onFermer: () => void }) {
  const clair = useTheme() === "clair";
  const { quitter } = useFermerAuRetour(true, onFermer);
  // L'écran choisi s'ouvre à la place de ce panneau : son étape d'historique n'est pas retirée derrière lui.
  const choisir = (f: () => void) => () => {
    quitter();
    f();
  };
  useEffect(() => {
    const echap = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const carte = "pressable flex min-h-[84px] flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl text-[17px] font-bold";
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Modifier ma liste"
      className={`fixed inset-x-0 bottom-0 z-[60] flex flex-col gap-3 rounded-t-[28px] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-8px_30px_rgba(0,0,0,0.35)] lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-[400px] lg:rounded-[28px] ${clair ? "border border-[#111111]/10 bg-white text-[#111111]" : "border border-white/10 bg-[#111111] text-white"}`}
    >
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-[18px] font-bold">Tu veux changer quoi ?</p>
        <button type="button" onClick={onFermer} aria-label="Fermer" className={`pressable grid size-11 shrink-0 place-items-center rounded-full ${clair ? "bg-[#F1EDE6]" : "bg-[#2c2c2c]"}`}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={choisir(onEcrire)} className={`${carte} ${clair ? "bg-[#F1EDE6]" : "bg-[#2c2c2c]"}`}>
          <Keyboard size={28} aria-hidden="true" />
          Écrire
        </button>
        <button type="button" aria-label="Parler avec Mobiiz" onClick={choisir(onParler)} className={`${carte} bg-[#FED206] text-[#111111]`} style={{ color: "#111111" }}>
          <Mic size={28} aria-hidden="true" />
          Parler
        </button>
      </div>
    </div>
  );
}

"use client";

import { Keyboard, Mic, X } from "lucide-react";
import { useEffect } from "react";
import { figerLaPage } from "@/lib/figer-page";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";

/**
 * MOBIIZ, TOUJOURS LÀ (Greg, 22 décembre 2026 : « que Mobiiz soit toujours présent, comme un bouton flottant, et qu'on
 * comprenne bien qu'il est possible de discuter pour ajouter des choses, enlever ou modifier »). RÈGLE CHANGÉE : avant, trois
 * entrées éparpillées (« Discuter » et « Parler à Mobiiz » en haut de la liste, « Mobiiz » dans la barre d'envoi) → UN bouton
 * noir posé au-dessus de la barre d'envoi, avec la boule jaune : « Mobiiz · Ajoute, retire, modifie ». Un toucher ouvre le
 * choix : parler (une phrase à la voix, relue avant l'envoi), discuter (la conversation à la voix, Mobiiz répond à voix haute),
 * écrire. Tout passe par le même chemin : la fiche du chantier, puis le moteur recalcule la liste.
 */
export function BoutonMobiiz({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Modifier avec Mobiiz"
      onClick={onClick}
      className={`pressable flex min-h-13 items-center gap-2.5 rounded-full bg-[#111111] py-1.5 pr-4 pl-1.5 text-left text-white shadow-[0_10px_30px_-8px_rgba(17,17,17,0.55)] ring-2 ring-[#FED206] ${className}`}
    >
      <span aria-hidden="true" className="orbe-mini size-10 shrink-0 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #fffbe0, #fed206 45%, #c98a00)" }} />
      <span className="flex flex-col leading-tight">
        <span className="text-[16px] font-extrabold">Mobiiz</span>
        <span className="text-[12px] font-semibold text-white/80">Ajoute, retire, modifie</span>
      </span>
    </button>
  );
}

const EXEMPLES = ["« Ajoute 2 chatières »", "« Enlève le closoir »", "« Le faîtage fait 14 m »"];

/** Le choix : parler, discuter, écrire (`onEcrire` absent : la discussion a déjà sa barre pour écrire). */
export function ChoixMobiiz({ onParler, onDiscuter, onEcrire, onFermer }: { onParler: () => void; onDiscuter: () => void; onEcrire?: () => void; onFermer: () => void }) {
  useEffect(() => figerLaPage(), []);
  useFermerAuRetour(true, onFermer);
  return (
    <div role="dialog" aria-modal="true" aria-label="Modifier avec Mobiiz" className="fixed top-0 right-0 left-0 z-[60] flex h-dvh items-end justify-center bg-black/50 sm:items-center" onClick={onFermer}>
      <div className="fiche-monte flex w-full max-w-md flex-col gap-3 rounded-t-[28px] bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[20px] leading-tight font-extrabold">Qu&apos;est-ce que tu veux changer ?</p>
            <p className="mt-1 text-[14px] leading-snug text-muted">Ajoute, retire ou modifie ce que tu veux : Mobiiz recalcule ta liste.</p>
          </div>
          <button type="button" aria-label="Fermer" onClick={onFermer} className="pressable flex size-11 shrink-0 items-center justify-center rounded-full border border-line">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <button type="button" aria-label="Parler à Mobiiz" onClick={onParler} className="pressable flex min-h-14 items-center gap-3 rounded-2xl bg-[#FED206] px-4 text-left text-[#111111]">
          <Mic size={22} aria-hidden="true" />
          <span className="flex flex-col leading-tight">
            <span className="text-[16px] font-extrabold">Parler à Mobiiz</span>
            <span className="text-[13px] font-semibold">Tu dis ta phrase, tu la relis, elle part.</span>
          </span>
        </button>
        <button type="button" aria-label="Discuter" onClick={onDiscuter} className="pressable flex min-h-14 items-center gap-3 rounded-2xl bg-[#111111] px-4 text-left text-white">
          <span aria-hidden="true" className="size-6 shrink-0 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #fffbe0, #fed206 45%, #c98a00)" }} />
          <span className="flex flex-col leading-tight">
            <span className="text-[16px] font-extrabold">Discuter</span>
            <span className="text-[13px] font-semibold text-white/80">Une vraie conversation : il te répond à voix haute.</span>
          </span>
        </button>
        {onEcrire ? (
          <button type="button" aria-label="Écrire" onClick={onEcrire} className="pressable flex min-h-14 items-center gap-3 rounded-2xl border border-line px-4 text-left">
            <Keyboard size={22} aria-hidden="true" />
            <span className="flex flex-col leading-tight">
              <span className="text-[16px] font-extrabold">Écrire</span>
              <span className="text-[13px] text-muted">Tu tapes ce que tu veux changer.</span>
            </span>
          </button>
        ) : null}
        <p className="text-center text-[13px] text-muted">Par exemple : {EXEMPLES.join(", ")}</p>
      </div>
    </div>
  );
}

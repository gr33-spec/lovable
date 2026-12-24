"use client";

import { useEffect, useRef, useState } from "react";
import { useZoneVisible } from "@/components/chat-mobiiz";
import { ErrorNotice } from "@/components/ui";
import type { ApiError } from "@/lib/api";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";

const LIEN = "(votre lien personnel)";

/**
 * L'ÉCRAN D'ÉCRITURE DE L'E-MAIL (Greg, 24 décembre 2026, capture iPhone : clavier ouvert, le texte était caché derrière un
 * gros bouton et la liste se voyait dessous). Comme dans une messagerie : une barre fine en haut (« Annuler », « Enregistrer »),
 * le texte prend toute la place jusqu'au clavier et défile chez lui ; le papier continue derrière le clavier, la page ne se
 * voit jamais. « Annuler » après un changement demande d'abord ; le retour du téléphone garde ce qui est écrit.
 */
export function EcrireEmail({ depart, enCours, refus, onEnregistrer, onAnnuler }: { depart: string; enCours: boolean; refus: ApiError | null; onEnregistrer: (texte: string) => void; onAnnuler: () => void }) {
  const [texte, setTexte] = useState(depart);
  const [quitter, setQuitter] = useState(false);
  const champ = useRef<HTMLTextAreaElement>(null);
  const zone = useZoneVisible();
  const change = texte !== depart;
  useEffect(() => {
    const el = champ.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    // On relit depuis « Bonjour », pas depuis la signature.
    el.setSelectionRange(0, 0);
    el.scrollTop = 0;
  }, []);
  useFermerAuRetour(true, () => (change ? onEnregistrer(texte) : onAnnuler()));
  const annuler = () => (change ? setQuitter(true) : onAnnuler());
  return (
    <>
      <div aria-hidden="true" className="fixed inset-x-0 top-0 h-[200vh] bg-surface" />
      <div
        ref={zone}
        onKeyDown={(e) => {
          if (e.key === "Escape") annuler();
        }}
        className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-surface text-ink"
      >
        <div className="shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
          <div className="mx-auto grid w-full max-w-2xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 py-1.5">
            <button type="button" disabled={enCours} onClick={annuler} className="inline-flex min-h-11 items-center justify-self-start rounded-full px-3 text-[16px] font-semibold text-muted">
              Annuler
            </button>
            <label htmlFor="apercu-mail" className="text-[16px] font-bold">
              Ton e-mail
            </label>
            <button type="button" disabled={enCours} onClick={() => onEnregistrer(texte)} className="pressable inline-flex min-h-11 items-center justify-self-end rounded-full bg-[#FED206] px-4 text-[16px] font-bold text-[#111111] disabled:opacity-60">
              Enregistrer
            </button>
          </div>
        </div>
        <textarea
          ref={champ}
          id="apercu-mail"
          value={texte}
          maxLength={5000}
          autoComplete="off"
          onChange={(e) => {
            setTexte(e.target.value);
            setQuitter(false);
          }}
          className="mx-auto min-h-0 w-full max-w-2xl grow resize-none overscroll-contain border-0 bg-transparent px-5 py-4 text-[16px] leading-relaxed text-ink outline-none"
        />
        <div className="shrink-0 border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-2xl px-5 py-2">
            {refus ? (
              <ErrorNotice error={refus} />
            ) : quitter ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-x-3">
                <p className="text-[15px] font-bold">Abandonner tes changements ?</p>
                <div className="flex gap-1">
                  <button type="button" onClick={onAnnuler} className="inline-flex min-h-11 items-center rounded-full px-3 text-[15px] font-semibold text-muted">
                    Abandonner
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuitter(false);
                      champ.current?.focus({ preventScroll: true });
                    }}
                    className="pressable inline-flex min-h-11 items-center rounded-full border border-line px-4 text-[15px] font-bold"
                  >
                    Continuer
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[14px] leading-snug text-muted">{texte.includes(LIEN) ? "Chaque négoce aura son propre lien dans l'e-mail." : "Lien du négoce effacé : Mobiiz le remettra à la fin."}</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

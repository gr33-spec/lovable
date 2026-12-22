"use client";

import { Keyboard, Mic, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { COULEURS_CHAT, EcouteEnCours } from "@/components/chat-mobiiz";
import { useDictee, PHRASES_DICTEE } from "@/lib/dictee";
import { figerLaPage } from "@/lib/figer-page";

/** Ce que Mobiiz répond à une phrase : sa phrase, et ses boutons quand il a un doute. */
export interface ReponseDeMobiiz {
  texte: string;
  boutons: string[];
}

/**
 * PARLER À MOBIIZ (Greg, 21 décembre 2026 : « si le mec a mis un devis et qu'il se rend compte qu'il y a quelque chose qui ne
 * va pas, un bouton « Parler à Mobiiz », on revoit la petite boule, l'ondulation ; pause, reprise et arrêt ; « finalement,
 * dans le devis je me suis trompé, c'est pas de l'ardoise 32-22, c'est de la 30-20 » et ça refait le quantitatif »).
 * Plein écran : l'onde qui suit la voix, le chrono, « Pause » / « Reprendre », « Arrêter », « Annuler » ; à l'arrêt, ce qui a
 * été dit se relit et se corrige, puis part à la fiche chantier (le même chemin que tout ce qui se dit : l'IA, sinon le code,
 * puis le moteur recalcule la liste entière). Rien ne part sans « Envoyer à Mobiiz ».
 * `onEnvoyer` rend la réponse de Mobiiz (elle s'affiche ici, avec ses boutons), ou rien (l'écran se ferme : la réponse
 * s'affiche ailleurs, dans la discussion des questions).
 */
export function ParlerAMobiiz({ onEnvoyer, onFermer, onMainsLibres, onEcrire, exemple = "Ex. : « Ajoute 2 chatières », « Le faîtage fait 14 m »" }: { onEnvoyer: (texte: string) => Promise<ReponseDeMobiiz | null> | void; onFermer: () => void; /** La conversation à voix haute (Mobiiz répond en parlant). */ onMainsLibres?: () => void; /** Écrire dans la discussion écrite de la liste, au lieu de relire ici. */ onEcrire?: () => void; exemple?: string }) {
  const [etape, setEtape] = useState<"ecoute" | "relire" | "envoi" | "reponse">("ecoute");
  const [texte, setTexte] = useState("");
  const [entendu, setEntendu] = useState("");
  const [enPause, setEnPause] = useState(false);
  const [reponse, setReponse] = useState<ReponseDeMobiiz | null>(null);
  const [echec, setEchec] = useState(false);
  const dit = useRef("");
  const pause = useRef(false);
  const annulee = useRef(false);
  const ecoutait = useRef(false);
  const caseTexte = useRef<HTMLTextAreaElement>(null);
  const dictee = useDictee(
    useCallback((t: string) => {
      dit.current = t;
      setEntendu(t);
    }, []),
    { continu: true },
  );
  useEffect(() => figerLaPage(), []);
  // L'écoute démarre dès l'ouverture : on touche « Parler à Mobiiz », on parle.
  const demarrer = useCallback(() => {
    dit.current = "";
    setEntendu("");
    annulee.current = false;
    pause.current = false;
    setEnPause(false);
    setEchec(false);
    setReponse(null);
    setEtape("ecoute");
    dictee.demarrer();
  }, [dictee]);
  const lance = useRef(false);
  useEffect(() => {
    if (lance.current) return;
    lance.current = true;
    demarrer();
  }, [demarrer]);
  useEffect(() => {
    if (dictee.ecoute) {
      ecoutait.current = true;
      return;
    }
    if (!ecoutait.current) return;
    ecoutait.current = false;
    if (annulee.current || pause.current) return;
    setTexte(dit.current.trim());
    setEtape("relire");
  }, [dictee.ecoute]);
  useEffect(() => {
    const c = caseTexte.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${c.scrollHeight + 2}px`;
  });
  const fermer = () => {
    annulee.current = true;
    dictee.annuler();
    onFermer();
  };
  const envoyer = async (phrase: string) => {
    const t = phrase.trim();
    if (!t) return;
    setEtape("envoi");
    setEchec(false);
    try {
      const r = await onEnvoyer(t);
      if (!r) return onFermer();
      setReponse(r);
      setEtape("reponse");
    } catch {
      setEchec(true);
      setTexte(t);
      setEtape("relire");
    }
  };
  const probleme = dictee.probleme && dictee.probleme !== PHRASES_DICTEE.rien ? dictee.probleme : null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Parler à Mobiiz" className="fixed top-0 left-0 z-[60] flex h-[100dvh] w-full flex-col text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <div className="flex items-center justify-between px-3 pt-[max(env(safe-area-inset-top),8px)] pb-2">
        <p className="pl-2 text-[18px] font-extrabold">Parler à Mobiiz</p>
        <div className="flex items-center gap-1">
          {/* MOBIIZ, TOUJOURS LÀ (revue UX du 22 décembre 2026) : un seul écran ; écrire au lieu de parler, d'un toucher. */}
          {etape === "ecoute" || (onEcrire && etape === "relire") ? (
            <button
              type="button"
              onClick={() => {
                annulee.current = true;
                dictee.annuler();
                pause.current = false;
                setEnPause(false);
                if (onEcrire) return onEcrire();
                setTexte(dit.current.trim());
                setEtape("relire");
              }}
              className="pressable flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-[15px] font-bold"
              style={{ borderColor: COULEURS_CHAT.trait }}
            >
              <Keyboard size={18} aria-hidden="true" /> Écrire
            </button>
          ) : null}
          <button type="button" onClick={fermer} aria-label="Fermer" className="pressable flex size-11 items-center justify-center rounded-full">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      </div>
      {onMainsLibres && etape === "ecoute" ? (
        <button
          type="button"
          onClick={() => {
            annulee.current = true;
            dictee.annuler();
            onMainsLibres();
          }}
          className="pressable mx-auto mb-1 flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold underline underline-offset-4">
          <span aria-hidden="true" className="size-4 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #fffbe0, #fed206 45%, #e0a800)" }} />
          Mode mains libres : Mobiiz te répond à voix haute
        </button>
      ) : null}
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col px-4 pb-[max(env(safe-area-inset-bottom),12px)]">
        {probleme ? (
          <p role="alert" className="px-2 pb-2 text-[14px] font-semibold text-[#FF8A6B]">
            {probleme}
          </p>
        ) : null}
        {etape === "ecoute" && (dictee.ecoute || enPause) ? (
          <EcouteEnCours
            activite={dictee.activite}
            enDirect={entendu}
            exemple={exemple}
            enPause={enPause}
            onPause={() => {
              pause.current = true;
              setEnPause(true);
              dictee.arreter();
            }}
            onReprendre={() => {
              pause.current = false;
              setEnPause(false);
              dictee.reprendre();
            }}
            onArreter={() => {
              if (!pause.current) return dictee.arreter();
              pause.current = false;
              setEnPause(false);
              setTexte(dit.current.trim());
              setEtape("relire");
            }}
            onAnnuler={fermer}
          />
        ) : etape === "ecoute" ? (
          // Le micro n'a pas démarré (refus, coupure) : un toucher le relance, ou l'on écrit.
          <section aria-label="Micro" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <button type="button" onClick={demarrer} aria-label="Parler" className="micro-pulse pressable flex size-28 items-center justify-center rounded-full text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
              <Mic size={44} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <p className="text-[17px] font-bold">Touche pour parler</p>
            <button
              type="button"
              onClick={() => {
                setTexte("");
                setEtape("relire");
              }}
              className="pressable min-h-12 rounded-full border-2 px-5 text-[16px] font-bold"
              style={{ borderColor: COULEURS_CHAT.trait }}
            >
              Écrire plutôt
            </button>
          </section>
        ) : etape === "relire" ? (
          <section aria-label="Ce que tu as dit" className="mt-auto flex flex-col gap-2 rounded-[28px] p-3" style={{ backgroundColor: "var(--chat-carte)" }}>
            {echec ? (
              <p role="alert" className="px-1 text-[15px] font-semibold text-[#B3261E]">
                Ça n&apos;est pas parti. Ta phrase est gardée : réessaie dans un instant.
              </p>
            ) : null}
            <label className="px-1 text-[14px] font-semibold text-[#111111]/70" htmlFor="parler-ce-que-tu-as-dit">
              {texte ? "Relis et corrige si besoin :" : "Écris ce que tu veux changer :"}
            </label>
            <textarea ref={caseTexte} id="parler-ce-que-tu-as-dit" value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} className="w-full resize-none overflow-hidden rounded-[20px] px-4 py-3 text-[17px] leading-snug text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }} />
            <button type="button" disabled={!texte.trim()} onClick={() => void envoyer(texte)} className="pressable min-h-12 rounded-full bg-[#111111] px-5 text-[16px] font-extrabold text-white disabled:opacity-50">
              Envoyer à Mobiiz
            </button>
            <button type="button" onClick={demarrer} className="pressable min-h-11 rounded-full px-4 text-[15px] font-semibold text-[#111111]/75">
              Recommencer
            </button>
          </section>
        ) : etape === "envoi" ? (
          <p role="status" className="mt-auto animate-pulse px-2 pb-6 text-[18px] font-semibold">
            Je mets ta liste à jour…
          </p>
        ) : (
          <section aria-label="Réponse de Mobiiz" className="mt-auto flex flex-col gap-3 pb-2">
            <p className="rounded-[22px] px-4 py-3 text-[17px] leading-snug" style={{ backgroundColor: "var(--chat-carte)", color: "#111111" }}>
              {reponse?.texte}
            </p>
            {reponse?.boutons.length ? (
              <div role="group" aria-label="Ta réponse" className="flex flex-wrap gap-2">
                {reponse.boutons.map((b) => (
                  <button key={b} type="button" onClick={() => void envoyer(b)} className="pressable min-h-12 rounded-full border-2 px-4 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.jaune }}>
                    {b}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex gap-2">
              <button type="button" onClick={demarrer} className="pressable flex min-h-13 grow items-center justify-center gap-2 rounded-full px-5 text-[16px] font-extrabold text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
                <Mic size={18} aria-hidden="true" /> Parler encore
              </button>
              <button type="button" onClick={onFermer} className="pressable min-h-13 rounded-full border-2 px-5 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.trait }}>
                Voir ma liste
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

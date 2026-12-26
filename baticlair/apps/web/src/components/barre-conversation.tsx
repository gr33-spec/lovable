"use client";

import { ArrowUp, Camera, Mic } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { PHRASES_DICTEE, useDictee } from "@/lib/dictee";
import { conversationDisponible, direLeRepli } from "@/lib/voix-realtime";
import { AideMicroBloque, COULEURS_CHAT, EcouteEnCours } from "./chat-mobiiz";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/** Ce que rend la remise au propre d'une dictée ; `iaIndisponible` : la saisie à la main s'ouvre (Greg, 13 décembre 2026). */
export type AuPropre = { texte: string; versLeMoteur: boolean; parLIa?: boolean; iaIndisponible?: string; cause?: string };

const LIGNES_MAX = 14;

/**
 * UNE SEULE BARRE (Greg, 24 décembre 2026 : « Photo ou voix » à simplifier) : un appareil photo (l'appareil ou la galerie, le
 * téléphone propose les deux), le champ « Écris ou parle… » et UN gros micro jaune. Le micro ouvre la conversation à voix
 * haute ; si elle n'est pas disponible, la dictée part toute seule, au même endroit. RÈGLE CHANGÉE : avant, six boutons
 * (Parler avec Mobiiz, Dicter, Écrire plutôt, Prendre une photo, Ma galerie, Voir un exemple) et deux micros.
 * La dictée s'écrit dans le champ, remise au propre, à corriger ; rien ne part sans « Envoyer ».
 */
export function BarreConversation({
  valeur,
  onChange,
  onEnvoyer,
  occupe,
  idPhoto,
  parler,
  onParlerFini,
  onSansIa,
  avant,
}: {
  valeur: string;
  onChange: (v: string) => void;
  onEnvoyer: (texte: string, propre?: AuPropre) => void;
  occupe: boolean;
  idPhoto: string;
  /** Ouvre la conversation à voix haute ; absente (ajout à une liste en cours) : le micro dicte. */
  parler?: (() => void) | undefined;
  /** La conversation n'a pas pu s'ouvrir : ce nombre change, la dictée part. */
  onParlerFini: number;
  onSansIa: (cause: unknown) => void;
  avant?: React.ReactNode;
}) {
  const champ = useRef<HTMLTextAreaElement>(null);
  // La conversation à voix haute existe-t-elle ici ? Su d'avance : sans elle, le toucher lance la dictée tout de suite
  // (Safari veut que le micro parte du toucher).
  const vocale = useRef(true);
  useEffect(() => {
    let fini = false;
    void conversationDisponible().then((oui) => {
      if (!fini) vocale.current = oui;
    });
    return () => {
      fini = true;
    };
  }, []);

  const dit = useRef("");
  const annulee = useRef(false);
  const pause = useRef(false);
  const ecoutait = useRef(false);
  // Safari coupe parfois le micro sur une erreur de réseau : il repart tout seul, trois fois de suite au plus, rien n'est perdu.
  const relances = useRef(0);
  const [relance, setRelance] = useState(false);
  const [entendu, setEntendu] = useState("");
  const [enPause, setEnPause] = useState(false);
  const [dicte, setDicte] = useState(false);
  const [transcrit, setTranscrit] = useState(false);
  const [rien, setRien] = useState(false);
  const [propre, setPropre] = useState<AuPropre | null>(null);
  const dictee = useDictee(
    useCallback((t: string) => {
      dit.current = t;
      relances.current = 0;
      setRelance(false);
      setEntendu(t);
    }, []),
    { continu: true },
  );

  const reprendre = useRef(dictee.reprendre);
  useEffect(() => {
    reprendre.current = dictee.reprendre;
  }, [dictee.reprendre]);

  const finir = useCallback(() => {
    const brut = dit.current.trim();
    setDicte(false);
    if (!brut) return setRien(true);
    onChange(brut);
    setTranscrit(true);
    void api<AuPropre>("/v1/quantitatifs/dictee/au-propre", { method: "POST", body: { texte: brut } })
      .then((r) => {
        if (r.iaIndisponible) return onSansIa(r.cause);
        setPropre(r);
        onChange(r.texte);
      })
      .catch(() => undefined)
      .finally(() => setTranscrit(false));
  }, [onChange, onSansIa]);

  useEffect(() => {
    if (dictee.ecoute) {
      ecoutait.current = true;
      return;
    }
    if (!ecoutait.current) return;
    ecoutait.current = false;
    if (annulee.current || pause.current) return;
    if (dictee.probleme === PHRASES_DICTEE.erreur && relances.current < 3) {
      relances.current += 1;
      setRelance(true);
      window.setTimeout(() => !annulee.current && reprendre.current(), 300);
      return;
    }
    setRelance(false);
    finir();
  }, [dictee.ecoute, dictee.probleme, finir]);

  const dicter = useCallback(() => {
    dit.current = "";
    annulee.current = false;
    pause.current = false;
    setEntendu("");
    setEnPause(false);
    setRelance(false);
    relances.current = 0;
    setRien(false);
    setPropre(null);
    setDicte(true);
    dictee.demarrer();
  }, [dictee]);

  // La conversation à voix haute n'a pas pu s'ouvrir : la dictée prend la suite, sans rien demander.
  const dernier = useRef(onParlerFini);
  useEffect(() => {
    if (dernier.current === onParlerFini) return;
    // Un échec n'éteint pas la conversation (Greg, 26 décembre 2026 : la dictée, seulement en vrai secours) : elle se
    // réessaie au prochain toucher. RÈGLE CHANGÉE : avant, un seul échec laissait la dictée pour toute la visite.
    dernier.current = onParlerFini;
    dicter();
  }, [onParlerFini, dicter]);

  useLayoutEffect(() => {
    const el = champ.current;
    if (!el) return;
    el.style.height = "auto";
    const s = getComputedStyle(el);
    el.style.height = `${Math.min(el.scrollHeight, (Number.parseFloat(s.lineHeight) || 22) * LIGNES_MAX + Number.parseFloat(s.paddingTop) + Number.parseFloat(s.paddingBottom))}px`;
  }, [valeur, dicte, transcrit]);

  const plein = valeur.trim().length > 0;
  const envoyer = () => {
    if (!plein || occupe || transcrit) return;
    const p = propre;
    setPropre(null);
    onEnvoyer(valeur.trim(), p ?? undefined);
  };
  const probleme = dictee.probleme && dictee.probleme !== PHRASES_DICTEE.rien ? dictee.probleme : null;
  const bas = "shrink-0 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),10px)] lg:px-6";

  if (dicte && (relance || (!probleme && (dictee.ecoute || enPause)))) {
    return (
      <div className={`${bas} flex max-h-[62dvh] min-h-[280px] flex-col border-t`} style={{ backgroundColor: COULEURS_CHAT.fond, borderColor: COULEURS_CHAT.trait }}>
        <EcouteEnCours
          activite={dictee.activite}
          enDirect={entendu}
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
            finir();
          }}
          onAnnuler={() => {
            annulee.current = true;
            pause.current = false;
            setEnPause(false);
            setDicte(false);
            dit.current = "";
            dictee.annuler();
          }}
        />
      </div>
    );
  }

  return (
    <div className={bas} style={{ backgroundColor: COULEURS_CHAT.fond }}>
      {avant}
      {probleme === PHRASES_DICTEE.refuse ? (
        <AideMicroBloque onReessayer={dicter} />
      ) : probleme || rien ? (
        <p role="alert" className="px-2 pb-2 text-[14px] font-semibold text-[#FF8A6B]">
          {probleme ?? "Je n'ai rien entendu. Réessaie en parlant près du téléphone, ou écris."}
        </p>
      ) : null}
      {transcrit ? (
        <p role="status" className="animate-pulse px-2 pb-2 text-[15px] font-semibold">
          Je transcris…
        </p>
      ) : propre && plein ? (
        <p className="px-2 pb-2 text-[14px] font-semibold text-[var(--chat-texte)]/80">{propre.parLIa ? "Ce que j'ai compris. Corrige au doigt si besoin." : "Relis et corrige si besoin."}</p>
      ) : null}
      <form
        className="flex items-end gap-1.5 rounded-[34px] p-1.5"
        style={{ backgroundColor: "var(--chat-carte)" }}
        onSubmit={(e) => {
          e.preventDefault();
          envoyer();
        }}
      >
        <label htmlFor={idPhoto} aria-label="Envoyer une photo" className={`pressable mb-1 grid size-12 shrink-0 cursor-pointer place-items-center rounded-full text-[#111111] focus-within:outline-2 ${occupe ? "pointer-events-none opacity-40" : ""}`}>
          <Camera size={24} aria-hidden="true" />
        </label>
        <label className="flex min-h-14 min-w-0 flex-1 items-center">
          <span className="sr-only">Ton message</span>
          <textarea {...TEXTE_LIBRE}
            ref={champ}
            rows={1}
            value={valeur}
            enterKeyHint="send"
            onChange={(e) => {
              setRien(false);
              onChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                envoyer();
              }
            }}
            placeholder="Écris ou parle…"
            className="max-h-[45dvh] w-full resize-none bg-transparent py-2.5 text-[17px] leading-6 text-[#111111] outline-none placeholder:text-[#111111]/60"
          />
        </label>
        {plein ? (
          <button type="submit" aria-label="Envoyer le message" disabled={occupe || transcrit} className="pressable grid size-14 shrink-0 place-items-center rounded-full text-[#111111] disabled:opacity-40" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
            <ArrowUp size={26} strokeWidth={2.6} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" aria-label="Parler avec Mobiiz" disabled={occupe} onClick={() => {
            if (parler && vocale.current) return parler();
            if (parler) direLeRepli();
            dicter();
          }} className="pressable grid size-14 shrink-0 place-items-center rounded-full text-[#111111] disabled:opacity-40" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
            <Mic size={28} strokeWidth={2.3} aria-hidden="true" />
          </button>
        )}
      </form>
    </div>
  );
}

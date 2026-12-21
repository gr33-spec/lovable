"use client";

import { Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDictee } from "@/lib/dictee";
import { figerLaPage } from "@/lib/figer-page";

/**
 * LE MODE CONVERSATION (Greg, 21 décembre 2026 : « une IA conversationnelle, quelque chose de vraiment joli, comme la boule
 * de Gemini ou de ChatGPT, qui bouge »). Plein écran, une boule de lumière jaune : elle écoute (elle suit la voix), elle
 * réfléchit (elle tourne doucement), elle parle (elle respire au rythme de la phrase). Mobiiz pose sa question à voix haute,
 * l'artisan répond, un silence d'une seconde et demie envoie la réponse, Mobiiz enchaîne. « Pause » / « Reprendre »,
 * « J'ai fini » pour envoyer tout de suite, la croix pour sortir. Ce que l'artisan dit suit le même chemin que s'il
 * l'écrivait (questions, fiche chantier, moteur) : la conversation ne calcule rien elle-même.
 * La voix de Mobiiz est celle du téléphone (synthèse du navigateur) : aucun coût, rien d'installé. Sans elle, la phrase
 * s'affiche et l'écoute reprend.
 */

/** La voix du téléphone se débloque au toucher (Safari) : à appeler dans le geste qui ouvre la conversation. */
export function deverrouillerLaVoix() {
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    // pas de voix : la phrase s'affichera
  }
}

/** La phrase dite à voix haute : sans les signes que la voix lirait mal. */
const aDire = (t: string) => t.replace(/[«»*_#]/g, "").replace(/\s+·\s+/g, ", ").replace(/m²/g, " mètres carrés").replace(/\bml\b/g, "mètres").trim();

function voixFrancaise(): SpeechSynthesisVoice | null {
  const voix = window.speechSynthesis.getVoices();
  return voix.find((v) => v.lang === "fr-FR" && /google|amelie|audrey|thomas|marie/i.test(v.name)) ?? voix.find((v) => v.lang.startsWith("fr")) ?? null;
}

type Etat = "parle" | "ecoute" | "pause" | "reflechit";

export function ModeConversation({ ouverture, onDire, onFermer }: { ouverture: string; onDire: (texte: string) => Promise<string | null>; onFermer: () => void }) {
  const [etat, setEtat] = useState<Etat>("parle");
  const [phrase, setPhrase] = useState(ouverture);
  const [entendu, setEntendu] = useState("");
  const dit = useRef("");
  const dernierMot = useRef(0);
  const energie = useRef(0);
  const ferme = useRef(false);
  const envoi = useRef(false);
  const dictee = useDictee(
    useCallback((t: string) => {
      dit.current = t;
      dernierMot.current = Date.now();
      energie.current = 1;
      setEntendu(t);
    }, []),
    { continu: true },
  );
  useEffect(() => figerLaPage(), []);

  const ecouter = useCallback(() => {
    if (ferme.current) return;
    dit.current = "";
    setEntendu("");
    dernierMot.current = 0;
    envoi.current = false;
    setEtat("ecoute");
    dictee.demarrer();
  }, [dictee]);

  // Mobiiz parle, puis écoute. Sans voix sur ce téléphone : la phrase reste écrite, l'écoute repart.
  const parler = useCallback(
    (texte: string) => {
      setPhrase(texte);
      setEtat("parle");
      const synthese = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
      if (!synthese || !texte.trim()) {
        window.setTimeout(ecouter, 600);
        return;
      }
      synthese.cancel();
      const u = new SpeechSynthesisUtterance(aDire(texte));
      u.lang = "fr-FR";
      u.rate = 1.05;
      const v = voixFrancaise();
      if (v) u.voice = v;
      let fini = false;
      const suite = () => {
        if (fini) return;
        fini = true;
        window.setTimeout(ecouter, 250);
      };
      u.onend = suite;
      u.onerror = suite;
      synthese.speak(u);
      // Une voix qui ne finit jamais (Safari, appli en arrière-plan) : l'écoute repart quand même.
      window.setTimeout(suite, Math.min(20_000, 2500 + texte.length * 90));
    },
    [ecouter],
  );

  const lance = useRef(false);
  useEffect(() => {
    if (lance.current) return;
    lance.current = true;
    parler(ouverture);
  }, [ouverture, parler]);

  const envoyer = useCallback(async () => {
    if (envoi.current) return;
    const texte = dit.current.trim();
    if (!texte) return;
    envoi.current = true;
    dictee.arreter();
    setEtat("reflechit");
    const reponse = await onDire(texte).catch(() => "Ça n'est pas passé. Redis-le moi, s'il te plaît.");
    if (ferme.current) return;
    parler(reponse ?? "C'est noté. On continue ?");
  }, [dictee, onDire, parler]);

  // Un silence d'une seconde et demie après des mots : la réponse part.
  useEffect(() => {
    if (etat !== "ecoute") return;
    const t = window.setInterval(() => {
      if (dernierMot.current && dit.current.trim() && Date.now() - dernierMot.current > 1500) void envoyer();
    }, 250);
    return () => window.clearInterval(t);
  }, [etat, envoyer]);

  const fermer = () => {
    ferme.current = true;
    dictee.annuler();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    onFermer();
  };
  useEffect(
    () => () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );

  const pause = () => {
    dictee.arreter();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setEtat("pause");
  };
  const reprendre = () => {
    // La reprise garde ce qui a été dit avant la pause ; rien de dit encore : une écoute neuve.
    if (!dit.current.trim()) return ecouter();
    setEtat("ecoute");
    dictee.reprendre();
  };

  // La boule suit la voix : chaque mot reconnu la gonfle, elle retombe doucement.
  const [niveau, setNiveau] = useState(0);
  useEffect(() => {
    let image = 0;
    const tomber = () => {
      energie.current = energie.current > 0.01 ? energie.current * 0.92 : 0;
      setNiveau(energie.current);
      image = requestAnimationFrame(tomber);
    };
    image = requestAnimationFrame(tomber);
    return () => cancelAnimationFrame(image);
  }, []);

  const statut = etat === "parle" ? "Mobiiz parle" : etat === "ecoute" ? "Je t'écoute" : etat === "pause" ? "En pause" : "Je réfléchis…";
  return (
    <div role="dialog" aria-modal="true" aria-label="Conversation avec Mobiiz" className="fixed top-0 left-0 z-[70] flex h-[100dvh] w-full flex-col items-center bg-[#0B0B0C] text-white">
      <div className="flex w-full items-center justify-between px-3 pt-[max(env(safe-area-inset-top),8px)]">
        <p className="pl-2 text-[16px] font-bold text-white/70">Conversation avec Mobiiz</p>
        <button type="button" onClick={fermer} aria-label="Fermer la conversation" className="pressable flex size-11 items-center justify-center rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#FFFFFF" }}>
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <div className="flex min-h-0 w-full max-w-xl flex-1 flex-col items-center justify-center gap-8 px-6">
        <div aria-hidden="true" className={`orbe orbe-${etat}`} style={{ ["--niveau" as string]: String(niveau) }}>
          <span className="orbe-coeur" />
          <span className="orbe-halo" />
        </div>
        <p role="status" className="text-[15px] font-bold uppercase tracking-[0.12em] text-[#FED206]">
          {statut}
        </p>
        <p aria-label="Ce que dit Mobiiz" className="min-h-[3.5em] text-center text-[20px] font-semibold leading-snug">
          {phrase}
        </p>
        {etat === "ecoute" || etat === "pause" ? (
          <p aria-label="Ce que tu dis" className="min-h-[2.5em] text-center text-[17px] leading-snug text-white/70">
            {entendu}
          </p>
        ) : null}
        {dictee.probleme ? (
          <p role="alert" className="text-center text-[14px] font-semibold text-[#FF8A6B]">
            {dictee.probleme}
          </p>
        ) : null}
      </div>
      <div className="flex w-full max-w-xl items-center gap-3 px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        {etat === "pause" ? (
          <button type="button" onClick={reprendre} aria-label="Reprendre la conversation" className="pressable flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full text-[17px] font-bold" style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#FFFFFF" }}>
            <Play size={18} fill="currentColor" aria-hidden="true" /> Reprendre
          </button>
        ) : (
          <button type="button" onClick={pause} aria-label="Mettre la conversation en pause" className="pressable flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full text-[17px] font-bold" style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#FFFFFF" }}>
            <Pause size={18} fill="currentColor" aria-hidden="true" /> Pause
          </button>
        )}
        <button type="button" disabled={!entendu.trim() || etat === "reflechit" || etat === "parle"} onClick={() => void envoyer()} className="pressable min-h-14 flex-1 rounded-full bg-[#FED206] text-[17px] font-extrabold text-[#111111] disabled:opacity-40">
          J&apos;ai fini
        </button>
      </div>
    </div>
  );
}

/** La conversation reste ouverte d'un écran à l'autre (les questions, puis la liste) le temps de l'onglet. */
export const CONVERSATION_OUVERTE = "mobiiz-conversation";

/** Le bouton qui ouvre la conversation : une petite boule et « Discuter ». */
export function BoutonConversation({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`pressable flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#111111] px-4 text-[16px] font-extrabold text-white ${className}`}>
      <span aria-hidden="true" className="size-5 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #fffbe0, #fed206 45%, #c98a00)" }} />
      Discuter
    </button>
  );
}

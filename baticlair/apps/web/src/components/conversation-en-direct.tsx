"use client";

import { Camera, ChevronDown, Pause, Play, Send, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { phraseDesConstats } from "@baticlair/domain";
import { api } from "@/lib/api";
import type { EtatResonance } from "@/lib/resonance";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { useTheme } from "@/lib/theme";
import type { EvenementVoix, SessionVoix } from "@/lib/voix-realtime";
import { Resonance } from "./resonance";

/**
 * LA CONVERSATION EN DIRECT, COMME CHATGPT (Greg, 24 puis 27 décembre 2026) : une barre compacte tout en bas, à la place de la
 * saisie : l'onde en petit, l'état, « Pause », le son et la croix, sur une rangée. La conversation défile au-dessus, rien n'est
 * caché. Un toucher sur l'onde ouvre le grand mode (l'onde en grand, écrire, montrer une photo), refermé d'un geste vers le bas.
 * RÈGLE CHANGÉE : avant, un panneau d'un tiers de l'écran avec son propre fil de messages, posé par-dessus la conversation.
 * Le micro reste ouvert (on parle quand on veut, on coupe la parole à Mobiiz). Tout ce qui touche au chantier passe par `onDire`
 * (le chemin de l'écran : questions, fiche chantier, moteur).
 * `echange` : l'écran n'a pas de conversation à lui (la liste, les suggestions) ; le dernier échange se lit au-dessus de la barre.
 */
type Ligne = { de: "mobiiz" | "moi"; texte: string };

type Etat = "ecoute" | "artisan-parle" | "reflechit" | "parle" | "coupee";
/** L'état et l'animation « Résonance » disent la même chose, au même instant (Greg, 27 décembre 2026 : « Je t'écoute », « Je réfléchis », « Je réponds »). */
const ETATS: Record<Etat, { texte: string; onde: EtatResonance }> = {
  ecoute: { texte: "Je t'écoute", onde: "idle" },
  "artisan-parle": { texte: "Je t'écoute", onde: "listen" },
  reflechit: { texte: "Je réfléchis", onde: "think" },
  parle: { texte: "Je réponds", onde: "speak" },
  coupee: { texte: "En pause", onde: "idle" },
};

/** Une photo réduite sur le téléphone (1 568 px au plus, JPEG). */
async function reduire(f: File): Promise<Blob> {
  const image = await createImageBitmap(f);
  const echelle = Math.min(1, 1568 / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  toile.getContext("2d")!.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return new Promise((ok, non) => toile.toBlob((b) => (b ? ok(b) : non(new Error("photo illisible"))), "image/jpeg", 0.82));
}

type VuePhoto = { nature: string | null; message: string; lignes?: { libelle: string; quantite: string | null }[]; questions?: { texte: string; choix: string[] }[] };

/** Ce que Mobiiz voit, dit au modèle : il le propose, l'artisan confirme, et seulement alors la phrase part au chantier. */
export function descriptionDePhoto(v: VuePhoto): string {
  if (v.nature === "chantier" && v.lignes?.length) {
    const vu = v.lignes.map((l) => (l.quantite ? `${l.quantite} ${l.libelle.toLowerCase()}` : l.libelle.toLowerCase())).join(", ");
    const questions = (v.questions ?? []).map((q) => q.texte).join(" ");
    return `Sur la photo, je vois : ${vu}. Si l'artisan confirme (et donne la surface s'il veut l'ajouter), appelle agir avec : « ${phraseDesConstats(v.lignes)} » et ses corrections. ${questions}`.trim();
  }
  if (v.nature === "devis" || v.nature === "liste") return "C'est une photo de devis ou de liste : dis-lui de la déposer avec « Déposer mon devis » pour que Mobiiz la lise ligne par ligne.";
  return `La photo ne montre pas de toit lisible. ${v.message}`;
}

export function ConversationEnDirect({ quantitatif = null, session, ouverture, onDire, onFermer, annonce, attente = "silence", listeADroite = false, echange = false }: { quantitatif?: string | null; echange?: boolean; attente?: "silence" | "fin-dite"; listeADroite?: boolean; session: SessionVoix; ouverture: string; onDire: (texte: string, surDit?: (phrase: string) => void) => Promise<string | null>; onFermer: () => void; annonce: { cle: string; texte: string } | null }) {
  const [etat, setEtat] = useState<Etat>("reflechit");
  const clair = useTheme() === "clair";
  const [fil, setFil] = useState<Ligne[]>([]);
  const [ecrit, setEcrit] = useState("");
  const [photo, setPhoto] = useState(false);
  const [muette, setMuette] = useState(session.muette);
  const dernierResultat = useRef("");
  const annonceDite = useRef<string | null>(null);
  const finFil = useRef<HTMLDivElement>(null);
  const [grand, setGrand] = useState(false);
  const [glisse, setGlisse] = useState(0);
  const departDuGeste = useRef<number | null>(null);
  useFermerAuRetour(grand, () => setGrand(false));

  // TOUJOURS LE CHEMIN DU MOMENT (24 décembre 2026 : « je ne sais pas » dit à la 2e question tournait en « Je n'ai pas
  // compris… »). Cause : le chemin de l'écran était branché une fois, à l'ouverture ; dès la deuxième réponse, la conversation
  // parlait encore à la première question. Maintenant la session appelle le dernier `onDire` (et le dernier `onFermer`) de
  // l'écran, quel qu'il soit : questions, liste, nouveau quantitatif. Avant : chaque écran devait s'en protéger lui-même.
  const dernierDire = useRef(onDire);
  const derniereFermeture = useRef(onFermer);
  useEffect(() => {
    dernierDire.current = onDire;
    derniereFermeture.current = onFermer;
  });
  // L'écran branche son chemin, puis Mobiiz dit la phrase d'ouverture de cet écran.
  useEffect(() => {
    session.brancher(async (texte, surDit) => {
      let dit = "";
      const r = await dernierDire.current(texte, (p) => {
        dit = `${dit} ${p}`;
        surDit(p);
      });
      const reste = r ?? (dit ? null : "C'est noté.");
      dernierResultat.current = `${dit} ${reste ?? ""}`;
      return reste;
    }, ouverture);
    if (annonce) annonceDite.current = annonce.cle;
    const fin = session.ecouter((e: EvenementVoix) => {
      if (e.type === "etat") setEtat(e.etat);
      else if (e.type === "artisan") setFil((f) => [...f, { de: "moi" as const, texte: e.texte }].slice(-12));
      else
        setFil((f) => {
          const avant = f[f.length - 1];
          // Le texte de Mobiiz arrive au fil de sa voix : la même bulle grandit.
          const suite = avant?.de === "mobiiz" && avant.texte !== "" && !avant.texte.endsWith("\u200b") ? f.slice(0, -1) : f;
          return [...suite, { de: "mobiiz" as const, texte: e.fini ? `${e.texte}\u200b` : e.texte }].slice(-12);
        });
    });
    session.dire(ouverture);
    return () => {
      fin();
      session.detacher();
    };
    // L'ouverture n'est dite qu'une fois par écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // LE BON RYTHME SUIT LA CONVERSATION (vraies conversations du 27 décembre 2026 : réglé une seule fois à l'ouverture, il gardait la
  // patience d'un chantier raconté, et « Vas-y, mets-les » attendait quatre secondes) : dès qu'une question est posée, réponse courte.
  useEffect(() => {
    session.rythme(attente);
  }, [session, attente]);

  // Ce qui arrive plus tard (une question revenue du serveur) se dit, sauf si Mobiiz vient de le dire.
  useEffect(() => {
    if (!annonce || annonceDite.current === annonce.cle) return;
    const t = window.setTimeout(() => {
      if (session.occupe) return;
      annonceDite.current = annonce.cle;
      if (dernierResultat.current.includes(annonce.texte)) return;
      session.dire(annonce.texte);
    }, 900);
    return () => window.clearTimeout(t);
  }, [annonce, session]);

  // Les accolades comptent : sur les navigateurs récents, le défilement rend une promesse, que React prendrait pour un nettoyage.
  useEffect(() => {
    finFil.current?.scrollIntoView({ block: "end" });
  }, [fil, grand]);

  // LA BARRE NE RECOUVRE RIEN : la page (ou la conversation) lui laisse sa place, en bas sur téléphone ; à droite de la liste sur ordinateur.
  const panneau = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panneau.current;
    if (!el || grand) return;
    const racine = document.documentElement;
    const placer = () => {
      racine.style.setProperty("--panneau-voix", `${Math.ceil(el.getBoundingClientRect().height)}px`);
      document.querySelectorAll<HTMLElement>("[data-fil-voix]").forEach((f) => f.scrollTo({ top: f.scrollHeight }));
    };
    racine.dataset.voix = echange ? "cote" : "bas";
    placer();
    const suivi = new ResizeObserver(placer);
    suivi.observe(el);
    return () => {
      suivi.disconnect();
      delete racine.dataset.voix;
      racine.style.removeProperty("--panneau-voix");
    };
  }, [echange, grand]);

  const fermer = () => {
    session.fermer();
    derniereFermeture.current();
  };
  const envoyer = () => {
    if (!ecrit.trim()) return;
    session.ecrire(ecrit);
    setEcrit("");
  };
  const montrer = async (f: File | undefined) => {
    if (!f) return;
    setPhoto(true);
    try {
      const form = new FormData();
      form.append("file", await reduire(f), "photo.jpg");
      form.append("echanges", JSON.stringify([{ de: "artisan", texte: "Voici une photo de mon chantier." }]));
      if (quantitatif) form.append("quantitatif", quantitatif);
      const v = await api<VuePhoto>("/v1/assistant/photo", { method: "POST", body: form });
      setFil((x) => [...x, { de: "moi" as const, texte: "📷 Photo envoyée" }]);
      session.photo(descriptionDePhoto(v));
    } catch {
      setFil((x) => [...x, { de: "mobiiz" as const, texte: "Je n'ai pas pu lire cette photo. Reprends-la, ou décris-moi ton toit." }]);
    } finally {
      setPhoto(false);
    }
  };

  const enPause = session.pause;
  const bouton = clair ? "bg-[#F1EDE6] text-[#111111]" : "bg-[#2c2c2c] text-white";
  const fond = clair ? "bg-white text-[#111111]" : "bg-[#111111] text-white";
  const onde = <Resonance etat={ETATS[etat].onde} niveau={() => session.niveau()} theme={clair ? "clair" : "sombre"} />;
  const texteEtat = (
    <p aria-live="polite" className={`text-[14px] leading-tight font-bold ${clair ? "text-[#111111]" : "text-[#FED206]"} ${grand ? "text-center text-[17px]" : "min-w-0 flex-1"}`}>
      {ETATS[etat].texte}
    </p>
  );
  const commandes = (
    <>
      <button type="button" onClick={() => session.mettreEnPause(!enPause)} className={`pressable grid size-11 shrink-0 place-items-center rounded-full ${enPause ? "bg-[#FED206] text-[#111111]" : bouton}`} aria-label={enPause ? "Reprendre la conversation" : "Mettre la conversation en pause"}>
        {enPause ? <Play size={19} aria-hidden="true" /> : <Pause size={19} aria-hidden="true" />}
      </button>
      {/* Couper la voix d'un geste (Greg, 26 décembre 2026) : Mobiiz répond par écrit, il écoute toujours. */}
      <button
        type="button"
        aria-pressed={muette}
        aria-label={muette ? "Rendre la voix de Mobiiz" : "Couper la voix de Mobiiz"}
        onClick={() => {
          session.couperLaVoix(!muette);
          setMuette(!muette);
        }}
        className={`pressable grid size-11 shrink-0 place-items-center rounded-full ${muette ? "bg-[#FED206] text-[#111111]" : bouton}`}
      >
        {muette ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
      </button>
      <button type="button" onClick={fermer} className={`pressable grid size-11 shrink-0 place-items-center rounded-full ${bouton}`} aria-label="Fermer la conversation">
        <X size={20} aria-hidden="true" />
      </button>
    </>
  );
  const lignes = (l: readonly Ligne[]) => (
    <ul className="flex flex-col gap-2">
      {l.map((x, i) => (
        <li key={i} className={`max-w-[88%] rounded-[20px] px-3.5 py-2 text-[16px] leading-snug ${x.de === "moi" ? "self-end rounded-br-md bg-[#FED206] text-[#111111]" : `self-start rounded-bl-md ${bouton}`}`} {...(x.de === "mobiiz" ? { "aria-label": "Ce que dit Mobiiz" } : {})}>
          {x.texte.replace(/\u200b$/, "")}
        </li>
      ))}
    </ul>
  );
  if (grand)
    return (
      <div
        ref={panneau}
        role="dialog"
        aria-modal="true"
        aria-label="Conversation avec Mobiiz"
        data-grand=""
        className={`fixed top-0 left-0 z-[70] flex h-[100dvh] w-full flex-col ${fond}`}
        style={{ transform: glisse ? `translateY(${glisse}px)` : undefined, paddingBottom: "max(env(safe-area-inset-bottom), 10px)" }}
      >
        {/* Le geste vers le bas referme (sur l'onde et son en-tête ; le fil, lui, défile). */}
        <div
          className="flex shrink-0 touch-none flex-col items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),8px)]"
          onPointerDown={(e) => (departDuGeste.current = e.clientY)}
          onPointerMove={(e) => departDuGeste.current !== null && setGlisse(Math.max(0, e.clientY - departDuGeste.current))}
          onPointerUp={() => {
            if (glisse > 90) setGrand(false);
            departDuGeste.current = null;
            setGlisse(0);
          }}
          onPointerCancel={() => {
            departDuGeste.current = null;
            setGlisse(0);
          }}
        >
          <button type="button" onClick={() => setGrand(false)} aria-label="Réduire la conversation" className={`pressable grid size-11 place-items-center self-start rounded-full ${bouton}`}>
            <ChevronDown size={22} aria-hidden="true" />
          </button>
          <button type="button" disabled={etat !== "parle"} onClick={() => session.couper()} aria-label="Couper Mobiiz et parler" className="grid w-full max-w-[620px] place-items-center py-[6dvh] [&_.resonance]:max-w-[min(620px,calc(30dvh*720/280))]!">
            {onde}
          </button>
          {texteEtat}
        </div>
        <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-y-auto overscroll-contain px-4 py-3" aria-label="Fil de la conversation">
          {lignes(fil)}
          <div ref={finFil} />
        </div>
        <form
          className="mx-auto flex w-full max-w-2xl items-end gap-2 px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            envoyer();
          }}
        >
          <label className={`pressable grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full ${bouton}`} aria-label="Montrer une photo à Mobiiz">
            {photo ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/40 border-t-current" /> : <Camera size={20} aria-hidden="true" />}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => void montrer(e.target.files?.[0])} disabled={photo} />
          </label>
          <input value={ecrit} onChange={(e) => setEcrit(e.target.value)} placeholder="Parle, ou écris ici…" aria-label="Écrire à Mobiiz" className={`min-h-11 min-w-0 flex-1 rounded-full px-4 text-[16px] text-[#111111] outline-none ${clair ? "bg-[#F1EDE6]" : "bg-white"}`} />
          <button type="submit" disabled={!ecrit.trim()} className="pressable grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#FED206] text-[#111111] disabled:opacity-40" aria-label="Envoyer à Mobiiz">
            <Send size={18} aria-hidden="true" />
          </button>
        </form>
        <div className="flex shrink-0 items-center justify-center gap-4 pt-1">{commandes}</div>
      </div>
    );
  return (
    <div
      ref={panneau}
      role="dialog"
      aria-modal="false"
      aria-label="Conversation avec Mobiiz"
      className={`fixed inset-x-0 bottom-0 z-[60] flex flex-col border-t ${clair ? "border-[#111111]/12" : "border-white/12"} ${fond} ${listeADroite ? "lg:right-[58%]" : echange ? "lg:inset-x-auto lg:top-0 lg:right-0 lg:bottom-0 lg:w-[400px] lg:border-t-0 lg:border-l" : ""}`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* La liste n'a pas de conversation à elle : ce qui vient de se dire, en messages normaux (toute la conversation, sur ordinateur). */}
      {echange && fil.length > 0 ? (
        <div className="max-h-[24dvh] min-h-0 overflow-y-auto overscroll-contain px-3 pt-3 lg:max-h-none lg:flex-1" aria-label="Fil de la conversation">
          <div className="lg:hidden">{lignes(fil.slice(-2))}</div>
          <div className="hidden lg:block">{lignes(fil)}</div>
          <div ref={finFil} />
        </div>
      ) : null}
      <div data-barre-vocale="" className={`mx-auto flex h-16 w-full max-w-2xl shrink-0 items-center gap-1.5 px-3 ${echange ? "lg:mt-auto" : ""}`}>
        <button type="button" onClick={() => setGrand(true)} aria-label="Agrandir la conversation" className="pressable grid h-14 shrink-0 place-items-center overflow-visible" style={{ width: "clamp(62px, calc(100vw - 278px), 150px)" }}>
          {onde}
        </button>
        {texteEtat}
        {commandes}
      </div>
    </div>
  );
}

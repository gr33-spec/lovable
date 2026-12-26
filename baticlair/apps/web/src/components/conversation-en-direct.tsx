"use client";

import { Camera, Pause, Play, Send, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { phraseDesConstats } from "@baticlair/domain";
import { api } from "@/lib/api";
import type { EtatResonance } from "@/lib/resonance";
import { useTheme } from "@/lib/theme";
import type { EvenementVoix, SessionVoix } from "@/lib/voix-realtime";
import { Resonance } from "./resonance";

/**
 * LA CONVERSATION EN DIRECT (Greg, 24 décembre 2026 : « un compagnon de travail », « compact sur téléphone, micro et texte
 * évidents ; sur ordinateur, côte à côte ») : un panneau en bas de l'écran du téléphone (la liste reste visible et bouge en
 * direct au-dessus), à droite sur ordinateur. Le micro reste ouvert (on parle quand on veut, on coupe la parole à Mobiiz),
 * une case pour écrire dans le même fil, une photo à montrer. Tout ce qui touche au chantier passe par `onDire` (le chemin
 * de l'écran : questions, fiche chantier, moteur).
 */
type Ligne = { de: "mobiiz" | "moi"; texte: string };

type Etat = "ecoute" | "artisan-parle" | "reflechit" | "parle" | "coupee";
/** Le petit texte et l'animation « Résonance » (Greg, 26 décembre 2026) disent la même chose, au même instant. */
const ETATS: Record<Etat, { texte: string; onde: EtatResonance }> = {
  ecoute: { texte: "À l'écoute", onde: "idle" },
  "artisan-parle": { texte: "Je t'écoute", onde: "listen" },
  reflechit: { texte: "Un instant…", onde: "think" },
  parle: { texte: "Je te réponds", onde: "speak" },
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

export function ConversationEnDirect({ session, ouverture, onDire, onFermer, annonce, attente = "silence", listeADroite = false }: { attente?: "silence" | "fin-dite"; listeADroite?: boolean; session: SessionVoix; ouverture: string; onDire: (texte: string) => Promise<string | null>; onFermer: () => void; annonce: { cle: string; texte: string } | null }) {
  const [etat, setEtat] = useState<Etat>("reflechit");
  const clair = useTheme() === "clair";
  const [fil, setFil] = useState<Ligne[]>([]);
  const [ecrit, setEcrit] = useState("");
  const [photo, setPhoto] = useState(false);
  const [muette, setMuette] = useState(session.muette);
  const dernierResultat = useRef("");
  const annonceDite = useRef<string | null>(null);
  const finFil = useRef<HTMLDivElement>(null);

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
    session.brancher(async (texte) => {
      const r = (await dernierDire.current(texte)) ?? "C'est noté.";
      dernierResultat.current = r;
      return r;
    }, ouverture);
    session.rythme(attente);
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
  }, [fil]);

  // LE PANNEAU NE RECOUVRE NI LA LISTE NI LES BOUTONS (Greg, 26 décembre 2026) : la page lui laisse sa place (en bas sur
  // téléphone ; à droite sur ordinateur, où il cachait les crayons et « Aperçu »).
  const panneau = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panneau.current;
    if (!el) return;
    const racine = document.documentElement;
    const placer = () => {
      racine.style.setProperty("--panneau-voix", `${Math.ceil(el.getBoundingClientRect().height)}px`);
      document.querySelectorAll<HTMLElement>("[data-fil-voix]").forEach((f) => f.scrollTo({ top: f.scrollHeight }));
    };
    racine.dataset.voix = listeADroite ? "bas" : "cote";
    placer();
    const suivi = new ResizeObserver(placer);
    suivi.observe(el);
    return () => {
      suivi.disconnect();
      delete racine.dataset.voix;
      racine.style.removeProperty("--panneau-voix");
    };
  }, [listeADroite]);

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
  return (
    <div ref={panneau} role="dialog" aria-modal="false" aria-label="Conversation avec Mobiiz" className={`fixed inset-x-0 bottom-0 z-[60] flex h-[46dvh] min-h-[310px] flex-col rounded-t-[28px] ${clair ? "border-t border-[#111111]/10 bg-white text-[#111111]" : "bg-[#111111] text-white"} shadow-[0_-8px_30px_rgba(0,0,0,0.35)] ${listeADroite ? "lg:right-[420px] min-[1440px]:right-[460px] lg:mx-auto lg:max-w-2xl" : "lg:inset-x-auto lg:top-0 lg:right-0 lg:bottom-0 lg:h-auto lg:w-[400px] lg:rounded-none"}`} style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="flex items-center gap-3 px-4 pt-3 pb-2">
        <p aria-live="polite" className={`min-w-0 flex-1 text-[15px] font-bold tracking-wide ${clair ? "text-[#111111]" : "text-[#FED206]"}`}>
          {ETATS[etat].texte}
        </p>
        <button type="button" onClick={() => session.mettreEnPause(!enPause)} className={`pressable flex min-h-11 items-center gap-1.5 rounded-full ${bouton} px-3 text-[15px] font-semibold`} aria-label={enPause ? "Reprendre la conversation" : "Mettre la conversation en pause"}>
          {enPause ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />} {enPause ? "Reprendre" : "Pause"}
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
          className={`pressable grid h-11 w-11 shrink-0 place-items-center rounded-full ${muette ? "bg-[#FED206] text-[#111111]" : bouton}`}
        >
          {muette ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </button>
        <button type="button" onClick={fermer} className={`pressable grid h-11 w-11 shrink-0 place-items-center rounded-full ${bouton}`} aria-label="Fermer la conversation">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {/* L'ONDE NE BOUGE PAS DE PLACE (Greg, 26 décembre 2026 : « elle monte au milieu de l'écran ») : le panneau grandissait avec le
          texte ; sa hauteur est fixe, seul le texte défile. Un toucher sur l'onde coupe Mobiiz. */}
      <button type="button" disabled={etat !== "parle"} onClick={() => session.couper()} aria-label="Couper Mobiiz et parler" className="mx-auto block w-full max-w-[300px] shrink-0 px-3 pb-1 lg:max-w-none">
        <Resonance etat={ETATS[etat].onde} niveau={() => session.niveau()} theme={clair ? "clair" : "sombre"} />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2" aria-label="Fil de la conversation">
        <ul className="flex flex-col gap-2">
          {fil.map((l, i) => (
            <li key={i} className={l.de === "moi" ? "self-end max-w-[85%] rounded-2xl rounded-br-md bg-[#FED206] px-3 py-2 text-[15px] text-[#111111]" : `self-start max-w-[90%] text-[15px] leading-snug ${clair ? "text-[#111111]" : "text-white/90"}`} {...(l.de === "mobiiz" ? { "aria-label": "Ce que dit Mobiiz" } : {})}>
              {l.texte.replace(/\u200b$/, "")}
            </li>
          ))}
        </ul>
        <div ref={finFil} />
      </div>
      <form
        className={`flex items-end gap-2 border-t px-3 py-2 ${clair ? "border-[#111111]/10" : "border-white/10"}`}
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
    </div>
  );
}

"use client";

import { ArrowLeft, ArrowUp, Check, ChevronDown, Eye, Mic, Pause, Play, Plus, Sparkles, Square, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Logo } from "./logo";
import { aideMicro, PHRASES_DICTEE } from "@/lib/dictee";
import { conversationDisponible, direLeRepli } from "@/lib/voix-realtime";
import { useTheme } from "@/lib/theme";
import { figerLaPage } from "../lib/figer-page";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * LA CONVERSATION MOBIIZ (Greg, 31 octobre 2026, capture « Assistant Mobiiz » : « une véritable interface de discussion,
 * inspirée de l'ergonomie mobile de ChatGPT, à l'identité MOBIIZ ») : les pièces communes de « Décris ton chantier » et de
 * l'assistant. Fond noir profond #111111, texte ivoire #FBF8F3, l'assistant à gauche (pastille jaune), l'artisan à droite
 * dans des bulles jaunes #FED206 à texte #111111 ; un en-tête compact ; une barre de saisie fixe en bas, micro intégré,
 * envoi rond jaune ; le clavier natif ne la masque jamais.
 */
export const COULEURS_CHAT = { fond: "var(--chat-fond)", ivoire: "var(--chat-texte)", jaune: "#FED206", bulle: "var(--chat-bulle)", trait: "var(--chat-trait)" };

/**
 * LE CLAVIER NATIF : l'écran prend la zone VISIBLE (`visualViewport`, qui rétrécit quand le clavier s'ouvre sur iPhone comme
 * sur Android), et suit son décalage sur Safari ; la barre de saisie, en bas de cette zone, reste donc juste au-dessus du
 * clavier. Sans `visualViewport` : 100dvh (jamais 100vh). Le dernier message reste visible à chaque changement.
 */
export function useZoneVisible(surChangement?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const rappel = useRef(surChangement);
  useEffect(() => {
    rappel.current = surChangement;
  }, [surChangement]);
  useLayoutEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    el.dataset.zoneVisible = "";
    // Safari iPhone (Greg, 13 décembre 2026, capture : la discussion décalée vers le bas, coupée, sans bouton) : après la
    // dictée ou le défilement, `offsetTop` peut garder un décalage alors que le clavier est fermé. Le décalage ne dépasse
    // jamais la place que prend le clavier (hauteur de la fenêtre − zone visible) : sans clavier, la discussion reste en haut.
    const maj = () => {
      const clavier = Math.max(0, window.innerHeight - vv.height);
      const decalage = clavier > 80 ? Math.min(Math.max(0, vv.offsetTop), clavier) : 0;
      el.style.height = clavier > 80 ? `${vv.height}px` : "";
      el.style.transform = decalage ? `translateY(${decalage}px)` : "";
      rappel.current?.();
    };
    maj();
    vv.addEventListener("resize", maj);
    vv.addEventListener("scroll", maj);
    window.addEventListener("orientationchange", maj);
    return () => {
      vv.removeEventListener("resize", maj);
      vv.removeEventListener("scroll", maj);
      window.removeEventListener("orientationchange", maj);
    };
  }, []);
  // Page derrière figée (écrans plein écran, CLAUDE.md).
  useEffect(() => {
    const avant = figerLaPage();
    return () => {
      avant();
    };
  }, []);
  return ref;
}

/** L'en-tête compact : retour, le vrai logo et « Assistant Mobiiz », « Voir PDF » (téléphone) quand un PDF existe. */
export function EnTeteChat({
  onFermer,
  onVoirPdf,
  croix = false,
  libelleFermer = "Fermer l'assistant",
  titreEnTexte = false,
  apres,
  pdfJusquAuGrandEcran = false,
}: {
  /** « Voir PDF » reste jusqu'à 1280 px (l'assistant de la liste : à l'ordinateur étroit, « Mon chantier » prend la colonne de droite). */
  pdfJusquAuGrandEcran?: boolean;
  onFermer: () => void;
  onVoirPdf?: (() => void) | undefined;
  croix?: boolean;
  /** Ce que dit le bouton de retour aux lecteurs d'écran (« Revenir à mes listes » pendant une lecture). */
  libelleFermer?: string;
  /** « Assistant Mobiiz » en simple texte : l'écran porte déjà son propre titre. */
  titreEnTexte?: boolean;
  /** Ce qui se pose à droite de l'en-tête (le bandeau « Ma liste · 5 articles »). */
  apres?: React.ReactNode;
}) {
  const Titre = titreEnTexte ? "p" : "h2";
  const theme = useTheme();
  return (
    <header className="flex shrink-0 items-center gap-2.5 border-b px-3 pt-[max(env(safe-area-inset-top),8px)] pb-2 lg:px-6" style={{ borderColor: COULEURS_CHAT.trait }}>
      <button type="button" onClick={onFermer} aria-label={libelleFermer} className="pressable -ml-1.5 flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--chat-texte)] active:bg-[var(--chat-texte)]/10">
        {croix ? <X size={20} aria-hidden="true" /> : <ArrowLeft size={20} aria-hidden="true" />}
      </button>
      {/* Greg, 6 décembre 2026 (iPhone) : « Assist… » était coupé. RÈGLE CHANGÉE : avant, le logo, un trait et « Assistant
          Mobiiz » → le logo seul (il dit déjà « Mobiiz ») ; le titre reste pour les lecteurs d'écran. */}
      {/* TOUT TIENT DANS LA LARGEUR (Greg, 27 décembre 2026, iPhone : « Mon chantier » coupé à droite) : à côté de « Voir PDF » et de
          « Mon chantier », le logo laisse la place sur un petit téléphone ; sous 360 px, « Voir PDF » n'est plus que son œil. */}
      <Logo fond={theme === "clair" ? "clair" : "sombre"} hauteur={19} className={`shrink-0 ${onVoirPdf && apres ? "max-[479px]:hidden" : ""}`} />
      <Titre className="sr-only">Mobiiz</Titre>
      <span className="min-w-0 flex-1" />
      {apres}
      {onVoirPdf ? (
        <button
          type="button"
          onClick={onVoirPdf}
          aria-label="Voir PDF"
          className={`pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap text-[var(--chat-texte)] ${pdfJusquAuGrandEcran ? "xl:hidden" : "lg:hidden"}`}
          style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: "var(--chat-voile)" }}
        >
          <Eye size={16} aria-hidden="true" className="text-[var(--chat-jaune-texte)]" />
          <span className="max-[359px]:hidden">Voir PDF</span>
        </button>
      ) : null}
    </header>
  );
}

/** Une bulle : l'assistant à gauche avec sa pastille, l'artisan à droite en jaune. */
export function Bulle({ de, children, label }: { de: "mobiiz" | "moi"; children: React.ReactNode; label?: string }) {
  if (de === "moi")
    return (
      <p className="max-w-[82%] self-end rounded-[22px] rounded-br-md px-4 py-2.5 text-[16px] leading-snug whitespace-pre-line text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
        {children}
      </p>
    );
  return (
    <div className="flex max-w-[90%] items-start gap-2 self-start" {...(label ? { role: "group", "aria-label": label } : {})}>
      <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }} aria-hidden="true">
        <Sparkles size={16} />
      </span>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

/** Le texte d'une bulle de l'assistant. */
export function TexteMobiiz({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-[22px] rounded-bl-md px-4 py-2.5 text-[16px] leading-snug whitespace-pre-line text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
      {children}
    </p>
  );
}

/** Les phrases qui défilent pendant que Mobiiz travaille : courtes, jamais une promesse. */
export const PHRASES_REFLEXION = {
  reponse: ["Je lis ta réponse…", "Je mets ta fiche à jour…", "Je vérifie le reste…"],
  calcul: ["Je calcule ta couverture…", "Je compte les crochets…", "Je compte le zinc…", "Je prépare ta liste…"],
  verification: ["Je vérifie tes réponses…", "Je regarde ce qui manque…"],
} as const;

/**
 * MOBIIZ RÉFLÉCHIT (Greg, 12 décembre 2026 : « Je réfléchis… » figé, « on croit que c'est planté ») : trois points qui
 * respirent et une courte phrase qui change toutes les 1,8 s. Sous « réduire les animations », les points restent fixes et
 * la phrase change quand même (c'est un texte, pas un mouvement).
 */
export function Reflexion({ phrases, className = "" }: { phrases: readonly string[]; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (phrases.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % phrases.length), 1800);
    return () => clearInterval(t);
  }, [phrases]);
  return (
    <p role="status" aria-live="polite" className={`flex items-center gap-2.5 self-start pl-10 text-[14px] font-semibold text-[var(--chat-texte)]/80 ${className}`}>
      <span aria-hidden="true" className="flex items-center gap-1">
        {[0, 1, 2].map((k) => (
          <span key={k} className="size-1.5 rounded-full bg-[var(--chat-jaune-texte)] motion-safe:animate-[reflexion-point_1.2s_ease-in-out_infinite]" style={{ animationDelay: `${k * 0.18}s` }} />
        ))}
      </span>
      <span key={i} className="motion-safe:animate-[reflexion-phrase_0.35s_ease-out]">{phrases[i % phrases.length]}</span>
    </p>
  );
}

export interface EtapeIa {
  cle: string;
  titre: string;
  detail: string;
}

/**
 * CE QUI SE PASSE, EN DIRECT (Greg, 14 novembre 2026 : « affiche des étapes en direct comme dans Claude […] dépliables pour
 * voir le détail »). Repliée : l'étape en cours (ou « Terminé ») ; dépliée : chaque étape et ce qu'elle a fait. Les étapes
 * sont celles du serveur, jamais une animation qui ferait semblant.
 */
export function EtapesIa({ etapes, fini }: { etapes: readonly EtapeIa[]; fini: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const courante = etapes.at(-1);
  const titre = courante?.titre ?? "Réflexion…";
  return (
    <div className="ml-10 flex max-w-[90%] flex-col gap-1 self-start text-[14px] text-[var(--chat-texte)]/75">
      <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} className="pressable flex min-h-11 items-center gap-2 self-start rounded-full px-3 font-semibold" style={{ backgroundColor: "var(--chat-voile)" }}>
        {fini ? <Check size={16} aria-hidden="true" /> : <span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />}
        <span aria-live="polite">{titre}</span>
        <ChevronDown size={16} aria-hidden="true" className={ouvert ? "rotate-180" : ""} />
        <span className="sr-only">{ouvert ? "Masquer le détail" : "Voir le détail"}</span>
      </button>
      {ouvert ? (
        <ol aria-label="Ce que Mobiiz a fait" className="flex flex-col gap-1.5 border-l-2 py-1 pl-3" style={{ borderColor: "var(--chat-trait-fort)" }}>
          {etapes.map((e, i) => (
            <li key={`${e.cle}-${i}`}>
              <span className="font-semibold text-[var(--chat-texte)]">{e.titre}</span>
              <span className="block">{e.detail}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/**
 * La réponse s'écrit au fil de l'eau. Elle est déjà relue par le code quand elle arrive (rien du modèle n'est montré avant
 * sa vérification) : c'est son affichage qui avance, mot après mot. Sous « réduire les animations » : tout d'un coup.
 */
export function AuFil({ texte, surAvance }: { texte: string; surAvance?: () => void }) {
  const [n, setN] = useState(() => (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? texte.length : 0));
  const rappel = useRef(surAvance);
  useEffect(() => {
    rappel.current = surAvance;
  }, [surAvance]);
  useEffect(() => {
    if (n >= texte.length) return;
    const t = setTimeout(() => {
      setN((x) => Math.min(texte.length, x + 3));
      rappel.current?.();
    }, 16);
    return () => clearTimeout(t);
  }, [n, texte]);
  return (
    <>
      <span aria-hidden={n < texte.length ? "true" : undefined}>{texte.slice(0, n)}</span>
      {n < texte.length ? <span className="sr-only">{texte}</span> : null}
    </>
  );
}

/** Une proposition rapide (réponse d'un tap), compacte. */
export function Puce({ children, onClick, disabled, discret = false }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; discret?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      // Revue UX du 22 décembre 2026 (gros doigts, plein soleil) : 52 px, 16 px ; « Je ne sais pas » garde un contour en pointillé
      // (avant : sans bordure, il ne ressemblait pas à un bouton).
      className={`pressable min-h-13 rounded-full border-2 px-5 text-[16px] font-semibold disabled:opacity-50 ${discret ? "border-dashed text-[var(--chat-texte)]/80" : "text-[var(--chat-texte)]"}`}
      style={{ borderColor: "var(--chat-trait-fort)" }}
    >
      {children}
    </button>
  );
}

const LIGNES_MAX = 5;

/**
 * LA BARRE DE SAISIE (façon ChatGPT) : fixe en bas, un champ « Réponds ici… » qui commence sur une ligne et grandit
 * jusqu'à cinq ; le micro DANS la barre (bien visible quand le champ est vide) ; l'envoi rond jaune, actif dès qu'il y a
 * du texte. Pendant la dictée : « Je t'écoute… » dans le champ, le carré rouge arrête ; le texte dicté reste dans le champ, à corriger avant
 * l'envoi, jamais envoyé seul.
 */
export function BarreSaisie({
  valeur,
  onChange,
  onEnvoyer,
  occupe,
  ecoute,
  probleme,
  onToucherLaCase,
  onDicter,
  onArreter,
  avant,
  onPlus,
  invite,
  onAnnulerDictee,
  dicteeEnBulle = false,
  onConversation,
  photo,
}: {
  /**
   * LE BOUTON PHOTO, À GAUCHE DU CHAMP (Greg, 24 décembre 2026 : « une seule barre, toujours : photo, texte, micro », aussi
   * pendant les questions et sur la liste). RÈGLE CHANGÉE : avant, pas de photo une fois le quantitatif commencé.
   */
  photo?: React.ReactNode;
  valeur: string;
  onChange: (v: string) => void;
  onEnvoyer: () => void;
  occupe: boolean;
  ecoute: boolean;
  probleme: string | null;
  /** La case touchée pour écrire : l'aide du micro bloqué s'efface (Greg, 25 décembre 2026 : clavier ouvert, elle cachait la case). */
  onToucherLaCase?: () => void;
  onDicter: () => void;
  onArreter: () => void;
  /** « Annuler » de la dictée en bulle (quantitatif, 22 novembre 2026) ; ailleurs, pas d'« Annuler » (le carré rouge arrête). */
  onAnnulerDictee?: () => void;
  /** Ce qui se pose juste au-dessus de la barre (« Annuler la dernière modification »). */
  avant?: React.ReactNode;
  /** Le « + » jaune à gauche (photos, document ; Greg, 7 novembre 2026 ; le catalogue en est sorti le 13 novembre). */
  onPlus?: () => void;
  /** Le texte d'attente de la case (« Décris ton besoin… »). */
  invite?: string;
  /**
   * LA DICTÉE EN BULLE (quantitatif, Greg, 22 novembre 2026) : pendant que l'artisan parle, aucun texte, mais une onde
   * jaune qui suit sa voix, un chrono, un gros bouton « Arrêter » et « Annuler » ; à l'arrêt, son message part comme
   * une bulle (c'est l'appelant qui l'envoie).
   */
  dicteeEnBulle?: boolean;
  /**
   * PARLER AVEC MOBIIZ (Greg, 24 décembre 2026) : donnée, la barre n'a qu'UN gros micro jaune, qui ouvre la conversation à
   * voix haute (Mobiiz répond en parlant) et dicte tout seul si elle n'est pas disponible ; dès qu'on écrit, il devient « Envoyer ».
   */
  onConversation?: () => void;
}) {
  const champ = useRef<HTMLTextAreaElement>(null);
  const appuiMicro = useRef(0);
  // La conversation à voix haute existe-t-elle sur ce serveur ? Su d'avance : sans elle, le toucher dicte tout de suite
  // (Safari veut que le micro parte du toucher).
  const vocale = useRef(true);
  const avecVoix = Boolean(onConversation);
  useEffect(() => {
    if (!avecVoix) return;
    let fini = false;
    void conversationDisponible().then((oui) => {
      if (!fini) vocale.current = oui;
    });
    return () => {
      fini = true;
    };
  }, [avecVoix]);
  const ajuster = useCallback(() => {
    const el = champ.current;
    if (!el) return;
    el.style.height = "auto";
    const style = getComputedStyle(el);
    const ligne = Number.parseFloat(style.lineHeight) || 22;
    const marges = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
    el.style.height = `${Math.min(el.scrollHeight, ligne * LIGNES_MAX + marges)}px`;
  }, []);
  useLayoutEffect(ajuster, [valeur, ajuster]);
  const plein = valeur.trim().length > 0;
  return (
    <div className="shrink-0 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),10px)] lg:px-6" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      {avant}
      {probleme === PHRASES_DICTEE.refuse ? (
        <AideMicroBloque onReessayer={onDicter} />
      ) : probleme ? (
        <p role="alert" className="px-2 pb-2 text-[14px] font-semibold text-[#FF8A6B]">
          {probleme}
        </p>
      ) : null}
      {/* Pendant la dictée (Greg, 7 novembre 2026) : pas de ligne « Annuler » au-dessus, le carré rouge arrête. */}
      {ecoute ? (
        <p role="status" className="sr-only">
          Je t&apos;écoute… tu pourras corriger avant d&apos;envoyer.
        </p>
      ) : null}
      {ecoute && !dicteeEnBulle ? <OndeCompacte activite={valeur.length} /> : null}
      {ecoute && dicteeEnBulle ? (
        <EcouteEnCours onArreter={onArreter} onAnnuler={onAnnulerDictee ?? onArreter} />
      ) : (
      <form
        className="flex items-end gap-2 rounded-[28px] p-1.5"
        style={{ backgroundColor: "var(--chat-carte)" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (plein && !occupe) onEnvoyer();
        }}
      >
        {onPlus ? (
          <button type="button" aria-label="Ajouter : photo de ton toit, de ton devis ou de tes notes, ou document" onClick={onPlus} className="pressable flex size-11 shrink-0 items-center justify-center rounded-full text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
            <Plus size={22} strokeWidth={2.4} aria-hidden="true" />
          </button>
        ) : null}
        {photo}
        <label className={`flex min-h-11 flex-1 items-center ${photo ? "pl-0.5" : "pl-3"}`}>
          <span className="sr-only">Ton message</span>
          <textarea {...TEXTE_LIBRE}
            ref={champ}
            rows={1}
            value={valeur}
            enterKeyHint="send"
            onChange={(e) => onChange(e.target.value)}
            onPointerDown={onToucherLaCase}
            onKeyDown={(e) => {
              // Ordinateur : Entrée envoie, Maj + Entrée va à la ligne. Téléphone : la touche « Envoyer » du clavier.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (plein && !occupe) onEnvoyer();
              }
            }}
            placeholder={ecoute ? "Je t'écoute…" : (invite ?? "Réponds ici…")}
            className="w-full resize-none bg-transparent py-2.5 text-[16px] leading-[22px] text-[#111111] outline-none placeholder:text-[#111111]/45"
          />
        </label>
        {/* UN SEUL MICRO (Greg, 24 décembre 2026 : « il reste deux boutons côte à côte, micro et ondes ») : là où Mobiiz parle,
            un gros micro jaune ouvre la conversation à voix haute, et dicte tout seul si elle n'est pas disponible.
            RÈGLE CHANGÉE : avant, un micro gris (dictée) et un rond noir aux ondes (conversation). */}
        {ecoute ? (
          <button type="button" aria-label="Arrêter la dictée" aria-pressed onClick={onArreter} className={`pressable flex ${onConversation ? "size-14" : "size-11"} shrink-0 items-center justify-center rounded-full bg-[#FF5A3C] text-white`}>
            <Square size={16} fill="currentColor" aria-hidden="true" />
          </button>
        ) : onConversation && plein ? null : (
          <button
            type="button"
            aria-label={onConversation ? "Parler avec Mobiiz" : "Dicter"}
            aria-pressed={false}
            disabled={onConversation ? occupe : false}
            onPointerDown={() => (appuiMicro.current = Date.now())}
            onClick={(e) => {
              // JAMAIS TOUT SEUL (Greg, 14 décembre 2026, iPhone : le micro partait à l'ouverture de la discussion) : il ne
              // démarre que sur un vrai toucher de CE bouton (ou le clavier), jamais sur un clic fantôme du toucher d'avant.
              const toucher = e.detail > 0;
              if (!e.isTrusted || (toucher && Date.now() - appuiMicro.current > 1500)) return;
              appuiMicro.current = 0;
              if (onConversation && vocale.current) return onConversation();
              if (onConversation) direLeRepli();
              onDicter();
            }}
            className={onConversation ? "pressable flex size-14 shrink-0 items-center justify-center rounded-full text-[#111111] disabled:opacity-40" : "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-[#111111]/[0.07] text-[#111111]"}
            style={onConversation ? { backgroundColor: COULEURS_CHAT.jaune } : undefined}
          >
            <Mic size={onConversation ? 28 : 20} strokeWidth={onConversation ? 2.3 : 2} aria-hidden="true" />
          </button>
        )}
        {onConversation && !plein ? null : (
        <button
          type="submit"
          aria-label="Envoyer le message"
          disabled={!plein || occupe}
          className={`pressable flex ${onConversation ? "size-14" : "size-11"} shrink-0 items-center justify-center rounded-full text-[#111111] transition-opacity disabled:opacity-35`}
          style={{ backgroundColor: COULEURS_CHAT.jaune }}
        >
          <ArrowUp size={onConversation ? 26 : 21} strokeWidth={2.4} aria-hidden="true" />
        </button>
        )}
      </form>
      )}
    </div>
  );
}

const BARRES = 28;

/**
 * L'ÉCOUTE (Greg, 22 novembre 2026) : une onde jaune qui bouge avec la vraie voix (le niveau du micro, lu par le
 * navigateur, rien n'est enregistré ni envoyé), un petit chrono, un gros bouton « Arrêter » et « Annuler ». Si le
 * navigateur refuse de donner le niveau, l'onde respire doucement : la dictée, elle, continue.
 */
/**
 * L'ONDE DE LA VOIX, partagée par « À la voix » et le micro de la discussion (Greg, 12 décembre 2026 : « même animation que
 * l'écran de dictée »). Sur ordinateur, elle suit le son du micro ; sur téléphone, les mots reconnus (`activite`).
 */
function useOndeDeLaVoix(activite: number): number[] {
  const [niveaux, setNiveaux] = useState<number[]>(() => Array.from({ length: BARRES }, () => 0.15));
  // L'énergie de la voix : relancée à chaque mot reconnu, elle retombe doucement entre deux mots.
  const energie = useRef(0);
  useEffect(() => {
    if (activite > 0) energie.current = 1;
  }, [activite]);
  useEffect(() => {
    let fin = false;
    let image = 0;
    let flux: MediaStream | null = null;
    let contexte: AudioContext | null = null;
    // SUR TÉLÉPHONE (essai de Greg sur iPhone, 27 novembre 2026 : l'onde restait plate et le texte ne revenait pas) : on
    // n'ouvre PAS le micro une seconde fois à côté de la dictée (Safari ne le partage pas) ; l'onde suit les mots reconnus.
    const ua = navigator.userAgent;
    const telephone = /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const auRythmeDesMots = () => {
      energie.current *= 0.94;
      const e = energie.current;
      const t = Date.now() / 110;
      // Entre deux mots, elle respire doucement : on voit que l'écoute continue.
      setNiveaux(Array.from({ length: BARRES }, (_, i) => Math.min(1, 0.14 + 0.05 * (1 + Math.sin(t / 4 + i / 2)) + e * (0.3 + 0.6 * Math.abs(Math.sin(t + i * 0.9) * Math.sin(t / 2.3 + i * 0.37))))));
      if (!fin) image = requestAnimationFrame(auRythmeDesMots);
    };
    if (telephone || !navigator.mediaDevices?.getUserMedia) {
      auRythmeDesMots();
      return () => {
        fin = true;
        cancelAnimationFrame(image);
      };
    }
    (async () => {
      try {
        flux = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (fin) return flux.getTracks().forEach((p) => p.stop());
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        contexte = new C();
        const analyse = contexte.createAnalyser();
        analyse.fftSize = 64;
        contexte.createMediaStreamSource(flux).connect(analyse);
        const donnees = new Uint8Array(analyse.frequencyBinCount);
        const dessiner = () => {
          analyse.getByteFrequencyData(donnees);
          setNiveaux(Array.from({ length: BARRES }, (_, i) => Math.max(0.12, Math.min(1, (donnees[Math.min(donnees.length - 1, Math.floor((i / BARRES) * donnees.length * 0.8))] ?? 0) / 200))));
          if (!fin) image = requestAnimationFrame(dessiner);
        };
        dessiner();
      } catch {
        // Sans accès au son : l'onde suit les mots reconnus.
        auRythmeDesMots();
      }
    })();
    return () => {
      fin = true;
      cancelAnimationFrame(image);
      flux?.getTracks().forEach((p) => p.stop());
      void contexte?.close().catch(() => undefined);
    };
  }, []);
  return niveaux;
}

/** L'onde compacte, au-dessus de la barre de la discussion pendant la dictée : le texte, lui, s'écrit dans la case. */
function OndeCompacte({ activite }: { activite: number }) {
  const niveaux = useOndeDeLaVoix(activite);
  return (
    <div aria-hidden="true" data-onde-discussion className="flex h-8 w-full items-center justify-between gap-[3px] px-3 pb-2">
      {niveaux.map((n, i) => (
        <span key={i} className="w-[4px] rounded-full transition-[height] duration-75" style={{ height: `${Math.max(4, Math.round(n * 28))}px`, backgroundColor: COULEURS_CHAT.jaune }} />
      ))}
    </div>
  );
}

export function EcouteEnCours({ onArreter, onAnnuler, activite = 0, enDirect, exemple, enPause = false, onPause, onReprendre }: { onArreter: () => void; onAnnuler: () => void; /** Chaque résultat de la reconnaissance vocale : il fait bouger l'onde au rythme de la voix. */ activite?: number; /** « À la voix » en plein écran (Greg, 11 décembre 2026, nuit) : le texte qui s'écrit pendant qu'il parle ; vide, une ligne d'exemple. */ enDirect?: string; /** La ligne d'exemple, avant le premier mot. */ exemple?: string; /** PAUSE ET REPRISE (Greg, 21 décembre 2026 : « quand on ne sait plus quoi dire, mettre pause, et reprendre ») : rien n'est perdu. */ enPause?: boolean; onPause?: () => void; onReprendre?: () => void }) {
  const [secondes, setSecondes] = useState(0);
  const niveaux = useOndeDeLaVoix(enPause ? 0 : activite);
  // Le chrono s'arrête pendant la pause et repart d'où il en était.
  useEffect(() => {
    if (enPause) return;
    const debut = Date.now();
    const depart = secondes;
    const t = window.setInterval(() => setSecondes(depart + Math.floor((Date.now() - debut) / 1000)), 250);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement à chaque pause ou reprise
  }, [enPause]);
  const chrono = `${Math.floor(secondes / 60)}:${String(secondes % 60).padStart(2, "0")}`;
  if (enDirect !== undefined) {
    // DICTÉE CALME (Greg, 11 décembre 2026, nuit, vraie dictée sur iPhone : il surveillait les pastilles au lieu de parler et
    // a redit la commune parce que la sienne ne s'allumait pas). RÈGLE CHANGÉE : avant, cinq pastilles qui se cochaient et
    // aucun texte → le micro, l'onde et le texte qui s'écrit, rien d'autre qui s'allume ; avant le premier mot, une ligne
    // d'exemple en gris, qui disparaît dès qu'il parle. Ce qui manque se demande après l'envoi, avec des boutons.
    return (
      <div role="group" aria-label="Dictée en cours" className="flex min-h-0 flex-1 flex-col gap-5 px-1 pt-2">
        <p role="status" className="sr-only">
          Je t&apos;écoute. Touche « Arrêter » quand tu as fini.
        </p>
        <p className="flex items-center gap-2 text-[20px] font-extrabold">
          <span aria-hidden="true" className={`size-3 rounded-full ${enPause ? "bg-[var(--chat-texte)]/40" : "animate-pulse bg-[#FF5A3C]"}`} />
          <span>{enPause ? "En pause ·" : "Je t'écoute ·"}</span>
          <span className="tabular-nums" aria-label={`Durée ${chrono}`}>
            {chrono}
          </span>
        </p>
        <div aria-hidden="true" className="flex h-16 w-full items-center justify-between gap-[3px]">
          {niveaux.map((n, i) => (
            <span key={i} className="w-[6px] rounded-full transition-[height] duration-75" style={{ height: `${Math.round(n * 64)}px`, backgroundColor: COULEURS_CHAT.jaune }} />
          ))}
        </div>
        <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
          {enDirect.trim() ? (
            <p aria-label="Ce que tu dis" className="text-[20px] font-semibold leading-snug [overflow-wrap:break-word]">
              {enDirect}
            </p>
          ) : (
            <p className="text-[17px] leading-snug text-[var(--chat-texte)]/55">{exemple ?? "Ex. : 80 m² d'ardoise à Paimpol, 12 m de gouttière zinc"}</p>
          )}
        </div>
        {/* Trois boutons qui tiennent dans un iPhone (Greg, 23 décembre 2026 : « Arrêter » coupé au bord de l'écran). */}
        <div className="flex items-center gap-2 pb-1">
          <button type="button" onClick={onAnnuler} className="pressable min-h-14 shrink-0 rounded-full border-2 px-4 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.trait }}>
            Annuler
          </button>
          {onPause && onReprendre ? (
            <button type="button" onClick={enPause ? onReprendre : onPause} aria-label={enPause ? "Reprendre la dictée" : "Mettre la dictée en pause"} className="pressable flex min-h-14 shrink-0 items-center justify-center gap-2 rounded-full border-2 px-4 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.jaune }}>
              {enPause ? <Play size={18} fill="currentColor" aria-hidden="true" /> : <Pause size={18} fill="currentColor" aria-hidden="true" />}
              {enPause ? "Reprendre" : "Pause"}
            </button>
          ) : null}
          <button type="button" onClick={onArreter} aria-label="Arrêter la dictée" className="pressable flex min-h-14 min-w-0 grow items-center justify-center gap-2 rounded-full bg-[#E5392A] px-4 text-[17px] font-extrabold text-white">
            <Square size={18} fill="currentColor" aria-hidden="true" />
            Arrêter
          </button>
        </div>
      </div>
    );
  }
  return (
    <div role="group" aria-label="Dictée en cours" className="flex flex-col items-center gap-3 rounded-[28px] px-4 py-4" style={{ backgroundColor: "var(--chat-carte)" }}>
      <p role="status" className="sr-only">
        Je t&apos;écoute. Touche « Arrêter » quand tu as fini.
      </p>
      <div aria-hidden="true" className="flex h-12 w-full items-center justify-center gap-[3px]">
        {niveaux.map((n, i) => (
          <span key={i} className="w-[5px] rounded-full transition-[height] duration-75" style={{ height: `${Math.round(n * 48)}px`, backgroundColor: COULEURS_CHAT.jaune }} />
        ))}
      </div>
      <p className="text-[15px] font-semibold tabular-nums text-[#111111]/70" aria-label={`Durée ${chrono}`}>
        {chrono}
      </p>
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center">
        <button type="button" onClick={onAnnuler} className="pressable min-h-12 min-w-20 justify-self-start rounded-full px-4 text-[16px] font-semibold text-[#111111]/75">
          Annuler
        </button>
        <button type="button" onClick={onArreter} aria-label="Arrêter la dictée" className="pressable flex size-16 items-center justify-center rounded-full bg-[#FF5A3C] text-white shadow-card">
          <Square size={24} fill="currentColor" aria-hidden="true" />
        </button>
        <span aria-hidden="true" />
      </div>
    </div>
  );
}

/** Un fil qui défile tout seul vers le dernier message. */
export function useFil(deps: readonly unknown[]) {
  const fil = useRef<HTMLDivElement>(null);
  const enBas = useCallback(() => {
    const el = fil.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  useEffect(() => {
    const el = fil.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { fil, enBas };
}

/** La dictée branchée sur un champ : ce qui était écrit avant est gardé, la voix s'ajoute derrière ; Annuler le rend. */
export function useChampDicte() {
  const [saisie, setSaisieBrute] = useState("");
  const base = useRef("");
  const setSaisie = useCallback((v: string) => {
    base.current = v;
    setSaisieBrute(v);
  }, []);
  const surVoix = useCallback((texte: string) => {
    setSaisieBrute(`${base.current}${base.current && texte ? " " : ""}${texte}`.trimStart());
  }, []);
  const avantDictee = useCallback(() => {
    base.current = saisie;
  }, [saisie]);
  const rendre = useCallback(() => setSaisieBrute(base.current), []);
  return { saisie, setSaisie, surVoix, avantDictee, rendre };
}

/** Le micro refusé : le chemin exact pour ce téléphone, puis « Réessayer » (une page web n'ouvre pas les Réglages). */
export function AideMicroBloque({ onReessayer }: { onReessayer: () => void }) {
  const [aide] = useState(() => aideMicro(typeof navigator === "undefined" ? "" : navigator.userAgent));
  return (
    <div role="alert" className="mx-1 mb-2 flex flex-col gap-2 rounded-2xl p-3 text-[#111111]" style={{ backgroundColor: "var(--chat-carte)" }}>
      <p className="text-[15px] font-bold">Le micro est bloqué. {aide.titre} :</p>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-[15px]">
        {aide.etapes.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ol>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onReessayer} className="pressable min-h-11 rounded-full px-5 text-[15px] font-bold" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
          Réessayer
        </button>
        <span className="text-[14px] text-[#111111]/70">Ou écris ta réponse.</span>
      </div>
    </div>
  );
}

"use client";

import { Keyboard, Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDictee } from "@/lib/dictee";
import { getActiveCompanyId } from "@/lib/api";
import { figerLaPage } from "@/lib/figer-page";
import { ConversationEnDirect } from "@/components/conversation-en-direct";
import { direLeRepli, ouvrirSessionVoix, type SessionVoix } from "@/lib/voix-realtime";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * LE MODE CONVERSATION (Greg, 21 décembre 2026 : « une IA conversationnelle, quelque chose de vraiment joli, comme la boule
 * de Gemini ou de ChatGPT, qui bouge »). Plein écran, une boule de lumière jaune : elle écoute (elle suit la voix), elle
 * réfléchit (elle tourne doucement), elle parle (elle respire au rythme de la phrase). Mobiiz pose sa question à voix haute,
 * l'artisan répond ; une réponse courte part après 2,5 s de silence, une description n'est jamais coupée (« C'est tout ? »). « Pause » / « Reprendre »,
 * « J'ai fini » pour envoyer tout de suite, la croix pour sortir. Ce que l'artisan dit suit le même chemin que s'il
 * l'écrivait (questions, fiche chantier, moteur) : la conversation ne calcule rien elle-même.
 * La voix de Mobiiz est celle du téléphone (synthèse du navigateur) : aucun coût, rien d'installé. Sans elle, la phrase
 * s'affiche et l'écoute reprend.
 */

/**
 * MÊME EN SILENCIEUX (Greg, 23 décembre 2026 : « j'étais en silencieux, il ne m'a pas répondu ; toi tu me réponds ») : sur
 * iPhone, la voix d'un site suit le bouton silencieux, sauf quand la page joue un son « média ». Au toucher qui ouvre la
 * conversation, la page passe en lecture média (`navigator.audioSession`, Safari 17) et joue en boucle un son muet, comme un
 * lecteur de musique : la voix de Mobiiz sort alors comme une vidéo, sonnerie coupée ou non.
 */
let sonMuet: HTMLAudioElement | null = null;
function sonDuSilence(): string {
  // Une demi-seconde de silence en WAV 8 kHz, faite ici (aucun fichier, aucune dépendance).
  const n = 4000;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const t = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  t(0, "RIFF"); v.setUint32(4, 36 + n, true); t(8, "WAVE"); t(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); t(36, "data"); v.setUint32(40, n, true);
  b.fill(128, 44);
  let bin = "";
  b.forEach((x) => (bin += String.fromCharCode(x)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}
export function sonMediaAllume() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = "playback";
    if (!sonMuet) {
      sonMuet = new Audio(sonDuSilence());
      sonMuet.loop = true;
      sonMuet.setAttribute("playsinline", "");
    }
    void sonMuet.play().catch(() => undefined);
  } catch {
    // rien : la voix suivra le réglage du téléphone
  }
}
export function sonMediaEteint() {
  try {
    sonMuet?.pause();
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = "auto";
  } catch {
    // rien
  }
}

/** La voix du téléphone se débloque au toucher (Safari) : à appeler dans le geste qui ouvre la conversation. */
export function deverrouillerLaVoix() {
  sonMediaAllume();
  try {
    if (!lecteur) {
      lecteur = new Audio(sonDuSilence());
      lecteur.setAttribute("playsinline", "");
    }
    void lecteur.play().catch(() => undefined);
  } catch {
    // pas de lecteur : la voix du téléphone
  }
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

/**
 * LA VOIX NATURELLE (Greg, 23 décembre 2026 : « une voix de robot » ; « Ok pour OpenAI ») : la phrase de Mobiiz est lue
 * par la voix du serveur (`POST /v1/voix`, OpenAI) quand elle est allumée ; sans clé, au-delà du plafond du mois, réseau
 * coupé ou lecture refusée par le téléphone, la voix du téléphone reprend (rien ne casse). Un seul lecteur, débloqué au
 * toucher qui ouvre la conversation (Safari refuse un son lancé plus tard par un nouveau lecteur).
 */
let lecteur: HTMLAudioElement | null = null;
/** Le lecteur débloqué au toucher : la voix de la conversation en direct y passe aussi. */
export const lecteurDeVoix = () => lecteur;
let voixServeurCoupee = false;
const sonsDejaFaits = new Map<string, string>();

async function sonDuServeur(texte: string): Promise<string | null> {
  if (voixServeurCoupee) return null;
  const deja = sonsDejaFaits.get(texte);
  if (deja) return deja;
  try {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "audio/mpeg" };
    const societe = getActiveCompanyId();
    if (societe) headers["x-company-id"] = societe;
    const r = await fetch("/v1/voix", { method: "POST", headers, credentials: "same-origin", body: JSON.stringify({ texte }), signal: AbortSignal.timeout(8000) });
    if (r.status === 204) {
      // Coupée ou plafond atteint : la voix du téléphone pour le reste de la visite. Une panne : on réessaiera.
      if (r.headers.get("x-voix") !== "panne") voixServeurCoupee = true;
      return null;
    }
    if (!r.ok) return null;
    const url = URL.createObjectURL(await r.blob());
    if (sonsDejaFaits.size > 40) sonsDejaFaits.clear();
    sonsDejaFaits.set(texte, url);
    return url;
  } catch {
    return null;
  }
}

/** Mobiiz se tait (voix du serveur et du téléphone). */
export function taireMobiiz() {
  try {
    lecteur?.pause();
  } catch {
    // rien
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

/** La voix du téléphone, en repli. */
function voixDuTelephone(texte: string, fin: () => void): void {
  const synthese = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
  if (!synthese) return fin();
  synthese.cancel();
  const u = new SpeechSynthesisUtterance(texte);
  u.lang = "fr-FR";
  u.rate = 1;
  const v = voixFrancaise();
  if (v) u.voice = v;
  u.onend = fin;
  u.onerror = fin;
  synthese.speak(u);
}

/** Dire une phrase : la voix naturelle si possible, sinon celle du téléphone ; `fin` est appelée une fois. */
export async function direAVoixHaute(texte: string, fin: () => void = () => undefined): Promise<void> {
  let fait = false;
  const une = () => {
    if (fait) return;
    fait = true;
    fin();
  };
  const phrase = aDire(texte);
  const url = await sonDuServeur(phrase);
  if (url && lecteur) {
    try {
      taireMobiiz();
      lecteur.onended = une;
      lecteur.onerror = () => voixDuTelephone(phrase, une);
      lecteur.src = url;
      await lecteur.play();
      return;
    } catch {
      // lecture refusée : la voix du téléphone
    }
  }
  voixDuTelephone(phrase, une);
}

/**
 * La voix la plus naturelle du téléphone (Greg, 21 décembre 2026 : « une voix un peu de robot ») : d'abord une voix
 * « Premium » ou « Améliorée » (iPhone, à télécharger gratuitement dans les réglages), puis celles de Google (Android),
 * puis les voix françaises connues, jamais la voix compacte par défaut quand une meilleure existe.
 */
export function voixFrancaise(voix: SpeechSynthesisVoice[] = window.speechSynthesis.getVoices()): SpeechSynthesisVoice | null {
  const fr = voix.filter((v) => /^fr/i.test(v.lang));
  const fr_FR = (v: SpeechSynthesisVoice) => /fr[-_]FR/i.test(v.lang);
  return (
    fr.find((v) => fr_FR(v) && /premium|enhanced|amélior|siri|neural|natural/i.test(v.name)) ??
    fr.find((v) => fr_FR(v) && /google/i.test(v.name)) ??
    fr.find((v) => fr_FR(v) && /amelie|amélie|audrey|thomas|marie|aurélie|aurelie/i.test(v.name)) ??
    fr.find(fr_FR) ??
    fr[0] ??
    null
  );
}

/**
 * Les mots qui disent « j'ai fini » à la fin d'une description (« c'est tout », « vas-y »…). Retirés du texte envoyé.
 */
const FIN_DITE = /[\s,.]*\b(?:c'?est tout|c'?est bon|ce sera tout|vas[- ]y|j'?ai fini|j'?ai terminé|terminé|envoie)\s*[.!]?\s*$/i;
export function finDite(texte: string): string | null {
  return FIN_DITE.test(texte) ? texte.replace(FIN_DITE, "").trim() : null;
}

/** « Oui, c'est tout » : la réponse entière à « C'est tout ? ». « Oui, et aussi 10 m de gouttière » est une suite. */
const OUI_C_EST_TOUT = /^\s*(?:(?:oui|ouais|ouai|c'?est tout|c'?est bon|vas[- ]y|voilà|voila|ok|okay|d'accord|exactement|c'?est ça|tout à fait|pour aujourd'hui|merci|envoie)[\s,.!]*)+$/i;
const NON_ENCORE = /^\s*(?:non|nan|pas encore|attends?|attendez)\b[\s,.!]*/i;
export function cEstTout(reponse: string): boolean {
  return OUI_C_EST_TOUT.test(reponse);
}
/** Ce qu'il ajoute après « C'est tout ? » : sans le « non » du début. */
export function laSuite(reponse: string): string {
  return reponse.replace(NON_ENCORE, "").trim();
}

/** Le silence qui envoie une réponse courte (Greg : « j'ai même pas fini de parler que le truc m'a coupé »). */
export const SILENCE_QUI_ENVOIE_MS = 1600;
/** Le silence après lequel Mobiiz demande « C'est tout ? » (une description : jamais envoyée sur un silence). */
export const SILENCE_C_EST_TOUT_MS = 2500;

type Etat = "parle" | "ecoute" | "pause" | "reflechit";

/**
 * UNE SEULE CONVERSATION À LA FOIS (Greg, 21 décembre 2026 : « le truc s'est arrêté tout seul », puis « J'ai fini » grisé
 * alors qu'il avait parlé). Cause : la conversation des questions et celle de la liste pouvaient être ouvertes ensemble ;
 * chacune coupait le micro et la voix de l'autre (Safari n'a qu'une écoute). La dernière ouverte prend la main, l'autre se
 * ferme d'elle-même.
 */
let proprietaire = 0;
let numero = 0;
const ecouteurs = new Set<() => void>();
/** Le micro coupé repart tout seul, au plus ce nombre de fois d'affilée ; ensuite « Reprendre » ou « Écrire ». */
export const RELANCES_DU_MICRO = 3;

/**
 * `attente` : « silence » (une réponse courte à une question : un silence de 2,5 s l'envoie) ou « fin-dite » (une
 * description de chantier ou une correction : JAMAIS coupée par un silence ; Greg, 21 décembre 2026 : « une fois qu'il y a
 * une coupure de quelques secondes, l'IA peut demander : c'est tout ? »). Après 3 s de silence, Mobiiz demande
 * « C'est tout ? » : « oui » (« c'est tout », « vas-y »…) envoie tout ce qui a été dit ; « non » ou de nouveaux mots
 * continuent la description, rien n'est perdu ; « c'est tout » dit à la fin, ou « J'ai fini », envoie aussi.
 */
function ModeConversationClassique({ ouverture, onDire, onFermer, onEcrire, attente = "silence", annonce }: { ouverture: string; onDire: (texte: string) => Promise<string | null>; onFermer: () => void; /** Écrire dans la discussion écrite de l'écran (la liste, les questions) au lieu de la case d'ici. */ onEcrire?: () => void; attente?: "silence" | "fin-dite"; /** Ce que l'écran montre de neuf (une question arrivée du serveur, le calcul) : dit à voix haute dès que Mobiiz écoute sans que rien n'ait été dit. */ annonce?: { cle: string; texte: string } | null }) {
  const [etat, setEtat] = useState<Etat>("parle");
  const [phrase, setPhrase] = useState(ouverture);
  const [entendu, setEntendu] = useState("");
  const dit = useRef("");
  // Ce qui a déjà été dit avant « C'est tout ? », et si la question attend sa réponse.
  const debut = useRef("");
  const demande = useRef(false);
  const dernierMot = useRef(0);
  const energie = useRef(0);
  const ferme = useRef(false);
  const envoi = useRef(false);
  const relances = useRef(0);
  const [coupe, setCoupe] = useState(false);
  const [ecrire, setEcrire] = useState(false);
  const [ecrit, setEcrit] = useState("");
  const [rienEntendu, setRienEntendu] = useState(false);
  const dictee = useDictee(
    useCallback((t: string) => {
      dit.current = t;
      relances.current = 0;
      dernierMot.current = Date.now();
      energie.current = 1;
      setEntendu([debut.current, demande.current ? laSuite(t) : t].filter(Boolean).join(" "));
    }, []),
    { continu: true },
  );
  useEffect(() => figerLaPage(), []);

  // La dernière conversation ouverte prend la main ; une autre encore ouverte se ferme (micro et voix rendus).
  const fermerRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    numero += 1;
    const moi = numero;
    // Le drapeau qui fait suivre la conversation d'un écran à l'autre a servi : il est effacé (il ne rouvre rien ailleurs).
    try {
      window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
    } catch {
      // stockage indisponible
    }
    proprietaire = moi;
    ecouteurs.forEach((f) => f());
    const surChangement = () => {
      if (proprietaire !== moi && !ferme.current) fermerRef.current();
    };
    ecouteurs.add(surChangement);
    return () => {
      ecouteurs.delete(surChangement);
      if (proprietaire === moi) proprietaire = 0;
    };
  }, []);

  const ecouter = useCallback(() => {
    if (ferme.current) return;
    relances.current = 0;
    setCoupe(false);
    dit.current = "";
    setEntendu(debut.current);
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
      if (!texte.trim()) {
        window.setTimeout(ecouter, 600);
        return;
      }
      let fini = false;
      const suite = () => {
        if (fini) return;
        fini = true;
        window.setTimeout(ecouter, 250);
      };
      void direAVoixHaute(texte, suite);
      // Une voix qui ne finit jamais (Safari, appli en arrière-plan) : l'écoute repart quand même.
      window.setTimeout(suite, Math.min(25_000, 4500 + texte.length * 90));
    },
    [ecouter],
  );

  // L'ÉCRAN NE SE MET PAS EN VEILLE (Greg, 23 décembre 2026 : « je parlais, l'écran s'est mis en veille ») : tant que la
  // conversation est ouverte, la page garde l'écran allumé (Wake Lock, Safari 16.4), repris au retour sur la page.
  useEffect(() => {
    type Verrou = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Verrou> } };
    let verrou: Verrou | null = null;
    let fini = false;
    const prendre = () => {
      if (fini || !nav.wakeLock || document.visibilityState !== "visible") return;
      nav.wakeLock.request("screen").then((v) => (fini ? void v.release() : (verrou = v))).catch(() => undefined);
    };
    prendre();
    document.addEventListener("visibilitychange", prendre);
    return () => {
      fini = true;
      document.removeEventListener("visibilitychange", prendre);
      void verrou?.release().catch(() => undefined);
      sonMediaEteint();
    };
  }, []);

  const lance = useRef(false);
  useEffect(() => {
    if (lance.current) return;
    lance.current = true;
    parler(ouverture);
  }, [ouverture, parler]);

  const envoyer = useCallback(async (tape?: string) => {
    if (envoi.current) return;
    const maintenant = (finDite(dit.current) ?? dit.current).trim();
    const texte = [debut.current, demande.current ? (cEstTout(maintenant) ? "" : laSuite(maintenant)) : maintenant, tape?.trim() ?? ""].filter(Boolean).join(" ").trim();
    if (!texte) return;
    setEcrire(false);
    setEcrit("");
    setCoupe(false);
    setRienEntendu(false);
    debut.current = "";
    demande.current = false;
    envoi.current = true;
    dictee.arreter();
    setEtat("reflechit");
    // Une réponse tout de suite (Greg : « toi tu me réponds dans la foulée ») : Mobiiz dit qu'il a entendu pendant qu'il travaille.
    // Une réponse courte (une question à boutons) ne l'a pas : la question suivante vient tout de suite (Greg, 24 décembre
    // 2026 : « c'est pas fluide »).
    if (attente === "fin-dite") void direAVoixHaute("D'accord, je regarde.");
    const reponse = await onDire(texte).catch(() => "Ça n'est pas passé. Redis-le moi, s'il te plaît.");
    if (ferme.current) return;
    parler(reponse ?? "C'est noté. On continue ?");
  }, [dictee, onDire, parler, attente]);

  // CE QUI ARRIVE APRÈS SE DIT (Greg, 24 décembre 2026 : « je lui ai dit 2 descentes, ensuite ça reste bloqué ») : une question
  // qui arrive du serveur après la réponse de Mobiiz, le calcul qui démarre, les suggestions : dits dès que Mobiiz écoute et
  // que rien n'a encore été dit ; jamais deux fois la même chose, jamais par-dessus l'artisan ni pendant que Mobiiz parle.
  const annonceDite = useRef<string | null>(null);
  const derniereDite = useRef(ouverture);
  useEffect(() => {
    derniereDite.current = phrase;
  }, [phrase]);
  useEffect(() => {
    if (!annonce || etat !== "ecoute" || dit.current.trim() || debut.current || demande.current) return;
    if (annonceDite.current === annonce.cle) return;
    const t = window.setTimeout(() => {
      if (ferme.current || envoi.current || dit.current.trim()) return;
      annonceDite.current = annonce.cle;
      // Déjà dite dans la réponse qui vient de finir : rien à redire.
      if (derniereDite.current.includes(annonce.texte)) return;
      dictee.arreter();
      parler(annonce.texte);
    }, 400);
    return () => window.clearTimeout(t);
  }, [annonce, etat, dictee, parler]);

  // Une réponse courte : un silence de 2,5 s après des mots l'envoie. Une description : seulement « c'est tout »,
  // « vas-y »… dits à la fin (après un court instant, pour ne pas couper « c'est tout ce qu'il me faut »).
  useEffect(() => {
    if (etat !== "ecoute") return;
    const t = window.setInterval(() => {
      if (!dernierMot.current || !dit.current.trim()) return;
      const calme = Date.now() - dernierMot.current;
      if (attente === "silence" && calme > SILENCE_QUI_ENVOIE_MS) void envoyer();
      if (attente !== "fin-dite") return;
      if (calme > 600 && finDite(dit.current) !== null) return void envoyer();
      if (demande.current) {
        // La réponse à « C'est tout ? » : oui → envoyé ; « non » seul → on écoute la suite ; des mots → la suite.
        if (calme > 500 && cEstTout(dit.current)) return void envoyer();
        if (calme > 700 && !laSuite(dit.current)) {
          demande.current = false;
          dit.current = "";
          dernierMot.current = 0;
          return;
        }
        if (calme > SILENCE_C_EST_TOUT_MS && laSuite(dit.current)) {
          debut.current = [debut.current, laSuite(dit.current)].filter(Boolean).join(" ");
          dit.current = "";
          dictee.arreter();
          parler("C'est tout ?");
        }
        return;
      }
      if (calme > SILENCE_C_EST_TOUT_MS) {
        // Une pause : Mobiiz garde tout et demande s'il a fini, il ne coupe jamais.
        debut.current = [debut.current, dit.current.trim()].filter(Boolean).join(" ");
        dit.current = "";
        demande.current = true;
        dictee.arreter();
        parler("C'est tout ?");
      }
    }, 250);
    return () => window.clearInterval(t);
  }, [etat, envoyer, attente, dictee, parler]);

  // LE MICRO QUI SE COUPE REPART TOUT SEUL (Greg, 21 décembre 2026 : « le truc s'est arrêté tout seul, il y a eu une
  // erreur »). Safari arrête parfois l'écoute (erreur, coupure, micro pas démarré) : tant que Mobiiz écoute, elle repart
  // en gardant ce qui a été dit, jusqu'à trois fois d'affilée ; ensuite, la pause, « Reprendre » ou « Écrire ».
  const ecouteEnCours = dictee.ecoute;
  const reprendreLEcoute = dictee.reprendre;
  useEffect(() => {
    if (etat !== "ecoute" || ecouteEnCours) return;
    const t = window.setTimeout(() => {
      if (ferme.current || envoi.current) return;
      if (relances.current >= RELANCES_DU_MICRO) {
        setCoupe(true);
        setEtat("pause");
        return;
      }
      relances.current += 1;
      reprendreLEcoute();
    }, 600);
    return () => window.clearTimeout(t);
  }, [etat, ecouteEnCours, reprendreLEcoute]);

  const fermer = () => {
    ferme.current = true;
    dictee.annuler();
    taireMobiiz();
    onFermer();
  };
  useEffect(() => {
    fermerRef.current = fermer;
  });
  useEffect(
    () => () => {
      taireMobiiz();
    },
    [],
  );

  const pause = () => {
    setCoupe(false);
    dictee.arreter();
    taireMobiiz();
    setEtat("pause");
  };
  const reprendre = () => {
    relances.current = 0;
    setCoupe(false);
    taireMobiiz();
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
      <div className="flex min-h-0 w-full max-w-xl flex-1 flex-col items-center justify-center-safe gap-5 overflow-y-auto px-6 py-3">
        {etat === "reflechit" ? (
          <LogoQuiTourne />
        ) : (
          <div aria-hidden="true" className={`orbe orbe-${etat}`} style={{ ["--niveau" as string]: String(niveau) }}>
            <span className="orbe-coeur" />
            <span className="orbe-halo" />
          </div>
        )}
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
        {attente === "fin-dite" && etat === "ecoute" ? (
          <p className="text-center text-[15px] text-white/60">Prends ton temps : je ne te coupe pas. Quand tu as fini, dis « c&apos;est tout » ou touche « J&apos;ai fini ».</p>
        ) : null}
        {rienEntendu && ecrire ? (
          <p role="alert" className="text-center text-[15px] font-semibold text-[#FF8A6B]">
            Je n&apos;ai rien entendu. Écris-le ici, ou touche « Reprendre » pour parler.
          </p>
        ) : coupe ? (
          <p role="alert" className="text-center text-[15px] font-semibold text-[#FF8A6B]">
            Le micro s&apos;est coupé. Rien n&apos;est perdu : touche « Reprendre », ou « Écrire ».
          </p>
        ) : etat === "ecoute" && dictee.probleme && !dictee.ecoute ? (
          <p role="alert" className="text-center text-[14px] font-semibold text-[#FF8A6B]">
            {dictee.probleme}
          </p>
        ) : null}
        {ecrire ? (
          <form
            className="flex w-full items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void envoyer(ecrit);
            }}
          >
            <textarea {...TEXTE_LIBRE}
              autoFocus
              value={ecrit}
              onChange={(e) => setEcrit(e.target.value)}
              rows={2}
              aria-label="Écris à Mobiiz"
              placeholder="Écris ici…"
              className="min-h-12 flex-1 resize-none rounded-2xl px-4 py-3 text-[17px] text-[#111111]"
              style={{ backgroundColor: "#FFFFFF" }}
            />
            <button type="submit" disabled={!ecrit.trim() || etat === "reflechit"} className="pressable min-h-12 rounded-full bg-[#FED206] px-5 text-[16px] font-extrabold text-[#111111] disabled:opacity-40">
              Envoyer
            </button>
          </form>
        ) : etat !== "reflechit" ? (
          <button
            type="button"
            onClick={() => {
              if (onEcrire) {
                // Écrire dans la discussion écrite de l'écran : la conversation se ferme, micro et voix rendus.
                ferme.current = true;
                dictee.annuler();
                taireMobiiz();
                return onEcrire();
              }
              pause();
              setEcrire(true);
            }}
            className="pressable flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-bold"
            style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#FFFFFF" }}
          >
            <Keyboard size={18} aria-hidden="true" /> Écrire plutôt
          </button>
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
        <button
          type="button"
          disabled={etat === "reflechit"}
          onClick={() => {
            // « J'ai fini » marche toujours (Greg, 21 décembre 2026 : « je ne pouvais pas cliquer sur terminer ») : ce qui a
            // été entendu part ; rien d'entendu (micro muet), la case « Écrire » s'ouvre, rien n'est perdu.
            if ([debut.current, dit.current].join(" ").trim()) return void envoyer();
            pause();
            setRienEntendu(true);
            setEcrire(true);
          }} className="pressable min-h-14 flex-1 rounded-full bg-[#FED206] text-[17px] font-extrabold text-[#111111] disabled:opacity-40">
          J&apos;ai fini
        </button>
      </div>
    </div>
  );
}

/** La conversation reste ouverte d'un écran à l'autre (les questions, puis la liste) le temps de l'onglet. */
export const CONVERSATION_OUVERTE = "mobiiz-conversation";

/**
 * LE LOGO QUI TOURNE (Greg, 23 décembre 2026 : « quand je fais une modification à la voix, une animation ultra moderne, le logo
 * Mobiiz qui tourne en 3D, les deux petits bonhommes, pas le mot ») : pendant que Mobiiz met la liste à jour. L'épaisseur vient
 * de couches posées les unes derrière les autres ; immobile sous « réduire les animations ».
 */
export function LogoQuiTourne({ className = "" }: { className?: string }) {
  const couches = [-6, -4, -2, 0, 2, 4, 6];
  return (
    <div aria-hidden="true" className={`logo-3d ${className}`}>
      <span className="logo-3d-halo" />
      <span className="logo-3d-corps">
        {couches.map((z) => (
          <span key={z} className={`logo-3d-couche ${Math.abs(z) < 6 ? "dos" : ""}`} style={{ transform: `translateZ(${z}px)` }} />
        ))}
      </span>
      <span className="logo-3d-sol" />
    </div>
  );
}


type PropsConversation = { ouverture: string; onDire: (texte: string) => Promise<string | null>; onFermer: () => void; onEcrire?: () => void; attente?: "silence" | "fin-dite"; annonce?: { cle: string; texte: string } | null; /** Écran « Photo ou voix » (Greg, 24 décembre 2026) : la conversation en direct, sinon CECI (la dictée, sans rien demander), jamais l'écran plein à la boule. */ repli?: () => void; /** Ordinateur : la liste est à droite, le panneau reste sous la conversation. */ listeADroite?: boolean };

/**
 * LA CONVERSATION (Greg, 24 décembre 2026 : « comme une conversation avec ChatGPT ») : d'abord la conversation en direct
 * (OpenAI Realtime, un seul micro pour toute la visite, interruption naturelle, un panneau compact qui laisse voir la
 * liste) ; si elle ne s'ouvre pas (pas de clé, budget, pas de WebRTC, panne), la conversation d'avant, sans rien perdre.
 */
export function ModeConversation(props: PropsConversation) {
  const [mode, setMode] = useState<"essai" | "direct" | "classique">("essai");
  const [session, setSession] = useState<SessionVoix | null>(null);
  useEffect(() => {
    let fini = false;
    // L'attente est bornée par l'ouverture elle-même (`DELAI_OUVERTURE_MS`, sans compter la demande d'autorisation du micro).
    void ouvrirSessionVoix(lecteur).then((s) => {
      // L'écran s'est fermé pendant l'ouverture : personne n'est là, la conversation ne reste pas ouverte.
      if (fini) return s?.detacher();
      // En direct, le son muet en boucle ne sert plus : la page est en « play-and-record » (voir `modeDuSon`).
      if (s) sonMuet?.pause();
      else sonMediaAllume();
      setSession(s);
      setMode((m) => (m === "essai" ? (s ? "direct" : "classique") : m));
    });
    return () => {
      fini = true;
    };
  }, []);
  const { repli } = props;
  const replie = useRef(false);
  useEffect(() => {
    if (mode !== "classique" || !repli || replie.current) return;
    replie.current = true;
    sonMediaEteint();
    direLeRepli();
    repli();
  }, [mode, repli]);
  if (mode === "direct" && session) return <ConversationEnDirect session={session} ouverture={props.ouverture} onDire={props.onDire} onFermer={props.onFermer} annonce={props.annonce ?? null} listeADroite={props.listeADroite ?? false} />;
  if (mode === "classique" && repli) return null;
  if (mode === "classique") return <ModeConversationClassique {...props} />;
  return (
    <div role="dialog" aria-modal="false" aria-label="Conversation avec Mobiiz" className="fixed inset-x-0 bottom-0 z-[60] flex items-center justify-center gap-3 rounded-t-[28px] bg-[#111111] px-5 py-6 text-white lg:inset-x-auto lg:right-4 lg:bottom-4 lg:rounded-[28px]">
      <span className="orbe h-8 w-8 rounded-full" aria-hidden="true" />
      <p className="text-[16px] font-semibold">Je me connecte… Autorise le micro si ton téléphone le demande.</p>
      <button type="button" onClick={props.onFermer} aria-label="Fermer la conversation" className="pressable grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10">
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

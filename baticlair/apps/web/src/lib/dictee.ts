"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rendreLeMicro } from "./voix-realtime";

/**
 * LA DICTÉE (assistant Mobiiz, Greg, 31 octobre 2026, point 4) : la reconnaissance vocale du navigateur (Web Speech API),
 * zéro coût, zéro dépendance. Le texte dicté va dans la case, JAMAIS envoyé seul : l'artisan relit puis envoie. Micro
 * refusé, navigateur sans dictée, rien entendu : une phrase claire, et le clavier reste là.
 */
type Reconnaissance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart?: (() => void) | null;
  onaudiostart?: (() => void) | null;
};

function fabrique(): (new () => Reconnaissance) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconnaissance; webkitSpeechRecognition?: new () => Reconnaissance };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Le navigateur sait-il dicter ? (L'accès « Dicter » de l'accueil ne se montre que s'il marche vraiment.) */
export const dicteeDisponible = (): boolean => fabrique() !== null;

export const PHRASES_DICTEE = {
  indisponible: "La dictée n'est pas disponible sur ce navigateur. Utilise le micro de ton clavier, ou écris ta réponse.",
  refuse: "Le micro est bloqué. Autorise-le dans les réglages du navigateur, ou écris ta réponse.",
  rien: "Je n'ai rien entendu. Réessaie, ou écris ta réponse.",
  pasDemarre: "Le micro n'a pas démarré, touche à nouveau.",
  erreur: "La dictée s'est arrêtée. Réessaie, ou écris ta réponse.",
};

/**
 * MICRO BLOQUÉ (Greg, 7 novembre 2026 : « un accès directement vers les réglages du téléphone ») : une page web ne peut
 * pas ouvrir les Réglages du téléphone (seule une application installée le peut). On donne donc le chemin exact pour CE
 * téléphone et CE navigateur, en étapes courtes, puis « Réessayer ».
 */
export type AideMicro = { titre: string; etapes: string[] };
export function aideMicro(ua: string): AideMicro {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua));
  if (ios && /CriOS/i.test(ua)) return { titre: "Autoriser le micro (Chrome sur iPhone)", etapes: ["Ouvre l'app Réglages de ton iPhone.", "Descends jusqu'à « Chrome ».", "Active « Micro ».", "Reviens ici et touche « Réessayer »."] };
  if (ios) return { titre: "Autoriser le micro (Safari sur iPhone)", etapes: ["Touche « aA » (ou l'icône à gauche de l'adresse test.mobiiz.fr).", "Touche « Réglages du site web ».", "Micro : choisis « Autoriser ».", "Touche « Réessayer » ci-dessous."] };
  if (/Android/i.test(ua)) return { titre: "Autoriser le micro (Android)", etapes: ["Touche l'icône à gauche de l'adresse (cadenas ou réglages).", "Touche « Autorisations » puis « Micro ».", "Choisis « Autoriser ».", "Touche « Réessayer » ci-dessous."] };
  return { titre: "Autoriser le micro", etapes: ["Clique sur le cadenas à gauche de l'adresse.", "Micro : choisis « Autoriser ».", "Clique sur « Réessayer » ci-dessous."] };
}

/**
 * UNE SEULE ÉCOUTE DANS LA PAGE (Greg, 5 décembre 2026 : « le micro ne marche plus après la liste », iPhone, Safari). Cause :
 * Safari n'accepte qu'une reconnaissance vocale active à la fois ; une écoute restée ouverte sur un écran précédent (les
 * questions, « À la voix ») faisait échouer en silence celle de l'écran suivant (erreur « aborted », rien ne s'affichait).
 * Désormais, toute nouvelle écoute ferme d'abord celle qui reste, et une écoute coupée par Safari au démarrage repart une fois.
 */
let ecouteActive: Reconnaissance | null = null;

/**
 * `continu` (dictée du quantitatif, Greg, 22 novembre 2026) : l'écoute ne s'arrête pas à la première pause, seulement sur
 * « Arrêter » ; le texte rendu est TOUT ce qui a été dit depuis le début.
 */
export function useDictee(surTexte: (texte: string, final: boolean) => void, options: { continu?: boolean } = {}) {
  const continu = options.continu === true;
  const [ecoute, setEcoute] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const rec = useRef<Reconnaissance | null>(null);
  const rappel = useRef(surTexte);
  useEffect(() => {
    rappel.current = surTexte;
  }, [surTexte]);

  /**
   * ÉCOUTE CONTINUE QUI TIENT (Greg, 27 novembre 2026 : « gère la coupure de Safari après un silence ») : Safari arrête la
   * reconnaissance tout seul après un silence. Tant que l'artisan n'a pas touché « Arrêter » ou « Annuler » (`voulu`), une
   * nouvelle écoute repart aussitôt, et ce qui a déjà été dit est GARDÉ (`base`) : rien n'est perdu, rien n'est envoyé seul.
   */
  const voulu = useRef(false);
  const base = useRef("");
  const derniere = useRef("");
  const relances = useRef(0);
  const recu = useRef(false);
  const [activite, setActivite] = useState(0);
  /** La relance passe par une référence (une fonction ne s'appelle pas elle-même dans un rappel de React). */
  const relancer = useRef<() => void>(() => undefined);
  /**
   * LE MICRO TOUJOURS RENDU (Greg, 14 décembre 2026, iPhone Safari : le micro coupé, puis un toucher qui ne faisait plus rien,
   * l'indicateur de Safari toujours allumé). Cause : une écoute que Safari arrête sans prévenir (ni fin ni erreur) laissait
   * « Je t'écoute » à l'écran ; « Arrêter » appelait `stop()` sur une écoute morte, rien ne repartait. Désormais, chaque fin
   * (arrêt, erreur, coupure, écran fermé, appli en arrière-plan) LIBÈRE l'écoute (`abort`, rappels retirés), et une écoute
   * qui ne démarre pas en 4 s est libérée avec « Le micro n'a pas démarré, touche à nouveau ».
   */
  const minuteurs = useRef<ReturnType<typeof setTimeout>[]>([]);
  const effacerMinuteurs = () => {
    minuteurs.current.forEach(clearTimeout);
    minuteurs.current = [];
  };
  const liberer = useCallback((r: Reconnaissance | null) => {
    if (!r) return;
    r.onend = null;
    r.onerror = null;
    r.onresult = null;
    r.onstart = null;
    r.onaudiostart = null;
    try {
      r.abort();
    } catch {
      // déjà fermée
    }
    if (ecouteActive === r) ecouteActive = null;
    if (rec.current === r) rec.current = null;
  }, []);
  const toutLiberer = useCallback(() => {
    voulu.current = false;
    effacerMinuteurs();
    liberer(rec.current);
    setEcoute(false);
  }, [liberer]);
  useEffect(() => {
    // Un écran qui se ferme, ou l'appli qui passe en arrière-plan, libère le micro.
    const cache = () => {
      if (document.visibilityState === "hidden") toutLiberer();
    };
    document.addEventListener("visibilitychange", cache);
    window.addEventListener("pagehide", toutLiberer);
    return () => {
      document.removeEventListener("visibilitychange", cache);
      window.removeEventListener("pagehide", toutLiberer);
      toutLiberer();
    };
  }, [toutLiberer]);

  const arreter = useCallback(() => {
    voulu.current = false;
    effacerMinuteurs();
    const r = rec.current;
    if (!r) {
      setEcoute(false);
      return;
    }
    // `stop()` laisse arriver la fin de la phrase ; si Safari ne répond pas, l'écoute est libérée quand même.
    try {
      r.stop();
    } catch {
      // déjà fermée
    }
    minuteurs.current.push(
      setTimeout(() => {
        liberer(r);
        setEcoute(false);
      }, 1200),
    );
  }, [liberer]);

  const lancer = useCallback((): void => {
    const F = fabrique();
    if (!F) {
      setProbleme(PHRASES_DICTEE.indisponible);
      setEcoute(false);
      return;
    }
    try {
      // Une écoute restée ouverte ailleurs dans la page (un autre écran) est fermée d'abord : Safari n'en garde qu'une.
      rendreLeMicro();
      effacerMinuteurs();
      if (ecouteActive) liberer(ecouteActive);
      liberer(rec.current);
      const r = new F();
      r.lang = "fr-FR";
      r.interimResults = true;
      r.continuous = continu;
      r.onresult = (e) => {
        let texte = "";
        let final = false;
        for (let i = continu ? 0 : e.resultIndex; i < e.results.length; i++) {
          const morceau = e.results[i]![0]!.transcript;
          final = e.results[i]!.isFinal;
          if (!continu) {
            texte += morceau;
            continue;
          }
          // Chrome sur Android, en écoute continue, redonne parfois TOUT ce qui a été dit dans chaque résultat : un
          // morceau qui reprend le début déjà entendu le remplace au lieu de s'ajouter (jamais une phrase en double).
          const t = morceau.trim();
          const deja = texte.trim();
          texte = deja && t.toLowerCase().startsWith(deja.toLowerCase()) ? t : deja ? `${deja} ${t}` : t;
        }
        if (continu) {
          texte = [base.current, texte].filter((x) => x.trim()).join(" ").trim();
          derniere.current = texte;
        }
        recu.current = true;
        // Chaque résultat qui arrive fait bouger l'onde (la voix est là), même sans accès au son du micro.
        setActivite((n) => n + 1);
        rappel.current(texte, final);
        // Fin de phrase (écoute simple) : Safari garde parfois le micro ouvert ; il est rendu juste après.
        if (!continu && final) {
          minuteurs.current.push(
            setTimeout(() => {
              if (rec.current !== r) return;
              voulu.current = false;
              liberer(r);
              setEcoute(false);
            }, 1500),
          );
        }
      };
      r.onerror = (e) => {
        // En écoute continue, le silence n'est pas une fin : la reconnaissance repart (onend) avec ce qui a été dit.
        if (continu && voulu.current && (e.error === "no-speech" || e.error === "aborted")) return;
        // Safari coupe parfois une écoute qui vient de démarrer (« aborted », « audio-capture ») : elle repart une fois, seule.
        if (!continu && voulu.current && !recu.current && relances.current < 1 && (e.error === "aborted" || e.error === "audio-capture")) {
          relances.current += 1;
          liberer(r);
          minuteurs.current.push(setTimeout(() => (voulu.current ? relancer.current() : setEcoute(false)), 250));
          return;
        }
        // Refus, silence ou panne : la dictée est finie, « Je t'écoute » ne reste jamais affiché (capture iPhone de Greg).
        voulu.current = false;
        effacerMinuteurs();
        liberer(r);
        setEcoute(false);
        setProbleme(e.error === "not-allowed" || e.error === "service-not-allowed" ? PHRASES_DICTEE.refuse : e.error === "no-speech" ? PHRASES_DICTEE.rien : e.error === "aborted" ? null : PHRASES_DICTEE.erreur);
      };
      r.onend = () => {
        if (ecouteActive === r) ecouteActive = null;
        if (continu && voulu.current && relances.current < 60) {
          relances.current += 1;
          base.current = derniere.current;
          relancer.current();
          return;
        }
        voulu.current = false;
        effacerMinuteurs();
        liberer(r);
        setEcoute(false);
      };
      let demarre = false;
      const vivant = () => {
        demarre = true;
      };
      r.onstart = vivant;
      r.onaudiostart = vivant;
      rec.current = r;
      ecouteActive = r;
      r.start();
      setEcoute(true);
      // Une écoute qui ne démarre pas (ni début, ni son, ni mot en 4 s) est libérée : jamais un bouton mort.
      minuteurs.current.push(
        setTimeout(() => {
          if (demarre || recu.current || rec.current !== r) return;
          voulu.current = false;
          liberer(r);
          setEcoute(false);
          setProbleme(PHRASES_DICTEE.pasDemarre);
        }, 4000),
      );
    } catch {
      voulu.current = false;
      liberer(rec.current);
      setProbleme(PHRASES_DICTEE.erreur);
      setEcoute(false);
    }
  }, [continu, liberer]);

  useEffect(() => {
    relancer.current = lancer;
  }, [lancer]);

  const demarrer = useCallback(() => {
    setProbleme(null);
    voulu.current = true;
    base.current = "";
    derniere.current = "";
    relances.current = 0;
    recu.current = false;
    lancer();
  }, [lancer]);

  /**
   * REPRENDRE APRÈS UNE PAUSE (Greg, 21 décembre 2026 : « pause et reprise, quand on ne sait plus quoi dire ») : la pause est
   * un `arreter()` ; la reprise relance l'écoute en GARDANT tout ce qui a déjà été dit (la suite s'ajoute derrière).
   */
  const reprendre = useCallback(() => {
    setProbleme(null);
    voulu.current = true;
    base.current = derniere.current;
    relances.current = 0;
    recu.current = false;
    lancer();
  }, [lancer]);

  /** Annuler : la dictée s'arrête et ce qu'elle avait écrit est retiré par l'appelant (il garde le texte d'avant). */
  const annuler = useCallback(() => {
    toutLiberer();
  }, [toutLiberer]);

  return { ecoute, probleme, activite, demarrer, reprendre, arreter, annuler, effacerProbleme: () => setProbleme(null) };
}

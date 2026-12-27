"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { quitterLEcran, retirerLEtapeFantome } from "./fermer-au-retour";

/**
 * « Retour » suit le parcours réel : si l'on est arrivé ici en naviguant
 * dans l'application, on revient à l'écran précédent (avec sa recherche,
 * ses filtres et sa position). Si la page a été ouverte directement (lien,
 * notification), on remonte à son parent logique, qui la REMPLACE : le retour du téléphone n'y ramène pas (Greg,
 * 27 décembre 2026, un retour = une sortie).
 */
const KEY = "baticlair.inAppNavigations";

export function useTrackNavigation(): void {
  const pathname = usePathname();
  useEffect(() => retirerLEtapeFantome(), []);
  useEffect(() => {
    try {
      const count = Number(sessionStorage.getItem(KEY) ?? "0");
      sessionStorage.setItem(KEY, String(count + 1));
    } catch {
      /* ignore */
    }
  }, [pathname]);
}

/**
 * Règle des retours (Greg, 8 décembre 2026) : l'écran « Comment veux-tu le préparer ? » reste dans l'historique (Retour et
 * la flèche y reviennent depuis la saisie ou l'assistant). Mais une fois le chantier créé, revenir en arrière depuis le
 * chantier SAUTE cet écran : on revient là d'où l'on venait (accueil, demandes), jamais au choix d'un chantier déjà fait.
 */
const CHANTIER_VU = "baticlair.chantierVu";
let dernierRetour = 0;
/** « Retour » déjà touché, l'écran pas encore changé : un second toucher ne quitte pas deux écrans. */
let retourTouche = 0;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { dernierRetour = Date.now(); retourTouche = 0; });

/** Posé par la page d'un chantier. */
export function noterChantierVu(): void {
  try {
    sessionStorage.setItem(CHANTIER_VU, "1");
  } catch {
    /* ignore */
  }
}

/** Sur l'écran de choix : arrivé par un retour depuis un chantier, on le saute. */
export function useSauterApresChantier(): void {
  const router = useRouter();
  useEffect(() => {
    let vu = false;
    try {
      vu = sessionStorage.getItem(CHANTIER_VU) === "1";
      sessionStorage.removeItem(CHANTIER_VU);
    } catch {
      /* ignore */
    }
    if (!vu || Date.now() - dernierRetour > 2000) return;
    if (window.history.length > 2) router.back();
    else router.replace("/");
  }, [router]);
}

export function useBack(fallback: string): () => void {
  const router = useRouter();
  return useCallback(() => {
    let count = 0;
    try {
      count = Number(sessionStorage.getItem(KEY) ?? "0");
    } catch {
      /* ignore */
    }
    if (Date.now() - retourTouche < 1000) return;
    if (count > 1 && window.history.length > 1) {
      retourTouche = Date.now();
      quitterLEcran();
    } else router.replace(fallback);
  }, [router, fallback]);
}

/**
 * DEPUIS LA CONVERSATION D'UN QUANTITATIF, « RETOUR » MÈNE À LA LISTE DES QUANTITATIFS (Greg, 24 décembre 2026) : toujours
 * `/demandes`, ajouté à l'historique ; le retour du téléphone, depuis cette liste, ramène donc dans la conversation.
 */
export function useVersMesQuantitatifs(): () => void {
  const router = useRouter();
  return useCallback(() => router.push("/demandes"), [router]);
}

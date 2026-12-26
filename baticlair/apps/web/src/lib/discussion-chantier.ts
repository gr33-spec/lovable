"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type Quantitatif } from "@/lib/api";

/**
 * UNE DISCUSSION = UN CHANTIER = UNE FICHE = UN QUANTITATIF (Greg, 24 décembre 2026 ; contrat
 * `docs/contrat-discussion-chantier.md`). Le fil, la fiche et la liste se relisent du serveur : l'artisan qui sort et
 * revient retrouve tout où il l'a laissé. RÈGLE CHANGÉE : avant, le fil vivait dans l'écran (et un brouillon effacé au
 * calcul), la liste finie se rouvrait sans sa conversation.
 */
export type CanalDuChantier = "voix" | "texte" | "photo" | "devis" | "main" | "systeme";
export interface MessageDuChantier {
  id: string;
  de: "artisan" | "mobiiz";
  canal: CanalDuChantier;
  texte: string;
  piece?: { nom: string; type: string } | null;
  date: string;
  /** Une question à boutons encore ouverte (un conflit entre deux pièces, un récapitulatif à confirmer). */
  boutons?: string[] | null;
}
export type OrigineDeFiche = "voix" | "texte" | "photo" | "devis" | "main" | "defaut";
export interface ChampDeFiche {
  cle: string;
  libelle: string;
  valeur: string;
  affichee?: string;
  unite?: string;
  origine: OrigineDeFiche;
  modifiable: boolean;
  element?: string;
  choix?: { valeur: string; libelle: string }[];
}
export interface FicheDuChantier {
  metier: string;
  rubriques: { cle: string; titre: string; champs: ChampDeFiche[] }[];
  manques: { cle: string; libelle: string }[];
}
/** La version de la liste depuis l'envoi aux négoces (lot A2) : absente d'un serveur qui ne la rend pas encore. */
type MesureDeVersion = { quantite?: string | null; unite?: string | null } | null;
export interface ChangementDeVersion {
  type: "ajoutee" | "retiree" | "quantite" | string;
  libelle: string;
  avant?: MesureDeVersion;
  apres?: MesureDeVersion;
}
export interface VersionDeListe {
  numero: number;
  envoyeeLe?: string | null;
  modifieeDepuisEnvoi: boolean;
  negoces?: string[];
  changements: (ChangementDeVersion | string)[];
}
/** Deux pièces qui se contredisent, une photo qui propose : UNE question à deux boutons, en attente dans tout quantitatif. */
export interface ConflitDeFiche {
  question: string;
  boutons: string[];
  restants?: number;
}
export type QuantitatifDit = Quantitatif & { message?: string | null; boutons?: string[] | null; annulable?: boolean; version?: VersionDeListe | null; conflit?: ConflitDeFiche | null };

const mesure = (m: MesureDeVersion | undefined) => [m?.quantite, m?.unite].filter(Boolean).join("\u00a0");
/** « Ajouté : Fenêtre de toit 78x98, 2 u », « Quantité : Crochets inox, 3 → 4 boîtes » : un changement, en une ligne. */
export function changementDit(c: ChangementDeVersion | string): string {
  if (typeof c === "string") return c;
  if (c.type === "ajoutee") return `Ajouté : ${c.libelle}${mesure(c.apres) ? `, ${mesure(c.apres)}` : ""}`;
  if (c.type === "retiree") return `Retiré : ${c.libelle}`;
  const avant = c.avant?.unite === c.apres?.unite ? (c.avant?.quantite ?? "") : mesure(c.avant);
  return `Quantité : ${c.libelle}, ${avant} → ${mesure(c.apres)}`;
}

/** D'où vient une donnée, avec les mots de l'artisan. */
export const ORIGINE_EN_MOTS: Record<OrigineDeFiche, string> = {
  voix: "dit à la voix",
  texte: "écrit",
  photo: "lu sur la photo",
  devis: "lu sur le devis",
  main: "modifié à la main",
  defaut: "par défaut",
};

/** « 10 m », « Deux pans » : la valeur d'un champ comme on la dit ; une mesure garde son nombre et son unité. */
export function valeurDite(c: Pick<ChampDeFiche, "valeur" | "affichee" | "unite">): string {
  if (c.affichee) return c.affichee;
  const v = /^\d+(?:\.\d+)?$/.test(c.valeur) ? c.valeur.replace(".", ",") : c.valeur;
  return c.unite ? `${v}\u00a0${c.unite}` : v;
}

const chemin = (id: string, suite: string) => `/v1/quantitatifs/${encodeURIComponent(id)}/${suite}`;

/** Le fil gardé par le serveur, du plus ancien au plus récent. `null` : pas encore lu. Relu quand `signal` change. */
export function useDiscussionDuChantier(quantitatifId: string | null | undefined, signal?: unknown) {
  const [messages, setMessages] = useState<MessageDuChantier[] | null>(null);
  const [lu, setLu] = useState(false);
  useEffect(() => {
    if (!quantitatifId) return;
    const c = new AbortController();
    api<{ messages: MessageDuChantier[] }>(chemin(quantitatifId, "discussion?limite=200"), { signal: c.signal })
      .then((r) => setMessages(r.messages))
      // Un serveur d'avant le 24 décembre 2026, ou le réseau : le fil de l'écran reste, rien n'est perdu.
      .catch(() => undefined)
      .finally(() => !c.signal.aborted && setLu(true));
    return () => c.abort();
  }, [quantitatifId, signal]);
  return { messages, lu };
}

/** La fiche du chantier, relue à chaque changement de la liste (`signal`). */
export function useFicheDuChantier(quantitatifId: string | null | undefined, signal?: unknown) {
  const [fiche, setFiche] = useState<FicheDuChantier | null>(null);
  const tour = useRef(0);
  const lire = useCallback(
    (annule?: AbortSignal) => {
      if (!quantitatifId) return Promise.resolve();
      const moi = ++tour.current;
      return api<FicheDuChantier>(chemin(quantitatifId, "fiche"), annule ? { signal: annule } : {})
        .then((f) => {
          if (moi === tour.current) setFiche(f);
        })
        .catch(() => undefined);
    },
    [quantitatifId],
  );
  useEffect(() => {
    const c = new AbortController();
    void lire(c.signal);
    return () => c.abort();
  }, [lire, signal]);
  return { fiche, relire: lire };
}

/** Un champ de la fiche modifié à la main : la liste est recalculée par le moteur, le message « Modifié à la main : … » revient. */
export function modifierLaFiche(quantitatifId: string, cle: string, valeur: string | null): Promise<QuantitatifDit> {
  return api<QuantitatifDit>(chemin(quantitatifId, "fiche?ecran=1"), { method: "PATCH", body: { cle, valeur } });
}

/**
 * Une photo ou un devis PDF ajouté EN COURS de discussion : il complète la même fiche (lot A2). `null` : ce serveur ne sait
 * pas encore le faire (404), l'écran le dit en une phrase et la discussion continue.
 */
export async function envoyerUnePiece(quantitatifId: string, fichier: File): Promise<QuantitatifDit | null> {
  const form = new FormData();
  form.append("file", fichier);
  try {
    return await api<QuantitatifDit>(chemin(quantitatifId, "pieces?ecran=1"), { method: "POST", body: form });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return null;
    throw e;
  }
}

/**
 * Le fil du serveur sans ce que l'écran montre déjà : un message que le fil de l'écran porte (même auteur, même texte) n'est
 * pas dit deux fois, et la question dont la réponse est déjà à l'écran non plus.
 */
export function avantLeFil(serveur: readonly MessageDuChantier[], ecran: readonly { de: "mobiiz" | "moi"; texte: string }[]): MessageDuChantier[] {
  const cle = (de: string, texte: string) => `${de === "artisan" || de === "moi" ? "moi" : "mobiiz"}|${texte.trim()}`;
  const vus = new Map<string, number>();
  for (const m of ecran) vus.set(cle(m.de, m.texte), (vus.get(cle(m.de, m.texte)) ?? 0) + 1);
  const garde: (MessageDuChantier | null)[] = serveur.map((m) => {
    const k = cle(m.de, m.texte);
    const n = vus.get(k) ?? 0;
    if (n === 0) return m;
    vus.set(k, n - 1);
    return null;
  });
  return garde.filter((m, i): m is MessageDuChantier => {
    if (!m) return false;
    // La question juste avant une réponse déjà à l'écran : l'écran la redit sous la réponse.
    const suivant = serveur[i + 1];
    return !(m.de === "mobiiz" && /\?\s*$/.test(m.texte) && suivant?.de === "artisan" && garde[i + 1] === null);
  });
}

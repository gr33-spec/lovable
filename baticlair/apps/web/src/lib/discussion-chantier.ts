"use client";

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

const chemin = (id: string, suite: string) => `/v1/quantitatifs/${encodeURIComponent(id)}/${suite}`;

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


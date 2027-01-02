"use client";

import { useCallback } from "react";
import { api, ApiError, messageErreur, newActionKey, type Takeoff } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

/**
 * GROUPÉ DEPUIS LA LISTE DU QUANTITATIF (test réel de Greg, 5 décembre 2026). Les lignes de la liste que le catalogue ACTIF
 * du département peut prendre (jamais une autre), lues une fois pour toute la fiche du chantier :
 *  - « Précise pour l'ajouter au groupé » n'apparaît que sur une ligne de ce catalogue qui attend sa référence ;
 *  - la carte « Ton chantier n'est pas pressé ? » (Greg, 7 décembre 2026) propose de grouper les lignes qui peuvent y partir ;
 *    la demande aux négoces part toujours, pour le reste (avant : une question au clic sur « Demander les prix »).
 */
export interface LigneDuGroupe {
  key: string;
  mention: string;
  opportunite?: "rejoindre" | "proposer" | "preciser" | "bientot" | null;
  produit?: { type: string; nom: string } | null;
  /** La ligne est déjà au groupé : la clôture de sa session (ISO), ou null. */
  auGroupe?: { cloture: string | null } | null;
}

export interface GroupeDeLaListe {
  lignes: LigneDuGroupe[];
  /** La prochaine clôture du groupé du département (ISO), ou null. */
  prochaine: string | null;
  /** Le département du chantier n'est pas encore ouvert : « Groupé bientôt dans le Finistère », et son code pour « Me prévenir ». */
  bientot?: { texte: string; departement: string } | null;
}

/** Lit les lignes de la liste que le groupé peut prendre, et la prochaine clôture du département. */
export async function lireGroupeDeLaListe(projectId: string, signal?: AbortSignal): Promise<GroupeDeLaListe | null> {
  const [l, a] = await Promise.all([
    api<{ lignes: LigneDuGroupe[]; bientotDans?: string; zone?: { code: string } | null }>(`/v1/ag/projects/${projectId}/lignes`, signal ? { signal } : {}).catch(() => null),
    api<{ sessions?: { prochaineCloture: string | null }[] }>("/v1/ag/achats", signal ? { signal } : {}).catch(() => null),
  ]);
  if (!l) return null;
  const prochaine = (a?.sessions ?? []).map((x) => x.prochaineCloture).filter((x): x is string => !!x).sort()[0] ?? null;
  return { lignes: l.lignes, prochaine, bientot: l.bientotDans && l.zone ? { texte: l.bientotDans, departement: l.zone.code } : null };
}

export function useGroupeDeLaListe(projectId: string, takeoff: Takeoff | null | undefined, /** Change après un toucher sur « Aussi en groupé » : la liste est relue. */ version = 0): GroupeDeLaListe | null {
  const { data } = useResource(
    useCallback(
      async (s: AbortSignal): Promise<GroupeDeLaListe | null> => (takeoff?.purchase.toBuy.length ? lireGroupeDeLaListe(projectId, s) : null),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` relance la lecture, sans entrer dans le calcul
      [projectId, takeoff, version],
    ),
  );
  return data ?? null;
}

/** Ce qu'il reste à confirmer avant d'ajouter : l'écran « Vérifie et valide » s'en charge (code de la première fois, entreprise, quantité inhabituelle, article à préciser). */
const RAISONS_A_VALIDER = new Set(["code_sms_requis", "verification_requise", "quantite_inhabituelle", "a_preciser", "lieu_requis"]);

/** L'écran « Vérifie et valide » d'un chantier, sur ces lignes, puis retour au chantier. */
export const lienValider = (projectId: string, cles: readonly string[]) => `/achats-groupes/quantitatif/${encodeURIComponent(projectId)}?cles=${encodeURIComponent(cles.join(","))}&puis=chantier`;

/**
 * « AUSSI EN GROUPÉ » (Greg, 27 décembre 2026) : UN toucher ajoute la ligne au groupé du département de son chantier, un
 * second la retire. Rend la phrase à dire (« Ajouté au groupé du 4 janvier. », « Retiré du groupé. »), ou `valider` quand
 * il reste quelque chose à confirmer (l'écran « Vérifie et valide » s'ouvre alors sur cette ligne), ou l'erreur.
 */
export async function basculerLigneGroupe(projectId: string, key: string, groupe: boolean): Promise<{ phrase: string } | { valider: true } | { erreur: string }> {
  try {
    const r = await api<{ phrase: string }>(`/v1/ag/projects/${encodeURIComponent(projectId)}/lignes/${encodeURIComponent(key)}/groupe`, { method: "PUT", body: { groupe, cleIdempotence: newActionKey() } });
    return { phrase: r.phrase };
  } catch (e) {
    if (e instanceof ApiError && e.reason && RAISONS_A_VALIDER.has(e.reason)) return { valider: true };
    return { erreur: messageErreur(e) };
  }
}

/** Les lignes qu'on propose d'ajouter au groupé : prêtes à rejoindre ou à proposer (envoyées aux négoces ou non). */
export function lignesAProposer(g: GroupeDeLaListe | null): LigneDuGroupe[] {
  return (g?.lignes ?? []).filter((l) => l.opportunite === "rejoindre" || l.opportunite === "proposer");
}

/**
 * Les lignes déjà au groupé, avec la clôture de leur session. RÈGLE CHANGÉE (Greg, 7 décembre 2026) : elles partent AUSSI
 * chez les négoces (avant : retirées de la demande, « une ligne, un seul circuit ») ; la ligne dit « Aussi dans le groupé du… ».
 */
export function lignesAuGroupe(g: GroupeDeLaListe | null): Map<string, string | null> {
  return new Map((g?.lignes ?? []).filter((l) => l.mention === "deja_groupe").map((l) => [l.key, l.auGroupe?.cloture ?? null]));
}

/**
 * Département pas encore ouvert au groupé (Greg, 26 décembre 2026) : les lignes que le groupé prendrait disent seulement
 * « Groupé bientôt dans ton département » (discret, rien à toucher) ; jamais « Dispo en groupé ».
 */
export function lignesBientot(g: GroupeDeLaListe | null): Set<string> {
  return new Set((g?.lignes ?? []).filter((l) => l.opportunite === "bientot").map((l) => l.key));
}

/** Les clés « à préciser » du catalogue actif : seules elles portent « Précise pour l'ajouter au groupé ». */
export function lignesAPreciserPourGroupe(g: GroupeDeLaListe | null): Set<string> {
  return new Set((g?.lignes ?? []).filter((l) => l.opportunite === "preciser").map((l) => l.key));
}

const NOMS: Record<string, string> = { ardoise: "tes ardoises", liteau: "tes liteaux", "contre-liteau": "tes contre-liteaux", volige: "ta volige" };

/** « Tes ardoises, tes liteaux et tes contre-liteaux » : un nom par produit, dans l'ordre de la liste ; pluriel ou non. */
export function nomsDesLignes(lignes: readonly LigneDuGroupe[]): { texte: string; pluriel: boolean } {
  const noms = [...new Set(lignes.map((l) => (l.produit ? (NOMS[l.produit.type] ?? `ton article « ${l.produit.nom} »`) : "tes articles")))];
  const texte = noms.length <= 1 ? (noms[0] ?? "tes articles") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;
  return { texte: texte.charAt(0).toUpperCase() + texte.slice(1), pluriel: noms.length > 1 || texte.startsWith("tes") };
}

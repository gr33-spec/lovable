"use client";

import { useCallback } from "react";
import { Users } from "lucide-react";
import { Button } from "@/components/ui";
import { api, type Takeoff } from "@/lib/api";
import { dateCourte } from "@/lib/ag-v1";
import { useResource } from "@/lib/use-resource";

/**
 * GROUPÉ DEPUIS LA LISTE DU QUANTITATIF (test réel de Greg, 5 décembre 2026). Les lignes de la liste que le catalogue ACTIF
 * du département peut prendre (jamais une autre), lues une fois pour toute la fiche du chantier :
 *  - « Précise pour l'ajouter au regroupement » n'apparaît que sur une ligne de ce catalogue qui attend sa référence ;
 *  - au clic sur « Demander les prix », Mobiiz propose d'abord d'envoyer au groupé les lignes qui peuvent y partir.
 */
export interface LigneDuGroupe {
  key: string;
  mention: string;
  confirmation?: string;
  opportunite?: "rejoindre" | "proposer" | "preciser" | null;
  produit?: { type: string; nom: string } | null;
}

export interface GroupeDeLaListe {
  lignes: LigneDuGroupe[];
  /** La prochaine clôture du groupé du département (ISO), ou null. */
  prochaine: string | null;
}

/** Lit les lignes de la liste que le groupé peut prendre, et la prochaine clôture du département. */
export async function lireGroupeDeLaListe(projectId: string, signal?: AbortSignal): Promise<GroupeDeLaListe | null> {
  const [l, a] = await Promise.all([
    api<{ lignes: LigneDuGroupe[] }>(`/v1/ag/projects/${projectId}/lignes`, signal ? { signal } : {}).catch(() => null),
    api<{ sessions?: { prochaineCloture: string | null }[] }>("/v1/ag/achats", signal ? { signal } : {}).catch(() => null),
  ]);
  if (!l) return null;
  const prochaine = (a?.sessions ?? []).map((x) => x.prochaineCloture).filter((x): x is string => !!x).sort()[0] ?? null;
  return { lignes: l.lignes, prochaine };
}

export function useGroupeDeLaListe(projectId: string, takeoff: Takeoff | null | undefined): GroupeDeLaListe | null {
  const { data } = useResource(
    useCallback(
      async (s: AbortSignal): Promise<GroupeDeLaListe | null> => (takeoff?.purchase.toBuy.length ? lireGroupeDeLaListe(projectId, s) : null),
      [projectId, takeoff],
    ),
  );
  return data ?? null;
}

/** Les lignes qu'on propose d'ajouter au groupé : prêtes à rejoindre ou à proposer, jamais déjà envoyées aux négoces. */
export function lignesAProposer(g: GroupeDeLaListe | null): LigneDuGroupe[] {
  return (g?.lignes ?? []).filter((l) => (l.opportunite === "rejoindre" || l.opportunite === "proposer") && !l.confirmation);
}

/** Les clés que le groupé tient déjà : elles ne partent pas chez les négoces. */
export function lignesAuGroupe(g: GroupeDeLaListe | null): Set<string> {
  return new Set((g?.lignes ?? []).filter((l) => l.mention === "deja_groupe").map((l) => l.key));
}

/** Les clés « à préciser » du catalogue actif : seules elles portent « Précise pour l'ajouter au regroupement ». */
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

export function PropositionGroupe({ lignes, prochaine, onOui, onNon, onFermer }: { lignes: readonly LigneDuGroupe[]; prochaine: string | null; onOui: () => void; onNon: () => void; onFermer: () => void }) {
  const { texte, pluriel } = nomsDesLignes(lignes);
  const phrase = `${texte} ${pluriel ? "peuvent" : "peut"} partir dans l'achat groupé${prochaine ? ` du ${dateCourte(prochaine)}` : ""}. ${pluriel ? "Tu les ajoutes ?" : "Tu l'ajoutes ?"}`;
  return (
    <div
      className="fixed top-0 left-0 z-[40] flex h-[100dvh] w-full items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Achat groupé" className="mx-3 mb-[max(12px,env(safe-area-inset-bottom))] flex w-full max-w-md flex-col gap-3 rounded-[28px] bg-surface p-5 text-ink shadow-float ring-1 ring-line">
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-accent text-black">
          <Users size={22} />
        </span>
        <p className="text-[18px] leading-snug font-extrabold">{phrase}</p>
        <p className="text-[14px] leading-snug text-muted">Le reste de ta liste part en demande de prix chez tes négoces.</p>
        <Button className="w-full" onClick={onOui}>
          {pluriel ? "Oui, les ajouter" : "Oui, l'ajouter"}
        </Button>
        <Button variant="secondary" className="w-full" onClick={onNon}>
          Non, tout demander à mes négoces
        </Button>
      </div>
    </div>
  );
}

/** Le retour de « Oui, les ajouter » : posé une fois le groupé confirmé, lu au retour sur le chantier (la demande du reste s'ouvre). */
export function cleEnvoiApresGroupe(projectId: string): string {
  return `mobiiz-envoi-apres-groupe:${projectId}`;
}

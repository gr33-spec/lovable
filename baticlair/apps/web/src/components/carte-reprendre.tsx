"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useCallback } from "react";
import { api, type Project, type ProjectPage } from "@/lib/api";
import { ilYA } from "@/lib/quand";
import { nomDuQuantitatif, titreCourt } from "@/lib/titres";
import { useResource } from "@/lib/use-resource";

/** Le dernier quantitatif en cours : rien n'est parti chez un négoce, pas terminé (la liste arrive la plus récente d'abord). */
export const dernierEnCours = (projets: readonly Project[]): Project | null =>
  projets.find((p) => p.status === "active" && !p.resume?.demande?.negoces) ?? null;

/** L'adresse qui rouvre directement la conversation (les questions, ou la discussion par-dessus la liste). */
export const lienReprendre = (id: string): string => `/chantiers/${id}?discussion=1`;

/**
 * « REPRENDRE » (Greg, 24 décembre 2026 : retrouver son quantitatif en 2 secondes) : en haut de Demandes et de l'accueil,
 * le quantitatif en cours le plus récent, « Reprendre : Réfection ardoise · il y a 10 min ». Un toucher rouvre sa
 * conversation là où l'artisan s'était arrêté (elle est gardée par le serveur). Rien en cours : pas de carte.
 */
export function CarteReprendre({ projet, info }: { projet: Project | null; /** « 3 questions restantes » (accueil). */ info?: string | null }) {
  if (!projet) return null;
  const nom = titreCourt(nomDuQuantitatif(projet), 48);
  const lignes = projet.resume?.lignes ?? 0;
  return (
    <Link
      href={lienReprendre(projet.id)}
      aria-label={`Reprendre : ${nom}`}
      className="pressable flex min-h-[76px] items-center gap-3 rounded-[20px] border-2 border-accent px-4 py-3 text-ink"
      style={{ background: "color-mix(in srgb, var(--color-accent) 12%, transparent)" }}
    >
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span className="text-[17px] leading-tight font-extrabold break-words">Reprendre : {nom}</span>
        <span className="text-[14px] leading-snug text-muted">
          {[ilYA(projet.lastActivityAt), info ?? (lignes > 0 ? `${lignes} ligne${lignes > 1 ? "s" : ""}` : null)].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent" aria-hidden="true">
        <ArrowRight size={20} />
      </span>
    </Link>
  );
}

/** La carte en haut de Demandes : elle lit elle-même le dernier quantitatif en cours. */
export function ReprendreEnTete() {
  const lire = useCallback((signal: AbortSignal) => api<ProjectPage>("/v1/projects?etape=a-preparer&limit=1&resume=1", { signal }), []);
  const { data } = useResource(lire);
  return <CarteReprendre projet={data?.items[0] ?? null} />;
}

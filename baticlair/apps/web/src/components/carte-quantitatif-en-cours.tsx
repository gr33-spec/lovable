"use client";

import { ArrowRight, ListChecks } from "lucide-react";
import Link from "next/link";
import type { Brouillon } from "@/lib/brouillon";

/** La clé du brouillon d'une discussion de questions (`QuestionsScreen`) : « quantitatif:<takeoffId> ». */
export const PREFIXE_QUANTITATIF_EN_COURS = "quantitatif:";

export interface DonneesQuantitatifEnCours {
  version: 1;
  /** Les questions qui restent (carte des habitudes comprise). */
  restantes: number;
}

const estEnCours = (b: Brouillon<unknown>) => b.type === "liste" && b.cle.startsWith(PREFIXE_QUANTITATIF_EN_COURS);

/** Les brouillons de quantitatif en cours, du plus récent au plus ancien. */
export function quantitatifsEnCours(brouillons: readonly Brouillon<unknown>[]): Brouillon<unknown>[] {
  return brouillons.filter(estEnCours).sort((a, b) => b.modifieLe.localeCompare(a.modifieLe));
}

/**
 * QUANTITATIF EN COURS SUR L'ACCUEIL (Greg, 6 décembre 2026 : un retour arrière par erreur, et il a dû chercher son
 * quantitatif). Juste sous « Nouveau quantitatif » : le plus récent en grand (« Quantitatif en cours · Chantier Paimpol
 * (22500) · 3 questions restantes », « Reprendre »), puis « + 2 autres en cours ». Un toucher rouvre la discussion
 * exactement où elle en était (le brouillon du serveur). Rien en cours : pas de carte.
 */
export function CarteQuantitatifEnCours({ brouillons, nomDuChantier }: { brouillons: readonly Brouillon<unknown>[]; nomDuChantier: (url: string) => string | null }) {
  const enCours = quantitatifsEnCours(brouillons);
  const premier = enCours[0];
  if (!premier) return null;
  const restantes = (premier.donnees as Partial<DonneesQuantitatifEnCours> | null)?.restantes ?? 0;
  const nom = nomDuChantier(premier.url);
  const details = [nom, restantes > 0 ? `${restantes} question${restantes > 1 ? "s" : ""} restante${restantes > 1 ? "s" : ""}` : "prêt à calculer"].filter(Boolean).join(" · ");
  const autres = enCours.length - 1;
  return (
    <section aria-label="Quantitatif en cours" className="flex flex-col gap-2">
      <Link href={premier.url} className="pressable flex min-h-[76px] items-center gap-3 rounded-2xl border-2 border-accent bg-surface px-4 py-3 shadow-card">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent" aria-hidden="true">
          <ListChecks size={22} />
        </span>
        <span className="flex min-w-0 grow flex-col">
          <span className="text-[16px] leading-tight font-extrabold text-ink">Quantitatif en cours</span>
          <span className="text-[14px] leading-snug text-muted">{details}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-3.5 py-2 text-[14px] font-extrabold text-on-accent">
          Reprendre
          <ArrowRight size={16} aria-hidden="true" />
        </span>
      </Link>
      {autres > 0 ? (
        <Link href="/demandes" className="pressable min-h-11 self-start px-1 py-2 text-[14px] font-semibold text-ink underline underline-offset-4">
          {`+ ${autres} autre${autres > 1 ? "s" : ""} en cours`}
        </Link>
      ) : null}
    </section>
  );
}

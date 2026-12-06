"use client";

import { Globe } from "lucide-react";
import Link from "next/link";
import { useCallback } from "react";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface EtatSite {
  etat: "rien" | "brouillon" | "publie";
  adresse: string | null;
}

/**
 * LA CARTE « MON SITE » DE L'ACCUEIL (Greg, 29 novembre 2026) : discrète, sous les trois zones, elle suit l'avancement.
 * Rien de commencé : « Fais ton site en 8 étapes » (le parcours guidé, Greg, 5 décembre 2026) ; un brouillon : « Ton site est presque prêt » ; en ligne : « Voir mon
 * site » et « Modifier ». Elle ne bloque jamais rien : si la publication est réservée au Pro, l'éditeur le dit au moment
 * de « Publier », pas ici. Sans réponse du serveur, elle ne s'affiche pas.
 */
export function CarteMonSite() {
  const { data } = useResource(useCallback((s: AbortSignal) => api<EtatSite>("/v1/ma-page/etat", { signal: s }), []));
  if (!data) return null;
  const titre = data.etat === "publie" ? "Ton site est en ligne" : data.etat === "brouillon" ? "Ton site est presque prêt" : "Fais ton site en 8 étapes";
  const phrase = data.etat === "publie" ? "Tes clients te trouvent et te demandent un devis." : data.etat === "brouillon" ? "Il te reste quelques réglages, puis « Publier »." : "Tes prestations, tes chantiers en photos, ton numéro : un vrai site pour ton entreprise.";
  const bouton = "pressable inline-flex min-h-12 items-center justify-center rounded-full px-4 text-[15px] font-extrabold";
  return (
    <section aria-labelledby="t-carte-mon-site" className="accueil-apparait flex items-start gap-3 rounded-[20px] bg-surface p-4 shadow-card">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/20" aria-hidden="true">
        <Globe size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id="t-carte-mon-site" className="text-[15px] font-extrabold">
            {titre}
          </h2>
          <p className="text-[15px] leading-snug text-muted">{phrase}</p>
        </div>
        {data.etat === "publie" && data.adresse ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href={`/e/${data.adresse}?depuis=mon-site`} className={`${bouton} bg-ink text-ground`}>
              Voir mon site
            </Link>
            <Link href="/mon-site" className="inline-flex min-h-12 items-center text-[15px] font-semibold underline underline-offset-4">
              Modifier
            </Link>
          </div>
        ) : (
          <Link href="/mon-site?guide=1" className={`${bouton} self-start bg-ink text-ground`}>
            {data.etat === "brouillon" ? "Continuer mon site" : "Faire mon site"}
          </Link>
        )}
      </div>
    </section>
  );
}

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect } from "react";
import { FormulaireAchatGroupe } from "@/components/achat-groupe";
import { BackButton, PageTitle, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import type { AchatOuvert } from "@/lib/achat-groupe";
import { useAgV1 } from "@/lib/ag-v1";
import { useResource } from "@/lib/use-resource";

/**
 * Ajouter sa liste à un achat groupé (Greg, 27 octobre 2026, 2e message) : les matériaux du catalogue et leurs quantités,
 * la commune, la date, ses négoces, l'engagement. « Ajouter ma liste » (une carte, une alerte) arrive ici avec l'achat.
 */
function Lancer() {
  const params = useSearchParams();
  const id = params.get("rejoindre");
  // Point 4 du 30 octobre : un produit d'un autre métier, mis de côté, se reprend dans l'achat groupé de ce métier.
  const famille = params.get("famille");
  // Depuis une alerte (notification, e-mail), seul l'identifiant vient : le titre se relit dans les achats du secteur.
  const sansTitre = !!id && !params.get("titre");
  const fetcher = useCallback((signal: AbortSignal) => (sansTitre ? api<{ achats: AchatOuvert[] }>("/v1/achats-groupes/pres-de-chez-moi", { signal }) : Promise.resolve(null)), [sansTitre]);
  const { data } = useResource(fetcher);
  const ouvert = data?.achats.find((a) => a.id === id);
  if (sansTitre && !data) return <Skeleton card="h-56" lines={2} label="Chargement de l'achat groupé…" />;
  const rejoindre = id && (ouvert || !sansTitre) ? { id, titre: ouvert?.titre ?? params.get("titre") ?? "" } : null;
  return (
    <>
      <BackButton fallback="/achats-groupes" compact />
      <PageTitle>{rejoindre ? "Ajouter mes quantités" : "Proposer un besoin groupé"}</PageTitle>
      <FormulaireAchatGroupe key={id ?? famille ?? "nouveau"} rejoindre={rejoindre} famille={rejoindre ? null : famille} />
    </>
  );
}

export default function LancerPage() {
  // Greg, 29 novembre 2026 : l'ancien « Proposer un besoin groupé » (date libre, négoces choisis) n'est plus accessible
  // quand le groupé par sessions est allumé, même par son adresse : il renvoie aux achats groupés.
  const { etat: sessions } = useAgV1();
  const router = useRouter();
  useEffect(() => {
    if (sessions) router.replace("/achats-groupes");
  }, [sessions, router]);
  if (sessions !== null) return <Skeleton card="h-56" lines={2} label="Chargement des achats groupés…" />;
  return (
    <Suspense>
      <Lancer />
    </Suspense>
  );
}

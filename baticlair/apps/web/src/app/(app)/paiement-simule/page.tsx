"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useAbonnement } from "@/components/abonnement";
import { Button, ButtonLink, Card, ErrorNotice, PageTitle } from "@/components/ui";
import { api, ApiError, type Formule, type Periodicite } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

/**
 * « PAIEMENT (SIMULATION) » (Greg, 24 octobre 2026) : en `PAIEMENT=simule`, à la place de Stripe Checkout. « Payer » et
 * « Échec du paiement » envoient les mêmes événements que Stripe (abonnement actif, ou paiement refusé et grâce).
 */
export default function PaiementSimulePage() {
  return (
    <Suspense>
      <Paiement />
    </Suspense>
  );
}

function Paiement() {
  const session = useSearchParams().get("session") ?? "";
  const router = useRouter();
  const { data } = useAbonnement();
  const chargerSession = useCallback((signal: AbortSignal) => api<{ formule: Formule; periodicite?: Periodicite; garantie?: string | null; retour?: "abonnement" | "mon-site" }>(`/v1/abonnement/simulation/${encodeURIComponent(session)}`, { signal }), [session]);
  const lecture = useResource(chargerSession);
  const choix = lecture.data;
  // Sans session, ou avec une session inconnue (lien recopié, page rouverte) : on le dit, au lieu de boutons grisés sans un mot.
  const introuvable = !session || !!lecture.error;
  const formule = choix?.formule;
  const offre = data?.offres.find((o) => o.formule === formule);
  const annuel = choix?.periodicite === "annuel" ? (offre?.annuel ?? null) : null;
  const [pending, setPending] = useState<"payer" | "echec" | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  // Les boutons attendent la session : sans elle, on ne saurait pas où revenir (« Mon site » ou l'abonnement).
  async function envoyer(issue: "payer" | "echec") {
    setPending(issue);
    setError(null);
    try {
      await api(`/v1/abonnement/simulation/${encodeURIComponent(session)}`, { method: "POST", body: { issue } });
      // Lancé depuis « Publier » de « Mon site » (Greg, 7 décembre 2026) : le retour y ramène, où le site se publie.
      router.replace(choix?.retour === "mon-site" ? `/mon-site?paiement=${issue === "payer" ? "ok" : "echec"}` : "/abonnement");
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setPending(null);
    }
  }
  if (introuvable) {
    return (
      <div className="flex flex-col gap-4">
        <PageTitle>Paiement (simulation)</PageTitle>
        <Card className="flex flex-col gap-4 p-5">
          <p className="text-[17px]">Cette page de paiement n&apos;est plus valable. Rien n&apos;a été payé : repars de « Mon abonnement ».</p>
          <ButtonLink href="/abonnement" className="self-start">
            Mon abonnement
          </ButtonLink>
        </Card>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="rounded-xl bg-danger px-4 py-3 text-[15px] font-bold text-white">
        Mode test : aucun paiement réel
      </p>
      <PageTitle>Paiement (simulation)</PageTitle>
      <Card className="flex flex-col gap-4 p-5">
        <p className="text-[17px]">
          {formule === "promax" ? "Abonnement Pro Max" : "Abonnement Pro"}
          {annuel ? " annuel" : ""} : <strong>{annuel ? annuel.prix : (offre?.prix ?? "\u00a0")}</strong>
          {annuel ? (annuel.ttc ? ` (${annuel.ttc} TTC)` : "") : offre?.ttc ? ` (${offre.ttc} TTC)` : ""}
          {formule ? (annuel ? ", payés en une fois pour douze mois." : ", sans engagement.") : ""}
        </p>
        {/* Offre de lancement (Greg, 28 novembre 2026) : la garantie se dit aussi au paiement. */}
        {choix?.garantie ? <p className="text-[16px] font-semibold">{choix.garantie}</p> : null}
        {error ? <ErrorNotice error={error} /> : null}
        <Button onClick={() => void envoyer("payer")} pending={pending === "payer"} disabled={!!pending || !choix} className="w-full">
          Payer
        </Button>
        <Button variant="secondary" onClick={() => void envoyer("echec")} pending={pending === "echec"} disabled={!!pending || !choix} className="w-full">
          Échec du paiement
        </Button>
      </Card>
    </div>
  );
}

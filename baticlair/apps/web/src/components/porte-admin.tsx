"use client";

import { useEffect, useState } from "react";
import { CodeAdmin } from "@/components/code-admin";
import { Card, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

/** LA PORTE DE L'ESPACE ADMIN : réservé à l'équipe Mobiiz, après la double authentification (code par e-mail). */
const asError = (e: unknown) =>
  e instanceof ApiError ? e : new ApiError("internal_error", 500);

export function PorteAdmin({ children }: { children: React.ReactNode }) {
  const [statut, setStatut] = useState<{
    admin: boolean;
    deuxFacteurs: boolean;
  } | null>(null);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  // Recette « public », 25 décembre 2026 : une panne proposait seulement sa phrase ; « Réessayer » redemande.
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    api<{ admin: boolean; deuxFacteurs: boolean }>(
      "/v1/admin/pilotage/statut",
      { signal: c.signal },
    ).then(
      (valeur) => {
        if (c.signal.aborted) return;
        setErreur(null);
        setStatut(valeur);
      },
      (e: unknown) => {
        if (!c.signal.aborted) setErreur(asError(e));
      },
    );
    return () => c.abort();
  }, [essai]);
  if (erreur) return <ErrorNotice error={erreur} onRetry={() => setEssai((n) => n + 1)} />;
  if (!statut) return <Spinner />;
  if (!statut.admin)
    return (
      <Card className="p-5 text-[16px]">
        Cette page est réservée à l&apos;équipe Mobiiz.
      </Card>
    );
  if (!statut.deuxFacteurs)
    return (
      <CodeAdmin
        quoi="l'espace admin"
        onOk={() => setStatut({ admin: true, deuxFacteurs: true })}
      />
    );
  return <>{children}</>;
}

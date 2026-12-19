"use client";

import { AccueilAchatsGroupesV1 } from "@/components/ag-v1-accueil";
import { Users } from "lucide-react";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import { useAgV1 } from "@/lib/ag-v1";

/**
 * L'ONGLET « ACHATS GROUPÉS » : le groupé par sessions (catalogue de l'admin, sessions par famille et par département).
 * Les anciens groupés (commande du mois, regroupement négocié par un humain, achat groupé libre d'octobre 2026) sont
 * supprimés depuis le 30 novembre 2026.
 */
export function PageAchatsGroupes() {
  const { etat, recharger } = useAgV1();
  if (etat === undefined) return <Skeleton card="h-56" lines={2} label="Chargement des achats groupés…" />;
  if (!etat)
    return (
      <EmptyState icon={<Users size={28} />} title="Les achats groupés ne répondent pas">
        <p className="text-[16px] text-muted">Réessaie dans un instant.</p>
        <Button onClick={recharger}>Réessayer</Button>
      </EmptyState>
    );
  return <AccueilAchatsGroupesV1 etat={etat} />;
}

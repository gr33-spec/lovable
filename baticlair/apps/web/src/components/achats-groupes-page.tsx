"use client";

import { AccueilAchatsGroupesV1 } from "@/components/ag-v1-accueil";
import { GroupeBientot } from "@/components/groupe-bientot";
import { GroupeNeRepondPas } from "@/components/groupe-ne-repond-pas";
import { Skeleton } from "@/components/ui";
import { useAgV1 } from "@/lib/ag-v1";

/**
 * L'ONGLET « ACHATS GROUPÉS » : le groupé par sessions (catalogue de l'admin, sessions par famille et par département).
 * Les anciens groupés (commande du mois, regroupement négocié par un humain, achat groupé libre d'octobre 2026) sont
 * supprimés depuis le 30 novembre 2026.
 */
export function PageAchatsGroupes() {
  const { etat, recharger, setEtat } = useAgV1();
  if (etat === undefined) return <Skeleton card="h-56" lines={2} label="Chargement des achats groupés…" />;
  if (!etat) return <GroupeNeRepondPas recharger={recharger} />;
  // Département pas encore ouvert (Greg, 26 décembre 2026) : « bientôt », rien qui laisse croire à un groupé actif.
  if (etat.ouverture?.departement && !etat.ouverture.ouvert) return <GroupeBientot ouverture={etat.ouverture} surChange={(o) => setEtat({ ...etat, ouverture: o })} />;
  return <AccueilAchatsGroupesV1 etat={etat} />;
}

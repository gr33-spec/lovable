"use client";

import { OngletGroupe } from "@/components/ag-groupe";
import { GroupeNeRepondPas } from "@/components/groupe-ne-repond-pas";
import { Skeleton } from "@/components/ui";
import { useAgV1 } from "@/lib/ag-v1";

/**
 * L'ONGLET « ACHATS GROUPÉS », VERSION FINALE (Greg, 27 décembre 2026) : une carte par groupé (« Groupé Côtes-d'Armor »),
 * « Ma part » et « Le groupe ». Un département pas encore ouvert se dit dans le même écran (« Groupé bientôt dans le
 * Morbihan », « Me prévenir à l'ouverture ») : un chantier dans un département ouvert y a quand même sa carte.
 */
export function PageAchatsGroupes() {
  const { etat, recharger } = useAgV1();
  if (etat === undefined) return <Skeleton card="h-56" lines={2} label="Chargement des achats groupés…" />;
  if (!etat) return <GroupeNeRepondPas recharger={recharger} />;
  return <OngletGroupe etat={etat} />;
}

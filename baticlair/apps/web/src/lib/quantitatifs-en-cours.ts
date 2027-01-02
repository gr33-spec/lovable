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

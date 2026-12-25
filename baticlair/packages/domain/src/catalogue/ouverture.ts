import { METIERS_CATALOGUE, type MetierCatalogue } from "./catalogue.js";

/**
 * L'OUVERTURE DES MÉTIERS (Greg, 15 novembre 2026, lot C : « au lancement public seuls Couverture et Peinture seront
 * utilisables ; tous les autres métiers restent visibles avec le badge "Bientôt" »). UNE liste canonique (les métiers du
 * catalogue) et UN réglage (Admin › Réglages, `METIERS_OUVERTS_DEPART` au départ) : ouvrir un métier ne demande aucune modification d'écran. Zinguerie et
 * Étanchéité restent des métiers à part, même « Bientôt ».
 */
export type MetiersOuverts = "tous" | readonly MetierCatalogue[];
/**
 * RÈGLE CHANGÉE (Greg, 8 décembre 2026 : « Couverture seule au lancement ; les autres restent dans le code, fermés, et
 * s'ouvrent depuis l'admin ») : avant, Couverture et Peinture. Admin › Réglages › Métiers ouverts (`ReglageMetiers`).
 */
/**
 * RÈGLE CHANGÉE (Greg, 9 décembre 2026 : « la zinguerie fait partie de la couverture, ouverte au lancement avec elle ;
 * l'étanchéité, jamais testée au banc, reste fermée ») : avant, la Couverture seule. La Zinguerie reste un métier à part
 * dans le catalogue et le routage des négoces, mais elle s'ouvre et se ferme AVEC la Couverture (`avecLaZinguerie`).
 */
export const METIERS_OUVERTS_AU_LANCEMENT: readonly MetierCatalogue[] = ["couverture", "zinguerie"];
/** Les métiers qui ne se ferment jamais : la couverture et sa zinguerie. */
export const METIERS_TOUJOURS_OUVERTS: readonly MetierCatalogue[] = ["couverture", "zinguerie"];
/** La zinguerie suit la couverture : une liste qui ouvre la couverture ouvre aussi la zinguerie. */
export function avecLaZinguerie(codes: readonly MetierCatalogue[]): MetierCatalogue[] {
  return codes.includes("couverture") && !codes.includes("zinguerie") ? [...codes, "zinguerie"] : [...codes];
}

/**
 * Le réglage de départ (`METIERS_OUVERTS_DEPART`), lu une fois : « tous », ou des codes de métier séparés par des virgules.
 * RÈGLE CHANGÉE (Greg, 25 décembre 2026) : avant, sans réglage, tout était ouvert hors production (et `METIERS_OUVERTS`
 * ouvrait tout sur le site de test) ; maintenant, PARTOUT, la Couverture et sa Zinguerie seules. L'ancien nom n'est plus lu.
 * Un code inconnu est ignoré ; un réglage qui n'ouvre rien retombe sur le lancement (jamais une application sans métier).
 */
export function lireMetiersOuverts(valeur: string | undefined | null): MetiersOuverts {
  const v = (valeur ?? "").trim().toLowerCase();
  if (!v) return METIERS_OUVERTS_AU_LANCEMENT;
  if (v === "tous") return "tous";
  const codes = v.split(",").map((x) => x.trim()).filter((x): x is MetierCatalogue => (METIERS_CATALOGUE as readonly string[]).includes(x));
  return codes.length ? avecLaZinguerie(codes) : METIERS_OUVERTS_AU_LANCEMENT;
}

export const metierOuvert = (m: string, ouverts: MetiersOuverts): boolean => ouverts === "tous" || (ouverts as readonly string[]).includes(m);

/**
 * Le métier du catalogue derrière un lot des achats groupés. Les lots « Isolation » et « Bois » s'affichent sous le nom
 * de leur métier (« Plâtrerie et isolation », « Charpente ») : pas de libellé vague, pas de doublon. « Divers » n'a pas
 * de métier : ouvert seulement quand tout l'est.
 */
export const METIER_DU_LOT_V1: Readonly<Record<string, MetierCatalogue | null>> = {
  couverture: "couverture",
  zinguerie: "zinguerie",
  isolation: "platrerie_isolation",
  bois: "charpente",
  electricite: "electricite",
  plomberie: "plomberie",
  maconnerie: "maconnerie",
  platrerie: "platrerie_isolation",
  menuiserie: "menuiserie",
  peinture: "peinture",
  divers: null,
};
export function lotOuvertV1(lot: string, ouverts: MetiersOuverts): boolean {
  const m = METIER_DU_LOT_V1[lot];
  return m ? metierOuvert(m, ouverts) : ouverts === "tous";
}

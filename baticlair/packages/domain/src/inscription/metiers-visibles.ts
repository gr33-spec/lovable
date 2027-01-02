import { TRADES } from "../trades/index.js";
import { METIERS_CATALOGUE, type MetierCatalogue } from "../catalogue/catalogue.js";
import { avecLaZinguerie, type MetiersOuverts } from "../catalogue/ouverture.js";

/**
 * LES MÉTIERS QU'UN COMPTE VOIT (Greg, 25 décembre 2026 : « au lancement, Mobiiz ne fait que la couverture. L'inscription
 * ne propose que les métiers ouverts, les autres apparaissent seulement pour les comptes de l'interrupteur »).
 * RÈGLE CHANGÉE : avant, tous les métiers se voyaient partout, avec « Bientôt ». UNE seule règle, lue par l'inscription, le
 * profil, le catalogue, le groupé et le quantitatif : la couverture ; plus les métiers ouverts dans l'admin ; plus ceux
 * annoncés dans le département ; tous, pour un compte de test des packs. Code pur.
 */

/** Le métier du catalogue qui ouvre un métier de l'inscription. Absent (bardage, cuisine…) : ouvert seulement avec « tous » ou une annonce. */
const OUVERT_PAR: Readonly<Record<string, MetierCatalogue>> = {
  roofing: "couverture",
  waterproofing: "etancheite",
  carpentry: "charpente",
  joinery: "menuiserie",
  interior_joinery: "menuiserie",
  masonry: "maconnerie",
  drywall: "platrerie_isolation",
  ceiling: "platrerie_isolation",
  painting: "peinture",
  tiling: "carrelage",
  plumbing: "plomberie",
  hvac: "chauffage",
  electrical: "electricite",
};

/** Les métiers de l'inscription (identifiants de `TRADES`) ouverts à ce compte. La couverture toujours. */
export function tradesVisibles(ouverts: MetiersOuverts, annonces: readonly string[] = []): string[] {
  const tous = TRADES.map((t) => t.id);
  if (ouverts === "tous") return tous;
  return tous.filter((id) => id === "roofing" || annonces.includes(id) || (OUVERT_PAR[id] !== undefined && ouverts.includes(OUVERT_PAR[id])));
}

/** Les métiers du catalogue ouverts à ce compte : ceux de l'admin, plus ceux des métiers annoncés dans son département. */
export function catalogueVisible(ouverts: MetiersOuverts, annonces: readonly string[] = []): MetiersOuverts {
  if (ouverts === "tous") return "tous";
  const codes = new Set<MetierCatalogue>(["couverture", ...ouverts, ...annonces.flatMap((t) => (OUVERT_PAR[t] ? [OUVERT_PAR[t]] : []))]);
  return avecLaZinguerie(METIERS_CATALOGUE.filter((m) => codes.has(m)));
}

/** Les métiers demandés qu'un compte n'a pas le droit d'ajouter : ni ouverts, ni déjà les siens (un ancien compte garde le sien). */
export const tradesRefuses = (demandes: readonly string[], visibles: readonly string[], dejaLesSiens: readonly string[] = []): string[] =>
  demandes.filter((t) => TRADES.some((x) => x.id === t) && !visibles.includes(t) && !dejaLesSiens.includes(t));

/** Le quantitatif (devis, photo, voix, calculs) est-il ouvert à cette entreprise ? Oui si l'un de ses métiers est ouvert ; oui aussi sans métier enregistré (comptes d'avant). */
export const quantitatifOuvertPour = (trades: readonly string[], visibles: readonly string[]): boolean => trades.length === 0 || trades.some((t) => visibles.includes(t));

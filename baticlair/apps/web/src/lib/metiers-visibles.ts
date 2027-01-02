import { specialiteDuMetier, SPECIALITES, type Specialite } from "../../../../packages/domain/src/groupe/specialites";
import { useSession } from "./session";

/**
 * CE QU'UN COMPTE VOIT DES AUTRES MÉTIERS (Greg, 25 décembre 2026) : le serveur le dit (`/v1/me`, `metiersOuverts`) ; sans
 * réponse, la couverture seule. RÈGLE CHANGÉE : avant, tous les métiers se voyaient partout.
 */
export const useMetiersOuverts = (): readonly string[] => useSession().me.metiersOuverts ?? ["roofing"];

/** Ce qu'un négoce de couverture vend : jamais caché. */
const DU_COUVREUR: readonly Specialite[] = ["generaliste", "couverture", "zinguerie", "etancheite", "bois", "autre"];

/** Les spécialités de négoce proposées : celles du couvreur, celles des métiers ouverts, et celles déjà cochées (jamais perdues). */
export const specialitesVisibles = (ouverts: readonly string[], cochees: readonly string[] = []): Specialite[] =>
  SPECIALITES.filter((s) => DU_COUVREUR.includes(s) || cochees.includes(s) || ouverts.some((m) => m !== "other" && specialiteDuMetier(m) === s));

/** Les familles de « Mes négoces » : mêmes règles, autres noms pour le second œuvre et les menuiseries. */
const SPECIALITE_DE_LA_FAMILLE: Readonly<Record<string, Specialite>> = {
  couverture: "couverture",
  zinguerie: "zinguerie",
  etancheite: "etancheite",
  charpente: "charpente",
  maconnerie: "maconnerie",
  electricite: "electricite",
  plomberie: "plomberie",
  second_oeuvre: "isolation_platrerie",
};
export function famillesVisibles<T extends { id: string }>(familles: readonly T[], ouverts: readonly string[], cochees: readonly string[] = []): T[] {
  const vues = specialitesVisibles(ouverts);
  const aussi: Readonly<Record<string, string>> = { amenagement_exterieur: "earthworks", menuiseries_fermetures: "joinery", serrurerie_metallerie: "metalwork" };
  return familles.filter((f) => cochees.includes(f.id) || (aussi[f.id] ? ouverts.includes(aussi[f.id]!) : vues.includes(SPECIALITE_DE_LA_FAMILLE[f.id]!)));
}

/** Les lots d'une ligne du groupé (« Lot : … ») : couverture, zinguerie, bois (volige, liteaux), divers, ceux des métiers ouverts, et le lot actuel. */
const METIER_DU_LOT: Readonly<Record<string, string>> = { isolation: "drywall", platrerie: "drywall", electricite: "electrical", plomberie: "plumbing", maconnerie: "masonry", menuiserie: "joinery", peinture: "painting" };
export const lotsVisibles = <T extends { id: string }>(lots: readonly T[], ouverts: readonly string[], actuel: string): T[] => lots.filter((l) => l.id === actuel || !METIER_DU_LOT[l.id] || ouverts.includes(METIER_DU_LOT[l.id]!));

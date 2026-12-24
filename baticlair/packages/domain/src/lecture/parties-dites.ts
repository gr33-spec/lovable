import type { PartieDite } from "../fiche-chantier/parties.js";
import { lesPansDits } from "./toit-dit.js";

/**
 * LES PARTIES D'UN OUVRAGE DITES DANS UNE PHRASE (Greg, 24 décembre 2026 : « deux pans de 10 par 6 », « un pan de 8 par 5 et un
 * de 10 par 5 », « pan nord 10 m de long, rampant 6 »). Chaque métier a SON lecteur, avec ses mots (les pans du couvreur :
 * `lesPansDits`, `toit-dit.ts`) ; il rend les parties dites et le texte remis dans la forme que la dictée range déjà. Un
 * métier sans lecteur : le texte ne change pas, aucune partie.
 */
export type LecteurDeParties = (texte: string) => { texte: string; parties: PartieDite[] };

/** Un métier = une entrée ; ajouter un métier n'ajoute aucun code commun. */
const LECTEURS: Readonly<Record<string, LecteurDeParties>> = { roofing: lesPansDits };

export function lireLesParties(metier: string, texte: string): { texte: string; parties: PartieDite[] } {
  return LECTEURS[metier]?.(texte) ?? { texte, parties: [] };
}

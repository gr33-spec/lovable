import type { PartieDite } from "../fiche-chantier/parties.js";
import { BORDS_DU_TOIT, lesBordsQuiSuivent, lesPansDits } from "./toit-dit.js";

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

/**
 * CE QUI SUIT LES PARTIES (Greg, 24 décembre 2026) : les mesures d'autres éléments que le métier a tirées des parties à la
 * dictée (pour le couvreur : faîtage, rives et gouttière tirés des pans) et qui se recalculent quand une partie est corrigée.
 */
type Suite = (donnees: Readonly<Record<string, unknown>>, parties: readonly { longueur: string | null; largeur: string | null }[]) => { element: string; quantite: string }[];
const SUITES: Readonly<Record<string, Suite>> = { roofing: (donnees, parties) => lesBordsQuiSuivent(donnees[BORDS_DU_TOIT], parties) };

export function ceQuiSuitLesParties(metier: string, donnees: Readonly<Record<string, unknown>>, parties: readonly { longueur: string | null; largeur: string | null }[]): { element: string; quantite: string }[] {
  return SUITES[metier]?.(donnees, parties) ?? [];
}

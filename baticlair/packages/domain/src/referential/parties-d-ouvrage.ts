import { ROOFING_PARTIES } from "./data/roofing-pans.js";

/**
 * LES PARTIES D'UN OUVRAGE, PAR MÉTIER (Greg, 24 décembre 2026 : la fiche tient « pans (longueur, rampant, surface) », et
 * « le pan nord fait 8 m, pas 10 » change la liste). Un ouvrage mesuré en m² peut être dit partie par partie (les pans d'un
 * toit, les murs d'une pièce…) : chaque partie a un nom, une longueur, une largeur, une surface. Ce qu'est une partie, ses
 * mots et les données du moteur qu'elle renseigne sont une DONNÉE du métier (`data/<métier>-…`), jamais du code commun ; un
 * métier sans déclaration n'a pas de parties, et rien ne change pour lui.
 */
export interface PartiesDeMetier {
  /** Le mot du métier, au singulier et au pluriel (« pan », « pans »). */
  mot: string;
  pluriel: string;
  /** Le nom de chaque dimension pour l'artisan (la largeur d'un pan est son « Rampant »). */
  libelles: { longueur: string; largeur: string; surface: string };
  /** Les mots qui nomment une dimension dans une clé dite par l'IA (« rampant » = la largeur). */
  synonymes?: Partial<Record<"longueur" | "largeur" | "surface" | "nom", readonly string[]>>;
  /** La donnée du moteur qui reçoit le nombre de parties (bornée à ses choix), et la clé qui garde le nombre tel que dit. */
  donneeDuNombre?: string;
  nombreDit?: string;
  /** La donnée du moteur qui reçoit la largeur, quand toutes les parties ont la même. */
  donneeDeLaLargeur?: string;
  /** Les sections d'ouvrage dont la mesure est la somme des parties. */
  sections: readonly ("principal" | "singulier" | "evacuation")[];
}

/** Un métier = une entrée ; ajouter un métier n'ajoute aucun code. */
const PARTIES: Readonly<Record<string, PartiesDeMetier>> = { roofing: ROOFING_PARTIES };

export function partiesDuMetier(metier: string): PartiesDeMetier | null {
  return PARTIES[metier] ?? null;
}

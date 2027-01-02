import type { PartiesDeMetier } from "../parties-d-ouvrage.js";

/**
 * LES PANS DU TOIT (Greg, 24 décembre 2026 : « pans (longueur, rampant, surface) » ; cas A03 à la vraie IA : après un toit à
 * deux pans, « le pan nord fait 8 m, pas 10 » ne changeait rien, 4 337 ardoises au lieu de 3 903). Données du métier
 * seulement : les mots, les noms des champs et les données du moteur que les pans renseignent (`nb_pans`,
 * `longueur_rampant`, identifiants de `roofing.ts`). Aucune règle de calcul, aucun chiffre.
 */
export const ROOFING_PARTIES: PartiesDeMetier = {
  mot: "pan",
  pluriel: "pans",
  libelles: { longueur: "Longueur", largeur: "Rampant", surface: "Surface" },
  synonymes: { largeur: ["rampant", "rampants", "longueur_rampant"], longueur: ["long", "egout", "longueur_egout"] },
  donneeDuNombre: "nb_pans",
  nombreDit: "toit:pans",
  donneeDeLaLargeur: "longueur_rampant",
  sections: ["principal"],
};

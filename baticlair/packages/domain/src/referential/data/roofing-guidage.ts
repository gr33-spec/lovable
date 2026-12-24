import type { GuidageDeMetier } from "../guidage.js";

/**
 * LE GUIDAGE DU COUVREUR (passe du 24 décembre 2026, L04 : « je dois refaire un toit » recevait « « Toit » : c'est quoi ? »
 * avec « Garder tel quel / Retirer »). Un ouvrage dit sans sa matière a SA question, avec les mots du comptoir ; la réponse
 * remplace les mots vagues par l'ouvrage choisi, puis le moteur pose ses questions (surface, format…), une à la fois.
 * Données du métier seulement : aucun calcul, aucun article, aucune quantité.
 */
export const ROOFING_GUIDAGE: GuidageDeMetier = {
  ouvragesVagues: [
    {
      mots: ["toit", "toiture", "couverture"],
      autour: ["refaire", "refais", "refait", "refection", "renovation", "renover", "neuf", "neuve", "complet", "complete", "entier", "entiere", "maison", "pavillon", "garage", "faire", "dois", "veux", "faut", "ai", "mon", "une", "pour"],
      question: "Ton toit, tu le refais en quoi ?",
      choix: [
        { label: "Ardoise", valeur: "Couverture ardoise" },
        { label: "Tuile", valeur: "Couverture tuile" },
        { label: "Zinc", valeur: "Couverture zinc" },
        { label: "Bac acier", valeur: "Couverture bac acier" },
      ],
    },
  ],
};

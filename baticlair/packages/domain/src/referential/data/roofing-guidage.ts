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
  // Greg, 24 décembre 2026 : l'artisan guidé qui n'a jamais parlé de zinguerie reçoit UNE fois, à la fin, la question des
  // gouttières. « Rien à prévoir » n'ajoute rien ; « Zinc » ou « PVC » valent une gouttière et des descentes dites, dont le
  // moteur demande ensuite ce qui lui manque (modèle, développé, nombre et hauteur des descentes).
  questionsDeFin: [
    {
      cle: "gouttieres et descentes",
      question: "Les gouttières et descentes : zinc, PVC, ou rien à prévoir ?",
      dejaDit: ["goutt", "descente", "cheneau", "zinguerie", "dalle", "eaux pluviales"],
      choix: [
        { label: "Zinc", valeur: "zinc", lignes: [{ designation: "Gouttière zinc", unite: "ml" }, { designation: "Descentes zinc", unite: "u" }] },
        { label: "PVC", valeur: "pvc", lignes: [{ designation: "Gouttière PVC", unite: "ml" }, { designation: "Descentes PVC", unite: "u" }] },
        { label: "Rien à prévoir", valeur: "rien" },
      ],
    },
  ],
};

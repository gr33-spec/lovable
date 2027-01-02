/**
 * LA LISTE FICTIVE DE LA PAGE PUBLIQUE : la démo guidée et la landing lisent les mêmes articles et les mêmes chiffres
 * (Greg, 22 octobre : « rends les chiffres cohérents d'une image à l'autre »). Les captures de l'app servies par la landing
 * (`public/landing/capture-*.jpg`) montrent cette même liste.
 */
const LISTE_COUVERTURE = [
  { designation: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "2 760 pièces" },
  { designation: "Crochet inox ardoise 100 mm", quantite: "3 paquets" },
  { designation: "Liteau sapin traité 27×38", quantite: "480 m" },
  { designation: "Écran sous-toiture HPV 1,5×50 m", quantite: "4 rouleaux" },
  { designation: "Faîtage zinc naturel 0,65 mm dév. 33", quantite: "6 longueurs de 2 m" },
] as const;

/** Le faux devis d'ardoise et ce que BatiClair en sort. Tous les chiffres sont inventés. */
export const EXEMPLE = {
  liste: LISTE_COUVERTURE,
  /**
   * La démo ne montre que la couverture (Greg, 25 décembre 2026 ; RÈGLE CHANGÉE : avant, trois listes, avec la plomberie et
   * le placo, qui ne sont pas ouverts).
   */
  photo: "Ploubazlanec (22) · Couverture ardoise 32×22, 118 m²",
  /** Recentrage (Greg, 25 octobre 2026) : la demande perso de la démo, trois négoces fictifs comparés livraison comprise. */
  comparaison: [
    { negoce: "Négoce Exemple A", livre: "3 412 € HT livré", detail: "Toutes les lignes · livraison 45 € · 3 jours", meilleur: true },
    { negoce: "Négoce Exemple B", livre: "3 520 € HT livré", detail: "Toutes les lignes · franco · 5 jours", meilleur: false },
    { negoce: "Négoce Exemple C", livre: "3 290 € HT livré", detail: "Il manque le faîtage zinc · 2 jours", meilleur: false },
  ],
} as const;

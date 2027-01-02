import type { PlanDeFiche } from "../rubriques-de-fiche.js";

/**
 * LA FICHE CHANTIER DU COUVREUR, RUBRIQUE PAR RUBRIQUE (Greg, 24 décembre 2026) : pans, matériau, rives, faîtage, noues,
 * arêtiers, zinguerie, accessoires. Seulement un RANGEMENT de ce que la fiche contient déjà (éléments dits ou lus, données du
 * moteur) : aucune règle, aucun chiffre, rien d'inventé. Les identifiants sont ceux de `roofing.ts`.
 */
export const ROOFING_RUBRIQUES: PlanDeFiche = {
  rubriques: [
    { cle: "chantier", titre: "Chantier", commune: true, donnees: ["zone", "situation", "zone_vent"] },
    // Les pans : leur nombre, le rampant, la surface (la mesure de la couverture).
    { cle: "toit", titre: "Toit", mesures: { sections: ["principal"] }, donnees: ["nb_pans", "longueur_rampant", "surface_au_sol", "longueur_toit"] },
    // Chaque pan dit avec ses dimensions (Greg, 24 décembre 2026) : nom, longueur, rampant, surface ; un groupe de champs par pan.
    { cle: "pans", titre: "Pans", parties: true },
    // Le matériau : son type et son format (les mots de la couverture), puis ses données (qualité, crochets, pureau…).
    { cle: "materiau", titre: "Matériau", mots: { sections: ["principal"] }, libelleDesMots: "Matériau et format" },
    { cle: "rives", titre: "Rives", elements: { mots: ["rive"] }, donnees: ["longueur_rives", "nb_rives_jd", "nb_rives_tasseau", "longueur_rive_bac"] },
    { cle: "faitage", titre: "Faîtage", elements: { mots: ["faitage", "faitiere"], ouvrages: ["faitage", "faitage-zinc"] }, donnees: ["longueur_faitage", "longueur_faitiere", "faitage_sur_fc", "faitiere_fc"] },
    { cle: "noues", titre: "Noues", elements: { mots: ["noue"], ouvrages: ["noue"] }, donnees: ["longueur_noue", "developpe_noue"] },
    { cle: "aretiers", titre: "Arêtiers", elements: { mots: ["aretier"], ouvrages: ["aretier"] }, donnees: ["longueur_aretier", "nb_aretiers", "aretier_matiere", "aretier_ferme", "biaises_aretier", "developpe_aretier"] },
    // La zinguerie : gouttières, descentes, chéneaux, et les pièces de zinc, de plomb ou de cuivre.
    { cle: "zinguerie", titre: "Zinguerie", elements: { sections: ["evacuation"], ouvrages: ["bandes-zinc", "bande-porte-solin", "bandes-plomb", "bandes-cuivre", "abergement-cheminee"] }, donnees: ["longueur_gouttiere", "nb_descentes", "hauteur_descente"] },
    { cle: "accessoires", titre: "Accessoires", reste: true },
  ],
  // Notées par le code d'après une autre donnée (les pans, la géométrie du toit) : jamais un champ.
  cachees: ["monopente", "pans_du_toit", "gouttiere_du_toit", "faitage_du_toit", "premier_cote_gouttiere"],
  // Mobiiz ne vérifie pas l'exposition (Greg, 13 décembre 2026) : montrées seulement quand l'artisan les dit.
  jamaisParDefaut: ["zone", "zone_vent", "situation", "entraxe_supports"],
  // « Quatre pans » : le nombre dit, gardé à part (`PANS_DITS_KEY`).
  dites: { nb_pans: "toit:pans" },
};

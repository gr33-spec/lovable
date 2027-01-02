-- Groupé : plus aucun conditionnement écrit par Mobiiz (Greg, 30 novembre 2026, « Combien de palettes de 480 pièces ? »).
-- Les besoins déjà saisis en conditionnement (palettes, bottes, longueurs, couronnes, pots) repassent dans l'unité de base
-- du produit : la quantité de référence (déjà en pièces, m, m², L) devient la quantité saisie. Rien n'est supprimé ; les
-- colonnes restent (sans usage) ; c'est le négoce qui donne son conditionnement dans son offre.
UPDATE "besoin_groupe_v1" AS b
SET "quantite_saisie" = b."quantite",
    "unite_saisie" = CASE a."type"
      WHEN 'ardoise' THEN 'piece'
      WHEN 'tuile' THEN 'piece'
      WHEN 'ardoise-fibres-ciment' THEN 'piece'
      WHEN 'gouttiere' THEN 'm'
      WHEN 'liteau' THEN 'm'
      WHEN 'contre-liteau' THEN 'm'
      WHEN 'cable-r2v' THEN 'm'
      WHEN 'volige' THEN 'm2'
      WHEN 'peinture-murs' THEN 'l'
      WHEN 'peinture-facade' THEN 'l'
      ELSE b."unite_saisie" END,
    "par_unite" = NULL,
    "conversion_confirmee_le" = NULL
FROM "achat_groupe_v1" AS a
WHERE b."achat_id" = a."id" AND b."par_unite" IS NOT NULL;

UPDATE "achat_groupe_v1"
SET "conditionnement_unite" = NULL, "conditionnement_par_unite" = NULL
WHERE "conditionnement_unite" IS NOT NULL;

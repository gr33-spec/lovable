-- CATALOGUE DE LANCEMENT DU GROUPÉ (Greg, 29 novembre 2026) : au lancement, SEULEMENT, pour les Côtes-d'Armor, l'ardoise
-- (les deux références les plus fréquentes : 32 × 22 et 30 × 20, Espagne 1er choix) et la volige la plus utilisée
-- (18 × 200). Les sept autres références du catalogue de départ sont MISES DE CÔTÉ (inactives), jamais effacées : elles se
-- rallument dans l'admin. Les familles restent EN PAUSE : Greg les active lui-même.
-- Ne touche qu'aux familles encore en pause (une famille déjà activée par l'admin n'est pas modifiée).
-- Retour arrière : UPDATE "ag_reference" SET "actif" = true WHERE … (les mêmes références).
UPDATE "ag_reference" r
SET "actif" = false, "updated_at" = CURRENT_TIMESTAMP
FROM "ag_famille" f
WHERE r."famille_id" = f."id"
  AND f."metier" = 'roofing'
  AND f."nom" IN ('Ardoise', 'Bois de couverture')
  AND f."actif" = false
  AND NOT (
    (r."type" = 'ardoise' AND r."attributs" = '{"format":"32x22","origine":"espagne","qualite":"1"}'::jsonb)
    OR (r."type" = 'ardoise' AND r."attributs" = '{"format":"30x20","origine":"espagne","qualite":"1"}'::jsonb)
    OR (r."type" = 'volige' AND r."attributs" = '{"format":"18x200"}'::jsonb)
  );

-- Les trois références gardées viennent en tête de leur famille.
UPDATE "ag_reference" r
SET "ordre" = CASE r."attributs"->>'format' WHEN '32x22' THEN 1 WHEN '30x20' THEN 2 ELSE 1 END, "updated_at" = CURRENT_TIMESTAMP
FROM "ag_famille" f
WHERE r."famille_id" = f."id"
  AND f."metier" = 'roofing'
  AND f."actif" = false
  AND r."actif" = true
  AND r."type" IN ('ardoise', 'volige');

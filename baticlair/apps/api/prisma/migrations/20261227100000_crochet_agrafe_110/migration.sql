-- Additive (Greg, 27 décembre 2026) : le crochet à agrafe de 110 mm, celui que Mobiiz propose en zone 3 exposée, manquait au
-- catalogue. Un seul article ajouté, à côté du 100 mm ; rien n'est modifié ni supprimé, rejouable sans doublon.
INSERT INTO "catalogue_article" ("cle", "metier", "famille", "produit", "variante", "designation", "unite", "synonymes", "ordre", "updated_at")
SELECT 'couverture/fixations/crochet-d-ardoise-inox/a-agrafe-110-mm', "metier", "famille", "produit", 'à agrafe 110 mm', 'Crochet d''ardoise inox à agrafe 110 mm', "unite", "synonymes", "ordre", now()
FROM "catalogue_article"
WHERE "cle" = 'couverture/fixations/crochet-d-ardoise-inox/a-agrafe-100-mm'
ON CONFLICT ("cle") DO NOTHING;

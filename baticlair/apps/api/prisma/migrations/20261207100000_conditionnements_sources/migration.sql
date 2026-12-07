-- Conditionnements du catalogue (Greg, 7 décembre 2026) : seulement ce qui a une source sûre.
-- Crochet de tuile : boîte de 400. Pointe annelée pour cloueur : au kilo. Sans source sûre : l'unité de base (pièces,
-- mètres) et le négoce donne son conditionnement. Une ligne n'est changée que si elle porte encore l'ancienne unité
-- (une unité réglée par l'admin ne bouge pas). Aucune ligne supprimée ; retour en arrière : la même requête à l'envers.
UPDATE "catalogue_article" SET "unite" = 'pièces'
WHERE "unite" = 'boîtes de 1000' AND "produit" IN ('Crochet d''ardoise inox', 'Crochet d''ardoise inox teinté noir');
UPDATE "catalogue_article" SET "unite" = 'boîtes de 400' WHERE "unite" = 'boîtes de 250' AND "produit" = 'Crochet de tuile';
UPDATE "catalogue_article" SET "unite" = 'pièces'
WHERE ("unite" = 'boîtes de 100' AND "produit" IN ('Pointe à tête plastique pour plaque bitumée', 'Patte à tasseau', 'Vis charpente tête fraisée'))
   OR ("unite" = 'boîtes de 500' AND "produit" = 'Crochet d''ardoise galvanisé')
   OR ("unite" = 'boîtes de 25' AND "produit" IN ('Boulon tête hexagonale galvanisé', 'Boîte d''encastrement'))
   OR ("unite" = 'boîtes de 50' AND "produit" IN ('Tire-fond', 'Collier simple'))
   OR ("unite" = 'boîtes de 200' AND "produit" = 'Vis bois agglo');
UPDATE "catalogue_article" SET "unite" = 'kg' WHERE "unite" = 'boîtes de 2000' AND "produit" = 'Pointe annelée pour cloueur';
UPDATE "catalogue_article" SET "unite" = 'm' WHERE "unite" = 'longueurs de 2,50 m' AND "produit" = 'Profilé de finition';
UPDATE "catalogue_article" SET "unite" = 'm'
WHERE "unite" = 'couronnes de 100 m' AND "produit" IN ('Câble R2V', 'Fil H07V-U', 'Câble RJ45 catégorie 6', 'Gaine ICTA préfilée', 'Gaine ICTA');

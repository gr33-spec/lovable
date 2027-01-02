-- La passe « sites artisans 2026 » (Greg, 24 décembre 2026) : le design d'un site est un choix à part du modèle.
-- Nul : le design d'origine. Tous les sites déjà créés restent à nul : aucun ne change d'aspect sans l'accord de
-- l'artisan. Les nouvelles pages naissent en « 2026 » (posé par le code à la création). Migration additive.
ALTER TABLE "page_entreprise" ADD COLUMN "design" TEXT;

-- Retour arrière : ALTER TABLE "page_entreprise" DROP COLUMN "design";

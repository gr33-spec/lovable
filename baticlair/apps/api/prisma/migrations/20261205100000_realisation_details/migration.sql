-- Les détails d'un chantier du site d'artisan (Greg, 5 décembre 2026) : commune, année, type de travaux, court descriptif.
-- Additive et réversible : quatre colonnes facultatives, aucun chantier existant touché.
ALTER TABLE "realisation_page" ADD COLUMN "commune" TEXT;
ALTER TABLE "realisation_page" ADD COLUMN "annee" INTEGER;
ALTER TABLE "realisation_page" ADD COLUMN "type_travaux" TEXT;
ALTER TABLE "realisation_page" ADD COLUMN "descriptif" TEXT;

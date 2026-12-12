-- Mon site (Greg, 7 décembre 2026) : la publication qui suit le paiement, et la zone en choix simples. Additif seulement :
-- l'ancienne colonne « zone » (texte libre) est gardée telle quelle.
-- Retour arrière : ALTER TABLE "page_entreprise" DROP COLUMN "publier_apres_paiement", DROP COLUMN "zone_mode", DROP COLUMN "zone_ville", DROP COLUMN "zone_code_postal", DROP COLUMN "zone_rayon_km", DROP COLUMN "zone_departements";
ALTER TABLE "page_entreprise" ADD COLUMN "publier_apres_paiement" TIMESTAMPTZ(3);
ALTER TABLE "page_entreprise" ADD COLUMN "zone_mode" TEXT;
ALTER TABLE "page_entreprise" ADD COLUMN "zone_ville" TEXT;
ALTER TABLE "page_entreprise" ADD COLUMN "zone_code_postal" TEXT;
ALTER TABLE "page_entreprise" ADD COLUMN "zone_rayon_km" INTEGER;
ALTER TABLE "page_entreprise" ADD COLUMN "zone_departements" TEXT[] DEFAULT ARRAY[]::TEXT[];

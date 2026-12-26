-- L'e-mail au négoce réécrit par l'artisan dans l'aperçu, pour ce chantier (Greg, 24 décembre 2026). Additif.
-- Retour arrière : ALTER TABLE "project" DROP COLUMN "mail_negoce";
ALTER TABLE "project" ADD COLUMN "mail_negoce" TEXT;

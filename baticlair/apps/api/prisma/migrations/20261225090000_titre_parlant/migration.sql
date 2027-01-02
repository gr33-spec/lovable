-- Le titre parlant d'un quantitatif, fait par le code (« Réfection ardoise 32×22 · 2 pans », Greg, 24 décembre 2026).
-- Nul : pas encore calculé ; vide : l'artisan a choisi son nom, on n'y touche plus. Additif.
-- Retour arrière : ALTER TABLE "project" DROP COLUMN "titre_auto";
ALTER TABLE "project" ADD COLUMN "titre_auto" TEXT;

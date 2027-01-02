-- L'AVANT / APRÈS DES RÉALISATIONS (Greg, 10 décembre 2026). Migration additive : l'interrupteur du chantier (éteint par
-- défaut : le chantier reste une galerie) et le cadrage au doigt d'une photo (point central en %, zoom). Les photos
-- « avant » et « après » sont des photos du chantier, rôles `avant` et `apres` (colonne texte existante).
ALTER TABLE "realisation_page" ADD COLUMN "avant_apres" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "photo_page" ADD COLUMN "cadrage" JSONB;

-- Retour arrière :
-- ALTER TABLE "photo_page" DROP COLUMN "cadrage";
-- ALTER TABLE "realisation_page" DROP COLUMN "avant_apres";

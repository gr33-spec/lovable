-- RÉSEAUX SOCIAUX DU SITE (Greg, 11 décembre 2026) : Facebook, Instagram, TikTok, LinkedIn, YouTube, chacun un lien
-- propre ou rien. Une colonne de plus, vide par défaut ; rien n'est modifié ni effacé.
-- Retour arrière : ALTER TABLE "page_entreprise" DROP COLUMN "reseaux";
ALTER TABLE "page_entreprise" ADD COLUMN "reseaux" JSONB;

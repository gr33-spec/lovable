-- Recette « négoce » du 25 décembre 2026. Additive, rien n'est supprimé ni réécrit.
-- 1) Le lien du premier e-mail ne meurt plus : les empreintes des anciens liens restent valables (jamais un jeton en clair).
ALTER TABLE "price_request_recipient" ADD COLUMN "anciens_jetons_hash" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "price_request_recipient_anciens_jetons_hash_idx" ON "price_request_recipient" USING GIN ("anciens_jetons_hash");
-- 2) Le verrou anti double clic du dépôt ne retient que le même fichier (son empreinte SHA-256).
ALTER TABLE "price_request_recipient" ADD COLUMN "devis_empreinte" TEXT;
-- 3) Le devis PDF d'une offre groupée part en morceaux de 3 Mo (Vercel refuse toute requête de plus de 4,5 Mo).
CREATE TABLE "ag_offre_morceau" (
  "id" UUID NOT NULL,
  "consultation_id" UUID NOT NULL,
  "envoi" TEXT NOT NULL,
  "rang" INTEGER NOT NULL,
  "contenu" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ag_offre_morceau_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ag_offre_morceau_consultation_id_envoi_rang_key" ON "ag_offre_morceau"("consultation_id", "envoi", "rang");
CREATE INDEX "ag_offre_morceau_created_at_idx" ON "ag_offre_morceau"("created_at");
ALTER TABLE "ag_offre_morceau" ADD CONSTRAINT "ag_offre_morceau_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "ag_consultation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

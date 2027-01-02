-- Greg, 12 décembre 2026 : un devis de plus de 3 Mo part en morceaux (Vercel refuse toute requête de plus de 4,5 Mo).
-- Additive : les morceaux sont recollés puis effacés au dépôt ; ceux d'un envoi abandonné sont effacés après 24 heures.
CREATE TABLE "depot_devis_morceau" (
  "id" UUID NOT NULL,
  "recipient_id" UUID NOT NULL,
  "envoi" TEXT NOT NULL,
  "rang" INTEGER NOT NULL,
  "contenu" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "depot_devis_morceau_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "depot_devis_morceau_recipient_id_envoi_rang_key" ON "depot_devis_morceau"("recipient_id", "envoi", "rang");
CREATE INDEX "depot_devis_morceau_created_at_idx" ON "depot_devis_morceau"("created_at");
ALTER TABLE "depot_devis_morceau" ADD CONSTRAINT "depot_devis_morceau_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "price_request_recipient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

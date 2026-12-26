-- ACHATS GROUPÉS : SÉCURITÉ (Greg, 18 décembre 2026). Additive, réversible :
-- DROP TABLE "code_sms";
-- ALTER TABLE "company" DROP COLUMN "telephone_verifie", DROP COLUMN "telephone_verifie_le", DROP COLUMN "premiere_participation_groupe_le";
-- ALTER TABLE "besoin_groupe_v1" DROP COLUMN "quantite_inhabituelle_le";
CREATE TABLE "code_sms" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "user_id" TEXT NOT NULL,
  "objet" TEXT NOT NULL,
  "telephone" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "essais" INTEGER NOT NULL DEFAULT 0,
  "envoye_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expire_le" TIMESTAMPTZ(3) NOT NULL,
  "valide_le" TIMESTAMPTZ(3),
  CONSTRAINT "code_sms_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "code_sms_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "code_sms_user_id_objet_envoye_le_idx" ON "code_sms"("user_id", "objet", "envoye_le");
ALTER TABLE "company" ADD COLUMN "telephone_verifie" TEXT, ADD COLUMN "telephone_verifie_le" TIMESTAMPTZ(3), ADD COLUMN "premiere_participation_groupe_le" TIMESTAMPTZ(3);
ALTER TABLE "besoin_groupe_v1" ADD COLUMN "quantite_inhabituelle_le" TIMESTAMPTZ(3);

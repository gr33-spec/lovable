-- La discussion d'un chantier et l'origine de chaque donnée de sa fiche (Greg, 24 décembre 2026, passe « le ChatGPT du
-- quantitatif ») : additive, une nouvelle table et une colonne nullable. Rien n'est modifié ni supprimé.
-- Retour arrière : DROP TABLE "message_discussion"; ALTER TABLE "takeoff" DROP COLUMN "origines";
ALTER TABLE "takeoff" ADD COLUMN "origines" JSONB;

CREATE TABLE "message_discussion" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "quantitatif_id" UUID NOT NULL,
    "rang" SERIAL NOT NULL,
    "auteur" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "piece_nom" TEXT,
    "piece_type" TEXT,
    "cle" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_discussion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "message_discussion_quantitatif_id_rang_idx" ON "message_discussion"("quantitatif_id", "rang");
CREATE INDEX "message_discussion_company_id_idx" ON "message_discussion"("company_id");
ALTER TABLE "message_discussion" ADD CONSTRAINT "message_discussion_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_discussion" ADD CONSTRAINT "message_discussion_quantitatif_id_fkey" FOREIGN KEY ("quantitatif_id") REFERENCES "quantitatif"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un chantier commencé avec l'IA (conversation) = une analyse offerte. Gardé même si le chantier est supprimé, sinon une analyse reviendrait.
-- Additif ; retour : DROP TABLE "chantier_commence".
CREATE TABLE "chantier_commence" (
  "project_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chantier_commence_pkey" PRIMARY KEY ("project_id")
);
CREATE INDEX "chantier_commence_company_id_idx" ON "chantier_commence"("company_id");
ALTER TABLE "chantier_commence" ADD CONSTRAINT "chantier_commence_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "chantier_commence" ("project_id", "company_id", "created_at")
SELECT q."projectId", q."companyId", min(t."created_at") FROM "tour_cerveau" t JOIN "quantitatif" q ON q."takeoffId" = t."takeoff_id" WHERE t."ia" GROUP BY 1, 2
ON CONFLICT DO NOTHING;

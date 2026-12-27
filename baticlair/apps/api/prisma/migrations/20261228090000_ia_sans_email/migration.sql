-- L'IA pour un compte dont l'e-mail n'est pas confirmé (Greg, 27 décembre 2026) : la limite par appareil. Additif et réversible.
CREATE TABLE "appareil_essai" (
    "appareil" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "reseau" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "appareil_essai_pkey" PRIMARY KEY ("appareil", "company_id")
);
CREATE INDEX "appareil_essai_reseau_created_at_idx" ON "appareil_essai"("reseau", "created_at");
CREATE INDEX "appareil_essai_created_at_idx" ON "appareil_essai"("created_at");
ALTER TABLE "appareil_essai" ADD CONSTRAINT "appareil_essai_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Le groupé s'ouvre département par département (Greg, 26 décembre 2026). Additive : deux tables neuves.
CREATE TABLE "ouverture_groupe_departement" (
    "code" TEXT NOT NULL,
    "ouvert" BOOLEAN NOT NULL,
    "change_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "alerte_seuil_le" TIMESTAMPTZ(3),
    CONSTRAINT "ouverture_groupe_departement_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "attente_groupe" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "departement" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "prevenu_le" TIMESTAMPTZ(3),
    CONSTRAINT "attente_groupe_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attente_groupe_company_id_departement_key" ON "attente_groupe"("company_id", "departement");
CREATE INDEX "attente_groupe_departement_idx" ON "attente_groupe"("departement");
ALTER TABLE "attente_groupe" ADD CONSTRAINT "attente_groupe_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

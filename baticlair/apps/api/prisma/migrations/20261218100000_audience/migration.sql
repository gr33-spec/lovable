-- La mesure d'audience maison (Greg, 18 décembre 2026) : additive, trois nouvelles tables.
CREATE TABLE "visite_jour" (
    "id" UUID NOT NULL,
    "jour" DATE NOT NULL,
    "cle" TEXT NOT NULL,
    "page_entreprise_id" UUID,
    "provenance" TEXT NOT NULL,
    "appareil" TEXT NOT NULL,
    "vues" INTEGER NOT NULL DEFAULT 0,
    "visiteurs" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "visite_jour_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "visite_jour_jour_cle_provenance_appareil_key" ON "visite_jour"("jour", "cle", "provenance", "appareil");
CREATE INDEX "visite_jour_page_entreprise_id_jour_idx" ON "visite_jour"("page_entreprise_id", "jour");
CREATE INDEX "visite_jour_jour_idx" ON "visite_jour"("jour");
ALTER TABLE "visite_jour" ADD CONSTRAINT "visite_jour_page_entreprise_id_fkey" FOREIGN KEY ("page_entreprise_id") REFERENCES "page_entreprise"("company_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "visite_empreinte" (
    "jour" DATE NOT NULL,
    "empreinte" TEXT NOT NULL,
    CONSTRAINT "visite_empreinte_pkey" PRIMARY KEY ("jour", "empreinte")
);

CREATE TABLE "visite_sel" (
    "jour" DATE NOT NULL,
    "sel" TEXT NOT NULL,
    CONSTRAINT "visite_sel_pkey" PRIMARY KEY ("jour")
);

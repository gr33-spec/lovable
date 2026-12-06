-- LE PARRAINAGE, LA STRUCTURE (Greg, 29 novembre 2026) : deux tables ajoutées, rien d'autre ne change (migration additive).
-- Retour arrière : DROP TABLE "parrainage_paiement"; DROP TABLE "parrainage_reglage";

-- CreateTable
CREATE TABLE "parrainage_paiement" (
    "id" UUID NOT NULL,
    "invitation_id" UUID NOT NULL,
    "nature" TEXT NOT NULL,
    "rang" INTEGER,
    "formule" TEXT,
    "periodicite" TEXT,
    "tarif" TEXT,
    "montant_ht_centimes" INTEGER,
    "montant_ttc_centimes" INTEGER NOT NULL,
    "ref_externe" TEXT NOT NULL,
    "ref_facture" TEXT,
    "survenu_le" TIMESTAMPTZ(3) NOT NULL,
    "reglage_version" INTEGER,
    "programme_ouvert" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parrainage_paiement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parrainage_reglage" (
    "version" SERIAL NOT NULL,
    "valeur" JSONB NOT NULL,
    "auteur" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parrainage_reglage_pkey" PRIMARY KEY ("version")
);

-- CreateIndex
CREATE UNIQUE INDEX "parrainage_paiement_ref_externe_key" ON "parrainage_paiement"("ref_externe");

-- CreateIndex
CREATE INDEX "parrainage_paiement_invitation_id_survenu_le_idx" ON "parrainage_paiement"("invitation_id", "survenu_le");

-- AddForeignKey
ALTER TABLE "parrainage_paiement" ADD CONSTRAINT "parrainage_paiement_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitation_suivi"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Additive (Greg, 11 décembre 2026, classer les réponses le moins souvent possible) : deux colonnes sur l'e-mail reçu
-- (classé tout seul par Mobiiz, « simple message ») et l'adresse apprise d'un négoce. Aucune donnée existante n'est
-- modifiée ni supprimée.
-- RETOUR ARRIÈRE (jamais exécuté automatiquement) :
--   DROP TABLE "adresse_negoce_apprise";
--   ALTER TABLE "email_recu_artisan" DROP COLUMN "range_par", DROP COLUMN "simple_message";

-- AlterTable
ALTER TABLE "email_recu_artisan" ADD COLUMN "range_par" TEXT,
ADD COLUMN "simple_message" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "adresse_negoce_apprise" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "email_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adresse_negoce_apprise_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "adresse_negoce_apprise_company_id_email_key" ON "adresse_negoce_apprise"("company_id", "email");

-- AddForeignKey
ALTER TABLE "adresse_negoce_apprise" ADD CONSTRAINT "adresse_negoce_apprise_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adresse_negoce_apprise" ADD CONSTRAINT "adresse_negoce_apprise_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

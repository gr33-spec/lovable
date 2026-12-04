-- LE CERVEAU DE MOBIIZ (Greg, 29 novembre 2026) : chaque tour gardé (la phrase de l'artisan, les appels d'outils de l'IA avec
-- leurs résultats et leurs refus, la réponse, la fiche d'après, le modèle, le coût, la durée), pour le journal de débogage
-- des quantitatifs (« Historique des quantitatifs », purgé à 30 jours). Aucun nom de client : la fiche ne porte que le chantier.
-- Migration additive : une table, aucune donnée réécrite ni supprimée. Retour arrière : DROP TABLE "tour_cerveau".
-- CreateTable
CREATE TABLE "tour_cerveau" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "takeoff_id" UUID NOT NULL,
    "phrase" TEXT NOT NULL,
    "reponse" TEXT NOT NULL,
    "appels" JSONB NOT NULL,
    "fiche" JSONB NOT NULL,
    "ia" BOOLEAN NOT NULL,
    "modele" TEXT,
    "cout_micro_usd" INTEGER,
    "duree_ms" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tour_cerveau_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tour_cerveau_takeoff_id_created_at_idx" ON "tour_cerveau"("takeoff_id", "created_at");

-- CreateIndex
CREATE INDEX "tour_cerveau_created_at_idx" ON "tour_cerveau"("created_at");

-- AddForeignKey
ALTER TABLE "tour_cerveau" ADD CONSTRAINT "tour_cerveau_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_cerveau" ADD CONSTRAINT "tour_cerveau_takeoff_id_fkey" FOREIGN KEY ("takeoff_id") REFERENCES "takeoff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

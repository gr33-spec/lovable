-- Additive (Greg, 11 décembre 2026, messagerie façon Outlook) : l'état de chaque fil (épinglé, archivé, à la corbeille,
-- remis non lu). Une table nouvelle ; aucune donnée existante n'est modifiée ni supprimée.
-- RETOUR ARRIÈRE (jamais exécuté automatiquement) : DROP TABLE "etat_fil";

-- CreateTable
CREATE TABLE "etat_fil" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "cle" TEXT NOT NULL,
    "epingle_le" TIMESTAMPTZ(3),
    "archive_le" TIMESTAMPTZ(3),
    "supprime_le" TIMESTAMPTZ(3),
    "non_lu_le" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "etat_fil_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "etat_fil_company_id_cle_key" ON "etat_fil"("company_id", "cle");

-- AddForeignKey
ALTER TABLE "etat_fil" ADD CONSTRAINT "etat_fil_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Le bon de commande tel qu'il est parti au négoce : l'artisan le rouvre depuis « Envoyés » (recette du 1er janvier 2027).
-- Additif ; retour : DROP TABLE "message_envoye_fichier".
CREATE TABLE "message_envoye_fichier" (
  "id" UUID NOT NULL,
  "message_id" UUID NOT NULL,
  "nom" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "taille" INTEGER NOT NULL,
  "contenu" BYTEA NOT NULL,
  CONSTRAINT "message_envoye_fichier_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "message_envoye_fichier_message_id_idx" ON "message_envoye_fichier"("message_id");
ALTER TABLE "message_envoye_fichier" ADD CONSTRAINT "message_envoye_fichier_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "message_envoye"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Demandes des particuliers et e-mail unique de notification (Greg, 6 décembre 2026). Migration additive.

-- La photo facultative d'une demande reçue sur le site (une au plus, ré-encodée sans métadonnées ; chiffrée au repos
-- avec les autres fichiers dès que la clé est posée). Gardée 12 mois avec sa demande.
CREATE TABLE "message_site_photo" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "largeur" INTEGER NOT NULL,
    "hauteur" INTEGER NOT NULL,
    "contenu" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_site_photo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "message_site_photo_message_id_key" ON "message_site_photo"("message_id");
ALTER TABLE "message_site_photo" ADD CONSTRAINT "message_site_photo_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "message_site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Le fil avec le client : l'étiquette de réponse (la réponse du client retrouve sa demande), la réponse de l'artisan
-- (« Envoyés ») et la réponse du client (« Reçus ») rattachées à la demande.
ALTER TABLE "message_site" ADD COLUMN "etiquette" TEXT;
CREATE UNIQUE INDEX "message_site_etiquette_key" ON "message_site"("etiquette");
ALTER TABLE "message_envoye" ADD COLUMN "message_site_id" UUID;
CREATE INDEX "message_envoye_message_site_id_idx" ON "message_envoye"("message_site_id");
ALTER TABLE "email_recu_artisan" ADD COLUMN "message_site_id" UUID;
CREATE INDEX "email_recu_artisan_message_site_id_idx" ON "email_recu_artisan"("message_site_id");
ALTER TABLE "email_recu_artisan" ADD CONSTRAINT "email_recu_artisan_message_site_id_fkey" FOREIGN KEY ("message_site_id") REFERENCES "message_site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Le réglage « Un e-mail à chaque nouveau message » (allumé par défaut) et l'adresse choisie (sinon celle de l'inscription).
ALTER TABLE "reglage_alertes" ADD COLUMN "emails_messages" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "reglage_alertes" ADD COLUMN "adresse_notifications" TEXT;

-- La file des e-mails de notification : un e-mail au plus toutes les 15 minutes par entreprise, le reste en récapitulatif.
CREATE TABLE "notification_message" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "cle" TEXT NOT NULL,
    "sorte" TEXT NOT NULL,
    "expediteur" TEXT NOT NULL,
    "extrait" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "envoye_le" TIMESTAMPTZ(3),
    "annule_le" TIMESTAMPTZ(3),
    CONSTRAINT "notification_message_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "notification_message_company_id_cle_key" ON "notification_message"("company_id", "cle");
CREATE INDEX "notification_message_company_id_envoye_le_idx" ON "notification_message"("company_id", "envoye_le");
ALTER TABLE "notification_message" ADD CONSTRAINT "notification_message_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Retour arrière : DROP TABLE "notification_message"; DROP TABLE "message_site_photo";
-- ALTER TABLE "reglage_alertes" DROP COLUMN "emails_messages", DROP COLUMN "adresse_notifications";
-- ALTER TABLE "email_recu_artisan" DROP COLUMN "message_site_id"; ALTER TABLE "message_envoye" DROP COLUMN "message_site_id";
-- ALTER TABLE "message_site" DROP COLUMN "etiquette";

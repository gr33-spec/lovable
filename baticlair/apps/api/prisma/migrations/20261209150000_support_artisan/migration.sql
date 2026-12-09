-- LE SUPPORT DE L'ADMIN (Greg, 9 décembre 2026) : la fiche d'un artisan (note interne, e-mails envoyés par Mobiiz, erreurs
-- techniques rattachées), « Artisan prévenu » sur un signalement, la suspension d'un compte, et le regroupement des alertes
-- à Greg (une par type et par heure). Additif et réversible : DROP TABLE des quatre tables, DROP COLUMN des trois colonnes.
ALTER TABLE "company" ADD COLUMN "suspendu_le" TIMESTAMPTZ(3);
ALTER TABLE "signalement" ADD COLUMN "prevenu_le" TIMESTAMPTZ(3);
ALTER TABLE "signalement" ADD COLUMN "message_prevenu" TEXT;

CREATE TABLE "erreur_artisan" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "user_id" TEXT,
  "sorte" TEXT NOT NULL,
  "page" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "cle" TEXT NOT NULL,
  "nombre" INTEGER NOT NULL DEFAULT 1,
  "premiere_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "derniere_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "statut" TEXT NOT NULL DEFAULT 'nouveau',
  CONSTRAINT "erreur_artisan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "erreur_artisan_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "erreur_artisan_company_id_cle_key" ON "erreur_artisan"("company_id", "cle");
CREATE INDEX "erreur_artisan_derniere_le_idx" ON "erreur_artisan"("derniere_le");

CREATE TABLE "note_admin_artisan" (
  "company_id" UUID NOT NULL,
  "texte" TEXT NOT NULL,
  "modifie_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_par" TEXT NOT NULL,
  CONSTRAINT "note_admin_artisan_pkey" PRIMARY KEY ("company_id"),
  CONSTRAINT "note_admin_artisan_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "email_mobiiz" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "objet" TEXT NOT NULL,
  "envoye_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_mobiiz_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "email_mobiiz_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "email_mobiiz_company_id_envoye_le_idx" ON "email_mobiiz"("company_id", "envoye_le");

CREATE TABLE "alerte_envoyee" (
  "cle" TEXT NOT NULL,
  "derniere_le" TIMESTAMPTZ(3) NOT NULL,
  "sautees" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "alerte_envoyee_pkey" PRIMARY KEY ("cle")
);

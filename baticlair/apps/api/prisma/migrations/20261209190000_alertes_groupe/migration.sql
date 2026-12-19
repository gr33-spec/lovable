-- LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026). Migration additive : la grille des canaux de Profil › Notifications, une
-- table qui garde chaque alerte (pour « une par jour », « jamais deux fois », la vignette et l'e-mail du matin), et la date
-- où l'ouverture d'une session a été annoncée.
ALTER TABLE "reglage_alertes" ADD COLUMN "groupe_canaux" JSONB;
ALTER TABLE "ag_session" ADD COLUMN "ouverture_annoncee_le" TIMESTAMPTZ(3);

CREATE TABLE "alerte_groupe" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "session_id" UUID NOT NULL,
  "cle" TEXT NOT NULL,
  "titre" TEXT NOT NULL,
  "texte" TEXT NOT NULL,
  "href" TEXT NOT NULL,
  "prevue_le" TIMESTAMPTZ(3) NOT NULL,
  "envoyee_le" TIMESTAMPTZ(3),
  "perdue_le" TIMESTAMPTZ(3),
  "canaux" JSONB NOT NULL DEFAULT '{}',
  "email_le" TIMESTAMPTZ(3),
  "vignette_fermee_le" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "alerte_groupe_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "alerte_groupe_company_id_cle_key" ON "alerte_groupe"("company_id", "cle");
CREATE INDEX "alerte_groupe_company_id_envoyee_le_idx" ON "alerte_groupe"("company_id", "envoyee_le");
CREATE INDEX "alerte_groupe_prevue_le_idx" ON "alerte_groupe"("prevue_le");
ALTER TABLE "alerte_groupe" ADD CONSTRAINT "alerte_groupe_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "alerte_groupe" ADD CONSTRAINT "alerte_groupe_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ag_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Retour arrière :
-- DROP TABLE "alerte_groupe";
-- ALTER TABLE "ag_session" DROP COLUMN "ouverture_annoncee_le";
-- ALTER TABLE "reglage_alertes" DROP COLUMN "groupe_canaux";

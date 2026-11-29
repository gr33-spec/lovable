-- ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026) : le catalogue réglé dans l'admin (familles, références), les
-- sessions (une famille, un département, une clôture), les invitations des artisans, les consultations et les offres
-- des négoces ; le lien d'un achat groupé à sa session et à sa référence ; l'offre transmise figée sur chaque besoin.
-- Migration additive : des tables et des colonnes facultatives, aucune donnée réécrite ni supprimée. Le catalogue de
-- départ proposé à Greg est inséré EN PAUSE (actif = false) : rien ne s'ouvre avant sa validation dans l'admin.
-- Retour arrière : DROP TABLE "ag_offre", "ag_consultation", "ag_invitation" ; ALTER TABLE "achat_groupe_v1" DROP COLUMN
-- "session_id", DROP COLUMN "reference_id" ; ALTER TABLE "besoin_groupe_v1" DROP COLUMN "offre_session" ; DROP TABLE
-- "ag_session", "ag_reference", "ag_famille".
-- AlterTable
ALTER TABLE "achat_groupe_v1" ADD COLUMN     "reference_id" UUID,
ADD COLUMN     "session_id" UUID;

-- AlterTable
ALTER TABLE "besoin_groupe_v1" ADD COLUMN     "offre_session" JSONB;

-- CreateTable
CREATE TABLE "ag_famille" (
    "id" UUID NOT NULL,
    "metier" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "departements" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rythme_jours" INTEGER NOT NULL DEFAULT 15,
    "minimum_artisans" INTEGER NOT NULL DEFAULT 2,
    "actif" BOOLEAN NOT NULL DEFAULT false,
    "ancre" TIMESTAMPTZ(3),
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ag_famille_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ag_reference" (
    "id" UUID NOT NULL,
    "famille_id" UUID NOT NULL,
    "libelle" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "attributs" JSONB NOT NULL DEFAULT '{}',
    "unite_comparaison" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ag_reference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ag_session" (
    "id" UUID NOT NULL,
    "numero" SERIAL NOT NULL,
    "famille_id" UUID NOT NULL,
    "departement" TEXT NOT NULL,
    "cloture_le" TIMESTAMPTZ(3) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'ouverte',
    "references" JSONB NOT NULL DEFAULT '[]',
    "minimum_artisans" INTEGER NOT NULL,
    "artisans" INTEGER,
    "reportee_vers_id" UUID,
    "consultation_le" TIMESTAMPTZ(3),
    "reponses_avant" TIMESTAMPTZ(3),
    "relance_le" TIMESTAMPTZ(3),
    "relance_faite_le" TIMESTAMPTZ(3),
    "analyse_le" TIMESTAMPTZ(3),
    "gagnante_id" UUID,
    "valide_le" TIMESTAMPTZ(3),
    "valide_par" TEXT,
    "transmis_le" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ag_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ag_invitation" (
    "session_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "telephone" TEXT,
    "supplier_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ag_invitation_pkey" PRIMARY KEY ("session_id","company_id","email")
);

-- CreateTable
CREATE TABLE "ag_consultation" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "telephone" TEXT,
    "negoce_id" UUID,
    "invite_par" INTEGER NOT NULL DEFAULT 0,
    "token_hash" TEXT NOT NULL,
    "envoye_le" TIMESTAMPTZ(3),
    "relance_le" TIMESTAMPTZ(3),
    "refuse_le" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ag_consultation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ag_offre" (
    "id" UUID NOT NULL,
    "consultation_id" UUID NOT NULL,
    "siret" TEXT NOT NULL,
    "lignes" JSONB NOT NULL,
    "livraison" JSONB NOT NULL,
    "validite_jusquau" DATE NOT NULL,
    "total_ht" DECIMAL(14,2),
    "applicable_individuellement" BOOLEAN NOT NULL DEFAULT false,
    "pdf_nom" TEXT NOT NULL,
    "pdf" BYTEA NOT NULL,
    "depose_le" TIMESTAMPTZ(3) NOT NULL,
    "ecartee_le" TIMESTAMPTZ(3),
    "ecartee_raison" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ag_offre_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ag_reference_famille_id_idx" ON "ag_reference"("famille_id");

-- CreateIndex
CREATE UNIQUE INDEX "ag_session_numero_key" ON "ag_session"("numero");

-- CreateIndex
CREATE INDEX "ag_session_statut_idx" ON "ag_session"("statut");

-- CreateIndex
CREATE UNIQUE INDEX "ag_session_famille_id_departement_cloture_le_key" ON "ag_session"("famille_id", "departement", "cloture_le");

-- CreateIndex
CREATE INDEX "ag_invitation_company_id_idx" ON "ag_invitation"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "ag_consultation_token_hash_key" ON "ag_consultation"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "ag_consultation_session_id_email_key" ON "ag_consultation"("session_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "ag_offre_consultation_id_key" ON "ag_offre"("consultation_id");

-- AddForeignKey
ALTER TABLE "achat_groupe_v1" ADD CONSTRAINT "achat_groupe_v1_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ag_session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achat_groupe_v1" ADD CONSTRAINT "achat_groupe_v1_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "ag_reference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ag_reference" ADD CONSTRAINT "ag_reference_famille_id_fkey" FOREIGN KEY ("famille_id") REFERENCES "ag_famille"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ag_session" ADD CONSTRAINT "ag_session_famille_id_fkey" FOREIGN KEY ("famille_id") REFERENCES "ag_famille"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ag_invitation" ADD CONSTRAINT "ag_invitation_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ag_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ag_invitation" ADD CONSTRAINT "ag_invitation_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ag_consultation" ADD CONSTRAINT "ag_consultation_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ag_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ag_offre" ADD CONSTRAINT "ag_offre_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "ag_consultation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Un seul groupement par référence, département et session (le département est celui de la session).
CREATE UNIQUE INDEX "achat_groupe_v1_session_reference_key" ON "achat_groupe_v1"("session_id", "reference_id") WHERE "session_id" IS NOT NULL;

-- Le catalogue de départ proposé (docs/achats-groupes-sessions/catalogue-de-depart.md), EN PAUSE jusqu'à la validation de Greg.
WITH ardoise AS (
  INSERT INTO "ag_famille" ("id", "metier", "nom", "departements", "rythme_jours", "minimum_artisans", "actif", "ordre", "updated_at")
  VALUES (gen_random_uuid(), 'roofing', 'Ardoise', ARRAY['22'], 15, 2, false, 1, CURRENT_TIMESTAMP) RETURNING "id"
), bois AS (
  INSERT INTO "ag_famille" ("id", "metier", "nom", "departements", "rythme_jours", "minimum_artisans", "actif", "ordre", "updated_at")
  VALUES (gen_random_uuid(), 'roofing', 'Bois de couverture', ARRAY['22'], 15, 2, false, 2, CURRENT_TIMESTAMP) RETURNING "id"
)
INSERT INTO "ag_reference" ("id", "famille_id", "libelle", "type", "attributs", "unite_comparaison", "ordre", "updated_at")
SELECT gen_random_uuid(), f."id", r.libelle, r.type, r.attributs::jsonb, r.unite, r.ordre, CURRENT_TIMESTAMP
FROM (VALUES
  ('ardoise', 'Ardoise naturelle 32 × 22 · Espagne · 1er choix', 'ardoise', '{"format":"32x22","origine":"espagne","qualite":"1"}', 'mille', 1),
  ('ardoise', 'Ardoise naturelle 32 × 22 · NF (type Cupa)', 'ardoise', '{"format":"32x22","qualite":"nf"}', 'mille', 2),
  ('ardoise', 'Ardoise naturelle 30 × 20 · Espagne · 1er choix', 'ardoise', '{"format":"30x20","origine":"espagne","qualite":"1"}', 'mille', 3),
  ('ardoise', 'Ardoise naturelle 30 × 22 · Espagne · 1er choix', 'ardoise', '{"format":"30x22","origine":"espagne","qualite":"1"}', 'mille', 4),
  ('ardoise', 'Ardoise naturelle 35 × 25 · Espagne · 1er choix', 'ardoise', '{"format":"35x25","origine":"espagne","qualite":"1"}', 'mille', 5),
  ('ardoise', 'Ardoise fibres-ciment 40 × 24', 'ardoise-fibres-ciment', '{"format":"40x24"}', 'mille', 6),
  ('bois', 'Liteaux 27 × 40', 'liteau', '{"format":"27x40"}', 'm', 1),
  ('bois', 'Liteaux 18 × 40', 'liteau', '{"format":"18x40"}', 'm', 2),
  ('bois', 'Contre-liteaux 27 × 40', 'contre-liteau', '{"format":"27x40"}', 'm', 3),
  ('bois', 'Voliges 18 × 200', 'volige', '{"format":"18x200"}', 'm2', 4)
) AS r(famille, libelle, type, attributs, unite, ordre)
JOIN (SELECT 'ardoise' AS cle, "id" FROM ardoise UNION ALL SELECT 'bois', "id" FROM bois) f ON f.cle = r.famille;

-- CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026) : une table de plus, rien n'est modifié ni effacé.
-- Retour arrière : DROP TABLE "code_fondateur";
CREATE TABLE "code_fondateur" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "mois" INTEGER NOT NULL,
    "pour_qui" TEXT,
    "cree_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cree_par" TEXT,
    "stripe_promo_id" TEXT,
    "desactive_le" TIMESTAMP(3),
    "reserve_par_company_id" UUID,
    "reserve_le" TIMESTAMP(3),
    "utilise_par_company_id" UUID,
    "utilise_le" TIMESTAMP(3),
    "offert_jusqu_au" TIMESTAMP(3),

    CONSTRAINT "code_fondateur_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "code_fondateur_code_key" ON "code_fondateur"("code");
CREATE UNIQUE INDEX "code_fondateur_stripe_promo_id_key" ON "code_fondateur"("stripe_promo_id");
CREATE INDEX "code_fondateur_reserve_par_company_id_idx" ON "code_fondateur"("reserve_par_company_id");
CREATE INDEX "code_fondateur_utilise_par_company_id_idx" ON "code_fondateur"("utilise_par_company_id");

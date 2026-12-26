-- « Proposer un article » (Greg, 7 décembre 2026) : un artisan propose un article pour le catalogue des achats groupés.
-- Additif : une table neuve, supprimée avec l'entreprise (cascade) ; purgée 12 mois après (registre RGPD ligne 31).
CREATE TABLE "ag_proposition_article" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "texte" TEXT NOT NULL,
    "departement" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ag_proposition_article_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ag_proposition_article_created_at_idx" ON "ag_proposition_article"("created_at");
CREATE INDEX "ag_proposition_article_company_id_idx" ON "ag_proposition_article"("company_id");
ALTER TABLE "ag_proposition_article" ADD CONSTRAINT "ag_proposition_article_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Conditions négoces acceptées sur la page de chiffrage (Greg, 30 novembre 2026) : une case obligatoire, redemandée à
-- chaque version majeure. Additif : une table neuve ; l'e-mail n'est gardé que par son empreinte (SHA-256, minuscules).
CREATE TABLE "acceptation_conditions_negoce" (
    "id" UUID NOT NULL,
    "email_hash" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "accepte_le" TIMESTAMPTZ(3) NOT NULL,
    "source" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "acceptation_conditions_negoce_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "acceptation_conditions_negoce_email_hash_idx" ON "acceptation_conditions_negoce"("email_hash");

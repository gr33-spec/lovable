-- Le son des questions que Mobiiz pose à tout le monde, fabriqué une fois (additif ; retour : DROP TABLE "voix_phrase").
CREATE TABLE "voix_phrase" (
  "cle" TEXT NOT NULL,
  "son" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "voix_phrase_pkey" PRIMARY KEY ("cle")
);

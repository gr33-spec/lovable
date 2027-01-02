-- « Confirme ton e-mail pour envoyer » (Greg, 26 décembre 2026) : une demande qui attend la confirmation part toute seule ensuite.
ALTER TABLE "price_request_recipient" ADD COLUMN "attend_email_le" TIMESTAMPTZ(3);
CREATE INDEX "price_request_recipient_attend_email_le_idx" ON "price_request_recipient"("attend_email_le") WHERE "attend_email_le" IS NOT NULL;

-- Achats groupés : 3 artisans distincts au moins (avant : 2). Les sessions déjà closes ne bougent pas.
ALTER TABLE "ag_famille" ALTER COLUMN "minimum_artisans" SET DEFAULT 3;
UPDATE "ag_famille" SET "minimum_artisans" = 3 WHERE "minimum_artisans" < 3;
UPDATE "ag_session" SET "minimum_artisans" = 3 WHERE "minimum_artisans" < 3 AND "statut" = 'ouverte';

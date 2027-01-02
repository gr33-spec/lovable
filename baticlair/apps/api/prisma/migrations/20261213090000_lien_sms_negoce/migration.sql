-- « Préviens ton négoce » (Greg, 13 décembre 2026) : le lien direct du SMS (haché). Additive, réversible :
-- ALTER TABLE "price_request_recipient" DROP COLUMN "jeton_sms_hash";
ALTER TABLE "price_request_recipient" ADD COLUMN "jeton_sms_hash" TEXT;
CREATE UNIQUE INDEX "price_request_recipient_jeton_sms_hash_key" ON "price_request_recipient"("jeton_sms_hash");

-- Abonnement du négoce à sa zone depuis la page de chiffrage : le consentement explicite (RGPD). Réversible :
-- ALTER TABLE "compte_negoce" DROP COLUMN "consentement_zone_le", DROP COLUMN "consentement_zone_texte";
ALTER TABLE "compte_negoce" ADD COLUMN "consentement_zone_le" TIMESTAMPTZ(3), ADD COLUMN "consentement_zone_texte" TEXT;

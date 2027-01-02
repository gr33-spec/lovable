-- « Ton site est en ligne » (Greg, 9 décembre 2026) : l'e-mail de la première publication, envoyé une seule fois.
-- Migration additive. Les sites déjà publiés sont notés comme prévenus : ils ne reçoivent jamais cet e-mail.
ALTER TABLE "page_entreprise" ADD COLUMN "en_ligne_prevenu_le" TIMESTAMPTZ(3);
UPDATE "page_entreprise" SET "en_ligne_prevenu_le" = COALESCE("publie_le", "updated_at") WHERE "publie_le" IS NOT NULL OR "visible" = true;

-- Retour arrière : ALTER TABLE "page_entreprise" DROP COLUMN "en_ligne_prevenu_le";

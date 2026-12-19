-- A3 du check UX (Greg, 8 décembre 2026) : savoir si la personne a choisi son mot de passe. Additif et réversible
-- (DROP COLUMN). Les comptes créés par l'ancien parcours « essai » avaient un mot de passe aléatoire jamais montré : ils
-- partent à faux, sauf ceux qui ont déjà changé ou réinitialisé leur mot de passe (compte mis à jour après sa création).
ALTER TABLE "user" ADD COLUMN "mot_de_passe_choisi" BOOLEAN NOT NULL DEFAULT true;

UPDATE "user" u SET "mot_de_passe_choisi" = false
WHERE EXISTS (
  SELECT 1 FROM "membership" m JOIN "company" c ON c."id" = m."companyId"
  WHERE m."userId" = u."id" AND c."parcours_inscription" = 'essai'
)
AND NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a."userId" = u."id" AND a."providerId" = 'credential' AND a."updatedAt" > a."createdAt" + interval '1 minute'
);

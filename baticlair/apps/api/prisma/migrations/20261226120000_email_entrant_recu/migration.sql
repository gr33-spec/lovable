-- E-mails bloqués jamais lus par l'admin (Greg, 24 décembre 2026) : la ligne du journal des entrants garde le lien vers la
-- copie rangée chez l'artisan, pour que l'admin la débloque ou la supprime SANS L'OUVRIR. Migration additive.
ALTER TABLE "email_entrant" ADD COLUMN "email_recu_id" UUID;

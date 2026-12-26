-- Liste d'attente sans ouverture : 12 mois au plus, rappel au 11e mois (Greg, 6 décembre 2026). Additive.
ALTER TABLE "liste_attente_metier" ADD COLUMN "garde_depuis" TIMESTAMPTZ(3);
ALTER TABLE "liste_attente_metier" ADD COLUMN "rappel_garde_le" TIMESTAMPTZ(3);

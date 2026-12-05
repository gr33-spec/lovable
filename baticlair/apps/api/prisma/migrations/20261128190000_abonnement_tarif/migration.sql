-- L'offre de lancement (Greg, 28 novembre 2026) : le tarif Pro gardé par chaque abonné (« lancement » ou « normal »).
-- Migration additive : une colonne facultative, aucune donnée réécrite.
-- Retour arrière : ALTER TABLE "abonnement" DROP COLUMN "tarif";
ALTER TABLE "abonnement" ADD COLUMN "tarif" TEXT;

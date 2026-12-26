-- Plafond IA du Pro (Greg, audit du 18 décembre 2026, paquet 4) : 5 € → 10 € par mois d'abonnement.
-- Seulement si l'admin avait gardé l'ancienne valeur de départ (5) ; un autre montant choisi n'est pas touché.
-- Retour arrière : remettre "pro" à 5 sur la même ligne.
UPDATE "parametre_groupe"
SET "valeur" = jsonb_set("valeur"::jsonb, '{pro}', '10'::jsonb)
WHERE "cle" = 'ia:plafonds' AND ("valeur"::jsonb ->> 'pro') IN ('5', '5.0');

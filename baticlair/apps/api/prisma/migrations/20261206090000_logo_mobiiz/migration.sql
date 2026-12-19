-- Le logo Mobiiz n'est jamais le logo d'un artisan (Greg, 6 décembre 2026). Additive et réversible : une colonne facultative
-- qui garde le résultat de la comparaison (vide = pas encore regardé, rempli au premier affichage). Aucun logo effacé.
ALTER TABLE "company" ADD COLUMN "logo_mobiiz" BOOLEAN;

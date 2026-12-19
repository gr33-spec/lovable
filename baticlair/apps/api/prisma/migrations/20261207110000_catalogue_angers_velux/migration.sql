-- Ardoise d'Angers (Greg, 7 décembre 2026) : plus produite (Trélazé fermé en 2014), elle n'est plus proposée au catalogue.
-- Ses articles sont MASQUÉS, jamais supprimés : un ancien quantitatif qui la nomme reste lisible.
-- Retour en arrière : UPDATE "catalogue_article" SET "masque" = false WHERE "metier" = 'couverture' AND "variante" LIKE '%Angers%';
UPDATE "catalogue_article" SET "masque" = true WHERE "metier" = 'couverture' AND "variante" LIKE '%Angers%';

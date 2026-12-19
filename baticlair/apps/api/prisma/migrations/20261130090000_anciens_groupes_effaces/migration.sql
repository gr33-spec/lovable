-- LES ANCIENS GROUPÉS, EFFACÉS POUR DE BON (Greg, 30 novembre 2026 : « supprime dès maintenant pour de bon les anciens
-- modules du groupé » et « supprime les anciens achats libres du site de test »). Seules les DONNÉES partent : aucune
-- table, aucune colonne n'est supprimée (jamais de DROP). Le groupé par sessions (ag_*, et les achats V1 rattachés à une
-- session) n'est pas touché. Le registre anonyme des commandes archivées (archive_commande) n'est pas touché.
-- En production, ces tables sont vides : la migration n'y fait rien.

-- 1. L'ancien « BatiClair Groupé » (lots) et la commande du mois (cycles, grilles, choix, commandes garanties).
DELETE FROM "facture_negoce";
DELETE FROM "accord_negoce";
DELETE FROM "livraison";
DELETE FROM "bon_commande";
DELETE FROM "offre_artisan";
DELETE FROM "journal_groupe";
DELETE FROM "desistement";
DELETE FROM "reponse_negoce_fichier";
DELETE FROM "reponse_negoce";
DELETE FROM "besoin";
DELETE FROM "lot_groupe";
DELETE FROM "grille_negoce_fichier";
DELETE FROM "grille_negoce";
DELETE FROM "choix_artisan";
DELETE FROM "commande_garantie";
DELETE FROM "cycle_commande";

-- 2. L'achat groupé d'octobre 2026 et le regroupement négocié « humain » (chasseur).
DELETE FROM "negoce_participant";
DELETE FROM "ligne_achat_groupe";
DELETE FROM "desistement_achat_groupe";
DELETE FROM "alerte_achat_groupe";
DELETE FROM "consultation_achat_groupe";
DELETE FROM "correction_offre_achat_groupe";
DELETE FROM "facture_commission_mensuelle";
DELETE FROM "conditions_ouverture_negoce";
DELETE FROM "offre_negociee";
DELETE FROM "appel_chasseur";
DELETE FROM "besoin_negocie";
DELETE FROM "regroupement_negocie";

-- 3. L'ancien rapprochement (recherche de besoins compatibles).
DELETE FROM "proposition_rapprochement";
DELETE FROM "ligne_rapprochement";

-- 4. Les anciens achats groupés libres (avant les sessions) : sans session, avec leurs besoins, offres et historiques.
DELETE FROM "offre_achat_groupe_v1" WHERE "achat_id" IN (SELECT "id" FROM "achat_groupe_v1" WHERE "session_id" IS NULL);
DELETE FROM "historique_besoin_groupe_v1" WHERE "besoin_id" IN (SELECT b."id" FROM "besoin_groupe_v1" b JOIN "achat_groupe_v1" a ON a."id" = b."achat_id" WHERE a."session_id" IS NULL);
DELETE FROM "besoin_groupe_v1" WHERE "achat_id" IN (SELECT "id" FROM "achat_groupe_v1" WHERE "session_id" IS NULL);
DELETE FROM "achat_groupe_v1" WHERE "session_id" IS NULL;

-- 5. Les réglages de ces anciens modes (mode des regroupements, calendrier de la commande du mois).
DELETE FROM "parametre_groupe" WHERE "cle" IN ('regroupement:mode', 'cycle:config');

# Multimétier : état de la passe (à relire pour reprendre)

Demande de Greg du 24 décembre 2026 : préparer les autres métiers derrière un interrupteur, avec des agents testeurs.
Branche : `claude/saas-achat-artisans-prompt-1lyihx`. Rien en production. Plafond IA réel : 5 € en tout.

## Décisions prises
- Au lancement, Mobiiz reste en couverture. Les autres métiers sont des PACKS cachés, visibles des seuls comptes de test.
- Règle d'or : le moteur calcule, l'IA ne fait que remplir un tableau ; le code revalide tout (`validerLeRemplissage` : un
  nombre doit avoir été dit, un choix doit avoir un mot dit, une clé inconnue est jetée).
- Pas de perte cachée : la marge de chute n'est appliquée que si l'artisan la dit ; sinon quantités nettes et un rappel.
  (À trancher par Greg : une marge par défaut par métier.)
- Les packs sont un système À PART (fichiers neufs) tant que la passe 2 du quantitatif tient les fichiers communs.
  Ce qu'il reste à brancher : `banc-quantitatif/COORDINATION.md`, section « MULTIMÉTIER ».

## Où est le code
- Socle : `packages/domain/src/packs/` (`modele`, `moteur`, `remplir` = garde-fou, `remplir-code` = lecture sans IA,
  `remplir-ia` = consigne et schéma, `conversation`, `kit`, `registre`, `ouverture`).
- Packs : `packages/domain/src/packs/<métier>/pack.ts` : zinguerie, charpente, isolation-plaquiste, menuiserie,
  maconnerie, peinture, plomberie, electricite (dans cet ordre au registre).
- Serveur : `apps/api/src/modules/packs-metier/` (`GET /v1/packs`, `POST /v1/packs/tour`, `POST /v1/packs/document`,
  réglage admin `GET/POST /v1/admin/vue/reglages/packs`), `platform/reglages/reglage-packs.ts`. Aucune table.
  Variables : `PACKS_METIERS` (off), `COMPTES_TEST_METIERS`, `AI_PACKS_MODEL` (claude-haiku-5-5).
- Écran : `/essai-metiers` (`apps/web/src/components/essai-metiers.tsx`), aucun lien dans l'app.
- Tests : `packages/domain/test/packs/` (socle, conformité, un fichier par pack), `apps/api/test/packs-intrus.test.ts`,
  `apps/web/e2e/essai-metiers-intrus.spec.ts`.
- Banc : `packages/domain/test/packs/banc/` (`banc.ts` moteur du banc, `cas/<métier>/*.json`, `rejeu/<cas>.json` =
  réponses de la vraie IA enregistrées, `banc.test.ts` écrit `docs/multimetier-banc.md`).
  Commandes : `BANC=<métier> BANC_MODE=code BANC_FIL=1 npx vitest run test/packs/banc` (sans IA),
  `npx vitest run test/packs/banc` (rejeu). Vraie IA : workflow « Vraie lecture », case « packs »
  (`apps/api/scripts/banc-packs.ts`, plafond `packs_budget` en dollars, vérifié avant chaque appel).
- Coût IA cumulé de la passe : `packages/domain/test/packs/banc/cout-ia.json` (à mettre à jour après chaque passage).

## Étapes
1. Socle commun : FAIT.
2. Huit packs écrits et au registre : FAIT (231 tests verts).
3. Interrupteur serveur + test « intrus » API : FAIT. Écran caché + parcours « intrus » : FAIT.
4. Banc : FAIT. 140 cas (16 par métier, 12 multi-métiers) écrits par 9 agents testeurs. Sans aucune IA (`BANC_MODE=code`),
   129 cas sur 140 ont la liste juste ; les 11 autres demandent la compréhension de l'IA (devis recopiés, deux ouvrages du
   même genre dans un document, support pris pour un ouvrage).
5. Défauts des testeurs corrigés dans le socle : lecture sans IA prudente (`remplir-code.ts` refait), réponses avec unité
   (« 200 litres », « aucun », « une seule »), valeur corrigée sur « c'est inhabituel », notes relisibles, « Je n'ai pas
   saisi : rien n'est changé », un devis qui contredit l'artisan pose « Je garde lequel ? » (file `fiche.doutes`), marge de
   chute en zinguerie, béton au détail sous 1 m³, retrait dit (« enlève le solin »), « tout en dépose totale ».
   Réglage à l'écran : Admin › Réglages › « Autres métiers (packs) » (`admin-reglage-packs.tsx`).
6. EN COURS : passage à la vraie IA (workflow « Vraie lecture », case « packs »), rejeux à ranger dans
   `test/packs/banc/rejeu/`, `cout-ia.json` à tenir ; corriger jusqu'à 9 sur 10 partout.
7. À FAIRE : suite complète, poussée, vérification GitHub verte, `/version` du site et de l'API, compte rendu à Greg.

## Journal
- 24/12 : socle, zinguerie, puis 7 packs écrits par agents ; champ « texte » libre, « % » et « une » lus par le code ;
  garde 404 avant lecture du corps ; fusion de la branche de test (aperçu avant envoi).
- 24/12 (nuit) : défauts des testeurs corrigés (voir étape 5), consigne de remplissage v2, banc jugé sur les rejeux
  (un cas sans rejeu est noté au tableau sans faire échouer la suite), décision écrite dans `CLAUDE.md`.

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
6. FAIT (25/12) : passage à la vraie IA (Haiku, consigne `packs_remplissage-v3`). 140 cas sur 140 à 9 ou plus sur les
   deux notes au passage retenu (run 51694320885), rejeux rangés dans `test/packs/banc/rejeu/`, coût dans `cout-ia.json`
   (0,83 $ en six passages, 5 € de plafond). L'IA varie d'un passage à l'autre (136 à 140 selon le passage) : c'est le
   code qui rattrape (`affinerLeRemplissage`, `remplir-code.ts`) : ouvrage retrouvé quand elle se trompe de métier, unité
   convertie, support ou décor écarté (« lambris sous rampants », « murs en brique : 8 prises »), « ajoute aussi » = un
   ouvrage de plus, marge sur le seul ouvrage dit, ligne libre refusée quand un ouvrage existe, tableau vide relu par le
   code sans jamais corriger une valeur notée. Couronnes de câble dites (« 2 couronnes ») comptées telles quelles.
7. Poussé (450adb69) et en ligne sur le site de test, site et API ; packs cachés. Vérification GitHub du commit suivant (35cb38a0, qui contient les packs) : tout vert sauf « Parcours Safari », deux parcours de la passe 2 (`discussion-chantier.spec.ts`), signalés à cette discussion.

## EN PAUSE JUSQU'APRÈS LE LANCEMENT (Greg, 25 décembre 2026)

« Le multimétier n'est pas utile au lancement (couverture seule) et consomme trop. » Aucun agent, aucun rejeu, aucun appel
à la vraie IA avant que Greg relance.

FAIT avant la pause (étape 8) : les autres métiers sont fermés à un compte normal (inscription, profil, catalogue, négoces,
groupé, Mon site, quantitatif). Règle unique : `tradesVisibles` (domaine), `MetiersDuCompte` (serveur). L'ancien moteur ne
calcule plus un métier fermé : `lecture/metiers-fermes.ts`, `TakeoffService.lireLeDevis`, `QuantitatifsService.tradeFor`.

Décisions valables à la reprise : aucune marge de chute par défaut (quantités nettes et rappel) ; à l'ouverture d'un métier,
son pack remplace l'ancien moteur de ce métier (un seul moteur par métier ; tiroirs et fiches de l'ancien retirés ce jour-là).

À FAIRE à la reprise, dans cet ordre (rien n'est commencé dans le code) :
1. La discussion unique. Fiche des packs gardée dans `takeoff.answers` sous une clé réservée (`packs:fiche`), donc sans
   migration. Dans `QuantitatifsService.direSansTrace`, après le hors-sujet et avant le cerveau : couper la phrase par
   morceaux ; les mots de la couverture d'abord, puis `remplirParLeCode` des packs ouverts ; un morceau neutre suit le
   précédent. La zinguerie reste au moteur de la couverture. La question d'un pack passe par `conflit { question, boutons }`.
2. La liste et l'envoi. Chaque `LigneDeListe` d'un pack devient une ligne à la main (`takeoffs.addLine`), identifiant stable
   par clé, lot = son pack : elle entre alors seule dans les versions, le PDF et l'envoi (« Envoyer une partie »).
3. Habitudes, suggestions, groupé : seulement ce qui est sûr ; aucun article de pack au catalogue du groupé sans Greg.
4. Remplacement de l'ancien moteur métier par métier, avec sa liste « Ancien supprimé ».
5. Rejeu à la vraie IA : les 140 cas des packs et le banc de la couverture, trois passages, 9 ou plus ; plafond de Greg : 3 €.
Constats sur le socle commun (points 1, 2, 4, 5, 6) : `banc-quantitatif/COORDINATION.md`, « MULTIMÉTIER ».

## Journal
- 24/12 : socle, zinguerie, puis 7 packs écrits par agents ; champ « texte » libre, « % » et « une » lus par le code ;
  garde 404 avant lecture du corps ; fusion de la branche de test (aperçu avant envoi).
- 24/12 (nuit) : défauts des testeurs corrigés (voir étape 5), consigne de remplissage v2, banc jugé sur les rejeux
  (un cas sans rejeu est noté au tableau sans faire échouer la suite), décision écrite dans `CLAUDE.md`.
- 25/12 : quatre passages à la vraie IA, corrections entre chaque (voir étape 6) ; l'image d'un document du banc ne coupe
  plus une ligne longue (c'était un défaut du banc, pas de Mobiiz).
- 25/12 (matin) : 140 cas sur 140, coût total 0,83 $ (0,76 €) ; en ligne sur le site de test, étape 7 finie.
- 25/12 (soir) : autres métiers fermés aux comptes normaux ; multimétier mis en pause par Greg.

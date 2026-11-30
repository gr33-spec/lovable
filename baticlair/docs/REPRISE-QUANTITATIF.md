# Reprise du quantitatif (30 novembre 2026, fin de discussion)

À lire en premier par la prochaine discussion. Branche de travail : `claude/quantitatif-benchmark-methodes-pymtqy`
(worktree `/home/user/cerveau`, branche locale `cerveau-travail`). Rien n'est en ligne depuis ces changements : le site
de test reste sur la version d'avant.

## 1. L'architecture (le « cerveau »)

- **L'IA comprend** (Opus 5.5, `CERVEAU_PROMPT` v6, `packages/domain/src/cerveau/cerveau.ts`). Elle traduit chaque phrase
  de l'artisan en modifications de la FICHE CHANTIER, avec 6 outils : `modifier_fiche`, `calculer`, `repondre_question`,
  `poser_question`, `expliquer`, `proposer_articles`. Elle ne calcule rien et n'invente ni article ni quantité.
- **Le moteur calcule** (`packages/domain/src/referential/engine.ts`, fiche du métier `referential/data/roofing.ts`,
  version `roofing-2026.11.30-90`). Il recalcule TOUTE la liste depuis la fiche.
- **Le code vérifie** :
  - `validerModifications` relit chaque modification avant de l'appliquer ;
  - `reponseConforme` empêche une phrase de Mobiiz qui contredit la liste ;
  - `controleFinal` contrôle la liste avant tout envoi ;
  - les questions viennent du moteur, jamais de l'IA (l'IA y répond seulement si l'artisan a déjà dit la réponse).
- **La fiche chantier** (`packages/domain/src/fiche-chantier/`) est la seule source de vérité : les éléments dits ou lus,
  leurs mesures et les données (pente, rampant…). Côté serveur : `QuantitatifsService.dire` / `direParLeCerveau`,
  `TakeoffService.enregistrerLaFiche`.
- Devis, voix ou texte suivent le même chemin. Mobiiz reprend ce qui est déjà dit ou écrit, annonce « Il me manque quelques
  infos pour ta commande », puis pose seulement les questions manquantes, une à une, avec des boutons.

## 2. Les décisions de Greg en vigueur

- Jamais une phrase de l'artisan recopiée en ligne. Jamais une info déjà donnée redemandée.
- Ce qui est incertain est marqué « À vérifier », jamais écrit comme un fait dans le PDF.
- **Le couvreur choisit, Mobiiz calcule.** Ce que l'artisan choisit en achetant se DEMANDE, avec des boutons et « Je ne
  sais pas » ; la règle du DTU ne sert qu'en secours, sur « Je ne sais pas ».
  - Code : `ParamDef.demandee`, `remplaceExposition`, `questionSelon`. Les choix ne se posent que dans le parcours de
    l'appli (`demanderLaCommune: true`) ; les bancs de calcul gardent la règle de secours.
  - Ardoise : le format (s'il n'est pas dit), puis le choix (Espagne 1er choix, Espagne 2e choix, NF type Cupa), puis la
    taille des crochets (8, 9, 10, 11, 13 cm). Format + crochet donnent le pureau (règle du 17 novembre).
  - Zinc à joint debout : « Tu façonnes ? », puis « Bobine de 500 ou de 650 ? » (ou « Tes bacs font quelle largeur » s'il
    les fait faire), puis « Épaisseur du zinc : 0,65 ou 0,80 ? ». Les pattes suivent la bobine choisie (tableau VMZINC 36.2),
    marquées « À vérifier » jusqu'à la validation de Greg sur un vrai chantier.
  - Gouttière : « un crochet tous les 50 cm, ou tous les 40 cm ? » (initiative, même logique ; à faire confirmer par Greg).
- **Exposition** (zone du NF DTU 40.11) : couverture seulement, et seulement si l'artisan répond « Je ne sais pas » au
  crochet, à la bobine ou à l'espacement des crochets.
  - Boutons : Zone 1, Zone 2, Zone 3, Site exposé.
  - « Je ne sais pas » prend la valeur la plus prudente (zone 3, site exposé), « À vérifier ».
  - Tant qu'elle n'est pas répondue, la liste prend aussi la valeur prudente. La commune ne donne jamais la zone.
  - Les zones de vent de VMZINC (NV65 / Eurocode) ne sont pas celles du DTU 40.11 : ne jamais mélanger les deux.
- **Livraison** : toute demande part en livraison ; aucune question sur le retrait. La commune se demande EN DERNIER, pour
  tous les métiers, jamais bloquante, et seulement si elle n'est pas connue (devis, dictée, adresse du chantier). PDF et
  e-mail : « Livraison sur chantier à [commune]. Merci d'indiquer le prix de la livraison sur une ligne séparée. »
  L'assistant de la liste ne demande plus « livraison ou retrait ? » ni « pour quand ? ».
- **Cadre** : hors sujet, Mobiiz recentre en une phrase, « Je suis là pour ta liste de matériaux. On reprend ? », sans
  créer de ligne.
- **Apprentissage validé** : la réponse d'un artisan à une question de choix est notée. La même réponse chez
  3 entreprises est proposée dans Admin › Pilotage › Apprentissage. Une fois validée par Greg, elle est proposée sur son
  bouton (« le plus courant ») ; jamais répondue à la place de l'artisan. Code :
  - `HabitudesService.noterReponse` et `reponsesValidees` (champ `reponse` de la table `regle_apprise` existante, sans
    nouvelle migration) ;
  - `courants` dans le DTO du quantitatif ;
  - `packages/domain/src/apprentissage/regles-apprises.ts`.
- **Tests avec agents** : un seul agent à la fois. Couvreur et juge en Sonnet, Opus seulement pour l'IA de Mobiiz.
  Conversations enregistrées puis rejouées. Donner une estimation du coût avant un gros lot.
- **Rien sur le site de test avant 8/10** sur les 3 conversations ; à 8/10, pousser, vérifier `/version` et prévenir Greg
  (son test sur iPhone). Objectif : 10/10. Pas de nouvelles conversations avant 8/10.
- Après les 8/10 seulement : traiter `docs/conditionnements-inventaire-2026-11-30.md`. Pour chaque conditionnement sans
  source : trouver une source vérifiée, sinon passer à l'unité de base. Les + / − ne suivent que les conditionnements sourcés.

## 3. Les 3 conversations : dernier rejeu (30 novembre 2026, soir)

Le rejeu a coûté 1,3 million de jetons, pour 20 agents. Les conversations sont enregistrées dans
`apps/api/test/faux-couvreur/conversations/`.

| Conversation | Note | Défauts relevés par le juge |
|---|---|---|
| G1 zinc (dictée de Greg) | 6,5 | Épaisseur et façonnage non demandés à l'écran (probablement des habitudes de l'entreprise d'essai, que l'outil n'affiche pas) ; confirmation des pattes posée 2 fois ; « À vérifier » absent de la liste affichée par l'outil |
| G2 ardoise (dictée de Greg) | 5 | Explication « pourquoi 4 longueurs » écrasée par `reponseConforme` ; l'IA a retiré les crochets à pointe au lieu d'expliquer la règle 1 sur 5 ; clous d'ardoise cochés mais absents de la liste ; « 4 boîtes pour 2 444 ardoises » (le juge n'a pas vu la ligne des crochets à pointe) |
| D46 devis ardoise | 5,5 | « bord de mer » écrit dans le PDF (à vérifier : réponse de l'artisan ou valeur prudente ?) ; valeurs par défaut confirmées 2 fois ; aucune ligne de crochets d'ardoise (le devis ne les écrit pas ?) ; « Il me manque… » alors que plus rien n'est ouvert ; lignes du devis prises pour des ajouts (l'outil n'affiche pas leur origine) |

Déjà corrigé après ce rejeu (non rejoué) :
- `reponseConforme` n'écrase plus une explication (« pourquoi », outil `expliquer`) et retire « Il me manque… » quand rien
  n'est ouvert ;
- `expliquer` donne le détail du calcul, poste par poste ;
- confirmations : un « C'est bon » vaut pour chaque valeur par défaut, sur toutes les lignes ; une même mention
  « à vérifier » ne se pose qu'une fois (`applyRuleConfirmations`).

## 4. Reste à faire, dans l'ordre

1. Vérifier le dernier passage du moteur (`npx vitest run` dans `packages/domain`) après le changement des confirmations,
   puis `npx vitest run -u` (comptes rendus générés).
2. L'outil d'essai (`apps/api/scripts/couvreur-api.mjs`) doit afficher, comme l'appli :
   - les habitudes (« Épaisseur du zinc : 0,65 mm, comme d'habitude ») ;
   - l'origine et l'état de chaque ligne (du devis, calculé, « À vérifier »).
3. Clous d'ardoise cochés en suggestion sans ligne ni question (G2) : à corriger.
4. Consigne de l'IA : quand un article calculé par une règle est contesté (crochets à pointe), expliquer la règle avant
   de retirer.
5. D46 : vérifier d'où vient « bord de mer » dans le PDF et pourquoi il n'y a pas de crochets d'ardoise.
6. Adapter les derniers tests serveur à « le couvreur choisit » :
   - les boucles qui répondent au premier bouton choisissent maintenant 8 cm de crochet et 50 cm d'espacement ;
   - y faire répondre la valeur qui garde les chiffres attendus (Brest : « Je ne sais pas » puis « Site exposé »).
   - Fichiers déjà adaptés : voir `git log`. Toujours lancer la suite serveur SEULE (une autre en même temps fait échouer
     les inscriptions).
7. Chaîne complète verte (moteur, serveur, site, parcours), puis rejeu des 3 conversations, puis compte rendu à Greg :
   - les questions posées dans l'ordre, pour l'ardoise et pour le zinc ;
   - les 3 notes ;
   - le coût en jetons.

## 5. Où sont les fichiers

- Le faux couvreur (outil en ligne de commande) : `apps/api/scripts/couvreur-api.mjs`.
- Le relais de l'IA joué par un agent : `apps/api/scripts/relais-cerveau.mjs`.
- L'enregistrement et le rejeu sans agent : `apps/api/scripts/faux-couvreur-rejeu.mjs` (`enregistrer`, `rejouer`, `tout`,
  `avancer`).
- Le déroulé à un agent à la fois, avec le juge et ses critères : `apps/api/test/faux-couvreur/workflow-un-a-un.js`. Il
  prend en arguments :
  - `couvreur` = `node …/couvreur-api.mjs <dossier> http://localhost:4100` ;
  - `cerveau` = `node …/relais-cerveau.mjs <relais> <dossier>` ;
  - `scenarios` ; `maxTours` 7.
- Le serveur d'essai : `apps/api/test/faux-couvreur/serveur.sh` (port 4100, base `baticlair_fc`, IA réelle de Mobiiz
  coupée).
- Les scénarios : `apps/api/test/faux-couvreur/scenarios-lot1.json` (G1, G2, D46) et `scenarios-cadre.json` (hors sujet).
- Les conversations enregistrées : `apps/api/test/faux-couvreur/conversations/`.
- Les tests permanents tirés du juge :
  - `packages/domain/test/faux-couvreur-r3.test.ts` ;
  - `packages/domain/test/apprentissage-valide.test.ts` ;
  - `apps/api/test/apprentissage.test.ts`.
- Le plan du cerveau : `docs/cerveau-mobiiz.md`. Le CHANGELOG de la fiche : `referentiels/couverture/CHANGELOG.md`
  (versions 88, 89, 90).

## 6. Mise à jour (suite, nouvelle discussion du 30 novembre 2026)

- Décision de Greg : crochets de gouttière, la question « 40 ou 50 cm ? » est validée ; « Je ne sais pas » → 40 cm, « À vérifier »,
  jamais la zone (`inconnu` sur `ESPACEMENT_CROCHETS_PARAM`).
- Les choix de l'artisan ne bloquent plus le calcul : la liste se calcule avec la règle de secours, et chaque choix non dit
  est une question posée à l'écran, juste après la question de son ouvrage qui le précède (`choixAPoser` dans
  `ecranDeLecture`) ; l'envoi reste bloqué tant qu'il n'est pas répondu.
- Corrigé : clous cochés (leurs questions se posent avant la liste), « largeur de 13 m » n'est plus la bobine, un « C'est
  bon » couvert n'est jamais refusé et garde chaque valeur confirmée (`confirme:`), la commune vient après les suggestions,
  l'écran et les liteaux dits sans mesure se rangent dans la couverture mesurée, l'IA explique les crochets à pointe avant
  de les retirer (cerveau v7), une explication ne peut plus annoncer un total absent de la liste, l'outil d'essai affiche
  les habitudes et « À vérifier ».
- Rejeu 2 (avant ces dernières corrections) : G1 8/10, G2 4/10, D46 5/10 ; 1,78 million de jetons.
- Question ouverte pour Greg : un devis d'ardoises « au crochet » qui n'écrit pas les crochets → crochets d'office (règle
  « 1 crochet par ardoise ») ou seulement en suggestion (règle numéro un) ?

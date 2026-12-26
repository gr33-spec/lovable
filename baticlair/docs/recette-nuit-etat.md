# Recette de nuit : tout Mobiiz de bout en bout (hors quantitatif et sites)

Demandée par Greg le 25 décembre 2026. Ce fichier dit où en est la passe, pour reprendre si la session s'arrête.
Une nouvelle session lit ce fichier et continue sans refaire ce qui est validé.

## Règles de la passe

- Branche de test seulement (`claude/saas-achat-artisans-prompt-1lyihx`), jamais `main`, jamais la prod, aucune clé de prod.
- Aucun vrai e-mail ni SMS, Stripe en mode test, aucune migration destructive, aucun DNS.
- Appels IA réels : plafond 5 € pour toute la passe, vérifié avant chaque appel. Compteur plus bas.
- Fichiers pris par les autres discussions (verrou `banc-quantitatif/COORDINATION.md`) : on note, avec capture, on ne corrige pas.
  - Quantitatif : `packages/domain/src/{cerveau,fiche-chantier,lecture,lexique,referential,trust}`, `apps/api/src/modules/{quantitatifs,takeoff,interpretation,voix}`,
    `apps/web/src/components/{chat-mobiiz,barre-conversation,liste-en-direct,journey,nouveau-quantitatif,project-takeoff,supply-list,mode-conversation,conversation-en-direct}.tsx`, `lib/voix-realtime.ts`, page Confidentialité.
  - Sites artisans : `page-entreprise/*` (site, moteur, API), parcours `site-*`, `ma-page`, `avant-apres`.
  - Multimétier : `packs/*`, `essai-metiers`.
  - Écriture de l'e-mail : `send-preview.tsx`, `ecrire-email` (pas de « LIBRE » écrit après le 24/12 22:54).
  - Landing / SEO : page d'accueil publique et pages de référencement.

## Installation locale (à refaire dans une nouvelle session)

- `service postgresql start`, mot de passe local `postgres`, bases `baticlair_test`, `baticlair_e2e`, `baticlair_recette`.
- Instance de recette : API sur 4100, site sur 3100, configuration de test.mobiiz.fr (Missions, assistant allumés), e-mails
  capturés, IA factice, aucune clé. Les ports 3000 et 4000 restent libres pour les suites de tests.
- Trois moteurs de navigateur : Chromium (Chrome, Edge, Android), Firefox, WebKit (Safari Mac et iPhone).
- 15 profils : iPhone Safari, iPhone appli installée, iPhone SE, Android, Chrome Windows 1366×768, Chrome 1920×1080,
  Edge 1920×1080, Safari Mac 1440×900, Firefox 1366 et 1920, grand écran 2560×1440, demi-fenêtre (960 et 683), zoom 125 % et 150 %.

## Coût IA de la passe

- 0,00 € sur 5,00 € (aucun appel réel à ce stade ; les testeurs tournent sur l'IA factice).

## Étapes

- [x] 0. Installation, lecture des règles et du verrou.
- [x] 1. Passe 1 des agents testeurs (6 parcours × téléphone et ordinateur).
- [x] 2. Corrections hors fichiers pris, tests ajoutés.
- [~] 3. Rejeu : négoce, groupé, habitué, admin, abonnement FAITS ; nouvel artisan et pages publiques / e-mails INTERROMPUS (voir « Atterrissage »).
- [x] 4. Suite complète, vérification GitHub, mise en ligne sur le site de test (c9bb1f79, 25 décembre 2026, 22 h 35 UTC).
- [x] 5. Compte rendu.

## Constats et corrections

(rempli au fil de la passe)

1. **Faille, haute : un seul e-mail reçu gelait le serveur.** Un e-mail HTML hostile (balises jamais fermées, longues suites
   d'espaces) faisait tourner `texteDuHtml` sans fin ; une entité `&#x110000;` rendait une erreur 500 au webhook.
   Corrigé dans `packages/domain/src/messagerie/citation.ts` (lecture en un passage, taille plafonnée à 200 Ko, entité bornée).
   Tests : `packages/domain/test/emails-cites.test.ts` (« un e-mail hostile ne gèle jamais la lecture »). FAIT, pas encore poussé.

## Noté pour les autres discussions (sans y toucher)

(rempli au fil de la passe ; captures dans `docs/recette-nuit/`)

## Décisions produit ou prix pour Greg

(aucune à ce stade)

## Reprise du 25 décembre 2026, 05 h 50 UTC

- Les 7 testeurs et le correcteur de sécurité avaient été coupés par la limite d'usage (00 h 40 → 03 h 40 UTC), puis le conteneur a redémarré. Tout est relancé : PostgreSQL, API de recette (4100), site de recette (3100, construit avec `API_URL=http://localhost:4100`, plus de relais sur 4000).
- Branche distante fusionnée en local (landing sans slogan, sites design 2026, packs). Rien de poussé depuis 7ee77551.
- Suite complète du serveur à l'état de départ : 227 fichiers, 1 183 tests, tout vert.
- Rapport de l'attaquant : `scratchpad/recette/attaquant/rapport.md`. Failles :
  1. (haute) e-mail HTML hostile qui gelait le serveur : CORRIGÉ (commit c3e581be).
  2. (moyenne) entité `&#x110000;` → erreur 500 : CORRIGÉ (même commit).
  3. (moyenne) redirection vers un autre site après connexion (`?retour=/%09/…`) : CORRIGÉ dans l'arbre (`lib/safe-return.ts`, test `scripts/retour-apres-connexion.test.mjs`), pas encore commité.
  4. (moyenne) relais de spam : un compte gratuit non confirmé envoie à n'importe quelle adresse : EN COURS (plafond de nouvelles adresses par jour).
  5. (moyenne) formule de tableur dans les exports CSV de l'admin : CORRIGÉ dans l'arbre (`platform/csv/csv.ts`), test à ajouter.
  6. (faible) lien déguisé dans un message : EN COURS.
  7. (haute) coût de la voix déclaré par le navigateur (un compte pouvait couper l'IA de tous) : EN COURS.
  - Durcissements en cours : secret des tâches comparé en temps constant, plafond de SMS par compte et par jour, limites sur deux lectures internes.
  - L'admin pouvait encore lire le texte d'un e-mail BLOQUÉ avec un motif : retiré (règle de Greg : l'admin ne lit jamais), EN COURS.
- Agents (reprise par SendMessage, mêmes identifiants) : correcteur a9b226919346793bf ; nouveau a353065849367fbb4 ; habitué ad058796515cefe22 ; groupé a724441e7e8a2af34 ; négoce ae78d4b10d93f10e9 ; admin adaac072313949289 ; public a98732477b8a774f5 ; abonnement a88ba45a3dac4d70f. Chacun écrit `scratchpad/recette/<dossier>/rapport.md` au fur et à mesure.

## Décisions pour Greg (relevées jusqu'ici)

- D1 : exiger l'e-mail confirmé avant le premier envoi aux négoces ? (aujourd'hui non ; en attendant, un plafond technique par jour.)
- D2 : en groupé, un artisan peut inviter sa propre adresse comme « négoce » et, à 2 participants, déduire la quantité de l'autre. Ne rien envoyer aux négoces invités avant 3 participants, ou vérifier les négoces invités ?
- D3 : session groupée « sans offre complète » : l'artisan ne voit pas les réponses de ses propres négoces. Les montrer quand même ?

## Reprise du 25 décembre 2026, 10 h 57 UTC

- Les 8 rapports des testeurs sont rendus ; les 8 correcteurs ont fini. Règles changées : CLAUDE.md, « recette de nuit » ; ancien supprimé : `anciens-chemins-2026-11-29.md`.
- Vitesse : JavaScript d'un écran de l'appli, 9 800 Ko → moins de 1 000 Ko (`sideEffects: false` du paquet domaine).
- EN COURS : rejeu par les 7 testeurs sur l'instance locale reconstruite ; suite complète sur GitHub, branche de travail `claude/focused-volta-bw38nc` (exécution 51776182028, aucune mise en ligne).
- ENSUITE : corriger ce que le rejeu et la suite trouvent, fusionner, JE POUSSE, vérifier les deux `/version`, revérifier en ligne `redirectTo` externe et le drapeau Secure, LIBRE, compte rendu.

## Autres décisions pour Greg

- D4 : groupé sans aucun négoce invité : consulter d'office les négoces du carnet des artisans ? (aujourd'hui : reporté, et dit.)
- D5 : arrondir le total affiché à partir de 3 entreprises ?
- D6 : refus d'un négoce irréversible ; e-mail de résultat au négoce après un groupé ?
- D7 : après un premier paiement refusé, 7 jours de Pro ?
- D8 : analyses offertes : 3 (règle écrite) ou 2 (ce que dit `/v1/droits`) ?
- D9 : corriger son e-mail après l'inscription ; demande modifiée après l'envoi (« version 2 »).
- D10 : titre des chantiers visible sur la fiche admin d'un artisan ?
- D11 : production : exiger l'adresse du client avant paiement et poser `STRIPE_TAX_RATE_ID` ; cocher `charge.refunded`.
- D12 : « Plus on est, moins on paie » dans l'encart d'invitation de l'appli : TRANCHÉ par Greg le 25 décembre au soir (il reste ; interdit seulement dans les e-mails et chez les négoces ; le message partagé, qui part aussi par e-mail, reste sans slogan).

## Atterrissage du 25 décembre 2026, 21 h UTC (Greg : « on finit et on s'arrête »)

**C'est la section à lire en premier pour reprendre.** Les sections « Constats » et « Reprise » plus haut sont l'historique : tout ce qui y est dit « en cours » ou « pas encore commité » est fini et commité.

Fait et validé (ne pas refaire)
- Testé une première fois : six parcours, téléphone et ordinateur ; rejoué après corrections : négoce (7 appareils), groupé (6), habitué (10), admin (10), abonnement (12).
- Dernières corrections : article ajoutable au groupé suivant après une offre reçue ; « + » puis F5 garde la quantité ; la raison s'affiche sous la case ; un code postal seul est complété par sa commune (une livraison, pas deux) ; devis négoce trop lourd ou vide expliqué ; menus « ··· » en un clic ; n° de TVA refusé expliqué ; l'admin ne voit plus le nom des pièces jointes bloquées ; relance écrite au nom de l'entreprise.
- Coût IA : 0,00 €.

Reste à tester
- Nouvel artisan : rejeu de l'inscription au premier envoi, et le micro, sur tous les navigateurs (première passe faite, défauts corrigés, pas rejoués).
- Pages publiques et e-mails : rejeu de la désinscription en un clic et des e-mails en clair et en sombre.
- Les parcours du groupé (`playwright.ag-v1.config.ts`) ne tournent sur GitHub que sur Safari. « sessions-groupees » a été rejoué sur ordinateur ; les autres pas rejoués sur iPhone SE, Android et ordinateur. Proposé : un appareil par part dans `ci.yml` (pas fait, demande de ne rien lancer de plus).
- Un vrai iPhone, un vrai Android et un vrai PC Windows : jamais essayés (moteurs de navigateur seulement). Le code SMS réel non plus.

Défauts connus, laissés
- Phrase de la dictée sur Firefox ; carte de `/commencer` (Corse, Île-de-France serrées) ; « Valider la liste » reste affiché après l'envoi d'une liste modifiée ; `invoice.paid` d'un autre abonnement ; « Payer » affiché sur un paiement simulé déjà fait.
- Notes pour les autres discussions, avec captures : `banc-quantitatif/COORDINATION.md`.

Autres points à trancher par Greg (en plus de D1 à D12)
- D13 : CGU « un négoce retenu, son prix » contre « réponses de ses négoces habituels et meilleure offre du groupe ».
- D14 : réglage admin « accès Pro » du groupé (le groupé est annoncé gratuit) : le retirer ?
- D15 : plafond de 5 SMS par compte et par jour, « demande de prix regroupée » côté négoce (avant : « commande regroupée ») : à confirmer.

## Décisions du 26 décembre 2026 (à lire en premier)

Tranché par Greg, fait : D1 (e-mail confirmé avant l'envoi), D2 (3 artisans distincts, un négoce n'en est jamais un), D3 (réponses partielles de ses négoces), Brevo dans la page Confidentialité.

Choix prudents appliqués ou gardés : D4 (jamais de négoce du carnet consulté sans que l'artisan l'ait invité : inchangé), D5 (volume arrondi), D10 (plus de nom de chantier dans l'admin), D11 (rappel écrit dans `MISE-EN-PROD.md`, étape 13), D12 (déjà tranché), D15 (5 SMS par jour et « demande de prix regroupée » gardés).

Restent à trancher par Greg (produit ou prix), avec ma recommandation :
- D6 : un négoce qui refuse ne peut pas revenir en arrière, et ne sait pas le résultat d'un groupé. Recommandé : le laisser déposer un devis après un refus ; un e-mail court « pas retenu cette fois ».
- D7 : 7 jours de Pro après un premier paiement refusé. Recommandé : aucun accès tant que le premier paiement n'est pas passé.
- D8 : 3 analyses offertes sont écrites, `/v1/droits` en dit 2. Recommandé : 3 partout.
- D9 : corriger son e-mail après l'inscription. Recommandé : oui, avant le lancement ; une faute de frappe bloque maintenant l'envoi.
- D13 : les CGU disent « un négoce retenu, son prix ». Recommandé : ajouter les réponses de ses propres négoces à la prochaine version.
- D14 : réglage admin « accès Pro » du groupé, annoncé gratuit. Recommandé : le retirer.

## 26 décembre 2026 (suite) : D6, D7, D8, D9, D13 et D14 tranchés par Greg, faits

- D6 : un négoce revient sur son refus tant que la demande n'est pas close ; une offre non retenue reçoit un avis neutre (demande individuelle et groupé).
- D7 : aucun jour de Pro avant un paiement réussi ; « Réessayer le paiement ».
- D8 : 3 analyses offertes partout, site de test compris.
- D9 : « Corriger mon e-mail » dans Profil › Mes informations. (« Demande modifiée après l'envoi » n'était pas dans cette décision.)
- D13 : CGU du 27/12/2026, articles 6.5 et 7.7, sans nouvelle acceptation.
- D14 : réglage « accès Pro » du groupé retiré.

# Passe complète avant lancement : état

Branche : `claude/saas-achat-artisans-prompt-1lyihx`. Début : 1er janvier 2027. Discussion principale : dazzling-goodall.

Règles de la passe : aucune dépense IA (crédit de test vide), aucune prod, aucun vrai e-mail ni SMS, aucune migration
destructive, Stripe en test. Le cerveau est rejoué (réponses enregistrées) ou joué par des agents, toujours signalé.

## Où j'en suis

- [ ] Étape 1 : état des lieux (en cours)
- [ ] Étape 2 : quantitatif parfait
- [ ] Étape 3 : application de A à Z
- [ ] Étape 4 : nettoyage du code
- [ ] Étape 5 : sécurité, données, performances
- [ ] Étape 6 : checklist de lancement

## Journal

- 1er janvier 2027 : verrou pris (COORDINATION.md), dépendances installées, base locale démarrée.

## Étape 1 : carte de l'application (agent de lecture, 1er janvier 2027)

- Site : 103 pages et routes (`apps/web/src/app`) : visiteur, entrée et compte, artisan, négoce (jeton ou cookie), admin (22 pages).
- API : 37 modules, 58 contrôleurs. Garde global `SessionGuard` (tout sauf `@Public()`), `/v1/admin/*` réservé aux admins avec
  double authentification, limite de débit globale. Aucun contrôleur sans garde.
- Tâches automatiques : 13 tâches Vercel (`apps/api/vercel.json`), toutes derrière le secret des tâches ; 6 workflows GitHub.
- Services : Anthropic, OpenAI (voix), Brevo (SMS), Resend, Stripe, Google/Microsoft, INSEE, Turnstile, Vercel, Neon.
- Base : 163 modèles, 157 migrations (dernière `20261228110000_chantier_commence`). 29 modèles des anciens groupés ne sont
  plus lus : ils restent en base (règle : on ne supprime rien en base).

| Zone | État | Risque |
| --- | --- | --- |
| Visiteur | fait, référencé | faible |
| Inscription, connexion | « nouvel artisan » pas rejoué sur tous les navigateurs | moyen |
| Profil, négoces | rejoué | faible |
| Liste, envoi, réponses, commande | couvert par les parcours | faible à moyen |
| Messagerie | signature Resend, HTML hostile corrigé | moyen |
| Notifications | tâche toutes les 5 minutes (offre Vercel à vérifier) | moyen |
| Mon site | un design, 10 modèles ; ancien CSS encore chargé | moyen |
| Groupé | version du 27 décembre ; parcours `e2e-ag-v1` presque hors CI ; SMS réel jamais essayé | élevé |
| Abonnement Stripe | simulé et test ; en production le démarrage exige un prix Pro Max alors que Pro Max est masqué | élevé |
| Analyses offertes | 3, un chantier commencé = une analyse | faible |
| Négoce | rejoué | faible |
| Admin | garde par chemin, double authentification | faible |
| Tâches automatiques | secret en temps constant | moyen |
| RGPD | export, suppression, purge présents ; page Confidentialité à relire (OpenAI, Brevo) | moyen |
| Sécurité | garde global ; variables lues hors validation ; routes `/internal/test` à vérifier | moyen |
| Check GitHub « Boutique » | rouge depuis le 28 décembre (failles de dépendances) ; corrigé en local | à pousser |

Code mort repéré (à vérifier un par un à l'étape 4) : 5 fichiers du site, 35 exports du site, 38 du moteur, 6 du serveur,
25 réglages jamais lus, 3 dépendances, routes de redirection anciennes, `banc-quantitatif/archives` (2 699 fichiers).

## Étape 1 : carte du quantitatif (agent de lecture, 1er janvier 2027)

Tronc commun : `POST /v1/quantitatifs/parler` → `unTourDeConversation` (`apps/api/.../quantitatifs/application/parler.ts`) →
`appliquerLesGestes` (`packages/domain/src/conversation/conversation.ts`) → `calculerLaFiche` (`fiche-chantier/`) →
`ecranDeLecture` (`lecture/lecture.ts`) → `purchaseView` (`trust/purchase-view.ts`) → `tableauDuChantier` → `supply-list.tsx`.
Avant l'envoi : `controleFinal` (`fiche-chantier/controle-final.ts`).

| Entrée | Chemin | Écart avec le tronc |
| --- | --- | --- |
| Voix en direct | `voix-realtime.ts` → `conversation-en-direct.tsx` → `/parler` (canal voix) | aucun |
| Texte tapé | `barre-conversation.tsx` → `/parler` | aucun |
| Dictée dans la case | `lib/dictee.ts` → même envoi que le texte | pas de correction de transcription, origine notée « texte » |
| Photo | `/v1/assistant/photo`, puis `/pieces` (devis) ou une phrase envoyée à `/parler` (chantier) | deux chemins pour la photo de chantier |
| Devis PDF | premier : `fromPdf` ; en cours : `/pieces` → `fusionnerLaPiece` (`fusion.ts`) | conflit = question à deux boutons |
| Saisie à la main | `saisir-ma-liste.tsx` → `fromLines` (`telleQuelle`) | volontaire : la liste part telle qu'écrite |

| Zone | État | Risque |
| --- | --- | --- |
| Moteur depuis une lecture enregistrée | figé par 192 lectures et leur instantané | faible |
| Gestes du cerveau puis relecture par le code | catalogue fermé, mais la ligne repasse par du texte | élevé (stabilité) |
| Voix | délai non remesuré, banc vocal jamais joué en entier (il lui faut les vraies clés) | élevé |
| Devis PDF de bout en bout | les cas « devis » du banc envoient des lignes, pas un PDF | élevé |
| Questions, abandon | solide ; « mets en attente », « plus tard », « j'en sais rien » partaient au cerveau | moyen (corrigé) |
| Contrôle avant l'envoi | partiel (ni quantités, ni lignes en trop) | moyen à élevé |
| État des cases | dispersé (pas un champ unique) | moyen |
| Banc | AUCUNE réponse du cerveau gardée dans le dépôt : les notes n'étaient pas rejouables | élevé (preuve) |

## Étape 2 : journal

1. Attendus T29, C25, T25 REMIS à leur état d'origine (commit 81db16f5), comme demandé par Greg ; rien d'autre ne bouge dans `attendus.json`.
2. « Mets en attente », « plus tard », « j'en sais rien », « je te confirmerai », « à voir » en réponse à une question : case
   abandonnée par le code, sans appel au cerveau (`conversation.ts`, `SAIS_PAS`).
3. Nombres dits : « un mètre quatre-vingts » → 1,80 m ; « huit mètres et demi » → 8,5 m (`lecture/nombres-dits.ts`).
   Test : `packages/domain/test/passe-lancement-nombres-et-attente.test.ts`.
4. Banc rejouable sans IA : `apps/api/test/passe-lancement/outils/serveur-banc.sh` (`rejeu` ou `agents`), réponses du cerveau
   gardées dans `apps/api/test/passe-lancement/memoire/` ; rejeu strict `CERVEAU_REJEU=1` (une réponse absente = échec noté).
5. Check « Boutique » : dépendances à failles montées (`@vercel/blob` 3, `zod`), audit à 0, 103 tests verts.

## Journal, suite (1er janvier 2027, après-midi)

Mesures du banc, cerveau et lecteur de devis JOUÉS PAR DES AGENTS (pas la vraie IA), avant corrections :

| Banc | Cas | Note |
|---|---|---|
| Historique (anciens attendus T25, T29, C25 gardés) | 179 | 9,61 |
| Historique, cas avec devis relus par un lecteur joué | 28 | 9,68 |
| Voix B01 à B40 (nouveau, vérificateur indépendant) | 40 | 9,15 |
| Devis difficiles D01 à D20 (nouveau) | 20 | 4,50 |

Outils ajoutés : `apps/api/test/passe-lancement/outils/serveur-banc.sh` (`rejeu` ou `agents`),
`cerveau-suivant.sh`, lecteur de devis par fichiers (`src/platform/ai/lecteur-par-fichiers.ts`, tests seulement),
mémoire des réponses dans `test/passe-lancement/memoire/` (rejeu strict : `CERVEAU_REJEU=1`).

En cours : deux développeurs (agents) dans des copies du dépôt (`.claude/worktrees/`), l'un sur la voix et la
conversation, l'autre sur les devis ; à fusionner ici quand ils rendent leur branche, puis rejouer tout le banc.

Défauts réels corrigés hors quantitatif (tests `passe-lancement-stripe-sans-pro-max`, `passe-lancement-suppression-arrete-stripe`) :
- Règle changée : prix Stripe Pro Max exigé en production → exigé seulement si `PRO_MAX=on`.
- Règle changée : supprimer son compte n'arrêtait pas l'abonnement Stripe → arrêté chez Stripe avant l'effacement.
- Règle changée : `CRON_SECRET` facultatif en production → obligatoire (l'API refuse de démarrer sans lui).
- Boutique : vérification GitHub rouge (npm audit) → `@vercel/blob` 3, `zod` 4.6.

Pas encore fait : étapes 3, 4, 5 ; vérificateur ligne par ligne ; preuve à la vraie IA (à préparer, jamais lancée).

## Journal, suite (1er janvier 2027, soir) : étape 2 fusionnée et mesurée

Les deux développeurs ont rendu leur travail, fusionné et poussé (commit 4bf40acc, suites moteur 2 976, serveur 1 325, site construit).

Banc complet rejoué en REJEU STRICT (aucune IA, aucune réponse manquante ; cerveau et lecteur joués par des agents lors de l'enregistrement) :

| Banc | Avant | Après |
|---|---|---|
| 239 cas | environ 9,2 | 9,90 (justesse 9,90, guidage 10,00) |
| Devis difficiles D01 à D20 | 4,50 | 9,85 (18 à 10 ; D02 à 9, D09 à 8) |
| Voix B01 à B40 | 9,15 | 9,80 (35 à 10 ; B08, B13, B14, B22 à 9, B10 à 6) |

Contrôles durs : 0 blocage, 0 doublon, 0 pente, 0 liste changée au retour. Deux passages de suite : mêmes notes, sauf W04 tombé une fois en « panne » (délai de 20 s dépassé, machine chargée par les testeurs) ; rejoué seul quatre fois : stable. À repasser machine au calme.

Cas sous 10, tous sur leur attendu (AUCUN attendu modifié) :
- Anciens attendus gardés à la demande de Greg : T25, T29, C25 ; même contradiction pour G07, K06, P06 (abergement sans dimensions : règle du 28 décembre contre « une feuille par cheminée »). À trancher par Greg.
- Attendus jugés faux, preuve : B10 (attendu 4 650 ardoises ; moteur 5 054 = (89,08 m² × 49,2 + noues 12 m × 0,5 m² × 49,2 + faîtage 55 + égout 80) × 1,05 ; l'attendu oublie noues et rang de faîtage) ; B08, D02 (rives droites ET gauches : deux lignes, l'attendu n'en admet qu'une) ; B13 (crochets à agrafe et à pointe) ; B14 (tuiles canal courants et couverts) ; B22 (question du format interdite par l'attendu, exigée par B17) ; D09 (l'interdit « chevron » attrape le nom du produit « crochets de gouttière sur chevron »).

Outil du rejeu : script de la session (`rejeu-complet.sh`, à ranger dans `test/passe-lancement/outils/`). Attention : un ancien serveur de banc resté ouvert sur le même port fausse le rejeu (cas à 0, « relation user does not exist »).

Sécurité (agent attaquant, local) : aucune faille bloquante ni importante. Mineur corrigé : nom de fichier d'un devis déposé. Non prouvé en local : limites de débit (coupées sur le banc).

En cours : étape 3 (deux testeurs sur une pile locale, ports 3000 et 4000, base `baticlair_recette`) ; vérificateur indépendant (45 cas recalculés à la main, rapport dans le scratchpad).

## Reprise (1er janvier 2027, 19 h 20 UTC)

- En ligne : 4bf40acc (site et API). À revérifier : parcours e2e parts 2 et 4 du check GitHub.
- En local, pas poussé : d546083a (journal, `outils/rejeu-complet.sh`) et ce point de reprise.
- Pas encore relu ni committé : les modifications RGPD dans `apps/api/src/modules/privacy/` et `test/rgpd-droits.test.ts` (agent juriste arrêté en route). Relire, lancer le test, puis committer.
- Agents arrêtés par la limite d'usage, à relancer : recette artisan, recette négoce et admin, vérificateur indépendant, juriste RGPD.
- Reste : étape 3 (rapports des testeurs, corrections), étape 4 (code mort), étape 5 (RGPD, limites de débit, vitesse, accessibilité), étape 6 (checklist), LIBRE dans COORDINATION.md, rapport final.
- Serveurs locaux de recette (ports 3000 et 4000) à arrêter à la fin.
- Greg (1er janvier 2027, soir) : une valeur technique se cherche sur le web (fiches fabricants, source notée) ; en cas de doute, Mobiiz pose la question à l'artisan (à boutons), jamais à Greg. À appliquer à l'entourage de cheminée sans dimensions (T25, T29, C25, G07, K06, P06).

## 2 janvier 2027 : fin de la passe

- Fusionné : nettoyage du code mort, corrections des recettes négoce (7) et artisan (B1, G1 à G9), question de la souche de cheminée, erreurs du vérificateur, RGPD.
- Banc : 9,92 sur 10 (justesse 9,94, guidage 9,98), 239 cas, deux rejeux stricts identiques, 0 manque. Cerveau joué par des agents, PAS par la vraie IA.
- Cas sous 10 : T25, T29, C25, C22, B08, B10, B13, B14, B22, D02, D09. Aucun attendu modifié. C22 : l'attendu veut « Tuiles · 100 » sans modèle, la règle du 25 décembre dit « à préciser », sans nombre : la règle est suivie.
- Limite de débit prouvée en ligne : un compteur par visiteur, aussi à travers le site.
- Parcours rouge de GitHub (« feuilles de zinc ») : le test rechargeait la page pendant que la fiche rendait son étape d'historique ; test corrigé, 10 sur 10.
- Voix : « Enlève un angle » et « Enlève le mastic » se perdaient ; corrigé.
- Reste à prouver : la vraie IA (`apps/api/scripts/preuve-vraie-ia.sh`, 8,90 $ au plus, sur accord), un vrai iPhone, Firefox et Edge.

## Petits restes corrigés (2 janvier 2027)
- Cheminée 40 × 40 : 1 feuille comme « Je ne sais pas » ; tasseaux : la ligne dit pourquoi ils sont comptés ; D09 : les 29 crochets étaient justes (14 m de gouttière), seule l'étiquette « quantité à préciser » était fausse ; commande groupée dans « Envoyés », jamais notée si l'e-mail ne part pas ; image 1 du guide refaite.

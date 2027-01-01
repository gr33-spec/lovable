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

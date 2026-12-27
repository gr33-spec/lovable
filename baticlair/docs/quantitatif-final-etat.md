# Quantitatif conversationnel : état (Greg, 27 décembre 2026)

> Reprise : lire ce fichier. Branche de travail `claude/admiring-thompson-6mgyze` ; mise en ligne sur `claude/saas-achat-artisans-prompt-1lyihx` (site de test) quand « CI BatiClair » est verte. Verrou posé dans `banc-quantitatif/COORDINATION.md`. Vraie IA : 10 $ au plus, comptés ici avant chaque lancement.

## Ce qu'il y avait entre ses mots et la réponse

| Couche | Aide ou bride | Décision |
|---|---|---|
| Modèle vocal avec sa consigne et son outil | bride (deux cerveaux) | la voix écoute et lit, rien d'autre |
| Dictée remise au propre (un appel), puis rangement | bride (un résumé) | retirée du chemin : le cerveau reçoit ses mots |
| Cerveau : 60 consignes, 7 outils, jusqu'à 6 allers-retours | bride (lent, contradictoire) | une consigne courte, un seul appel, il parle d'abord et remplit ensuite |
| Fil limité à 16 messages coupés à 600 caractères | bride (oublis) | toute la conversation |
| Relances, recentrages, trois réponses à côté, phrases réécrites par le code | bride | retirés du chemin |
| Étape « questions » avant la liste, façonnage obligatoire | bride (bloque) | la liste vit dès le premier mot, aucune question obligatoire |
| Relecture du code (rien d'inventé, unités), moteur | aide | gardés |

## Architecture

1. L'oreille (`voix-realtime`) écoute et transcrit ; la bouche (`lecteur-voix.ts`, `POST /v1/voix/phrase`) lit le texte écrit, et lui seul. 2. Le cerveau (`packages/domain/src/conversation/`) reçoit ses mots, toute la conversation, la fiche et les trous ; il répond, puis écrit ses gestes ligne par ligne ; le code les vérifie. 3. Le moteur recalcule la liste ; le code pose UNE question par trou, une seule fois.

## Étapes

1. [fait] Cerveau en un appel, gestes, carnet des questions.
2. [fait] Route en continu `POST /v1/quantitatifs/parler`, un seul chemin (voix, texte, photo, devis).
3. [fait] Règles de Greg : zone de vent jamais, tuiles, arrondis, mots du métier, phrases interdites.
4. [fait] Écran : conversation à gauche, tableau en direct à droite ; « Mon chantier » sur téléphone.
5. [en ligne, mesuré ; l'objectif d'une seconde n'est tenu que par le premier petit mot] Voix : un petit mot de la même voix dès qu'il se tait (`lib/accuses-voix.ts`), réponse lue phrase par phrase.
6. [texte fait] Banc : 10/10 partout au dernier passage sauf T09 et L13 (corrigés, testés sans IA) ; S01 à S11 rejoués sans IA, 10/10. Reste : la voix et GPT, sur le site de test.
7. [fait] CI verte, en ligne (6e346013), mesures vocales, vidéo. Reste : comparer GPT (sa clé n'est pas sur GitHub), remesurer la voix après les dernières corrections (budget de 10 $ presque atteint).

## Les cerveaux comparés (32 cas : T01 à T19, N01 à N04, G01 à G09)

| Cerveau | Note | Sous 9 | Première phrase (moyenne, pire) | 32 cas |
|---|---|---|---|---|
| Sonnet 5.5 (gardé) | 9,9 | T09 (corrigé) | 0,94 s, 3,5 s | environ 0,35 $ |
| Opus 5.6 | 9,59 | T17, G01 | 1,24 s, 8,9 s | 0,58 $ |
| Sonnet 5.6 | 9,34 | T17, G01, G08 | 1,95 s, 7,1 s | 0,36 $ |
| GPT | pas comparé : sa clé n'est que dans Vercel, le banc tourne sur GitHub | | | |

## Dépense réelle (plafond 10 $)

| Quand | Quoi | Coût |
|---|---|---|
| 27/12 | Bancs r1 à r5 et une erreur (ancien banc parti avec) | 5,45 $ |
| 27/12 | Banc complet r6 (302 tours) | 1,20 $ |
| 27/12 | Opus 5.6 et Sonnet 5.6, 32 cas chacun | 0,94 $ |
| 27/12 | Première mesure vocale (8 tours) | 0,1 $ |
| 27/12 | Conversations K01 à K06 | 0,33 $ |
| 27/12 | Quatre mesures vocales de plus (6 conversations, environ 50 tours chacune, et une seule rejouée) | 1,2 $, plus environ 0,2 $ de transcription et de lecture |
| Total | | environ 9,4 $ (plafond 10 $ : plus de rejeu réel sans l'accord de Greg) |

## Trouvé et corrigé en rejouant

- Volige sous l'ardoise sans surface : celle du toit. Deux toits dits d'un coup : chacun garde ses pans et ses cotes.
- « Je sais pas » à une précision (traitement des liteaux) effaçait les liteaux et recomptait les tuiles : le compte reste.
- Recouvrement des tuiles canal : plus demandé (15 cm, ⓘ).
- Le suivi disait « Ta liste se prépare » jusqu'à 15 s après la liste : relu tout de suite.

- La voix ajoutait des phrases à elle (« Pour calculer cela, il faut mesurer… ») : c'était un modèle de conversation. Elle n'est plus qu'un lecteur.
- « Vas-y, mets-les » ajoutait aussi des oublis jamais dits (angles, cuvettes) : seulement ceux qu'il a entendus.
- « Les descentes font trois mètres » répondait à « Combien d'angles ? » (3 angles) : une phrase qui parle d'une autre pièce va au cerveau.
- « Trois boîtes de vis » s'écrivait « Boîtes de vis · 3 boîtes » : « Vis · 3 boîtes ».

## Le délai mesuré à la voix (dernier passage, 50 tours, vrai navigateur, vraie voix, site de test)

| | Moyenne | Médiane | 95 % sous | Pire |
|---|---|---|---|---|
| Premier son de Mobiiz (« Ok. », « D'accord. ») | 0,64 s | 0,64 s | 1,42 s | 2,38 s |
| Début de la vraie réponse | 3,8 s | 3,5 s | 7,2 s | 7,5 s |

- Le délai d'une réponse : fin de phrase vue 0,6 s, écrite 1,1 s, cerveau 1,1 à 1,4 s, voix 0,7 à 0,9 s. L'objectif d'une seconde n'est tenu que par le premier petit mot.
- Même liste à la voix et par écrit : 3 conversations sur 6. Les autres viennent d'un mot mal transcrit d'une voix de synthèse (« 4 m² » pour « quatre-vingts », « lucarnes marocains » pour « Velux MK zéro quatre »).
- Corrigé APRÈS ce passage, pas encore remesuré à la vraie voix : une voix qui tarde plus de 1,2 s est demandée une seconde fois ; son propre « D'accord. » ne retient plus la réponse ; la question soufflée à la transcription est retirée de ses mots ; une réponse courte mal entendue (« Une salle » pour « Une seule ») est redemandée au lieu d'être oubliée.
- Rythme : le chantier se raconte sans être coupé ; dès qu'une question est posée, sa réponse part après 0,6 s de silence.

## La passe sans dépense (27 décembre 2026, soir) : vitesse, même liste à la voix et à l'écrit

Aucun appel réel à Anthropic ni à OpenAI : rejeu des 212 phrases déjà transcrites, chronomètres locaux, doubles de test. **Les gains ci-dessous sont ATTENDUS, PAS MESURÉS en vrai.**

| Étape (46 réponses chronométrées avant) | Avant (moyenne) | Corrigé | Attendu |
|---|---|---|---|
| Sa phrase est finie | 0,58 s | 0,42 s de silence après une question (0,6 avant) ; s'il reprend, la suite part avec | 0,40 s |
| Ses mots s'écrivent (OpenAI) | 0,47 s | rien à gagner dans notre code | 0,45 s |
| Attente chez nous | 0,50 s (pire 3 s) | son propre « D'accord. » ne retient plus rien ; droits lus pendant l'ouverture du chantier | 0,1 s |
| Le cerveau écrit sa première phrase | 1,05 s | 16 derniers messages au lieu de tout le fil (la fiche garde tout) ; consigne déjà en cache | 1,0 s |
| Sa phrase devient un son | 1,57 s (médiane 0,87, pire 4,3) | le son part du serveur avec la phrase (plus d'aller-retour) ; doublé après 1,2 s ; questions habituelles gardées toutes prêtes | 0,7 s ; 0,1 s pour une question gardée |
| **La vraie réponse** | **3,8 s** | | **environ 2,6 s ; environ 1 s quand le code répond seul** |

- L'objectif d'une seconde (pire 1,5 s) ne sera donc PAS tenu quand le cerveau doit comprendre : écoute, cerveau et voix prennent déjà deux secondes chez les fournisseurs. Pour descendre encore : une autre voix ou une autre transcription, à comparer au banc.
- Un modèle plus rapide pour « C'est noté » : pas nécessaire, le code répond déjà seul à ces répliques, sans modèle.
- Notre serveur, mesuré en local avec des doubles sans délai (`MESURE=1`, `voix-avec-la-phrase.test.ts`) : 31 ms entre la phrase reçue et la première réponse écrite. Le calcul de la liste (50 à 125 ms) se fait après la parole.
- Mots et nombres (`mots-entendus.ts`) : 23 phrases sur 212 changeaient de sens ; 14 sont remises d'aplomb (« Cimetre de bande », « La vautige dit par 200 », « C'est à l'oignon », « sans modéliste »…), 2 se font confirmer (« 4 m² », « 420 m² » pour quatre-vingts), les autres sont redemandées ou partent au cerveau. La transcription reçoit en plus l'écriture des nombres et des communes.
- Un nombre qui ne tient pas avec le toit (`nombre-incoherent.ts`) : « Ton toit fait 80 ou 4 m² ? », deux boutons, une fois ; rien n'est calculé avant.
- Les 2 phrases sans réponse : « Et les pointes. », jetée parce qu'une télé était crue allumée ; « Une seule. » écrit « Une salle », jetée comme incompréhensible. Les deux passent ; toute phrase dite à sa force et illisible reçoit « Je n'ai pas bien entendu. Tu me le redis ? », même quand la transcription tombe en panne.

## Le banc vocal complet, prêt, PAS LANCÉ

- 22 conversations, 153 phrases (environ 230 avec les réponses), six timbres, 8 conversations avec télé, radio et bruits de chantier ; chaque conversation est rejouée par écrit et les deux listes comparées.
- Coût estimé : 2,5 $ (jusqu'à 3,8 $) : cerveau 1,75 $ (Anthropic), écoute 0,35 $ et voix 0,45 $ (OpenAI). Chaque partie s'arrête à 1,20 $. Relire l'estimation sans rien dépenser : `node scripts/conversation-reelle.mjs cout`.
- Une commande, après recharge et avec l'accord de Greg : `baticlair/apps/web/scripts/banc-vocal/lancer.sh`. Environ vingt minutes, quatre parties en même temps.

## Anciens chemins du serveur : retirés

- `/v1/quantitatifs/:id/dire`, `/v1/quantitatifs/dictee/au-propre`, l'ancien cerveau à outils, la compréhension de la fiche par IA, les relances guidées et leurs bancs : supprimés (environ 3 000 lignes). Tout passe par `/parler`, boutons du contrôle avant envoi compris (sans IA). Preuve : `apps/api/test/ancien-cerveau-supprime.test.ts`.
- Trouvé en route, corrigé : après un retrait, l'article ajouté ensuite prenait le repère d'un autre, et des lignes pouvaient disparaître de la liste enregistrée (`repere-libre-apres-un-retrait.test.ts`).
- Corrigés aussi : « 2 feuilles » de rive remplacées par la longueur calculée ; une rive ou une gouttière déduite du toit ne suivait plus le rampant corrigé ; « gouttière bandeau avec les crochets » disparaissait sur un toit d'ardoises (`conversation-rien-perdu-27-decembre.test.ts`).

## Reste

- Les pans dits un par un (« le pan nord fait 8 m ») ne passent plus par la conversation : à reprendre.
- Un message hors sujet (la météo) part au cerveau, qui recentre : environ un demi-centime, avant il était écarté par le code.
- Lancer le banc vocal après recharge, et un essai de Greg sur son iPhone : aucun gain de cette passe n'est mesuré en vrai.
- L'examen des 5 dictées et ses 16 constats (`examen-final-2026-12-27.md`) : pris par la session « SaaS achat artisans » dès la ligne LIBRE.

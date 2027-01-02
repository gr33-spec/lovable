# Le banc du quantitatif (passe avant lancement)

239 cas de couvreur breton, un compte neuf par cas (`scenarios/<id>.json`, attendus dans `attendus.json`) :

- `T` (30 dictées), `P` (17 devis), `S` (11 saisies à la main) : la première passe (24 décembre 2026) ;
- `L` (19 cas « artisan perdu ou brouillon ») et `A` (9 cas « ajouts et corrections ») : la passe 2 ;
- `C` (36 conversations), `K` (6 conversations mesurées), `G` (11, sessions réelles de Greg), `N` (4, rien de redemandé), `F` (7, fixations), `V` (5, Velux retirés du toit) ;
- `E` (5 dictées de l'examen final), `W` (5, les mêmes en morceaux), `M` (14 chantiers dictés en morceaux) ;
- `B` (40 cas à la voix) et `D` (20 devis difficiles) : la passe avant lancement (1er janvier 2027).

## Rejouer tout le banc sans IA (aucune dépense)

Les réponses du cerveau et les lectures de devis sont gardées dans `memoire/` (une réponse par fichier, sous l'empreinte du texte envoyé au cerveau). Avant tout : `service postgresql start`.

- `bash outils/rejeu-complet.sh <nom>` : serveur en rejeu strict, les 239 cas, puis la note. Résultats dans `$DOSSIER_BANC` (défaut `/tmp/banc-mobiiz`) : `<nom>/` (`<id>.mesure.json`, `<id>.fin.json`, `notes.json`), `<nom>-notes.txt`, `<nom>-cerveau/manques.jsonl`. `PORT=` change le port (4400 par défaut), `PARALLELE=` le nombre de cas joués en même temps (6).
- Un « manque » : le texte envoyé au cerveau a changé (une question de plus, une phrase de Mobiiz retouchée) et sa réponse n'est pas en mémoire ; le tour échoue et le cas n'arrive pas au bout. Une note basse avec des manques ne dit rien du moteur : il faut d'abord jouer les réponses.
- Jouer les réponses absentes : `MODE=agents bash outils/rejeu-complet.sh <nom>` ; chaque réponse absente est demandée dans `$DOSSIER_BANC/<nom>-cerveau/<n>.demande.json` (la consigne réelle est dans `consigne.txt`) et attend `<n>.reponse.txt` (15 minutes au plus). `bash outils/cerveau-suivant.sh <dossier>` donne la demande suivante à un agent. Celui qui joue le cerveau suit la consigne à la lettre et ne regarde jamais l'attendu du cas ; la réponse est gardée dans `memoire/`. On rejoue ensuite en strict jusqu'à « manques: 0 ».
- `bash outils/serveur-banc.sh rejeu|agents <dossier>` : le serveur seul (port 4100, base `baticlair_banc`), pour jouer quelques cas avec `scripts/banc-conversation.mjs`.
- Sur une petite machine (4 cœurs), 6 cas à la fois font parfois expirer une transaction de la base (« Un souci de mon côté », un cas au hasard pas arrivé au bout, sans manque) : ce n'est pas le moteur. `PARALLELE=3` donne deux rejeux identiques (2 janvier 2027 : 9,92, 0 manque, mêmes listes).
- Jamais d'appel à une vraie IA par ces outils (les clés sont retirées de l'environnement). La preuve à la vraie IA : `bash apps/api/scripts/preuve-vraie-ia.sh`, seulement avec l'accord de Greg.

## Les deux premières passes (86 cas)

- les 58 de la première passe : 30 dictées (T), 17 devis (P), 11 saisies à la main (S) ;
- passe 2, 17 cas « artisan perdu ou brouillon » (L01 à L17) : débutant qui ne dit presque rien (ardoise, tuile, zinc, « je dois refaire un toit »), pressé à la voix, fautes et désordre, chiffres qui se contredisent, change d'avis, ne sait pas une mesure, répond à côté, voix puis photo puis devis, chantier mixte, dépannage, gros chantier, informations manquantes ;
- passe 2, 8 cas « ajouts et corrections » (A01 à A08) : retour le lendemain, fiche corrigée à la main ou par la conversation, devis déposé puis corrigé, gestes à la main puis conversation, ajout redit, retrait à la main.

## Les fichiers

- `scenarios/<id>.json` : ce que l'artisan écrit ou dit. `attendus.json` : la liste d'un vrai couvreur (`attendu`), les lignes tolérées (`admis`), les fausses (`interdits`), les questions (`questions_max`, `questions_interdites`), le calcul écrit (`calcul`) et ce qui se discute (`ambigu`).
- `pieces/` : les pièces jointes des cas (deux devis PDF et une photo de notes, inventés ; `python3 fabriquer.py` les refait).
- `valider.mjs` : le contrôle à sec (JSON, attendus, expressions, pièces, huit phrases au plus), sans serveur ni IA.

## Jouer, noter

- Jouer : `node scripts/banc-conversation.mjs <dossier> <api> test/passe-lancement/scenarios/*.json`, puis noter : `node scripts/noter-passe.mjs <dossier>` (écrit `<dossier>/notes.json`).
- À la vraie IA : workflow « Vraie lecture », `conversation`, `dossier=test/passe-lancement/scenarios`, `chantiers=T01,P02,…` (un motif vaut pour plusieurs : `L*,A*` = les 25 nouveaux, `*` = tout), `budget` (plafond vérifié avant chaque appel). Le coût est dans `cout.txt`, les notes dans `notes.txt` et `notes.json`.
- Sans IA, sur sa machine : `bash test/faux-couvreur/serveur.sh` (port 4100), puis le pilote. Le serveur d'essai lit par le code : les cas qui demandent le cerveau (changement d'avis, artisan perdu) n'y arrivent pas au bout ; il sert à éprouver le pilote, pas à noter.
- Les crochets de gouttière non dits sont une case « Suggestions » (règle du 18 novembre) : tolérés, jamais exigés.

## Un scénario (passe 2 : `etapes`)

Les 58 premiers cas gardent leur forme (`phrases`, `reponses`, `lignes`, `pdf`…). Un cas de la passe 2 décrit la discussion pas à pas :

```json
{ "id": "A05", "genre": "dictee", "commune": "Guingamp", "canal": "voix", "tours_max": 8,
  "reponses": [{ "si": "qualit", "valeur": "Espagne 1er choix", "dire": "premier choix" }],
  "sinon": { "dire": "je sais pas" },
  "etapes": [
    { "dire": "ardoise 32 22 sur 100 m2 à Guingamp", "canal": "texte" },
    { "repondre": [{ "si": "longueur", "suite": [{ "dire": "je sais pas trop" }, { "dire": "à peu près 10 m" }] }] },
    { "piece": "../pieces/photo-zinguerie.jpg" },
    { "corriger": { "ligne": "^crochets?.*agrafe", "quantite": 9 } },
    { "ajouter": { "libelle": "Baguettes de soudure étain", "quantite": 2, "unite": "pièces" } },
    { "fiche": { "cle": "surface", "valeur": 90 } },
    { "quitter": true },
    { "verifier": { "lignes": [{ "motif": "^goutti", "quantite": 4 }], "absents": ["^closoir"], "sansDoublon": true } }
  ] }
```

- `dire` : une phrase par la barre (`canal` : `voix` ou `texte`, envoyé au serveur seulement s'il est écrit ; `pendant: true` : la phrase suivante part sans répondre aux questions).
- `reponses` et `repondre` : les règles de l'artisan. Une règle vaut pour une question de l'écran (elle lit « identifiant texte ») et pour une question que Mobiiz pose en clair dans la discussion (« mobiiz message boutons »). `valeur` touche un bouton, `dire` répond en toutes lettres ; les deux : le bouton à l'écran, les mots dans la discussion ; `suite` : une réponse différente à chaque fois que la question revient. Sans règle : « Je ne sais pas » à l'écran, `sinon` dans la discussion (rien si absent).
- `piece` : une photo ou un devis dans la même discussion (`POST /v1/quantitatifs/:id/pieces`, champ `file`).
- `corriger`, `ajouter` : les gestes à la main sur la liste (`/corrections` : `fixer_quantite`, `renommer`, `retirer_article`, `ajouter`). `provisoire: true` : un geste que la suite du scénario change exprès.
- `fiche` : un champ de la fiche chantier, trouvé par son libellé (`GET` puis `PATCH /v1/quantitatifs/:id/fiche`, contrat `docs/contrat-discussion-chantier.md`).
- `quitter` : le pilote oublie tout (dernier message, questions passées, identifiant), retrouve le quantitatif par le chantier, compare la liste, compte les messages de la discussion et les champs de la fiche (`<id>.reprise`).
- `verifier` : un contrôle en route, gardé dans le résultat du cas.
- Une route pas encore livrée répond 404 : l'étape est notée « non jouée » (`nonJoue`), le cas continue et la note le dit (« joués en partie »).

Le pilote garde, par cas : `<id>.fil.jsonl` (la discussion, avec le canal et les boutons), `<id>.mesure.json` (`posees` : chaque question et sa réponse ; `tours` : tout, dans l'ordre ; `verifs` ; `nonJoue`), `<id>.manuel` (les gestes à la main), `<id>.reprise`, `<id>.fin.json` (l'écran final).

## Les notes

Trois chiffres par cas dans `notes.json` : `note` (celle de la première passe, inchangée, pour comparer), `justesse` et `guidage`.

**Justesse** (10 au départ) : ligne attendue absente -2 ; quantité hors tolérance -2 ; à préciser -1 ; nom incomplet -2 ; ligne interdite -2 ; lignes pas demandées -1 chacune (3 au plus) ; doublon -2 ; geste à la main écrasé -3 ; contrôle en route manqué -1 ; liste différente au retour le lendemain -3.

**Guidage** (10 au départ) :

| Critère | Retrait |
|---|---|
| Plus de questions que `questions_max` (la relance après une réponse à côté ne compte pas) | -1 par question, 3 au plus |
| Question dont la réponse était déjà donnée (`questions_interdites`) | -1 |
| Même question reposée (permis une fois après une réponse à côté) | -2 |
| Même question trois fois ou plus : blocage | -4 |
| Deux questions dans le même message | -1 |
| Question de plus de 140 caractères (la phrase qui finit par « ? ») | -0,5 |
| Choix fermé (« … ou … ? ») sans boutons | -0,5 |
| Réponse en toutes lettres à une question de l'écran, laissée sans un mot de Mobiiz | -1 |
| Pas arrivé au bout (pas de liste calculée) | guidage plafonné à 3 |

**Contrôles durs**, par cas et au total : `fausse` (ligne prête à quantité fausse ou inventée), `ligneInventee` (interdite ou pas demandée), `doublons`, `manuelEcrase`, `verifsRatees`, `repriseDifferente`, `boucle`. Le résumé donne la justesse et le guidage moyens, les cas sous 9 et sous 8 (la plus basse des deux notes), ceux qui ne sont pas arrivés au bout et ceux joués en partie.

Une formule de fin de Mobiiz (« Autre chose ? ») n'est pas comptée comme une question.

## Cas dictés en morceaux (1er janvier 2027)

`W01` à `W05` : les 5 dictées de l'examen (`E01` à `E05`) dites en plusieurs fois ; même liste attendue. `M01` à `M14` : chantiers dictés en 3 à 6 morceaux, dans le désordre, avec des corrections et des annulations. Attendus écrits par un vérificateur qui n'a pas vu le code.

Preuve à la vraie IA en une commande (crédit rechargé) : `bash apps/api/scripts/preuve-vraie-ia.sh`.

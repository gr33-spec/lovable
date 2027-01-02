# Le quantitatif par la fiche chantier (29 novembre 2026)

Demande de Greg, après son test à la voix du 29 novembre : une IA qui comprend l'artisan, et un quantitatif toujours
juste, quelles que soient l'entrée et le nombre de corrections.

## 1. Audit : comment c'est construit aujourd'hui

- **Le moteur est sain.** Il calcule toute la liste à partir de deux choses : les lignes (celles du devis, ou celles
  de la dictée) et les réponses (`param:pente`, `param:longueur_rampant`…). Il ne fait jamais appel à l'IA. Une
  réponse passe devant ce qui est écrit dans les lignes. Exemple vérifié : « rampant 5 m » écrit, puis 7 m donné en
  réponse, donne 101 ml de bobine. C'est la même liste qu'un chantier dicté directement avec 7 m.
- **Ce qui casse, c'est la conversation sur la liste** (`QuantitatifsService.dire`). Une phrase y est lue par le
  lecteur de consignes de l'assistant (`interpreter`), qui ne connaît que trois gestes : retirer une ligne de la
  liste, changer une quantité de la liste, ajouter un article. Le reste est ajouté comme un article. « Finalement, la
  pente est à 45° » devient ainsi une ligne « Finalement la pente est à 45° », envoyée telle quelle au négoce. D'où
  les trois défauts de Greg :
  1. la phrase dictée part brute au négoce ;
  2. des articles en double, parce que la phrase est relue comme une nouvelle dictée ;
  3. des unités fausses, parce qu'une quantité est changée sur la ligne de liste au lieu de la mesure de l'ouvrage.
- **La dictée oubliait la pente.** « Pente 30° » était collé aux mots de l'ardoise, mais le calcul ne le lisait pas :
  il gardait 45° et des crochets de 10 cm au lieu de 13.
- **Rien ne vérifiait la liste avant l'envoi**, à part les interdits du moteur et l'obligation que tout soit vert.

## 2. Ce que je garde

- Le moteur, ses règles et le banc de calcul (99 sur 99), sans aucun changement.
- La lecture des devis, la remise au propre de la dictée (mots du métier) et le rangement des lignes par ouvrage.
- Les questions, les suggestions, « Dit par toi », les + / −, le PDF.

## 3. Le plan

1. **La fiche chantier**, seule source de vérité :
   - les éléments, c'est-à-dire chaque ouvrage ou article dit ou écrit, avec ses mots et sa mesure ;
   - les données : pente, zone, rampant, format, qualité et les réponses aux questions, une valeur par clé du moteur ;
   - les articles calculés que l'artisan a retirés.
   La liste se calcule TOUJOURS depuis la fiche, en entier, par le moteur.
2. **Toute phrase devient des modifications de la fiche**, jamais des lignes de liste :
   - changer une donnée ;
   - changer la mesure d'un élément ;
   - changer ses mots, par exemple « en 2e choix » ;
   - ajouter un élément ;
   - retirer un élément ou un article.
   L'IA traduit la phrase. Le code relit chaque modification : la clé doit exister, la valeur doit être une valeur
   permise et l'élément doit être dans la fiche. Sans IA (coupée, en panne, budget atteint), un lecteur en code fait
   le même travail sur les phrases courantes.
3. **Mobiiz redit ce qu'il a compris en une phrase**, écrite par le code d'après les modifications validées : « Compris :
   pente 45° au lieu de 30°. Je recalcule. » En cas de vrai doute, il pose UNE question à boutons et ne touche à rien.
4. **Le moteur recalcule toute la liste** à chaque modification. Les + / − et « Ajouter un article » restent des
   ajustements manuels, marqués « Dit par toi ».
5. **Un contrôle final** passe avant tout envoi. Il vérifie qu'il n'y a :
   - aucune ligne en texte brut ;
   - aucune ardoise ni tuile comptée en m² ;
   - aucun doublon ;
   - aucun format refusé par la pente ;
   - qu'une seule surface par couverture.
   Sinon, l'envoi est refusé, avec la raison, et Mobiiz revient aux questions.

## 4. La preuve : le banc conversationnel

- 16 conversations par le devis, le texte et la voix (avec des fautes de dictée), avec des corrections en cours de
  route : la pente, un retrait, un ajout, « 7 m pas 5 m », le 2e choix, un format… La dictée de Greg du 29 novembre
  en fait partie.
- Pour chacune : la liste finale attendue, ligne par ligne. Elle doit être la même que celle de la fiche corrigée
  donnée directement.
- Chaque conversation passe deux fois : avec le lecteur en code, et avec la réponse de l'IA écrite à l'avance, comme
  les lectures de devis enregistrées. Aucun appel IA réel en test.

## 5. Ce qui est fait (29 novembre 2026)

> RÈGLE CHANGÉE (27 décembre 2026) : la conversation passe par `POST /v1/quantitatifs/parler` (`packages/domain/src/conversation/`). Le format
> `comprendre-ia.ts`, le prompt `fiche_chantier`, `ComprehensionService` et `QuantitatifsService.dire` cités ci-dessous sont supprimés.

- Moteur : `packages/domain/src/fiche-chantier/`, avec quatre fichiers :
  - `fiche-de-chantier.ts` : la fiche, la vue, la relecture, l'application, la phrase « Compris » et un tour de conversation ;
  - `comprendre.ts` : le lecteur en code ;
  - `comprendre-ia.ts` : le format de l'IA et son dossier ;
  - `controle-final.ts`.
- Prompt `fiche_chantier` v1 (`ia/prompts/fiche.ts`). Modèle : Sonnet 5.5 depuis le 23 décembre 2026, avant Opus 5.5 (`AI_COMPREHENSION_MODEL`), allumé avec `ASSISTANT_IA`. Coût : environ 1,5 centime par phrase.
- Serveur :
  - `ComprehensionService`, avec son double de test `FakeComprehenseur` ;
  - `QuantitatifsService.dire` ;
  - `TakeoffService.ficheDuQuantitatif`, `enregistrerLaFiche` et `controle` ; le contrôle est appelé à la validation.
- Écran :
  - l'assistant de la liste envoie au serveur ce qu'il ne sait pas faire lui-même ;
  - la discussion des questions prend une correction (« finalement… ») pour une consigne ;
  - les choix d'un doute se disent dans le fil.
- Un seul chemin : toutes les phrases de l'assistant de la liste passent par la fiche ; « Annuler » remet la fiche d'avant la phrase.
- Une info déjà donnée n'est jamais redemandée : vérifié sur chaque conversation du banc (cas réel : « 54 m² » dit, surface redemandée).
- Contrôle final : doublons et « une seule surface » ne portent que sur ce que l'artisan a dit ou ajouté (lignes `voix:` et `ditN:`) ; les lignes du devis restent telles qu'écrites.
- Tous les chemins d'envoi passent par le contrôle : validation, « Envoyer une partie », envoi et renvoi à un négoce, PDF téléchargé. Un envoi bloqué montre la carte « À régler avant l'envoi » (question et boutons) sur la liste ; les choix d'un doute sont de vrais boutons.
- Banc conversationnel : 23 conversations, 97 tests verts. Serveur : 7 tests. Banc du calcul : 99 sur 99.

À faire ensuite :

- la dictée exacte de Greg du 29 novembre à mettre au banc.

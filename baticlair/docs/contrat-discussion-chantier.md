# Contrat : la discussion du chantier et sa fiche (lot A1, Greg, 24 décembre 2026)

« Une discussion = un chantier = une fiche chantier = un quantitatif. » Ce document est le contrat entre le serveur et
l'écran. Tout est sous `/v1/quantitatifs/:id` (session de l'artisan, isolation par entreprise : un identifiant d'une autre
entreprise répond 404). Le moteur calcule, l'IA ne fait que remplir la fiche ; rien n'est inventé.

Pour rouvrir une discussion telle qu'elle a été laissée, trois lectures suffisent :

1. `GET /v1/quantitatifs/:id?ecran=1` (ou `GET /v1/quantitatifs?projetId=…&ecran=1`) : la liste, la phase
   (`questions`, `calcul`, `resultat`) et, en phase `questions`, la question en attente (`questions[0]`, calculée par le
   serveur à chaque lecture).
2. `GET /v1/quantitatifs/:id/discussion` : les messages.
3. `GET /v1/quantitatifs/:id/fiche` : la fiche chantier, rubrique par rubrique.

## 1. `GET /v1/quantitatifs/:id/discussion`

Paramètres facultatifs : `limite` (1 à 200, 100 par défaut), `avant` (identifiant d'un message : rend les messages plus
anciens que lui).

```json
{
  "messages": [
    { "id": "…", "de": "artisan", "canal": "voix", "texte": "Réfection ardoise 32×22, 2 pans de 60 m²", "date": "2026-12-24T21:03:11.000Z" },
    { "id": "…", "de": "mobiiz", "canal": "systeme", "texte": "Tes crochets : quelle longueur ?", "date": "…" },
    { "id": "…", "de": "artisan", "canal": "texte", "texte": "10 cm", "date": "…" },
    { "id": "…", "de": "artisan", "canal": "devis", "texte": "Devis envoyé", "piece": { "nom": "devis.pdf", "type": "application/pdf" }, "date": "…" },
    { "id": "…", "de": "artisan", "canal": "main", "texte": "Modifié à la main : Rampant 10 m → 8 m", "date": "…" }
  ],
  "total": 5,
  "plusAnciens": false
}
```

- Du plus ancien au plus récent. `plusAnciens` : il en reste avant le premier rendu (rappeler avec `avant` = son `id`).
- `de` : `artisan` ou `mobiiz`.
- `canal` : `voix`, `texte`, `photo`, `devis`, `main` (modification à la main : fiche ou ligne de la liste), `systeme`
  (ce que dit Mobiiz).
- `piece` : seulement pour un document ou une photo (`nom`, `type` MIME) ; le fichier lui-même n'est jamais dans le message.
- Ce qui est gardé : la première description (ou le document) qui a créé le quantitatif ; chaque phrase de l'artisan et la
  réponse de Mobiiz (`/dire`, y compris un message hors sujet et « l'IA n'est pas disponible ») ; chaque question répondue à l'écran des questions (la question en message de Mobiiz, la
  réponse en message de l'artisan ; une réponse renvoyée à l'identique n'est pas gardée deux fois, une réponse changée
  remplace l'ancienne ; « Je ne sais pas » pour une question laissée) ; chaque modification à la main. Les questions
  fermées en silence au calcul ne font pas de message.
- Les messages vivent aussi longtemps que le quantitatif et partent avec lui (registre RGPD, ligne 39).

## 2. `POST /v1/quantitatifs/:id/dire`

Corps : `{ "texte": "…", "canal": "voix" | "texte" }` (`canal` facultatif, `texte` par défaut). Même réponse qu'avant
(le quantitatif, `message`, `boutons`, `annulable`). Le canal devient l'origine des données que cette phrase pose dans la
fiche. `POST /v1/quantitatifs` avec `dictee` accepte le même `canal`.

## 3. `GET /v1/quantitatifs/:id/fiche`

```json
{
  "metier": "roofing",
  "rubriques": [
    {
      "cle": "toit",
      "titre": "Toit",
      "champs": [
        { "cle": "mesure:voix:1", "libelle": "Surface", "valeur": "120", "unite": "m²", "origine": "voix", "modifiable": true, "element": "Couverture ardoise 32x22" },
        { "cle": "param:nb_pans", "libelle": "Pans", "valeur": "2", "affichee": "Deux pans", "origine": "voix", "modifiable": true, "choix": [{ "valeur": "1", "libelle": "Un pan (monopente)" }, { "valeur": "2", "libelle": "Deux pans" }] },
        { "cle": "param:longueur_rampant", "libelle": "Longueur du rampant", "valeur": "10", "unite": "m", "origine": "voix", "modifiable": true, "choix": [{ "valeur": "5.5", "libelle": "Jusqu'à 5,5 m" }, { "valeur": "8", "libelle": "5,5 à 8 m" }, { "valeur": "10", "libelle": "Plus de 8 m" }] }
      ]
    }
  ],
  "manques": [{ "cle": "param:qualite_ardoise", "libelle": "Ton ardoise : 1er choix, 2e choix, ou NF (type Cupa) ?" }]
}
```

- Les rubriques et leur ordre viennent des données du métier (couverture : Chantier, Toit, Matériau, Rives, Faîtage, Noues,
  Arêtiers, Zinguerie, Accessoires), jamais du code commun ; un métier sans rubriques déclarées a celles de sa fiche
  (ouvrage principal, points singuliers, évacuation, autres). Une rubrique vide n'est pas rendue.
- Seulement ce que la fiche contient : ce qui est dit, écrit, lu ou modifié, et les valeurs par défaut que le moteur
  utilise et affiche (`origine: "defaut"`). Rien n'est inventé ; ce qui se déduit (la longueur d'un pan) n'est pas un champ.
- Un champ :
  - `cle` : à renvoyer tel quel au `PATCH`. `param:…` (une donnée), `mesure:<élément>` (la mesure d'un élément : surface,
    longueur, nombre), `mots:<élément>` (les mots d'un élément : type, format), `chantier:commune`.
  - `valeur` : la valeur brute (celle du `PATCH`) ; `affichee` : la même, comme on la dit, quand elle diffère (« Deux
    pans », « Espagne 1er choix »). Une mesure (10 m) n'a jamais d'`affichee` : montrer `valeur` et `unite`, jamais la
    fourchette d'un bouton.
  - `element` : sur `mesure:` et `mots:`, les mots de l'élément concerné (« Gouttière zinc »), pour le dire à l'écran.
  - `unite` : absente quand il n'y en a pas.
  - `origine` : `voix`, `texte`, `photo`, `devis`, `main`, `defaut`. Une réponse à une question (`/reponses`) est
    `texte`. Un quantitatif d'avant le 24 décembre 2026 n'a pas d'origine gardée : ce qui vient d'un devis déposé est
    `devis`, le reste `texte`. Une valeur que le moteur déduit (longueur du faîtage d'après la surface et le rampant)
    est `defaut`.
  - `modifiable` ; `choix` (boutons) quand la donnée en a ; un nombre hors des boutons reste permis pour une donnée chiffrée.
- `manques` : ce que le moteur attend encore pour calculer (ses questions ouvertes), dans l'ordre où il les pose. On y
  répond comme avant, par `POST /v1/quantitatifs/:id/reponses` (question `engine:<cle>`) ou par une phrase (`/dire`).
- Limite connue : le moteur n'a pas de pans nommés (« le pan nord »). La fiche porte le nombre de pans, la longueur du
  rampant et la surface ; « le rampant fait 8 m, pas 10 » se comprend, « le pan nord fait 8 m » non.

## 4. `PATCH /v1/quantitatifs/:id/fiche`

Corps : `{ "cle": "param:longueur_rampant", "valeur": "8" }` ; `valeur: null` retire (une donnée revient à sa question ou à
sa valeur par défaut ; sur `mots:<élément>`, l'élément quitte la fiche).

- Même chemin qu'une correction dite : la modification est relue par le code (`validerModifications`), appliquée à la
  fiche, la liste est recalculée en entier par le moteur.
- Réponse 200 : le quantitatif (comme `GET /v1/quantitatifs/:id`, `?ecran=1` accepté), avec `message` (« Modifié à la
  main : Longueur du rampant 10 m → 8 m », « Retiré à la main : Faîtage ») et `annulable: true` (la correction
  `annuler_fiche` rend la fiche d'avant). Le message est aussi gardé dans la discussion (`canal: "main"`). L'origine du
  champ devient `main`. La `phase` peut repasser à `questions` si la modification ouvre une question.
- Une virgule décimale est acceptée (« 7,5 »). `chantier:commune` prend le nom de la commune (pas de `null`).
- Refus : 404 pour une clé qui n'est pas un champ de la fiche ni une donnée du chantier ; 400 `validation_failed`
  (`valeur`) pour une valeur que le code refuse (texte dans un nombre, vide, champ non modifiable, `null` sur une mesure).
  Rien n'est changé après un refus.

## 5. Les modifications à la main de la liste (`POST /v1/quantitatifs/:id/corrections`)

Inchangé pour l'écran. En plus : chaque geste (quantité, nom, ajout, retrait, remise, validation) laisse un message
`main` dans la discussion (« Modifié à la main : Faîtières, 20 pièces », « Ajouté à la main : 2 pièces Bâche de
protection »), sauf `annuler_fiche` et une suggestion refusée. Une quantité fixée à la main reste après une phrase, une
réponse ou un `PATCH` de la fiche ; une ligne ajoutée à la main reste une seule fois (l'IA la voit dans la liste calculée
qu'elle reçoit, elle n'est jamais un élément de la fiche). Le dernier mot de l'artisan gagne : s'il redit ensuite la
quantité de cette même ligne (« mets 15 sacs de colle »), c'est elle qui vaut.

## 6. Tests

`apps/api/test/discussion-chantier.test.ts` (API), `packages/domain/test/fiche-structuree.test.ts` (rangement, origines).

## 7. Une photo ou un devis ajouté à la même discussion (lot A2) : `POST /v1/quantitatifs/:id/pieces`

Multipart, champ `file` (PDF, JPEG, PNG ou WebP ; 15 Mo au plus) ; `?ecran=1` accepté. Jamais un second quantitatif :
la pièce est lue (mêmes lecteurs, mêmes quotas et budget qu'une lecture normale ; un devis PDF est anonymisé avant
d'être gardé et lu), puis FUSIONNÉE par le code dans la même fiche ; la liste est recalculée en entier par le moteur.
La lecture se fait dans la requête (pas d'état « en cours » à suivre).

Réponse 200 : le quantitatif (comme `GET`), plus :

```json
{
  "message": "Devis lu : j'ai ajouté Fenêtre de toit 78x98. Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ?",
  "boutons": ["Je garde 33×23 (devis)", "Je garde 32×22 (ce que tu m'as dit)"],
  "annulable": true,
  "piece": { "nom": "devis.pdf", "type": "application/pdf", "nature": "devis" },
  "ajoutees": [{ "libelle": "Fenêtre de toit 78x98", "quantite": "2", "unite": "u" }],
  "conflits": [{ "libelle": "Format", "element": "Couverture ardoise 32x22", "ancienne": "32×22", "nouvelle": "33×23",
                 "question": "Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ?",
                 "boutons": ["Je garde 33×23 (devis)", "Je garde 32×22 (ce que tu m'as dit)"] }],
  "proposees": []
}
```

- `piece.nature` : `devis` (PDF), `liste` (photo d'un devis ou d'une liste, lue comme un document), `chantier` (photo de
  chantier), `autre` (rien d'utile).
- Fusion, par le code : un élément déjà dans la fiche (même ouvrage) n'est jamais ajouté deux fois ; même valeur = rien ;
  une donnée qui manquait (une mesure, un format) est complétée ; le reste est ajouté (`ajoutees`, origine `devis`).
- CONFLIT (même donnée, autre valeur : format, mesure, matière, donnée du chantier) : rien n'est écrasé. Chaque conflit
  devient UNE question à deux boutons, posées une à la fois. La question en attente est dans tout DTO du quantitatif :
  `conflit: { "question": "…", "boutons": ["…", "…"], "restants": 1 }` (absent quand il n'y en a pas). On y répond :
  - au doigt : `POST /v1/quantitatifs/:id/reponses` avec `{ "reponses": [{ "question": "conflit", "valeur": "<le libellé du bouton>" }] }` ;
  - par une phrase : `POST /v1/quantitatifs/:id/dire` (« garde le devis », « 32×22 », le libellé d'un bouton).
  La réponse rend `message` (« C'est noté : je garde 33×23. » puis la question suivante s'il en reste) et `boutons`.
  Une autre phrase dite entre-temps ne perd pas la question : elle est reposée à la fin de la réponse.
- Une PHOTO DE CHANTIER ne mesure rien : ce qui s'y voit et n'est pas déjà dans la fiche est PROPOSÉ (`proposees`, des
  noms, jamais une quantité ni une dimension), rien n'est ajouté ; `boutons` : « Oui, ajoute-les » / « Non, rien »
  (même mécanique que `conflit`, même clé `conflit` pour répondre). Ajoutés sur le « oui » : origine `photo`, sans mesure.
- Discussion : un message de l'artisan (`canal` `devis` ou `photo`, `piece { nom, type }`), puis la réponse de Mobiiz,
  écrite par le code d'après la fusion (jamais un chiffre libre de l'IA).
- Refus : 404 (quantitatif d'une autre entreprise), 400 `validation_failed` (pas de fichier), 422 `unreadable_document`,
  `analysis_failed` (lecture en échec : rien n'est changé), `abonnement_requis` / `analysis_quota_reached` (quota),
  409 `conflict` `{ etat: "en_cours" }` (le premier devis est encore en lecture).

UN CHANTIER = UN QUANTITATIF : `POST /v1/quantitatifs` (PDF, `documentId` ou `dictee`) avec le `projetId` d'un chantier
qui a déjà son quantitatif et sa discussion, et `POST /v1/projects/:id/liste`, ne créent plus un second quantitatif :
ils passent par la même fusion et rendent le MÊME quantitatif (même `id`), avec les champs ci-dessus (une dictée passe
par `/dire`). `POST /v1/quantitatifs` avec des `lignes` (partenaires) n'est pas changé.

## 8. Les versions après l'envoi (lot A2)

Tout DTO du quantitatif porte :

```json
"version": {
  "numero": 2,
  "envoyeeLe": "2026-12-24T10:00:00.000Z",
  "modifieeDepuisEnvoi": true,
  "negoces": ["<supplierId>"],
  "changements": [
    { "type": "ajoutee", "libelle": "Fenêtre de toit 78x98", "apres": { "quantite": "2", "unite": "u" } },
    { "type": "retiree", "libelle": "Faîtières", "avant": { "quantite": "20", "unite": "u" } },
    { "type": "quantite", "libelle": "Crochets inox", "avant": { "quantite": "3", "unite": "boîtes" }, "apres": { "quantite": "4", "unite": "boîtes" } }
  ]
}
```

- Avant tout envoi : `{ "numero": 1, "modifieeDepuisEnvoi": false, "negoces": [], "changements": [] }`.
- Le premier envoi aux négoces est la version 1 (`envoyeeLe`). Tout changement de la liste après un envoi (discussion,
  main, pièce jointe) ouvre la version suivante : `numero` = dernière version envoyée + 1, `modifieeDepuisEnvoi: true`,
  `changements` = l'écart calculé par le code entre la liste envoyée et la liste du moment (avant → après). Revenir à
  la liste envoyée referme la version (plus d'écart).
- La discussion, `/dire`, `/pieces`, `PATCH /fiche` et `/corrections` restent permis après l'envoi (la liste validée
  repasse en brouillon, à revalider avant l'envoi de la mise à jour). La demande déjà envoyée n'est jamais touchée.
- ENVOYER LA MISE À JOUR : la route habituelle, `POST /v1/projects/:id/price-requests` (`supplierIds` = `version.negoces`
  pour les mêmes négoces), puis l'envoi habituel. Le serveur voit l'écart et marque la NOUVELLE demande : champs
  `version` (numéro) et `miseAJour: { version, changements: ["Ajouté : …", "Retiré : …", "Quantité : … 3 → 4 boîtes"] }`
  sur la demande (`PriceRequestView`) ; l'objet du mail commence par « Mise à jour (version 2) », le mail et le PDF disent
  que c'est une mise à jour et listent les changements en tête. Toutes les règles d'envoi valent (5 négoces, un circuit,
  contrôle final, mail qui doit partir). Sans écart avec la liste envoyée (un négoce ajouté, « envoyer le reste »), la
  demande garde la version en cours et n'est pas marquée.

Tests : `apps/api/test/pieces-meme-fiche.test.ts`, `apps/api/test/versions-apres-envoi.test.ts`,
`packages/domain/test/fusion-de-piece.test.ts`, `packages/domain/test/versions-de-liste.test.ts`.

## 9. Précisions d'implémentation (lot A2, 24 décembre 2026)

- `POST /v1/quantitatifs/:id/pieces` répond 200 ; `piece.type` est le type MIME (`application/pdf`, `image/jpeg`…),
  comme `piece.type` des messages de la discussion. Refus : 400 sans fichier, 422 `unreadable_document` (ni image ni
  PDF), 404 pour le quantitatif d'une autre entreprise. Le même PDF envoyé deux fois : « Ce devis est déjà dans ta
  fiche : je n'ai rien changé. », rien de relu ni décompté.
- `POST /v1/quantitatifs/:id/reponses` avec `{ question: "conflit", valeur: "<libellé du bouton>" }` : 400 si aucun
  conflit n'attend ou si la valeur n'est pas un des boutons.
- Un conflit resté sans réponse revient à la fin de la réponse de Mobiiz au tour suivant de `/dire` (`message` finit
  par sa question, `boutons` = ses deux boutons, `conflit` présent dans le DTO).
- UN CHANTIER = UN QUANTITATIF : `POST /v1/quantitatifs` (PDF, `documentId`, `dictee`) avec `projetId`, et
  `POST /v1/projects/:id/liste`, sur un chantier qui a déjà un quantitatif avec sa discussion, répondent avec CE
  quantitatif (même `id`) : la pièce y est fusionnée (réponse de `/pieces`), la dictée y est une phrase de plus
  (réponse de `/dire`). Les lignes d'un partenaire (clé API) et les quantitatifs d'avant la discussion : inchangés.
- Versions : aucune migration ; la version, la liste figée et la mise à jour vivent dans le contenu figé de la demande
  (`price_request.packet` : `version`, `liste_figee`, `mise_a_jour`). `version.changements[].avant|apres` sont des
  objets `{ quantite, unite }`.
- LA RELANCE GUIDÉE (`/dire`) : quand une question du moteur attend et que l'artisan répond à côté ou « je sais pas »,
  `message` = « J'ai déjà : … Il me manque juste ça : <question> … », puis « Plus simplement : … », et à la troisième
  fois « Pas de souci, je laisse cette question de côté… » suivi de la question suivante ; `boutons` = les choix de la
  question et « Je ne sais pas » (le renvoyer par `/dire` laisse la question aussitôt). Une question laissée n'est plus
  reposée par la discussion. Test : `apps/api/test/relance-guidee.test.ts`.

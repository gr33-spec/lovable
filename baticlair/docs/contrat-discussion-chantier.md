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
  réponse de Mobiiz (`/dire`) ; chaque question répondue à l'écran des questions (la question en message de Mobiiz, la
  réponse en message de l'artisan ; une réponse renvoyée à l'identique n'est pas gardée deux fois, une réponse changée
  remplace l'ancienne) ; chaque modification à la main.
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
        { "cle": "mesure:1:1", "libelle": "Surface", "valeur": "120", "unite": "m²", "origine": "voix", "modifiable": true },
        { "cle": "param:longueur_rampant", "libelle": "Longueur du rampant", "valeur": "10", "unite": "m", "origine": "texte", "modifiable": true },
        { "cle": "param:nb_pans", "libelle": "Nombre de pans", "valeur": "2", "affichee": "2 pans", "origine": "voix", "modifiable": true, "choix": [{ "valeur": "1", "libelle": "1 pan" }, { "valeur": "2", "libelle": "2 pans" }] }
      ]
    }
  ],
  "manques": [{ "cle": "param:longueur_crochet", "libelle": "Tes crochets : quelle longueur ?" }]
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
  - `valeur` : la valeur brute (celle du `PATCH`) ; `affichee` : la même, comme on la dit, quand elle diffère.
  - `unite` : absente quand il n'y en a pas.
  - `origine` : `voix`, `texte`, `photo`, `devis`, `main`, `defaut`.
  - `modifiable` ; `choix` (boutons) quand la donnée en a ; un nombre hors des boutons reste permis pour une donnée chiffrée.
- `manques` : ce que le moteur attend encore pour calculer (ses questions ouvertes), dans l'ordre où il les pose.

## 4. `PATCH /v1/quantitatifs/:id/fiche`

Corps : `{ "cle": "param:longueur_rampant", "valeur": "8" }` ; `valeur: null` retire (une donnée revient à sa question ou à
sa valeur par défaut ; sur `mots:<élément>`, l'élément quitte la fiche).

- Même chemin qu'une correction dite : la modification est relue par le code (`validerModifications`), appliquée à la
  fiche, la liste est recalculée en entier par le moteur.
- Réponse : le quantitatif (comme `GET /v1/quantitatifs/:id`), avec `message` (« Modifié à la main : Longueur du rampant
  10 m → 8 m »), aussi gardé dans la discussion (`canal: "main"`). L'origine du champ devient `main`.
- Refus : 404 pour une clé qui n'est pas un champ de la fiche ; 400 `validation_failed` (`valeur`) pour une valeur que le
  code refuse (texte dans un nombre, zéro, pente hors bornes).

## 5. Les modifications à la main de la liste (`POST /v1/quantitatifs/:id/corrections`)

Inchangé pour l'écran. En plus : chaque geste (quantité, nom, ajout, retrait, remise) laisse un message `main` dans la
discussion. Une quantité fixée à la main reste après une phrase, une réponse ou un `PATCH` de la fiche ; une ligne ajoutée
à la main n'est jamais doublée par la conversation (l'IA la voit dans la fiche).

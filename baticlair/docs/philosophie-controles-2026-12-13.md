# Avertir sans imposer : inventaire des règles qui bloquent (13 décembre 2026)

Demande de Greg du 13 décembre 2026 (capture iPhone : ardoise 32×22 à 20°, « il faut 25° au moins », « minimum 24.23 ° »,
crochets « 60 m² »). Règle fondamentale : **avertir sans imposer, calculer sans inventer, suggérer sans oublier, bloquer
uniquement ce qui ne peut pas être calculé correctement.**

Les six cas de Greg : **A** alerte technique · **D** donnée indispensable manquante · **M** incohérence mathématique ·
**O** oubli probable · **C** choix technique inhabituel · **K** calculable.

| # | Règle | Où (code) | Cas | Avant | Après |
|---|---|---|---|---|---|
| 1 | Pente sous la table du NF DTU 40.11 (ardoise) | `engine.ts` `useTable` ; `roofing.ts`, donnée `pureau` (`horsTable`) | A + K | Ouvrage non calculé : « Pente du toit trop faible (minimum 24.23 °) » ; crochets « Calcul impossible tant que « ardoises »… » | Pente gardée. AUCUNE question (correction de Greg : « on ne demande PAS le pureau ») : pureau déduit du format et du crochet (écrit au devis, sinon la valeur la plus proche des tables), ⓘ « Pureau 8,7 cm, d'après le format et les crochets de 15 cm », « Modifier » rouvre la taille du crochet. Ardoises, crochets, liteaux calculés. Une alerte orange discrète sur les ardoises seulement : « Pente faible pour ce format : vérifie les règles de pose. » [J'ai compris]. Jamais de décimales |
| 2 | Contrôle final « pente_format » | `controle-final.ts` | (retiré) | Envoi bloqué, carte « À régler avant l'envoi » qui redemande la pente (30° / 35° / 45°) | Supprimé. Le cas 1 le remplace |
| 3 | Même problème affiché trois fois | `supply-list.tsx`, `lecture.ts` | — | Carte du haut + bloc « À valider » + un message sur chaque ligne dépendante | La ligne dépendante prend la question de celle dont elle dépend. Pureau laissé sans réponse (« Je ne sais pas ») : UNE seule ligne « Ardoise 32x22 · 60 m² au devis » avec la question et ses boutons |
| 4 | Crochets affichés en m² | `purchase-view.ts`, `controle-final.ts` | M | « Crochets d'ardoise (Ardoises) · 60 m² » | Les crochets attendent la même question que les ardoises ; jamais une ligne de crochets en m² (test du banc) |
| 5 | Format d'ardoise hors table Cupa, venu d'un défaut ou d'une habitude | `engine.ts` `checkAdmissible` | C | Question « non admis ici, quel format ? » sans proposer de garder ; sans autre format admis : ouvrage non calculé | Premier bouton « 32×22 (je garde) » ; sans autre format admis : gardé, calculé par la formule Cupa, dit « estimation » |
| 6 | Format écrit au devis hors table Cupa | `checkAdmissible` | C | Gardé, calculé par la formule, estimation | Inchangé (déjà conforme) |
| 7 | Pente corrigée après coup | `engine.ts` (pureau recalculé à chaque calcul) | K | — | Rien à oublier : le pureau n'est jamais une réponse, il se recalcule (des tables, ou du crochet hors des tables) |
| 8 | Donnée hors des valeurs de la fiche (bornes `range`) | `engine.ts` | M | « hors des valeurs de la fiche : pouvez-vous vérifier ? » | Gardé : la formule du fabricant n'est pas valable hors de ses bornes |
| 9 | Unité incompatible (« 12 kg » pour une longueur) | `engine.ts` | M | Ligne non calculée, raison dite | Gardé |
| 10 | Règle, table ou défaut « en attente de vérification » | `engine.ts` | D | Ligne non calculée (aucune quantité inventée) | Gardé |
| 11 | Calcul qui part d'un autre besoin non calculé | `engine.ts` (`commande.`) | D | « Calcul impossible tant que… » | Gardé, mais la question du besoin d'origine passe sur la ligne (cas 3) |
| 12 | Phrase dite envoyée telle quelle | `controle-final.ts` `texte_brut` | M | Question « Je la retire ? » | Gardé |
| 13 | Pièces comptées en m² ou en mètres | `controle-final.ts` `unite` | M | Question « Je le retire ? » | Gardé |
| 14 | Article en double (dicté) | `controle-final.ts` `doublon` ; `DUPLICATE_LINE` (devis) | M / O | « C'est le même ? » | Gardé |
| 15 | Deux surfaces pour la même couverture | `controle-final.ts` `deux_surfaces` | M | « C'est quoi, la bonne ? » | Gardé |
| 16 | Interdits du test du fournisseur (élément en m², lot / forfait, métal au mètre sans dimension) | `trust/forbidden.ts` | M | Ligne orange, non bloquante (13 décembre) | Gardé |
| 17 | Liste vide | API `empty_list` | M | Rien ne part | Gardé |
| 18 | Lignes à vérifier, points non réglés à l'envoi | `supply-list.tsx` | A | Non bloquant depuis le 13 décembre (« Tout est bon, envoyer », « Envoyer sans ») | Inchangé ; voir « À trancher » |
| 19 | Ardoise fibres-ciment sous 17° | `lecture.ts` (avertissement) | A | Avertissement en haut, non bloquant | Inchangé (déjà conforme) |
| 20 | Amiante | `warning` | A | Avertissement en haut, jamais chez le négoce | Inchangé |
| 21 | Façonnage obligatoire (zinc) | API `faconnage_required` | D | Le calcul entier attend la réponse | Inchangé, voir « À trancher » |
| 22 | Oublis (talons, crochets, liteaux, écran…) | étape « Suggestions » | O | Cases décochées, quantités calculées | Inchangé (déjà conforme) |

## Le mécanisme, pour tous les métiers

Une donnée d'une fiche métier peut porter `horsTable: { question, alerte }`. Quand sa valeur par défaut sort d'une table
(une entrée sous le premier seuil), le moteur ne s'arrête plus : il pose la question, avec en bouton ce que donnerait la
table à sa première ligne, puis calcule avec la réponse et pose l'alerte (une fois par ouvrage, « J'ai compris »). Un seuil
encore affiché ailleurs s'écrit sans décimale (« minimum 24 ° »). Aujourd'hui seule l'ardoise en a besoin : les autres tables
du dépôt commencent à 0.

## À trancher par Greg

1. Ton texte (point 5) demande de pouvoir envoyer une ligne « quantité à préciser ». Règle du 5 décembre en vigueur : un
   point non réglé ne part JAMAIS chez le négoce (« Envoyer sans »). Proposition : un troisième bouton « Envoyer avec
   « quantité à préciser » », qui remet ces lignes dans une section à part du PDF. Pas fait sans ton accord.
2. Façonnage du zinc : il bloque aujourd'hui tout le calcul tant qu'il n'est pas répondu. Proposition : ne bloquer que les
   pièces de zinc.

## Ajouts du 13 décembre 2026 (Greg)

| Question | Avant | Après |
|---|---|---|
| Quel pureau pour tes ardoises ? (pente hors table) | posée une fois | jamais : déduit du format et du crochet, ⓘ |
| Tes arêtiers : en ardoise ou en zinc ? | posée | zinc par défaut, ⓘ (§3, §4) |
| Arêtier à 2 ou 3 biaises ? | posée si ardoise | disparaît avec le défaut zinc (reste si l'artisan dit « en ardoise ») |
| Arêtier zinc : bande de 25 ou de 33 ? | posée | 33 cm par défaut, comme le faîtage zinc, ⓘ |
| Surface du toit ? (« 150 m² ardoise » sans « de ») | redemandée | lue |
| « Complète : un paquet fait combien de m² ? » (« Réfection complète ») | posée | n'existe plus |
| Qualité de l'ardoise, pliage, modèle de gouttière, hauteur des descentes, développé des rives zinc | posées | gardées (aucune valeur par défaut sûre) |

## Après l'envoi et l'alerte (13 décembre 2026)

- L'alerte « Pente faible pour ce format : vérifie les règles de pose. » est un encadré orange discret sur la ligne des ardoises, avec son propre « J'ai compris » ; les valeurs par défaut de la ligne gardent leur ⓘ et leur « C'est bon ». Rien ne bloque l'envoi.
- Une fourniture écrite sans quantité ne disparaît jamais (cas « donnée indispensable manquante ») : elle reste « à préciser » sur sa ligne ; seules les lignes d'en-tête sont repliées.
- Une ligne « à préciser » laissée de côté à l'envoi se voit tout de suite après (« N articles pas encore envoyés », « Les compléter », puis « Les envoyer à mes négoces »).

## Règle de fond (Greg, 13 décembre 2026, soir) : Mobiiz prépare une commande, il ne vérifie pas le chantier

Parcours, tous métiers : lire (devis et paroles), demander seulement ce qui manque au calcul (questions courtes à boutons),
suggérer les oublis (cases), calculer, sans rien inventer. Mobiiz ne vérifie jamais la pente, l'exposition, le bord de mer,
la compatibilité d'un matériau ni les règles de pose. Les contrôles mathématiques restent (unités, doublons, phrase dite
prise pour un article, deux surfaces pour une même couverture) : test API « un vrai défaut mathématique bloque toujours »
(`apps/api/test/fiche-chantier-conversation.test.ts` : validation, envoi d'une partie et PDF refusés).

### Contrôles métier supprimés (avant → après)

| Contrôle | Avant | Après |
|---|---|---|
| Pente faible pour le format d'ardoise | alerte orange « Pente faible pour ce format : vérifie les règles de pose. » + « J'ai compris » | rien ; le pureau se déduit du format et du crochet, ⓘ modifiable |
| Pente d'une ardoise fibres-ciment sous 17° | avertissement en haut de la liste (NF DTU 40.13) | rien |
| Crochet écrit « incohérent » avec le DTU | question « Le devis dit 11 cm, le calcul donne 14 cm. Je garde lequel ? », lignes de crochets bloquées | le crochet écrit est pris tel quel, aucune question |
| Format refusé par la pente (contrôle final) | blocage de l'envoi | déjà retiré le matin, confirmé |
| Exposition du chantier (DTU 40.11) | question « Exposition du chantier ? » | retirée le matin ; valeur prudente (exposé) avec ⓘ |
| Commune demandée pour la zone climatique | « Ton chantier est où ? » à la fin de la discussion | plus dans la discussion : zone prudente (3) avec ⓘ ; la commune se demande à l'envoi, pour la livraison |

### Questions retirées ou changées (avant → après)

| Question | Avant | Après |
|---|---|---|
| Tes arêtiers : en ardoise ou en zinc ? | zinc par défaut (matin) | on suit le devis ou la dictée ; rien d'écrit sur un toit d'ardoises : en ardoise, ⓘ « Arêtiers en ardoise, par défaut » |
| Arêtier à 2 ou 3 biaises ? | posée si ardoise | 3 biaises par défaut, ⓘ ; « 2 biaises » dit l'emporte |
| Développé des rives et bandes zinc (porte-solin compris) | « Développé de la bande zinc ? » (250 à 400 mm, §7) | 33 cm, ⓘ « Calculé avec un développé de 33 cm », modifiable d'un toucher, feuilles recalculées |
| Ton chantier est où ? | posée | retirée de la discussion (voir plus haut) |
| Le devis dit X, le calcul donne Y (crochets) | posée | retirée |

Gardés : la valeur technique indispensable au calcul (zone, exposition, pente, rampant, pureau) prend une valeur par défaut
avec ⓘ ; les questions sans valeur sûre restent (qualité de l'ardoise, pliage, modèle de gouttière et son développé,
hauteur des descentes, nombre de coudes). L'avertissement « amiante » reste (santé, pas une règle de pose).

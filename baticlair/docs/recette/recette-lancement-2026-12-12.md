# Recette de lancement du quantitatif (12 décembre 2026)

Demande de Greg : 30 devis et 10 dictées de recette, passés dans la vraie chaîne à la vraie IA, plafond 3 €. Le quantitatif
est gelé : seulement des corrections.

## Ce qui a été passé

- 40 scénarios fabriqués (`apps/api/test/recette-lancement/`) : ardoise naturelle et fibres-ciment, tuiles, zinc, gouttières
  et descentes, Velux, réfections, petits et gros chantiers ; PDF propre, scanné, photo de travers, manuscrit ; fautes,
  abréviations, mots régionaux, lignes vagues ; 10 dictées dont des corrections en cours de phrase.
- Passés à la vraie IA : 28 sur 40 (R01 à R03, R16 à R30, V01 à V10). Coût : 1,25 $ (sous le plafond de 3 €).
- PAS PASSÉS : R04 à R15. Le premier passage a pris 26 refus « surcharge » chez Anthropic (503) ; le second a été refusé
  « crédit épuisé » (400 « Your credit balance is too low »). Le crédit Anthropic du compte est vide : à recharger, puis
  relancer R04 à R15 (environ 0,60 $).
- Les 28 lectures réelles sont enregistrées (`packages/domain/test/vraie-ia/recette-lancement-12-decembre.jsonl`) et
  rejouées sans IA après les corrections (réponse « premier bouton » à chaque question).

## Critère de lancement

| Critère | Cible | Avant corrections | Après corrections (rejeu des 28) |
|---|---|---|---|
| Envoyable tel quel au négoce | 90 % | 15 / 28 (54 %) | 21 / 28 (75 %) |
| 4 questions au plus | 100 % | 20 / 28 | 23 / 28 |
| Moins de 2 minutes du devis à l'envoi | 100 % | 24 / 28 | 25 / 28 |

Temps estimé = lecture mesurée + 8 s par question + 30 s de relecture de la liste + 20 s d'envoi.

Le critère des 90 % n'est PAS atteint.

## Tableau (une ligne par devis)

| Id | Chantier | Questions (après) | Temps estimé | « À préciser » | Lignes douteuses (raison) | Envoyable tel quel |
|---|---|---|---|---|---|---|
| R01 | Réfection ardoise 85 m², PDF propre | 7 (10 avant) | 2 min 50 | 0 | trop de questions (rampant, crochet devis ≠ calcul, agrafe, pliage, développé des rives, hauteur de descente, exposition) | oui |
| R02 | Tuiles HP10 120 m², scan | 1 | 1 min 15 | 0 | aucune | oui |
| R03 | Réparation 25 ardoises, photo | 1 | 1 min 05 | 0 | « Quelle ardoise ? » redemandée alors que « 32x22 identique » est écrit ; mortier commandé « 3 ml » | non |
| R04 à R15 | (12 devis) | pas passés | | | crédit Anthropic épuisé | pas mesuré |
| R16 | Zinguerie, mots régionaux | 0 | 0 min 55 | 1 | « bardelis » lu comme « Ardoises 8 ml » ; tubes de descente Ø80 en mètres « à chiffrer » | non |
| R17 | Zinc à tasseaux 45 m² + chéneau, scan | 0 | 1 min 05 | 0 | aucune (dév. 50 du chéneau lu, corrigé) | oui |
| R18 | Ardoise sur volige 60 m² | 6 | 2 min 15 | 0 | trop de questions | oui |
| R19 | Velux SK06 sur tuiles, photo | 0 | 1 min 05 | 0 | le raccord reste dans la ligne de la fenêtre (« + raccord pour tuiles ») | oui |
| R20 | Lucarne jacobine zinc + ardoise | 4 (6 avant) | 1 min 55 | 0 | faîtage zinc de lucarne lu comme « Faîtières · 6 pièces » (tuile) | non |
| R21 | Descentes PVC Ø100, manuscrit | 1 | 1 min | 0 | « Tubes en 2 m ou 4 m ? » demandé alors que la fiche a un défaut | oui |
| R22 | Ardoise 70 m² avec fautes, scan | 6 | 2 min | 0 | « crochet inox teinté noir » : le noir est perdu ; trop de questions | non |
| R23 | Tuile plate petit moule 40 m² | 0 | 1 min | 2 | tuile plate et liteaux au m² partent « à chiffrer » (aucune table sourcée pour la tuile plate) | non |
| R24 | Faîtage zinc 14 ml, photo | 1 | 1 min | 0 | aucune | oui |
| R25 | Gouttière nantaise + naissances | 2 | 1 min 25 | 0 | aucune (naissances et nantaise corrigées) | oui |
| R26 | Fibres-ciment 32×22 + Velux CK02, scan | 1 | 1 min 05 | 0 | format 32×22 inconnu en fibres-ciment, forcé à un format de la fiche ; « Crochets antivent d'antivent » en double | non |
| R27 | HP10 + 2 Velux jumelés | 1 | 1 min 05 | 0 | aucune (raccord combiné seul, corrigé) | oui |
| R28 | Noues + arêtier zinc, manuscrit | 2 | 1 min | 0 | aucune | oui |
| R29 | Velux ancien code M04 | 0 | 1 min 05 | 0 | la fenêtre garde « M04 » dans son nom (le raccord dit MK04) | oui |
| R30 | Maison ardoise 140 m² + garage tuiles | 6 | 2 min 30 | 0 | trop de questions | oui |
| V01 | Dictée ardoise 80 → 90 m² | 5 | 1 min 30 | 0 | une question de trop | oui |
| V02 | Dictée tuiles HP10 | 1 | 1 min | 0 | aucune | oui |
| V03 | Dictée zinc joint debout | 3 | 1 min 15 | 0 | aucune | oui |
| V04 | Dictée gouttières (correction) | 1 | 1 min | 0 | aucune (« Perros » n'est plus « Pureau ») | oui |
| V05 | Dictée réparation 30 ardoises | 1 | 1 min | 0 | crochets non ajoutés (la dictée les ajoute d'habitude) | non |
| V06 | Dictée 3 Velux | 0 | 0 min 55 | 0 | aucune | oui |
| V07 | Dictée fibres-ciment, hésitations | 1 (6 avant) | 1 min | 0 | aucune (« fibro » et « 65 m² » compris, corrigé) | oui |
| V08 | Dictée abergement + noue | 3 | 1 min 15 | 0 | deux questions sur la même cheminée (feuilles, puis 1 × 1 m) | oui |
| V09 | Dictée longère (correction surface) | 4 | 1 min 25 | 0 | aucune | oui |
| V10 | Dictée descentes PVC | 0 (2 avant) | 0 min 55 | 0 | aucune (hauteur et coudes dits, corrigé) | oui |

## Corrigé à la cause (défauts revenus plusieurs fois)

- Le modèle et la matière lus au devis s'écrivent dans la désignation : « Gouttière zinc nantaise dév. 40 » (avant :
  « Gouttière dév. 40 »), et donc aussi « Naissances zinc demi-ronde dév. 33 Ø80 », « Colliers de descente zinc Ø80 »
  (R16, R22, R25, R30).
- Développé écrit au devis lu : « goutiere zing 33 », « Gouttière zinc 33 », « dév. 50 » d'un chéneau (R17, R22, R30).
- Raccord de Velux jamais en double : une ligne « Raccord ardoise » écrite est le raccord calculé de la fenêtre ; sa
  couverture (« ardoise ») va au raccord ; l'ancien code « GGL M04 » donne la taille MK04 (R26, R27, R29).
- Commune de l'en-tête du devis : prise du contexte (« Chantier : 22300 Lannion »), noms composés (« Plestin-les-Grèves »),
  nom court (« Lamballe ») ; le correcteur ne touche plus un nom de commune (« Perros » devenait « Pureau »).
- Article écrit seul (« Naissances Ø100, 3 U ») : rangé sur l'ouvrage du devis qui le porte (R25).
- Plus de « un paquet fait combien de m² ? » pour du zinc, des liteaux ou des tuiles : le zinc au m² se commande en feuilles
  de 2 × 1 m (R20) ; le reste part avec sa surface (R23).
- Tuile plate : jamais comptée avec la moyenne des tuiles à emboîtement (483 au lieu de ~2 600) ; elle part à chiffrer (R23).
- Dictée : « ardoise fibro » = fibres-ciment ; « 65 m² » dit seul après une virgule n'est plus perdu ; la même mesure redite
  ne compte qu'une fois ; « descentes PVC de 100 » = Ø100 ; « 2 coudes chacune » = 2 par descente (V07, V10).

## Pas corrigé (liste pour Greg)

- R04 à R15 non passés : crédit Anthropic épuisé (bloque aussi la lecture des devis sur le site de test).
- Tuile plate : aucune table sourcée dans la fiche (il faut les fiches fabricant).
- Fibres-ciment : formats hors fiche (32×22) forcés à un format de la fiche ; « Crochets antivent d'antivent » en double.
- Faîtage zinc d'une lucarne lu comme des faîtières de tuile (R20) ; « bardelis » lu comme des ardoises au mètre (R16).
- Tubes de descente écrits en mètres (« 6 ml ») sans nombre de descentes : « à chiffrer » (R16).
- Crochets « teinté noir » : la teinte est perdue (R22).
- Réparation dictée (« 30 ardoises cassées ») : crochets non ajoutés (V05).
- Mortier commandé au mètre (« 3 ml », R03) ; « Quelle ardoise ? » redemandée sur « 32x22 identique » (R03).
- Gros chantiers d'ardoise : 6 à 7 questions (rampant, exposition, agrafe ou pointe, qualité, pliage, développé des rives).
- Une question du modèle sur une donnée qui a un défaut sûr (« Tubes en 2 m ou 4 m ? », R21).
- La fenêtre garde son ancien code dans son nom (« Velux GGL M04 »), le raccord dit MK04.

## Les 3 profils sur iPhone (Playwright, site construit en local, sans IA)

Même devis d'ardoise pour les trois (lecture simulée du site de test local) : artisan pressé (iPhone 14, réponses par le premier bouton), débutant (« Je ne sais pas » dès qu'il peut), couvreur de 60 ans (iPhone SE, texte agrandi à 125 %). Les trois arrivent à la liste en 13 touchers (environ 25 s en automatique ; à la main, compter 1 min 30 à 2 min). Aucun écran ne déborde, même texte agrandi. Aucun des trois n'a pu envoyer en 5 minutes : bloqués par les 2 points à vérifier.

Où ils hésitent :

1. 8 questions sur ce devis : plus que la limite de 4. Les trois profils font défiler la discussion longtemps avant la liste.
2. Les 2 points à vérifier bloquent l'envoi. Sur les ardoises, la fiche s'ouvre sur « Teinte ? » (ou « Qualité, teinte ? ») alors que la qualité « Espagne 1er choix » vient d'être répondue : question inutile pour une ardoise naturelle. Le script automatique n'a pas réussi à fermer ces points en 5 minutes (le pressé et le senior abandonneraient ici).
3. « Crochets de gouttière havraise, acier galvanisé ou zinc » : bouton « Valider » sans dire ce qui est à valider (le choix acier ou zinc est caché dans le nom).
4. Ligne ouverte des ardoises : trois cases vides « Quantité / Unité / OK » sous la question, sans titre ; le débutant ne sait pas s'il doit les remplir.
5. Le chantier s'appelle « Nouveau chantier » quand le devis ne dit pas la commune.
6. Une bulle jaune « Page 3 : seulement la mention « Bon pour accord » et la signature, rien à acheter. » s'affiche en haut de la liste : du bruit pour l'artisan.
7. Trop petit pour un pouce : « Modifier ma réponse » (52 × 32 px), « Modifier l'hypothèse » (52 × 18 px) ; textes de 10 à 12 px (menu du bas, « Étape 1 sur 4 », étapes « Prix demandés », « Commandé »), et « Étape 1 sur 4 » gris pâle peu lisible sur fond noir.
8. La carte des valeurs courantes (« 2 m, Zinc naturel, 0,65 mm : je garde ? ») arrive au milieu des questions : le senior ne voit pas tout de suite qu'il faut toucher « Oui, c'est bon » plus bas.

Rien de cela n'est corrigé (quantitatif gelé, à trancher par Greg) ; les captures sont dans le dossier de la session.

## Corrections du 13 décembre 2026 (réponses de Greg) et nouveau score

Rejeu à la vraie IA des 40 : lancé le 13 décembre, REFUSÉ par Anthropic (« crédit insuffisant ») sur chaque appel, 0 € dépensé.
Le score ci-dessous est donc recalculé SANS IA, sur les 28 vraies lectures enregistrées le 12 décembre
(`packages/domain/test/vraie-ia/recette-lancement-12-decembre.jsonl`), avec le code corrigé. R04 à R15 restent à passer
dès que le crédit est rechargé.

| Critère | Cible de Greg | 12 décembre | 13 décembre (28 lectures rejouées sans IA) |
|---|---|---|---|
| Envoyable tel quel | 95 % | 21 / 28 (75 %) | 22 / 28 (79 %) ; 25 / 28 (89 %) après un toucher « C'est bon » sur la ligne |
| 4 questions au plus | 100 % | 23 / 28 | 28 / 28 |
| Moins de 2 minutes | 100 % | 25 / 28 | 26 / 28 (R01 ≈ 2 min 25, R30 ≈ 2 min 05 : la lecture elle-même dure plus d'une minute) |

Gros chantier d'ardoise (R01, 85 m²), questions posées :

- Avant (8) : pente, rampant, « devis 10 cm, calcul 14 cm », agrafe ou pointe, pliage des pièces, développé des rives, hauteur d'une descente, exposition.
- Après (4) : « Le devis dit 10 cm, le calcul donne 11 cm. Je garde lequel ? », pliage des pièces, développé des rives zinc, hauteur d'une descente.
- Partis en valeur par défaut avec ⓘ modifiable : pente 45° (Bretagne), rampant jusqu'à 5,5 m, à agrafe avec 1 crochet à pointe sur 5, site exposé (le plus prudent).

Corrigé ensuite (13 décembre 2026) : mortier « 1 sac de 25 kg » calculé sur la mesure (R03) ; « teinté noir » gardé sur les crochets à agrafe et à pointe (R22), « rouge » sur les tuiles et jamais sur l'écran. Reste à trancher par Greg : réparation dictée sans crochets (V05 : « aucun crochet d'office » pour un remaniage ; les proposer en Suggestions ?).

## Rejeu final du 13 décembre 2026 (soir), règle « Mobiiz ne vérifie pas le chantier »

Les 40 (30 devis, 10 dictées) en vraie IA, sans agents, plafond 3 € vérifié avant chaque appel (`BUDGET_IA_JOUR=3`) :
1,45 $ pour 86 appels (run GitHub 49097950504). Corrigés à la cause ensuite (défauts revenus plusieurs fois) : une valeur
par défaut du tiroir n'est plus une ligne orange « à confirmer » (entraxe, bac acier : R01, R02, R12, V02) mais une ⓘ ;
une question du modèle sur un développé de zinc (« developpe_rive », « developpe_du_faitage_zinc » : R18, V05) se range
sur sa donnée, qui a sa valeur par défaut de 33 cm (rejoué sur les lectures enregistrées, sans IA).

Notes sur 10 (justesse, lignes complètes, questions, rien d'inventé). Moyenne 8,3. Sous 8 :

| Chantier | Note | Raison |
|---|---|---|
| R06 | 6 | les ardoises et crochets pour 4 m² autour des Velux manquent |
| R16 | 6,5 | « Bardelis » deux fois sans quantité, tubes en « 6 ml » au lieu de tubes de 2 m |
| R05 | 7 | rive et bande d'égout zinc « à chiffrer » (métal au mètre sans largeur), non rangées sur les bandes zinc |
| R08 | 7 | mortier au « forfait », à chiffrer |
| R12 | 7 | visserie au « forfait » et rives bac acier à chiffrer |
| R14 | 7 | « Ardoises pour rang d'égout · 10 ml » au lieu d'un nombre d'ardoises |
| R19 | 7 | raccord compté deux fois (« Velux + raccord » écrit, plus le raccord calculé) |
| R07 | 7,5 | le faîtage (9 ml) rangé sur les ardoises fibres-ciment |
| R11 | 7,5 | « Tuiles » sans le modèle Romane Sans, valeur moyenne |
| V05 | 7,5 | 30 ardoises sans leurs crochets |

Critère : envoyable tel quel 31/40 (78 %, cible 90 % non atteinte) ; 4 questions au plus 40/40 (moyenne 1,3) ; moins de
2 minutes 40/40 (54 s au plus côté serveur). Profils iPhone (3) : 27 s, 46 s, 28 s jusqu'à l'envoi, 3 questions, note 8,5.

## R04 à R15 à la vraie IA (14 décembre 2026, crédit rechargé, 0,66 $ pour 12 devis)

Lectures enregistrées : `packages/domain/test/vraie-ia/recette-lancement-r04-r15.jsonl` (test `recette-r04-r15.test.ts`). Note sur 10 : la liste envoyable au négoce, le nombre de questions, rien d'inventé.

| Devis | Type | Note | Ce qui reste |
|---|---|---|---|
| R04 | Gouttières et descentes seules | 8 | gouttière 5 × 4 m, 37 crochets, 2 naissances, 4 tubes justes ; colliers non comptés, coudes et talons seulement en Suggestions |
| R05 | Joint debout zinc 60 m² (fautes) | 9 | tout chiffré ; bobine de 500 (zone 3 par défaut, ⓘ) |
| R06 | 2 Velux MK04 sur ardoise | 9 (8,5 avant correction) | « Quelle ardoise ? » reposée après le format : corrigé |
| R07 | Ardoise fibres-ciment 70 m² | 8 | crochets et naissances de la gouttière PVC non comptés |
| R08 | Abergement cheminée + noue | 8,5 | 4 feuilles justes ; la ⓘ ne nomme pas la noue |
| R09 | Ardoise 45 m² (abréviations) | 9 (7 avant correction) | « crochet inox 9 cm » écrit était perdu (crochets à 11 cm) : corrigé |
| R10 | Longère 220 m², croupes, Velux | 9 | tout chiffré (noues comptées dans les feuilles) |
| R11 | Tuile romane 95 m² + PVC | 8,5 | mortier du faîtage scellé absent |
| R12 | Hangar bac acier 300 m² | 9,5 | — |
| R13 | Ardoise 40 m² + lignes vagues | 9 | les trois lignes vagues restent « à chiffrer », jamais envoyées telles quelles |
| R14 | Égout + gouttière PVC | 9 (8,5 avant correction) | « Quelle ardoise ? » reposée : corrigé |
| R15 | Faîtage scellé + chatières | 8 | 36 faîtières (3 au mètre, modèle non dit) au lieu de ≈ 30 ; « Quelle chatière ? » reste ouverte |

Moyenne : 8,7 / 10. Aucune quantité inventée. Questions : 0 à 4 par devis. Temps côté serveur : 8 à 55 s.

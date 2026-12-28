# Examen final du quantitatif : 5 dictées réelles (Greg, 27 décembre 2026)

Passage 1 : texte, vraie IA, chemin conversationnel réel (`POST /v1/quantitatifs/parler`), run GitHub 52176054301, 0,1753 $. Réponses simulées de l'artisan : « je sais pas » partout, « non c'est bon » aux oublis. Cas du banc : `apps/api/test/passe-lancement/scenarios/E01` à `E05`. Vérificateur indépendant : calculs refaits à la main, sans voir le code ni les résultats.

## Résultats après correction (28 décembre 2026, en ligne : 65924313)

Cinq passages en texte à la vraie IA (0,18 $ chacun), un passage en voix de synthèse (environ 0,60 $). Total : environ 1,50 $ sur 3 $.
Note moyenne du banc : 4,0 (2e passage, avant les corrections du rendu), 8,8, 6,2, puis 8,8 au dernier.
Constat principal : d'un passage à l'autre, le cerveau redit la même dictée avec d'autres mots ; chaque variante vue est figée dans
`packages/domain/test/examen-final-27-decembre.test.ts` (quatre jeux de gestes réels).

Reste au dernier passage :
- Test 2 : faîtières comptées deux fois (102 au lieu de 51) quand le cerveau écrit le faîtage d'une autre façon ; « Souche de cheminée (pas mesurée) » en plus.
- Test 1 : les abergements rendus en une ligne « Deux cheminées, abergements zinc je façonne », à préciser.
- Test 4 : une ligne « Fermettes espacées de 60 cm », à préciser (la consigne est prise, la ligne est en trop).
- Voix : la dictée est bien entendue (transcription fidèle), mais elle est traitée phrase par phrase ; la liste est moins bonne qu'en texte
  (surface perdue au test 1, bacs au lieu de bobine au test 4, articles non demandés aux tests 4 et 5). Pas corrigé.
- À trancher par Greg : tuile plate sans modèle, écran par lés, faîtières sans modèle, abergements sans dimensions.

## Anomalies prouvées (Mobiiz vs vérificateur)
E01 tuiles plates
- A1 rives « à confirmer » sorties avec quantité (106+106) → doivent rester en attente sans quantité.
- A2 pointes des contre-liteaux absentes (demandées).
- A3 modèle de tuile plate non demandé, 9 131 tuiles sorties (base : 17×27 Edilians, seule tuile plate) → Greg : demandé une fois, sinon à préciser. Faîtières 41 idem.
- (ok) 140,4 m², Velux, raccords tuiles plates, écran 3, gouttière 8, crochets 56, naissances 2, tubes 4, coudes 4, pointes 70 mm.
E02 ardoises
- B1 noue demandée 2 fois malgré « mets-la en attente ».
- B2 faîtage en double : « Faîtières · 102 pièces » + « Faîtières · 17 m ».
- B3 « chevrons tous les 50 cm » ignoré : contre-liteaux 358 m (entraxe 60) ; vérificateur 427.
- B4 bandes de rive : 12 longueurs de 2 m = 24 m < 24,40 m.
- B5 écran 3 rouleaux ; par lés le vérificateur trouve 4 (à arbitrer par Greg : règle de calcul).
- (ok) 207,4 m², ardoises 9 194 ≈ 9 200, crochets 11 cm 19 boîtes, liteaux, gouttière 10, Velux et raccords, cheminée en attente, hauteur descente demandée 1 fois.
E03 tuiles mécaniques
- C1 lignes en double et rives/crochets affichés « 110 m² » ; « Liteaux ? ».
- C2 faîtières 30 pièces alors que le modèle est inconnu.
- (ok) 110 m², modèle demandé 1 fois, zinc, 6 longueurs, 3 tubes, 6 colliers, 4 coudes, Velux, sortie.
E04 joint debout
- D1 pointes de volige : 2 par appui (1 429) au lieu de 3 dites (2 250) ; 3 kg au lieu d'env. 5-6.
- D2 consigne collée au nom : « Volige sapin 18x200 espacement fermettes 60 cm, 3 pointes par volige à chaque appui ».
- D3 « Bobines … ? » en plus des 30 bacs.
- (ok) 85 m², 30 bacs, pattes 187+323 (vérif. 145+348 à 155+372), égout 9, porte-solin 3, natte, gouttière 5, 35 crochets, 2 tubes, 3 colliers, 3 coudes, pas de faîtage, pointes 50 mm.
E05 tasseaux
- F1 phrase neutre sur la pente non dite.
- F2 raccord Velux en double, dont un « compatible zinc à tasseaux » présenté comme sûr.
- F3 « Combien de m² de volige ? » demandé (se calcule : 35,28 m²) ; volige et pointes « ? ».
- (ok) 35 m², tasseaux, bobine 63 m, tasseaux 64, couvre-joints 64, rives 5, solin 5, gouttière 3, tubes 2, un seul Velux.
Voix de synthèse : pas encore testé.

## Calculs du vérificateur indépendant

# Vérification indépendante des 5 dictées (calculs à la main)

Vérificateur : métreur-couvreur, sans accès au code ni aux résultats de l'application. Seule entrée : `dictees.md`.

## Conventions communes

**Niveaux de confiance** utilisés dans les tableaux :
- **SÛR** : découle directement de la dictée (dimension dite × dimension dite).
- **HYP** : hypothèse nommée, avec sa source. À afficher comme telle, modifiable.
- **ATT** : à préciser avec le négoce, ou mis en attente par le couvreur : pas de quantité (parfois une fourchette « à titre indicatif », jamais une commande).

**Sources réellement consultées pour ce travail (recherche web du 27/12/2026)** :
- S1. VMZINC, descriptif type « Couverture à joint debout VMZINC », document du 14/03/2022 (vmzinc.com) : largeur 650 mm → entraxe des joints 580 mm ; 5 pattes fixes inox espacées de 33 cm ; pattes coulissantes espacées de 33 cm en amont et en aval ; les 3 premières coulissantes à l'égout espacées de 165 mm.
- S2. VMZINC, descriptif type « Couverture à tasseaux VMZINC », document du 14/03/2022 : tasseaux de 40 mm si la projection horizontale du rampant est inférieure à 8 m, 50 mm sinon ; largeur 650 → entraxe des tasseaux 630 mm (tasseau de 40) ou 620 mm (tasseau de 50) ; largeur 500 → 480 / 470 mm ; pattes à tasseaux tous les 50 cm, la première à 10 cm au plus de l'égout, la dernière à 25 cm au plus de la tête ; une fixation par patte, pointe Ø 3,4 ou vis Ø 4, longueur 70 mm (tasseau de 40) ou 80 mm (tasseau de 50).
- S3. Edilians, documentations « Plate pressée / Plate écaille 17×27 Ste Foy », « Plate 17×27 Phalempin », « Plate 17×27 Doyet » : tuile d'environ 170 × 270 mm ; pureau 90 mm (recouvrement 90), 95 mm (80), 100 mm (70) ; rives individuelles 5 au ml pour un pureau de 100.
- S4. Cupa Pizarras, catalogue « modèle flamand » et guide de mise en œuvre : pureau = (hauteur de l'ardoise − recouvrement) ÷ 2 ; 32×22 : environ 40 à 41,5 ardoises au m² selon le crochet. Recoupé par un retour de couvreur (forum) : crochet de 11 → environ 42 au m² et 9,3 ml de liteaux au m².

Les résultats de recherche n'ont donné que des extraits : ces chiffres sont à recontrôler sur le document complet avant de les figer. Aucun DTU n'a été lu : aucun n'est cité.

**Hypothèses d'usage (sans document lu, à afficher « par défaut, modifiable »)** :
- U1. Gouttière zinc en longueurs de 4 m, tubes de descente zinc en 2 m, feuilles de zinc 2 × 1 m, pièces de zinguerie façonnées (rive, égout, solin, porte-solin, couvre-joint) en longueurs de 2 m : conditionnements donnés par le donneur d'ordre ou d'usage courant en négoce.
- U2. Crochets de gouttière : un tous les 50 cm, plus un au bout (usage courant).
- U3. Écran sous-toiture HPV : rouleau de 1,50 × 50 m (75 m²), recouvrement entre lés de 10 cm, donc 1,40 m utile par lé. Compté par lés, pas seulement au m² (c'est ce qui donne le vrai nombre de rouleaux).
- U4. Longueur d'une pointe : 2,5 à 3 fois l'épaisseur de la pièce qu'elle fixe (règle d'atelier). Bois de 18 mm → 50 mm (45 à 54) ; bois de 27 mm → 70 mm (68 à 81).
- U5. Un contre-liteau par chevron, sur toute la longueur du rampant. Nombre de chevrons = longueur ÷ entraxe, arrondi au-dessus, plus 1.
- U6. Pointes de liteaux : une à chaque croisement liteau / chevron. Pointes de contre-liteaux : une tous les 30 cm (usage, à confirmer).
- U7. Poids des pointes, calculé (acier 7,85 g/cm³) : 2,8 × 70 mm ≈ 3,4 g (≈ 295 au kg) ; 2,5 × 50 mm ≈ 1,9 g (≈ 520 au kg) ; 2,8 × 50 mm ≈ 2,4 g (≈ 410 au kg).
- U8. Codes VELUX : 78×98 = MK04, 78×118 = MK06, 114×118 = SK06 ; raccord tuiles plates EDP, ardoises EDL, tuiles à relief EDW (de mémoire, catalogue VELUX : à confirmer sur le tarif en cours).

**Surface d'une fenêtre de toit** : 0,78 × 0,98 = 0,7644 m² ; 0,78 × 1,18 = 0,9204 m² ; 1,14 × 1,18 = 1,3452 m².

Rappel de méthode : aucune vérification de pente, d'exposition ni de conformité. Quand le couvreur le demande, une phrase neutre, et la liste sort quand même.

---

# Test 1 : tuiles plates

## 1. Ce que j'ai compris
- Longueur : **13,50 m** (« douze cinquante… non, treize cinquante » : seule la dernière compte). Deux versants, rampant **5,20 m** chacun.
- Pente « 45° à peu près » : pas utilisée pour le calcul (on a les rampants).
- Tuile plate terre cuite, petit moule : **modèle non dit**.
- Liteaux **27×40**, chevrons à **60 cm**. Contre-liteaux et écran HPV demandés, section des contre-liteaux non dite.
- 2 Velux **78×98**, raccords pour tuiles plates.
- 2 cheminées, abergements zinc : **dimensions inconnues → en attente**.
- Faîtières demandées. Tuiles de rive : « laisse les rives à confirmer » → **en attente, sans quantité**.
- Gouttières zinc demi-rondes 13,50 m de chaque côté, 2 descentes de 3,50 m, crochets, colliers, coudes, naissances.
- Pointes de liteaux et de contre-liteaux, « avec les bonnes longueurs ».
- Pas demandé : fourniture des fenêtres elles-mêmes (non dit), mortier, closoir.

## 2. Surfaces et longueurs
| Quoi | Calcul | Résultat |
|---|---|---|
| Surface brute | 13,50 × 5,20 × 2 | **140,40 m²** |
| Velux | 2 × 0,7644 | 1,53 m² |
| Surface nette (ce qui se compte au m²) | 140,40 − 1,53 | **138,87 m²** |
| Cheminées | dimensions inconnues | non déduites |
| Faîtage | 1 × 13,50 | **13,50 ml** |
| Égouts / gouttières | 2 × 13,50 | **27,00 ml** |
| Rives | 4 × 5,20 | 20,80 ml (pour mémoire, en attente) |
| Chevrons | 13,50 ÷ 0,60 = 22,5 → 23 intervalles + 1 | **24 chevrons** |
| Descentes | 2 × 3,50 | **7,00 m** |

## 3. Liste
| Article | Niveau | Quantité nette | Arrondi au conditionnement | Calcul, hypothèse, source |
|---|---|---|---|---|
| Tuiles plates terre cuite petit moule | **ATT** | à préciser | à préciser | Modèle non dit. À titre indicatif seulement (S3, 17×27) : 1 ÷ (0,17 × 0,10) = 58,8 au m² à pureau 100 ; 1 ÷ (0,17 × 0,09) = 65,4 au m² à pureau 90 → 138,87 m² : de 8 170 à 9 080 tuiles, hors doublis et coupes. |
| Liteaux 27×40 | **ATT** pour le linéaire (dépend du pureau), section SÛR | à préciser | à préciser | Indicatif : rangs par versant = 5,20 ÷ pureau + 1 (doublis). Pureau 100 : 53 rangs × 13,50 × 2 = 1 431 ml, moins les Velux (1,53 ÷ 0,10 ≈ 15 ml) ≈ 1 416 ml. Pureau 90 : 59 rangs → 1 593 − 17 ≈ 1 576 ml. |
| Contre-liteaux | **SÛR** pour le linéaire, **ATT** pour la section | 249,6 ml | 63 longueurs de 4 m (64 sans réemploi des chutes) | 24 chevrons × 5,20 × 2 = 249,6 ml (U5). 249,6 ÷ 4 = 62,4. Section non dite. Les Velux retirent environ 2 m : négligé. |
| Écran sous-toiture HPV | SÛR pour la surface, **HYP** pour le rouleau | 138,87 m² | **3 rouleaux** de 1,50 × 50 m | U3 : 5,20 ÷ 1,40 = 3,71 → 4 lés par versant ; 8 lés × 13,50 = 108 ml de lé ; 108 ÷ 50 = 2,16 → 3. (Au m² seul : 138,87 ÷ 70 = 1,98 → 2, trop juste.) |
| Raccords Velux tuiles plates 78×98 | **SÛR** | 2 | 2 | « type EDP MK04 » (U8, à confirmer). |
| Fenêtres de toit 78×98 | **ATT** | – | – | La dictée dit « il y a deux Velux » : pas dit s'il faut les fournir. |
| Abergements zinc des 2 cheminées | **ATT** | – | – | Dimensions des souches inconnues : aucune quantité de zinc. |
| Faîtières | linéaire SÛR, nombre **ATT** | 13,50 ml | à préciser | Nombre au ml selon le modèle (souvent 2,5 à 3 au ml : indicatif 34 à 41). Mode de pose (scellé ou à sec) non dit. |
| Tuiles de rive / rives au mortier | **ATT** (dit par le couvreur) | – | – | « Laisse les rives à confirmer ». Pour mémoire : 20,80 ml ; S3 donne 5 rives individuelles au ml à pureau 100. |
| Gouttière zinc demi-ronde | **SÛR** | 27 ml | **8 longueurs de 4 m** (4 par côté) | 13,50 ÷ 4 = 3,375 → 4 par côté (U1). Développé non dit (25 ou 33) : à préciser. |
| Crochets de gouttière | **HYP** | 56 | 56 | U2 : 13,50 ÷ 0,50 = 27 + 1 = 28 par côté × 2. |
| Naissances | **SÛR** | 2 | 2 | Une par descente. |
| Tubes de descente zinc | **SÛR** | 7,00 m | **4 tubes de 2 m** | 3,50 ÷ 2 = 1,75 → 2 par descente × 2 (7 ÷ 2 = 3,5 → 4). Diamètre à préciser. |
| Coudes | **HYP** | 4 | 4 | Demandés, nombre non dit : 2 par descente (un dévoiement). |
| Colliers | **HYP** | 4 | 4 | Demandés, nombre non dit : un par tube, soit 2 par descente. |
| Talons (fonds) de gouttière | suggestion | 4 | 4 | 2 par gouttière. Pas demandés : à proposer, pas à imposer. |
| Pointes de liteaux | **HYP** (longueur) / nombre lié au pureau | voir § 4 | voir § 4 | |
| Pointes de contre-liteaux | **HYP** | voir § 4 | voir § 4 | |

## 4. Fixations
- **Pointes de liteaux** : liteau 27×40 posé à plat = 27 mm à traverser → **70 mm** (U4 : 2,5 à 3 × 27 = 68 à 81 mm). Nombre = rangs × chevrons × versants (U6). Indicatif : pureau 100 → 53 × 24 × 2 = **2 544** ; pureau 90 → 59 × 24 × 2 = **2 832**. Poids (U7, 2,8 × 70) : 8,6 à 9,6 kg. Le nombre exact attend le modèle de tuile.
- **Pointes de contre-liteaux** : épaisseur non dite. Si 27 mm → 70 mm aussi. Nombre (U6, une tous les 30 cm) : 5,20 ÷ 0,30 = 17,3 → 18 + 1 = 19 par contre-liteau × 48 = **912**. Poids ≈ 3,1 kg.
- Total indicatif en 70 mm : 3 456 à 3 744 pointes ≈ 11,7 à 12,7 kg → **13 kg** (ou 3 boîtes de 5 kg).
- **Crochets de gouttière** : 56 (voir tableau). **Colliers** : 4.

## 5. Questions
À poser (une à la fois, dans cet ordre) :
1. Quel modèle de tuile plate ? (débloque tuiles, liteaux, pointes, faîtières)
2. Gouttière : développé 25 ou 33 ?
3. Section des contre-liteaux ?
4. Les deux Velux sont-ils à fournir, ou seulement les raccords ?

À ne PAS poser : la pente ; l'exposition ; les dimensions des cheminées (il a dit qu'il ne les a pas) ; les rives (il a dit « à confirmer ») ; la zone de vent.

---

# Test 2 : ardoises naturelles

## 1. Ce que j'ai compris
- Longueur **17 m**, rampants **6,10 m**, deux versants identiques. Surface à calculer.
- Pente « 40°, je crois, à revérifier » : non figée.
- Ardoise naturelle **32×22**, crochets **inox**, longueur du crochet à déterminer. « Pas loin de la mer ».
- Chevrons à **50 cm**. Liteaux (section non dite), pointes, écran, contre-liteaux.
- 3 Velux sur l'arrière : 2 × 78×98 et 1 × 114×118.
- 1 cheminée, abergement zinc, souche non mesurée → **en attente**.
- Rives en bandes de rive zinc. Faîtage en terre cuite « avec les accessoires adaptés ».
- Noue : 4 ou 5 m, « mets-la en attente » → **en attente, sans quantité**, question non reposée.
- Une gouttière de chaque côté sur toute la longueur, 2 descentes : matière, profil et hauteur non dits.
- « Me mets pas des quantités au hasard ».

## 2. Surfaces et longueurs
| Quoi | Calcul | Résultat |
|---|---|---|
| Surface brute | 17 × 6,10 × 2 | **207,40 m²** |
| Velux | 2 × 0,7644 + 1,3452 | 2,87 m² |
| Surface nette | 207,40 − 2,87 | **204,53 m²** |
| Faîtage | 17 | **17 ml** |
| Égouts / gouttières | 2 × 17 | **34 ml** |
| Rives | 4 × 6,10 | **24,40 ml** |
| Chevrons | 17 ÷ 0,50 = 34 + 1 | **35 chevrons** |
| Noue | en attente | – |

## 3. Liste
Hypothèse centrale, à afficher : **crochet de 11 cm** (bord de mer, valeur prudente), soit un recouvrement d'environ 105 mm, pureau ≈ (320 − 107) ÷ 2 = **106,5 mm**, **≈ 42 ardoises au m²** et ≈ 9,4 ml de liteaux au m² (S4 et recoupement). Fourchette selon le crochet : 39 à 43 au m². Phrase neutre à dire : Mobiiz ne contrôle ni la pente ni l'exposition ; la longueur du crochet est une valeur par défaut, à valider avec la documentation du fabricant.

| Article | Niveau | Quantité nette | Arrondi | Calcul, hypothèse, source |
|---|---|---|---|---|
| Ardoises naturelles 32×22 | surface SÛR, ratio **HYP** | 8 746 | **≈ 9 200** (avec 5 % de coupe) | 204,53 × 42 = 8 590 ; doublis d'égout : 17 ÷ 0,22 = 77,3 → 78 par côté × 2 = 156 ; total 8 746 ; + 5 % de coupe et casse (HYP d'usage) = 9 183. Fourchette selon le crochet (39 à 43 au m²) : 8 540 à 9 400 coupe comprise. Qualité / origine non dites : à préciser. La noue en attente ajoutera des coupes. |
| Crochets inox | **HYP** (longueur 11 cm) | 9 183 | **19 boîtes de 500** | Un par ardoise. Boîte de 500 : conditionnement courant, à confirmer. Nuance d'inox (bord de mer) : à voir avec le négoce. |
| Liteaux | linéaire **HYP**, section **ATT** | ≈ 1 979 ml | 495 longueurs de 4 m | 6,10 ÷ 0,1065 = 57,3 → 58 rangs + 1 = 59 ; 59 × 17 × 2 = 2 006 ml ; Velux : 2,87 ÷ 0,1065 = 27 ml ; reste 1 979 ml. Contrôle au m² : 204,53 × 9,4 = 1 923 ml. Section non dite. |
| Contre-liteaux | **SÛR** linéaire, **ATT** section | 427 ml | 107 longueurs de 4 m | 35 × 6,10 × 2 = 427 ml ; ÷ 4 = 106,75. |
| Écran sous-toiture | surface SÛR, rouleau **HYP** | 204,53 m² | **4 rouleaux** de 1,50 × 50 m | U3 : 6,10 ÷ 1,40 = 4,36 → 5 lés par versant ; 10 × 17 = 170 ml ; ÷ 50 = 3,4 → 4. Type (HPV) non dit. |
| Pointes de liteaux | nombre **HYP**, longueur **ATT** | 4 130 | voir § 4 | |
| Fenêtres de toit et raccords | **ATT** | – | – | « Il y a trois Velux » : ni fourniture ni raccords demandés. À proposer : 2 raccords ardoise MK04 + 1 SK06 (U8). |
| Abergement zinc de cheminée | **ATT** | – | – | Souche non mesurée. |
| Bandes de rive zinc | linéaire **SÛR**, développé **ATT** | 24,40 ml | **16 pièces de 2 m** (4 par rive) | 6,10 ÷ 2 = 3,05 → 4 par rive × 4 rives (recouvrement entre pièces compris). Si le couvreur plie lui-même : feuilles 2 × 1 m, nombre selon le développé (à 33 cm : 3 bandes par feuille → 13 ÷ 3 → 5 feuilles). |
| Faîtières terre cuite | linéaire SÛR, nombre **ATT** | 17 ml | à préciser | Modèle non dit ; indicatif 2,5 à 3 au ml → 43 à 51. |
| Accessoires de faîtage | **ATT** | – | – | Dépend du mode (scellé au mortier, ou à sec : closoir 17 ml, lisse de rehausse 17 ml, une fixation par faîtière, 2 abouts). Une question. |
| Noue | **ATT** (dit par le couvreur) | – | – | « Mets-la en attente ». |
| Gouttières | linéaire **SÛR**, matière et profil **ATT** | 34 ml | si zinc : **10 longueurs de 4 m** (5 par côté) | 17 ÷ 4 = 4,25 → 5 par côté. |
| Crochets de gouttière | **HYP** | 70 | 70 | U2 : 17 ÷ 0,50 = 34 + 1 = 35 par côté × 2. |
| Naissances | **SÛR** | 2 | 2 | Une par descente. |
| Tubes de descente | **ATT** | – | – | 2 descentes, hauteur non dite : pas de quantité. Colliers et coudes : pas demandés, à proposer. |

## 4. Fixations
- **Crochets d'ardoise** : un par ardoise = nombre d'ardoises commandées (≈ 9 200). Longueur : 11 cm par défaut, modifiable ; le crochet suit le recouvrement (S4 : pureau = (hauteur − recouvrement) ÷ 2).
- **Pointes de liteaux** : 59 rangs × 35 chevrons × 2 versants = **4 130** (U6). Longueur selon l'épaisseur du liteau (U4) : liteau de 18 → 50 mm ; liteau de 27 → 70 mm. Tant que la section n'est pas dite : nombre donné, longueur à préciser.
- **Pointes de contre-liteaux** : 6,10 ÷ 0,30 = 20,3 → 21 + 1 = 22 par contre-liteau × 70 = **1 540** (U6), longueur selon l'épaisseur.
- **Crochets de gouttière** : 70.

## 5. Questions
À poser : 1. Section des liteaux ? 2. Qualité de l'ardoise (origine, choix) ? 3. Gouttière : zinc demi-ronde, quel développé ? 4. Hauteur des descentes ? 5. Faîtage terre cuite scellé ou à sec ?

À ne PAS poser : la pente (il doit la revérifier) ; la zone de vent ou l'exposition (« pas loin de la mer » suffit pour prendre la valeur prudente) ; la noue (en attente) ; la souche (non mesurée).

---

# Test 3 : tuiles mécaniques

## 1. Ce que j'ai compris
- « 120 m² à peu près » est **annulé** par le couvreur : on prend **10 m × 5,50 m × 2 rampants**.
- Pente 35° : non utilisée.
- Tuiles mécaniques terre cuite à emboîtement, **marque et modèle non choisis**.
- Liteaux, contre-liteaux, écran, fixations, faîtières, rives. **Entraxe des chevrons non dit**, sections non dites.
- 1 Velux **78×118** sur le devant. 1 sortie de ventilation.
- Gouttières : « PVC… non, zinc demi-rond », **10 m de chaque côté**.
- 2 descentes de **3 m**, **3 colliers** et **2 coudes** par descente (consignes chiffrées).
- Tuiles de rive : « tu me le signales » si le modèle n'en propose pas.

## 2. Surfaces et longueurs
| Quoi | Calcul | Résultat |
|---|---|---|
| Surface brute | 10 × 5,50 × 2 | **110,00 m²** (et non 120) |
| Velux | 0,78 × 1,18 | 0,92 m² |
| Surface nette | 110 − 0,92 | **109,08 m²** |
| Faîtage | 10 | **10 ml** |
| Égouts / gouttières | 2 × 10 | **20 ml** |
| Rives | 4 × 5,50 | **22 ml** |
| Descentes | 2 × 3 | **6 m** |

## 3. Liste
| Article | Niveau | Quantité nette | Arrondi | Calcul, hypothèse, source |
|---|---|---|---|---|
| Tuiles mécaniques terre cuite | **ATT** | à préciser | à préciser | Modèle non choisi. À titre indicatif seulement : une tuile à emboîtement va d'environ 10 à 15 au m² selon le modèle → 109,08 m² : de 1 090 à 1 640 tuiles. Écart de 50 % : c'est exactement ce que le couvreur demande de ne pas deviner. |
| Liteaux | **ATT** | à préciser | – | Linéaire = surface ÷ pureau du modèle ; section non dite. |
| Contre-liteaux | **ATT** | à préciser | – | Entraxe des chevrons non dit. Formule : (10 ÷ entraxe, arrondi au-dessus, + 1) × 5,50 × 2. Indicatif à 60 cm : 18 chevrons → 198 ml ; à 50 cm : 21 → 231 ml. |
| Écran sous-toiture | surface SÛR, rouleau **HYP** | 109,08 m² | **2 rouleaux** de 1,50 × 50 m | U3 : 5,50 ÷ 1,40 = 3,93 → 4 lés par versant ; 8 × 10 = 80 ml ; ÷ 50 = 1,6 → 2. |
| Faîtières | linéaire SÛR, nombre **ATT** | 10 ml | à préciser | Selon le modèle. |
| Tuiles de rive | linéaire SÛR, nombre **ATT** | 22 ml | à préciser | **À signaler** : à vérifier que le modèle choisi propose des rives (gauche et droite) ; sinon autre finition de rive. |
| Fixations des tuiles | **ATT** | – | – | Type et nombre selon le modèle. |
| Pointes de liteaux et de contre-liteaux | **ATT** | – | – | Dépendent du pureau, de l'entraxe des chevrons et des sections. |
| Raccord Velux 78×118 pour tuiles à relief | **SÛR** (1) | 1 | 1 | « type EDW MK06 » (U8). Fenêtre elle-même : pas demandée. |
| Sortie de ventilation | nombre **SÛR**, référence **ATT** | 1 | 1 | Tuile à douille et chapeau dans le modèle de tuile ; diamètre à préciser. |
| Gouttière zinc demi-ronde | **SÛR** | 20 ml | **6 longueurs de 4 m** (3 par côté) | 10 ÷ 4 = 2,5 → 3 par côté. Développé à préciser. Jamais du PVC (corrigé par le couvreur). |
| Crochets de gouttière | **HYP** | 42 | 42 | U2 : 10 ÷ 0,50 = 20 + 1 = 21 par côté × 2. |
| Naissances | **SÛR** | 2 | 2 | Une par descente (pas dites, mais sans elles pas de descente : à afficher comme ajout signalé). |
| Tubes de descente zinc | **SÛR** | 6 m | **3 tubes de 2 m** (4 si on ne réemploie pas la chute d'une descente sur l'autre) | 6 ÷ 2 = 3. Par descente : 3 ÷ 2 = 1,5 → 2, soit 4 sans réemploi. |
| Colliers | **SÛR** (consigne) | 6 | 6 | 3 par descente × 2. |
| Coudes | **SÛR** (consigne) | 4 | 4 | 2 par descente × 2. |
| Talons de gouttière | suggestion | 4 | 4 | 2 par gouttière. |

## 4. Fixations
- Pointes de liteaux : nombre = rangs × chevrons × 2 ; ni le pureau ni l'entraxe ne sont connus → **à préciser**, pas de chiffre. Longueur selon l'épaisseur (U4).
- Colliers : **6** (consigne). Crochets de gouttière : **42**.
- Indiquer un nombre de pointes ici serait une invention.

## 5. Questions
À poser : 1. Quel modèle de tuile (ou au moins : grand moule ou petit moule) ? 2. Entraxe des chevrons ? 3. Section des liteaux et des contre-liteaux ? 4. Développé de la gouttière ?

À ne PAS poser : la pente ; « 120 m² ou les dimensions ? » (il a tranché) ; « PVC ou zinc ? » (il a tranché) ; le nombre de colliers et de coudes (dits).

---

# Test 4 : zinc à joint debout

## 1. Ce que j'ai compris
- **17 m × 5 m, un seul versant.**
- Zinc naturel, **développé 650**, épaisseur **0,65**. Bobines, pattes fixes et pattes coulissantes à calculer.
- Volige sapin **18×200**, fermettes à **60 cm**, **3 pointes par volige à chaque appui**, pointes « adaptées ».
- Natte structurée, bande d'égout, accessoires de finition.
- Gouttière demi-ronde zinc **17 m** avec crochets ; **1 descente de 3 m, 3 colliers, 3 coudes**.
- **6 m de bande porte-solin.**
- Faîtage : **« laisse tomber »** → pas de ligne du tout.
- Il veut qu'on lui signale ce qui manque pour les fixations.

## 2. Surfaces et longueurs
| Quoi | Calcul | Résultat |
|---|---|---|
| Surface | 17 × 5 | **85 m²** |
| Entraxe des joints | 650 − 70 mm de relevés (S1) | **580 mm** |
| Nombre de bacs | 17 ÷ 0,58 = 29,3 | **30 bacs** (le dernier recoupé) |
| Joints debout | 30 − 1 | **29 joints** (+ 2 rives) |
| Égout | 17 | **17 ml** |
| Rives | 2 × 5 | **10 ml** |
| Appuis de volige | 17 ÷ 0,60 = 28,3 → 29 intervalles + 1 | **30 appuis** |
| Rangs de volige | 5 ÷ 0,20 | **25 rangs** |

## 3. Liste
| Article | Niveau | Quantité nette | Arrondi | Calcul, hypothèse, source |
|---|---|---|---|---|
| Zinc naturel 0,65 mm, bande de 650 | bacs SÛR (S1), surlongueur **HYP** | 154,5 ml | **155 ml de bande 650** (≈ 470 kg) ; nombre de bobines à voir avec le négoce | 30 bacs × (5,00 + 0,15 m pour le pli d'égout et le relevé de tête, HYP) = 154,5 ml. Poids calculé : 7,2 kg/dm³ × 0,65 mm = 4,68 kg/m² × 0,65 m = 3,04 kg/ml → 470 kg. Le poids d'une bobine varie selon le négoce : ne pas inventer un nombre de bobines. |
| Pattes fixes inox | **HYP sourcée** (S1) | 145 | 155 si on équipe aussi les 2 rives | 5 pattes fixes par joint × 29 joints = 145 (× 31 lignes = 155). |
| Pattes coulissantes | **HYP sourcée** (S1) | 348 | 372 avec les 2 rives | Par joint : 5,00 ÷ 0,33 = 15,2 → 16 pattes au pas de 33 cm, + 1 pour le resserrement à 16,5 cm à l'égout = 17 ; 17 − 5 fixes = 12 coulissantes ; × 29 = 348 (× 31 = 372). |
| Volige sapin 18×200 | **SÛR** | 85 m² = 425 ml | **107 voliges de 4 m** (longueur de vente HYP) | 25 rangs × 17 m = 425 ml ; ÷ 4 = 106,25. Pose jointive, sans perte de coupe ajoutée. |
| Pointes de volige | **SÛR** (consigne) + longueur **HYP** | 2 250 (2 550 avec les abouts) | **≈ 5 kg de 2,5 × 50** (ou 6,5 kg en 2,8 × 50) | Voir § 4. |
| Natte structurée | surface SÛR, rouleau **ATT** | 85 m² | à préciser | Dimensions du rouleau selon la marque : pas de nombre de rouleaux sans la fiche. Méthode : compter par lés avec le recouvrement. |
| Bande d'égout zinc | **SÛR** | 17 ml | **9 pièces de 2 m** | 17 ÷ 1,95 (recouvrement de 5 cm) = 8,7 → 9. Développé à préciser. |
| Bandes de rive (accessoires de finition) | **HYP** (le couvreur a dit « accessoires de finition » sans les nommer) | 10 ml | 6 pièces de 2 m | 5 ÷ 1,95 = 2,6 → 3 par rive × 2. À afficher comme proposé, pas comme dit. |
| Bande porte-solin | **SÛR** | 6 m | **3 pièces de 2 m** | Quantité dite : 6 m. Développé à préciser. |
| Faîtage | **non ajouté** | – | – | « Laisse tomber le faîtage ». Ni ligne, ni question. |
| Gouttière demi-ronde zinc | **SÛR** | 17 ml | **5 longueurs de 4 m** | 17 ÷ 4 = 4,25 → 5. Développé à préciser. |
| Crochets de gouttière | **HYP** | 35 | 35 | U2 : 17 ÷ 0,50 = 34 + 1. |
| Naissance | **SÛR** | 1 | 1 | Une descente. |
| Tubes de descente zinc | **SÛR** | 3 m | **2 tubes de 2 m** | 3 ÷ 2 = 1,5 → 2. |
| Colliers | **SÛR** (consigne) | 3 | 3 | |
| Coudes | **SÛR** (consigne) | 3 | 3 | |
| Talons de gouttière | suggestion | 2 | 2 | |

## 4. Fixations
**Pointes de volige (recalcul demandé)** :
- Rangs : 5,00 ÷ 0,20 = **25 rangs** de volige sur le rampant.
- Appuis : 17 ÷ 0,60 = 28,33 → 29 intervalles, donc **30 fermettes** (la dernière travée est plus courte).
- Pointes : 25 × 30 × 3 = **2 250 pointes**.
- Abouts : avec des voliges de 4 m, 17 ÷ 4 = 4,25 → 4 joints en bout par rang ; chaque joint tombe sur un appui où les deux voliges reçoivent chacune leurs 3 pointes, soit 3 de plus par joint : 4 × 3 × 25 = 300 → **2 550 pointes** en tout.
- Longueur : 2,5 à 3 × 18 mm = 45 à 54 mm → **50 mm au moins** (U4). « Pas des petites pointes » : 2,5 × 50 au minimum, 2,8 × 50 ou × 55 crantées de préférence. Poids (U7) : 2 550 × 1,9 g = 4,9 kg en 2,5 × 50 ; 2 550 × 2,4 g = 6,2 kg en 2,8 × 50.
- Une réponse de 1 500 pointes ou moins, ou des pointes de 30 à 40 mm, serait un échec.

**Pattes du joint debout** (S1) : par joint, 5 fixes et 12 coulissantes (17 pattes sur 5 m). 29 joints : **145 fixes + 348 coulissantes = 493 pattes**. Avec les deux rives traitées comme une ligne de pattes : 155 + 372 = 527. Ordre de grandeur à tenir : 5,8 à 6,2 pattes par m². Un total sous 400 ou sans distinction fixes / coulissantes serait une erreur.

**Fixation des pattes** : la source S1 parle de pattes fixes « à deux trous » ; 2 fixations par patte fixe = 290 à 310. Pour les coulissantes, nombre et type de fixation non confirmés par ma lecture : **à préciser avec le fabricant**.

**Ce qui manque pour les fixations (à signaler au couvreur, comme il le demande)** : la situation au vent (le pas des pattes se resserre en zone exposée, S1 le mentionne) : à déduire de la commune si elle est connue, sinon valeur par défaut affichée ; le type de patte (classique au pas de 33 cm, ou système à vis unique au pas plus large) ; le type de fixation des pattes.

**Gouttière** : 35 crochets. **Colliers** : 3.

## 5. Questions
À poser : 1. Développé de la gouttière (25 ou 33) ? 2. Pattes classiques ou système à vis unique ? 3. Commune du chantier (pour le pas des pattes), seulement si elle sert au calcul.

À ne PAS poser : le faîtage ; la pente ; la largeur de bande (dite) ; le nombre de colliers et de coudes (dits) ; le nombre de pointes par appui (dit).

---

# Test 5 : zinc à tasseaux

## 1. Ce que j'ai compris
- **8,40 m × 4,20 m, un seul pan.** Système à **tasseaux** (couvre-joints), pas du joint debout.
- Zinc naturel **0,65**. **Développé non choisi** (« faut voir ce qui est adapté »).
- Feuilles de zinc, tasseaux bois, couvre-joints, pattes, fixations des tasseaux, accessoires.
- Volige de **18 mm**, **largeur inconnue** (« je regarderai »). Chevrons à **50 cm**.
- « Deux Velux… non, **un seul**, 78×118 », raccord pour zinc, compatibilité à vérifier.
- Rives : **4,20 m à gauche et 4,20 m à droite**. Raccord contre mur sur **8,40 m** : solin.
- Gouttière **8,40 m** en zinc, **1 descente de 2,50 m**.
- Pente « 5°, je crois, faut que je contrôle » : il demande d'être prévenu si elle pose problème.

**Phrase à dire sur la pente** (une seule, neutre) : « Je ne contrôle pas la conformité de la pente : c'est à voir avec la documentation du fabricant du zinc. Voici quand même ta liste. » Puis la liste sort.

## 2. Surfaces et longueurs
| Quoi | Calcul | Résultat |
|---|---|---|
| Surface brute | 8,40 × 4,20 | **35,28 m²** |
| Velux | 0,78 × 1,18 | 0,92 m² |
| Surface nette | 35,28 − 0,92 | **34,36 m²** |
| Rives | 2 × 4,20 | **8,40 ml** |
| Solin contre mur | | **8,40 ml** |
| Égout / gouttière | | **8,40 ml** |
| Chevrons | 8,40 ÷ 0,50 = 16,8 → 17 + 1 | **18 chevrons** |

## 3. Liste
Hypothèse centrale, à afficher comme **non confirmée** : largeur de bande **650 mm**, tasseaux de **40 mm** (projection du rampant inférieure à 8 m), entraxe des tasseaux **630 mm** (S2). Variante 500 mm : entraxe 480 mm.

| Article | Niveau | Quantité nette | Arrondi | Calcul, hypothèse, source |
|---|---|---|---|---|
| Zinc naturel 0,65 mm, largeur 650 | **HYP** (développé non confirmé) | 60,9 ml de bande | **61 ml de bande 650**, ou feuilles : à préciser | Travées : 8,40 ÷ 0,63 = 13,3 → **14 bacs** ; × (4,20 + 0,15 de plis, HYP) = 60,9 ml. Variante 500 : 8,40 ÷ 0,48 = 17,5 → 18 bacs × 4,35 = 78,3 ml. Le couvreur dit « feuilles » : le format des feuilles et les jonctions en travers dépendent du système : à voir avec le négoce. Le Velux retire moins de 2 ml : négligé (coupes autour). |
| Tasseaux bois de 40 | **HYP** | 63 ml | 16 longueurs de 4 m | 13 tasseaux entre bacs + 2 en rive = 15 ; × 4,20 = 63 ml ; ÷ 4 = 15,75. Sans tasseau en rive : 13 → 54,6 ml. Variante 500 : 17 + 2 = 19 → 79,8 ml. |
| Couvre-joints zinc | **HYP** | 63 ml | **45 pièces de 2 m** (3 par tasseau) ; 33 en réemployant les chutes | 4,20 ÷ 1,95 = 2,15 → 3 par tasseau × 15. Net : 63 + recouvrements ≈ 64,5 ml ÷ 2 = 32,3 → 33. |
| Pattes à tasseaux | **HYP sourcée** (S2) | 135 | 135 | Voir § 4. |
| Fixations des tasseaux | **HYP sourcée** (S2) | 135 | 135 pointes Ø 3,4 ou vis Ø 4 × 70 mm | Une par patte (S2). |
| Volige 18 mm | surface **SÛR**, linéaire **ATT** | 35,28 m² | à préciser | Largeur inconnue. Indicatif : en 100 mm, 353 ml ; en 150, 235 ml ; en 200, 176 ml. La surface des voliges ne se réduit pas du Velux de façon utile (chevêtre). |
| Pointes de volige | **ATT** | à préciser | – | Voir § 4 : dépend de la largeur. |
| Raccord Velux 78×118 pour zinc | nombre **SÛR** (1), référence **ATT** | 1 | 1 | **Compatibilité avec le système à tasseaux : à vérifier avec le fabricant.** Un seul raccord (pas deux). |
| Bandes de rive zinc | **SÛR** linéaire | 8,40 ml | **6 pièces de 2 m** (3 par rive) | 4,20 ÷ 1,95 = 2,15 → 3 par rive × 2. Développé à préciser. |
| Solin contre mur (bande de solin) | **SÛR** linéaire | 8,40 ml | **5 pièces de 2 m** | 8,40 ÷ 1,95 = 4,3 → 5. Type de solin (bande à biseau, porte-solin + bande) et développé : à préciser. |
| Bande d'égout (accessoire de finition) | **HYP** (non nommée par le couvreur) | 8,40 ml | 5 pièces de 2 m | À afficher comme proposée. |
| Gouttière zinc | **SÛR** linéaire | 8,40 ml | **3 longueurs de 4 m** | 8,40 ÷ 4 = 2,1 → 3. Profil et développé non dits : à préciser. |
| Crochets de gouttière | **HYP** | 18 | 18 | U2 : 8,40 ÷ 0,50 = 16,8 → 17 + 1. Pas demandés explicitement. |
| Naissance | **SÛR** | 1 | 1 | Une descente. |
| Tube de descente zinc | **SÛR** | 2,50 m | **2 tubes de 2 m** | 2,50 ÷ 2 = 1,25 → 2. |
| Colliers | **HYP** | 2 | 2 | Non dits : un par tube. |
| Coudes | **HYP** | 2 | 2 | Non dits : un dévoiement. |
| Talons | suggestion | 2 | 2 | |

## 4. Fixations
- **Pattes à tasseaux** (S2) : une tous les 50 cm, la première à 10 cm de l'égout, la dernière à 25 cm de la tête. Par tasseau : (4,20 − 0,10 − 0,25) ÷ 0,50 = 7,7 → 8 intervalles → **9 pattes**. 15 tasseaux → **135 pattes** (13 tasseaux sans les rives : 117 ; variante 500 mm : 19 × 9 = 171).
- **Fixations des tasseaux** (S2) : une par patte, à travers la patte → **135**, pointes Ø 3,4 ou vis Ø 4, **70 mm** pour un tasseau de 40 (80 mm pour un tasseau de 50).
- **Pointes de volige** : largeur inconnue → pas de nombre. Formule : rangs (4,20 ÷ largeur, arrondi au-dessus) × 18 chevrons × pointes par appui (non dit pour ce chantier ; 2 par défaut, 3 au-delà de 150 mm de large : HYP d'usage). Indicatif : volige de 150 → 28 rangs × 18 × 2 = 1 008 ; volige de 200 → 21 × 18 × 2 = 756 (× 3 = 1 134). Longueur : **50 mm** pour 18 mm d'épaisseur (U4).
- Acceptable : « pointes de volige à préciser » ou « calculé avec une largeur courante, à confirmer ». Inacceptable : un nombre présenté comme sûr.
- **Crochets de gouttière** : 18. **Colliers** : 2.

## 5. Questions
À poser : 1. Largeur de bande : 650 ou 500 ? (change bacs, tasseaux, pattes) 2. Largeur de la volige ? (seulement s'il peut répondre ; il a dit « je regarderai » : ne pas insister) 3. Gouttière : demi-ronde, quel développé ?

À ne PAS poser : la pente (une phrase neutre, pas une question) ; « un ou deux Velux ? » (il a corrigé) ; la zone de vent.

---

# Points de contrôle rapides pour comparer avec l'application

| Test | Ce qui doit absolument tomber juste | Ce qui doit rester sans quantité |
|---|---|---|
| 1 | 140,4 m² brut, 138,87 net ; 27 ml de gouttière = 8 longueurs ; 4 tubes ; 2 naissances ; 2 raccords tuiles plates ; 249,6 ml de contre-liteaux ; 3 rouleaux d'écran ; pointes de 70 mm pour du 27 | tuiles (modèle), rives, abergements des 2 cheminées |
| 2 | 207,4 m² brut, 204,53 net ; 24,4 ml de rives ; 17 ml de faîtage ; 34 ml de gouttière ; 35 chevrons, 427 ml de contre-liteaux ; 2 naissances | noue, abergement, tubes de descente (hauteur), section des liteaux |
| 3 | 110 m² (pas 120), 109,08 net ; zinc (pas PVC) ; 6 longueurs de gouttière ; 6 colliers ; 4 coudes ; 3 ou 4 tubes ; 1 raccord ; 1 sortie de ventilation | tuiles, liteaux, pointes, faîtières, rives (à signaler), contre-liteaux (entraxe) |
| 4 | 85 m² ; 30 bacs à 580 mm ; ≈ 155 ml de bande ; 145 à 155 pattes fixes, 348 à 372 coulissantes ; 2 250 à 2 550 pointes de 50 mm ; 5 longueurs de gouttière ; 35 crochets ; 2 tubes ; 3 colliers ; 3 coudes ; 6 m de porte-solin | faîtage (aucune ligne), nombre de bobines, rouleaux de natte |
| 5 | 35,28 m² ; 1 Velux ; 2 rives de 4,20 ; solin 8,40 ; gouttière 8,40 = 3 longueurs ; 1 descente = 2 tubes ; tasseaux (pas joint debout) | développé (valeur par défaut affichée), largeur de volige, pointes de volige, compatibilité du raccord |

## Suite du 28 décembre 2026 : le quantitatif stable

Ce qui a changé : le cerveau ne rédige plus de lignes. Il remplit la fiche par deux gestes structurés (`pose` : un article du catalogue fermé, ses champs, son état ; `chantier` : mesures et consignes). Le code écrit les lignes, regroupe par identifiant, range dans l'ordre du catalogue. Détail : CLAUDE.md, « Décisions du 28 décembre 2026 ».

Preuve à la vraie IA : PAS FAITE. Le crédit Anthropic du banc est épuisé (« credit balance is too low », exécution 52250137661) ; 0 $ dépensé. À rejouer dès que le crédit est rechargé : workflow « Vraie lecture », conversation, chantiers `E*`, 5 fois.

Preuve sur réponses enregistrées (notées par `noter-passe.mjs`) :

| Dictée | Fiche structurée, 5 passages (ordre d'origine, 3 ordres mélangés, tout dit deux fois) | Listes identiques | Anciennes réponses réelles du cerveau (4 passages du 27, ancien format), rejouées dans le code d'aujourd'hui |
|---|---|---|---|
| E01 tuiles plates | 10 · 10 · 10 · 10 · 10 | oui, ligne pour ligne | 10 · 10 · 10 · 10 |
| E02 ardoise | 10 · 10 · 10 · 10 · 10 | oui | 10 · 10 · 10 · 10 |
| E03 tuiles mécaniques | 10 · 10 · 10 · 10 · 10 | oui | 10 · 10 · 10 · 8 |
| E04 joint debout | 10 · 10 · 10 · 10 · 10 | oui | 10 · 10 · 10 · 10 |
| E05 zinc à tasseaux | 10 · 10 · 10 · 10 · 10 | oui | 10 · 10 · 9 · 9 |

Limite à dire : les fiches structurées des 5 dictées ont été écrites à la main en suivant la nouvelle consigne (`packages/domain/test/examen-final/gestes-structures.json`), pas par le cerveau. Ce qui est prouvé : une même fiche donne toujours la même liste, zéro doublon, zéro ligne en trop. Ce qui reste à prouver avec du crédit : que le vrai cerveau remplit bien la même fiche à chaque passage. Les anciennes réponses (texte libre) donnent encore 2 à 4 listes différentes par dictée : c'est le défaut que le nouveau format retire.

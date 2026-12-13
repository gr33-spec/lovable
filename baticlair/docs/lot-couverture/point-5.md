# Lot couverture, point 5 : ardoise fibres-ciment (§4)

Écrit par `packages/domain/test/lot-couverture-5.test.ts` : ce fichier change seulement si le calcul change.

Pour chaque devis : les lignes, l'écran à l'ouverture (lignes vertes, orange, grises, questions du comptoir),
puis le PDF que lit le vendeur une fois les questions répondues (premier bouton) et chaque « C'est bon » donné.

| Devis de test | Vertes | Orange | Grises | Questions |
| --- | --- | --- | --- | --- |
| Ardoises fibres-ciment 40 × 24 bleu-noir | 3 | 0 | 0 | 0 |
| Ardoises fibro-ciment sans format ni teinte | 0 | 3 | 0 | 2 |

## Ardoises fibres-ciment 40 × 24 bleu-noir

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Couverture en ardoises fibres-ciment 40x24 bleu-noir | 100 m² |

**À l'ouverture : 3 vertes · 0 orange · 0 grise.**

Questions du comptoir : aucune.

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Ardoises fibres-ciment bleu-noir 40×24 | 2 709 pièces |  | chiffrable |
| Clous inox d'ardoise | 5 689 pièces |  | chiffrable |
| Crochets d'antivent | 2 845 pièces |  | chiffrable |

## Ardoises fibro-ciment sans format ni teinte

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Couverture ardoises fibro-ciment | 80 m² |

**À l'ouverture : 0 verte · 3 orange · 0 grise.**

Questions du comptoir :
- Ardoises fibres-ciment : anthracite (noir) ou brun ? (Anthracite / noir / Brun)
- Ardoises fibres-ciment : 40 × 24, 40 × 27, 60 × 30 ou 60 × 40 ? (Ardoises fibres-ciment 40×24 / Ardoises fibres-ciment 40×27 / Ardoises fibres-ciment 60×30 / Ardoises fibres-ciment 60×40)

| Ligne orange | Chiffre | Sous-ligne |
| --- | --- | --- |
| Ardoises fibres-ciment 40×24 | 2 168 pièces | Teinte à préciser |
| Clous inox d'ardoise | 4 553 pièces | Teinte à préciser |
| Crochets d'antivent | 2 277 pièces | Teinte à préciser |

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Ardoises fibres-ciment noir 40×24 | 2 168 pièces |  | chiffrable |
| Clous inox d'ardoise | 4 553 pièces |  | chiffrable |
| Crochets d'antivent | 2 277 pièces |  | chiffrable |

## Le tableau de Brest (couverture), inchangé

**À l'ouverture : 1 verte · 3 orange · 0 grise.**

Questions du comptoir :
- Combien de descentes pour cette gouttière ? (1 / 2 / 3 / 4)
- Tes crochets d'ardoise : à agrafe ou à pointe ? (À agrafe / À pointe)
- Ton ardoise : 1er choix, 2e choix, ou NF (type Cupa) ? (Espagne 1er choix / Espagne 2e choix / Ardoise NF (type Cupa))
- Descentes en Ø 80, Ø 100 ou Ø 120 ? (Ø 80 / Ø 100 / Ø 120)

| Ligne orange | Chiffre | Sous-ligne |
| --- | --- | --- |
| Ardoises naturelles 30×22 | 9 040 pièces | Qualité à préciser |
| Crochets d'ardoise inox standard, longueur 10 cm | 19 boîtes de 500 | Qualité, crochet à préciser |
| Naissances | — | Descentes à préciser |

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Ardoises naturelles Espagne 1er choix 30×22 | 9 040 pièces | 200 m² × 42,5 ardoises/m² (crochet 10 cm, pente 45°), arêtiers, noues, faîtage et égout du devis compris, + 5 % de marge | chiffrable |
| Crochets d'ardoise inox à agrafe standard, longueur 10 cm | 15 boîtes de 500 (7 232 pièces) | 4 ardoises sur 5 (la cinquième au crochet à pointe) | chiffrable |
| Crochets d'ardoise inox à pointe standard, longueur 10 cm | 1 900 crochets |  | chiffrable |
| Gouttière zinc demi-ronde dév. 33 | 7 longueurs de 4 m (24 ml à couvrir) |  | chiffrable |
| Naissances zinc demi-ronde dév. 33 Ø80 | 1 pièce |  | chiffrable |


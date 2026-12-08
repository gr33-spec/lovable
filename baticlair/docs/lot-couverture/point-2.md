# Lot couverture, point 2 : fenêtres de toit (§11)

Écrit par `packages/domain/test/lot-couverture-2.test.ts` : ce fichier change seulement si le calcul change.

Pour chaque devis : les lignes, l'écran à l'ouverture (lignes vertes, orange, grises, questions du comptoir),
puis le PDF que lit le vendeur une fois les questions répondues (premier bouton) et chaque « C'est bon » donné.

| Devis de test | Vertes | Orange | Grises | Questions |
| --- | --- | --- | --- | --- |
| Tuiles et deux fenêtres Velux MK04 | 1 | 2 | 0 | 1 |
| Ardoises et une fenêtre de toit sans taille | 1 | 2 | 0 | 5 |
| Une fenêtre de toit seule, sur tuiles plates | 2 | 0 | 0 | 0 |

## Tuiles et deux fenêtres Velux MK04

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Couverture tuiles HP10 terre cuite | 120 m² |
| 2 | Fenêtre de toit Velux GGL MK04 tout confort | 2 u |

**À l'ouverture : 1 verte · 2 orange · 0 grise.**

Questions du comptoir :
- J'ai identifié : Tuiles HP10. C'est bien ce modèle ? (Oui / Modifier)

| Ligne orange | Chiffre | Sous-ligne |
| --- | --- | --- |
| Tuiles HP10 | 1 283 pièces | Valeur par défaut à confirmer |
| Raccords d'étanchéité pour tuiles (type EDW), MK04 (78 × 98) | 2 pièces | Valeur par défaut à confirmer |

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Tuiles HP10 | 1 283 pièces (≈ 6 palettes) |  | chiffrable |
| Fenêtre de toit Velux GGL MK04 tout confort | 2 pièces |  | chiffrable |
| Raccords d'étanchéité pour tuiles (type EDW), MK04 (78 × 98) | 2 pièces |  | chiffrable |

## Ardoises et une fenêtre de toit sans taille

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Couverture en ardoises naturelles 30x22 posées au crochet | 150 m² |
| 2 | Fourniture et pose fenêtre de toit | 1 u |

**À l'ouverture : 1 verte · 2 orange · 0 grise.**

Questions du comptoir :
- Longueur du rampant (de l'égout au faîtage) ? (Jusqu'à 5,5 m / 5,5 à 8 m / Plus de 8 m / Plus de 11 m)
- Tes m² d'ardoise comprennent déjà l'égout et les coupes ? (Oui / Non)
- Tes crochets d'ardoise : à agrafe ou à pointe ? (À agrafe / À pointe)
- Ton ardoise : 1er choix, 2e choix, ou NF (type Cupa) ? (Espagne 1er choix / Espagne 2e choix / Ardoise NF (type Cupa))
- Fenêtre de toit : quelle taille ? (55 × 78 / 78 × 98 / 78 × 118 / 114 × 118)

| Ligne orange | Chiffre | Sous-ligne |
| --- | --- | --- |
| Ardoises naturelles 30×22 | — | Qualité à préciser |
| Fenêtre de toit | 1 pièce | Fenêtre à préciser |

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Ardoises naturelles Espagne 1er choix 30×22 | 6 694 pièces | 150 m² × 42,5 ardoises/m² (crochet 10 cm, pente 45°), arêtiers, noues, faîtage et égout du devis compris, + 5 % de marge | chiffrable |
| Crochets d'ardoise inox à agrafe standard, longueur 10 cm | 11 boîtes de 500 (5 356 pièces) | 4 ardoises sur 5 (la cinquième au crochet à pointe) | chiffrable |
| Crochets d'ardoise inox à pointe standard, longueur 10 cm | 1 400 crochets |  | chiffrable |
| Fenêtre de toit | 1 pièce | 55 × 78 | chiffrable |
| Raccords d'étanchéité pour ardoises (type EDL), à la taille de la fenêtre de toit | 1 pièce |  | chiffrable |

## Une fenêtre de toit seule, sur tuiles plates

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Fenêtre de toit 114x118 sur tuiles plates | 1 u |

**À l'ouverture : 2 vertes · 0 orange · 0 grise.**

Questions du comptoir : aucune.

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Fenêtre de toit 114x118 sur tuiles plates | 1 pièce |  | chiffrable |
| Raccords d'étanchéité pour tuiles plates (type EDP), SK06 (114 × 118) | 1 pièce |  | chiffrable |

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
| Naissances dév. 33 Ø80 | 1 pièce |  | chiffrable |


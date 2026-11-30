# Lot couverture, point 4 : bac acier (§8)

Écrit par `packages/domain/test/lot-couverture-4.test.ts` : ce fichier change seulement si le calcul change.

Pour chaque devis : les lignes, l'écran à l'ouverture (lignes vertes, orange, grises, questions du comptoir),
puis le PDF que lit le vendeur une fois les questions répondues (premier bouton) et chaque « C'est bon » donné.

| Devis de test | Vertes | Orange | Grises | Questions |
| --- | --- | --- | --- | --- |
| Bac acier deux pans, tout est écrit | 0 | 1 | 0 | 0 |
| Bac acier monopente, rien d'écrit | 0 | 1 | 0 | 3 |

## Bac acier deux pans, tout est écrit

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Couverture bac acier anti-condensation RAL 7016, rampant 6 m | 120 m² |

**À l'ouverture : 0 verte · 1 orange · 0 grise.**

Questions du comptoir : aucune.

| Ligne orange | Chiffre | Sous-ligne |
| --- | --- | --- |
| Plaques bac acier simple peau RAL 7016 avec feutre anti-condensation, longueur 6,05 m | 20 pièces | Valeur par défaut à confirmer |

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Plaques bac acier simple peau RAL 7016 avec feutre anti-condensation, longueur 6,05 m | 20 pièces | 120 m² de toiture, largeur utile 1,00 m | chiffrable |

## Bac acier monopente, rien d'écrit

Devis de test :

| Ligne | Désignation | Quantité |
| --- | --- | --- |
| 1 | Bac acier monopente sur hangar | 80 m² |

**À l'ouverture : 0 verte · 1 orange · 0 grise.**

Questions du comptoir :
- Bac acier : longueur du rampant (longueur des plaques) ? (4 m / 5 m / 6 m / 7 m)
- Bac acier : quelle teinte ? (Gris anthracite (RAL 7016) / Gris ardoise (RAL 7022) / Rouge tuile (RAL 8012) / Noir (RAL 9005))
- Bac acier : avec ou sans feutre anti-condensation ? (Avec feutre / Sans feutre)

| Ligne orange | Chiffre | Sous-ligne |
| --- | --- | --- |
| Couverture bac acier | — | Longueur à préciser |

Le PDF lu par le vendeur (après les réponses et les « C'est bon ») :

| Désignation | Quantité | Précision | Le vendeur |
| --- | --- | --- | --- |
| Plaques bac acier simple peau RAL 7016 avec feutre anti-condensation, longueur 4,05 m | 20 pièces | 80 m² de toiture, largeur utile 1,00 m | chiffrable |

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
| Crochets d'ardoise inox à pointe standard, longueur 10 cm | 3 boîtes de 700 (1 808 pièces) |  | chiffrable |
| Gouttière zinc demi-ronde dév. 33 | 7 longueurs de 4 m (24 ml à couvrir) |  | chiffrable |
| Naissances dév. 33 Ø80 | 1 pièce |  | chiffrable |


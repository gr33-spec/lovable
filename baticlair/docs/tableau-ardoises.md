# Tableau des ardoises : format et zone → crochet, pureau, ardoises, liteaux

Document généré par le code (`packages/domain/test/tableau-ardoises.test.ts`) : c'est exactement ce que Mobiiz applique.
Règle de Greg du 14 décembre 2026 : le format et le crochet donnent la ligne de la table Cupa (avant, 6 décembre : pureau tiré du DTU, sans regarder le crochet).

## La règle, en clair

- On ne demande ni le pureau, ni la taille des crochets. **La pente n'existe plus** (Greg, 25 décembre 2026) : ni demandée, ni affichée, ni supposée.
- Crochet : celui que l'artisan écrit, dit ou choisit. Sinon le crochet courant : 9 cm, 10 cm en zone 3, 11 cm en zone 3 exposée ou tant que la commune n'est pas dite ; modifiable d'un toucher.
- Recouvrement posé : la ligne de la table Cupa de ce format dont le crochet est celui-là (le plus grand recouvrement qu'il couvre : 32×22, crochet 9 → 87 mm). Hors table seulement : crochet − 3 mm (formule Cupa).
- Pureau = (hauteur de l'ardoise − recouvrement posé) ÷ 2.
- Ardoises au m² et liteaux au m² : la ligne de la table Cupa ; hors table seulement, la formule Cupa 1 ÷ (pureau × (largeur + épaisseur du crochet)) et 1 ÷ pureau.
- Ardoises à commander = surface × ardoises au m² + **5 % de chutes**.
- Crochets = un par ardoise commandée. Pose à agrafe : 4 sur 5 à agrafe, le cinquième à pointe (au droit des chevrons), chacun arrondi au-dessus. Le tableau compte une pose à agrafe.
- Liteaux = un rang par pureau (surface ÷ pureau) + **10 % de chute au total**, aboutage compris (Greg, 22 novembre 2026).

## Le tableau (quantités pour 100 m² de toiture)

| Format | Zone | Recouvrement posé | Pureau | Crochet | Ardoises au m² | D'où vient le chiffre | Ardoises pour 100 m² | Crochets pour 100 m² (à agrafe + à pointe) | Liteaux pour 100 m² |
|---|---|---|---|---|---|---|---|---|---|
| 40×25 | 1 et 2 | 87 mm | 15,65 cm | de 9 | 25,46 | formule | 2 674 | 2 675 (2 140 + 535) | 703 ml |
| 40×25 | 3 | 97 mm | 15,15 cm | de 10 | 26,3 | formule | 2 762 | 2 763 (2 210 + 553) | 726 ml |
| 40×25 | 3 exposée, ou commune inconnue | 107 mm | 14,65 cm | de 11 | 27,19 | formule | 2 856 | 2 857 (2 285 + 572) | 751 ml |
| 40×22 | 1 et 2 | 87 mm | 15,65 cm | de 9 | 28,91 | formule | 3 036 | 3 037 (2 429 + 608) | 703 ml |
| 40×22 | 3 | 97 mm | 15,15 cm | de 10 | 29,6 | table des fabricants | 3 108 | 3 109 (2 487 + 622) | 726 ml |
| 40×22 | 3 exposée, ou commune inconnue | 107 mm | 14,65 cm | de 11 | 30,6 | table des fabricants | 3 213 | 3 214 (2 571 + 643) | 751 ml |
| 35×25 | 1 et 2 | 87 mm | 13,15 cm | de 9 | 30,3 | formule | 3 182 | 3 183 (2 546 + 637) | 837 ml |
| 35×25 | 3 | 97 mm | 12,65 cm | de 10 | 31,2 | table des fabricants | 3 276 | 3 277 (2 621 + 656) | 870 ml |
| 35×25 | 3 exposée, ou commune inconnue | 107 mm | 12,15 cm | de 11 | 32,5 | table des fabricants | 3 413 | 3 414 (2 731 + 683) | 905 ml |
| 35×22 | 1 et 2 | 87 mm | 13,15 cm | de 9 | 34,41 | formule | 3 614 | 3 615 (2 892 + 723) | 837 ml |
| 35×22 | 3 | 97 mm | 12,65 cm | de 10 | 35,4 | table des fabricants | 3 717 | 3 718 (2 974 + 744) | 870 ml |
| 35×22 | 3 exposée, ou commune inconnue | 107 mm | 12,15 cm | de 11 | 36,9 | table des fabricants | 3 875 | 3 875 (3 100 + 775) | 905 ml |
| 33×23 | 1 et 2 | 87 mm | 12,15 cm | de 9 | 35,3 | table des fabricants | 3 707 | 3 708 (2 966 + 742) | 905 ml |
| 33×23 | 3 | 97 mm | 11,65 cm | de 10 | 36,8 | table des fabricants | 3 864 | 3 865 (3 092 + 773) | 944 ml |
| 33×23 | 3 exposée, ou commune inconnue | 107 mm | 11,15 cm | de 11 | 38,4 | table des fabricants | 4 032 | 4 033 (3 226 + 807) | 987 ml |
| 32×22 | 1 et 2 | 87 mm | 11,65 cm | de 9 | 38,4 | table des fabricants | 4 032 | 4 033 (3 226 + 807) | 944 ml |
| 32×22 | 3 | 97 mm | 11,15 cm | de 10 | 40,2 | table des fabricants | 4 221 | 4 222 (3 377 + 845) | 987 ml |
| 32×22 | 3 exposée, ou commune inconnue | 103 mm | 10,85 cm | de 11 | 41,3 | table des fabricants | 4 337 | 4 338 (3 470 + 868) | 1 014 ml |
| 30×22 | 1 et 2 | 87 mm | 10,65 cm | de 9 | 42,1 | table des fabricants | 4 421 | 4 422 (3 537 + 885) | 1 033 ml |
| 30×22 | 3 | 97 mm | 10,15 cm | de 10 | 44,1 | table des fabricants | 4 631 | 4 632 (3 705 + 927) | 1 084 ml |
| 30×22 | 3 exposée, ou commune inconnue | 100 mm | 10 cm | de 11 | 44,8 | table des fabricants | 4 704 | 4 705 (3 764 + 941) | 1 100 ml |
| 30×20 | 1 et 2 | 87 mm | 10,65 cm | de 9 | 46,2 | table des fabricants | 4 851 | 4 852 (3 881 + 971) | 1 033 ml |
| 30×20 | 3 | 97 mm | 10,15 cm | de 10 | 48,5 | table des fabricants | 5 093 | 5 094 (4 075 + 1 019) | 1 084 ml |
| 30×20 | 3 exposée, ou commune inconnue | 100 mm | 10 cm | de 11 | 49,2 | table des fabricants | 5 166 | 5 167 (4 133 + 1 034) | 1 100 ml |
| 30×18 | 1 et 2 | 87 mm | 10,65 cm | de 9 | 51,3 | table des fabricants | 5 387 | 5 388 (4 310 + 1 078) | 1 033 ml |
| 30×18 | 3 | 97 mm | 10,15 cm | de 10 | 53,8 | table des fabricants | 5 649 | 5 650 (4 520 + 1 130) | 1 084 ml |
| 30×18 | 3 exposée, ou commune inconnue | 100 mm | 10 cm | de 11 | 54,6 | table des fabricants | 5 733 | 5 734 (4 587 + 1 147) | 1 100 ml |

## Par format et par crochet (Greg, 14 décembre 2026) : ce que le moteur prend, et d'où

Pour 1 m² de toiture. Crochets au m² = ardoises au m² (un par ardoise). Source : Cupa Pizarras, « Pureau et nombre d'ardoises au m² » (https://www.cupapizarras.com/fr/centre-ressources/faqs/pureau-ardoises-au-m2/, §34 du référentiel) ; « formule Cupa » = combinaison absente de la table (recouvrement hors des bornes Cupa pour ce format).

| Format | Crochet | Recouvrement posé | Pureau | Ardoises au m² | Liteaux au m² | Crochets au m² | Source |
|---|---|---|---|---|---|---|---|
| 40×25 | 8 cm | 77 mm | 161,5 mm | 24,67 | 6,19 ml | 24,67 | formule Cupa (hors table) |
| 40×25 | 9 cm | 87 mm | 156,5 mm | 25,46 | 6,39 ml | 25,46 | formule Cupa (hors table) |
| 40×25 | 10 cm | 97 mm | 151,5 mm | 26,3 | 6,60 ml | 26,3 | formule Cupa (hors table) |
| 40×25 | 11 cm | 107 mm | 146,5 mm | 27,19 | 6,83 ml | 27,19 | formule Cupa (hors table) |
| 40×25 | 12 cm | 117 mm | 141,5 mm | 27,8 | 7,07 ml | 27,8 | table Cupa, ligne R 117 |
| 40×25 | 13 cm | 127 mm | 136,5 mm | 28,8 | 7,33 ml | 28,8 | table Cupa, ligne R 127 |
| 40×25 | 14 cm | 133 mm | 133,5 mm | 29,4 | 7,49 ml | 29,4 | table Cupa, ligne R 133 |
| 40×25 | 15 cm | 147 mm | 126,5 mm | 31,49 | 7,91 ml | 31,49 | formule Cupa (hors table) |
| 40×25 | 16 cm | 157 mm | 121,5 mm | 32,79 | 8,23 ml | 32,79 | formule Cupa (hors table) |
| 40×22 | 8 cm | 77 mm | 161,5 mm | 28,02 | 6,19 ml | 28,02 | formule Cupa (hors table) |
| 40×22 | 9 cm | 87 mm | 156,5 mm | 28,91 | 6,39 ml | 28,91 | formule Cupa (hors table) |
| 40×22 | 10 cm | 97 mm | 151,5 mm | 29,6 | 6,60 ml | 29,6 | table Cupa, ligne R 97 |
| 40×22 | 11 cm | 107 mm | 146,5 mm | 30,6 | 6,83 ml | 30,6 | table Cupa, ligne R 107 |
| 40×22 | 12 cm | 117 mm | 141,5 mm | 31,5 | 7,07 ml | 31,5 | table Cupa, ligne R 117 |
| 40×22 | 13 cm | 127 mm | 136,5 mm | 32,7 | 7,33 ml | 32,7 | table Cupa, ligne R 127 |
| 40×22 | 14 cm | 133 mm | 133,5 mm | 33,4 | 7,49 ml | 33,4 | table Cupa, ligne R 133 |
| 40×22 | 15 cm | 147 mm | 126,5 mm | 35,77 | 7,91 ml | 35,77 | formule Cupa (hors table) |
| 40×22 | 16 cm | 157 mm | 121,5 mm | 37,24 | 8,23 ml | 37,24 | formule Cupa (hors table) |
| 35×25 | 8 cm | 77 mm | 136,5 mm | 29,19 | 7,33 ml | 29,19 | formule Cupa (hors table) |
| 35×25 | 9 cm | 87 mm | 131,5 mm | 30,3 | 7,60 ml | 30,3 | formule Cupa (hors table) |
| 35×25 | 10 cm | 97 mm | 126,5 mm | 31,2 | 7,91 ml | 31,2 | table Cupa, ligne R 97 |
| 35×25 | 11 cm | 107 mm | 121,5 mm | 32,5 | 8,23 ml | 32,5 | table Cupa, ligne R 107 |
| 35×25 | 12 cm | 117 mm | 116,5 mm | 33,9 | 8,58 ml | 33,9 | table Cupa, ligne R 117 |
| 35×25 | 13 cm | 127 mm | 111,5 mm | 35,73 | 8,97 ml | 35,73 | formule Cupa (hors table) |
| 35×25 | 14 cm | 137 mm | 106,5 mm | 37,41 | 9,39 ml | 37,41 | formule Cupa (hors table) |
| 35×25 | 15 cm | 147 mm | 101,5 mm | 39,25 | 9,85 ml | 39,25 | formule Cupa (hors table) |
| 35×25 | 16 cm | 157 mm | 96,5 mm | 41,29 | 10,36 ml | 41,29 | formule Cupa (hors table) |
| 35×22 | 8 cm | 77 mm | 136,5 mm | 33,15 | 7,33 ml | 33,15 | formule Cupa (hors table) |
| 35×22 | 9 cm | 87 mm | 131,5 mm | 34,41 | 7,60 ml | 34,41 | formule Cupa (hors table) |
| 35×22 | 10 cm | 97 mm | 126,5 mm | 35,4 | 7,91 ml | 35,4 | table Cupa, ligne R 97 |
| 35×22 | 11 cm | 107 mm | 121,5 mm | 36,9 | 8,23 ml | 36,9 | table Cupa, ligne R 107 |
| 35×22 | 12 cm | 117 mm | 116,5 mm | 38,5 | 8,58 ml | 38,5 | table Cupa, ligne R 117 |
| 35×22 | 13 cm | 127 mm | 111,5 mm | 40,58 | 8,97 ml | 40,58 | formule Cupa (hors table) |
| 35×22 | 14 cm | 137 mm | 106,5 mm | 42,49 | 9,39 ml | 42,49 | formule Cupa (hors table) |
| 35×22 | 15 cm | 147 mm | 101,5 mm | 44,58 | 9,85 ml | 44,58 | formule Cupa (hors table) |
| 35×22 | 16 cm | 157 mm | 96,5 mm | 46,89 | 10,36 ml | 46,89 | formule Cupa (hors table) |
| 33×23 | 8 cm | 77 mm | 126,5 mm | 34,22 | 7,91 ml | 34,22 | formule Cupa (hors table) |
| 33×23 | 9 cm | 87 mm | 121,5 mm | 35,3 | 8,23 ml | 35,3 | table Cupa, ligne R 87 |
| 33×23 | 10 cm | 97 mm | 116,5 mm | 36,8 | 8,58 ml | 36,8 | table Cupa, ligne R 97 |
| 33×23 | 11 cm | 107 mm | 111,5 mm | 38,4 | 8,97 ml | 38,4 | table Cupa, ligne R 107 |
| 33×23 | 12 cm | 110 mm | 110,0 mm | 38,8 | 9,09 ml | 38,8 | table Cupa, ligne R 110 |
| 33×23 | 13 cm | 127 mm | 101,5 mm | 42,65 | 9,85 ml | 42,65 | formule Cupa (hors table) |
| 33×23 | 14 cm | 137 mm | 96,5 mm | 44,86 | 10,36 ml | 44,86 | formule Cupa (hors table) |
| 33×23 | 15 cm | 147 mm | 91,5 mm | 47,31 | 10,93 ml | 47,31 | formule Cupa (hors table) |
| 33×23 | 16 cm | 157 mm | 86,5 mm | 50,05 | 11,56 ml | 50,05 | formule Cupa (hors table) |
| 32×22 | 8 cm | 77 mm | 121,5 mm | 36,9 | 8,23 ml | 36,9 | table Cupa, ligne R 77 |
| 32×22 | 9 cm | 87 mm | 116,5 mm | 38,4 | 8,58 ml | 38,4 | table Cupa, ligne R 87 |
| 32×22 | 10 cm | 97 mm | 111,5 mm | 40,2 | 8,97 ml | 40,2 | table Cupa, ligne R 97 |
| 32×22 | 11 cm | 103 mm | 108,5 mm | 41,3 | 9,22 ml | 41,3 | table Cupa, ligne R 103 |
| 32×22 | 12 cm | 117 mm | 101,5 mm | 44,58 | 9,85 ml | 44,58 | formule Cupa (hors table) |
| 32×22 | 13 cm | 127 mm | 96,5 mm | 46,89 | 10,36 ml | 46,89 | formule Cupa (hors table) |
| 32×22 | 14 cm | 137 mm | 91,5 mm | 49,45 | 10,93 ml | 49,45 | formule Cupa (hors table) |
| 32×22 | 15 cm | 147 mm | 86,5 mm | 52,31 | 11,56 ml | 52,31 | formule Cupa (hors table) |
| 32×22 | 16 cm | 157 mm | 81,5 mm | 55,52 | 12,27 ml | 55,52 | formule Cupa (hors table) |
| 30×22 | 8 cm | 77 mm | 111,5 mm | 40,2 | 8,97 ml | 40,2 | table Cupa, ligne R 77 |
| 30×22 | 9 cm | 87 mm | 106,5 mm | 42,1 | 9,39 ml | 42,1 | table Cupa, ligne R 87 |
| 30×22 | 10 cm | 97 mm | 101,5 mm | 44,1 | 9,85 ml | 44,1 | table Cupa, ligne R 97 |
| 30×22 | 11 cm | 100 mm | 100,0 mm | 44,8 | 10,00 ml | 44,8 | table Cupa, ligne R 100 |
| 30×22 | 12 cm | 117 mm | 91,5 mm | 49,45 | 10,93 ml | 49,45 | formule Cupa (hors table) |
| 30×22 | 13 cm | 127 mm | 86,5 mm | 52,31 | 11,56 ml | 52,31 | formule Cupa (hors table) |
| 30×22 | 14 cm | 137 mm | 81,5 mm | 55,52 | 12,27 ml | 55,52 | formule Cupa (hors table) |
| 30×22 | 15 cm | 147 mm | 76,5 mm | 59,15 | 13,07 ml | 59,15 | formule Cupa (hors table) |
| 30×22 | 16 cm | 157 mm | 71,5 mm | 63,29 | 13,99 ml | 63,29 | formule Cupa (hors table) |
| 30×20 | 8 cm | 77 mm | 111,5 mm | 44,1 | 8,97 ml | 44,1 | table Cupa, ligne R 77 |
| 30×20 | 9 cm | 87 mm | 106,5 mm | 46,2 | 9,39 ml | 46,2 | table Cupa, ligne R 87 |
| 30×20 | 10 cm | 97 mm | 101,5 mm | 48,5 | 9,85 ml | 48,5 | table Cupa, ligne R 97 |
| 30×20 | 11 cm | 100 mm | 100,0 mm | 49,2 | 10,00 ml | 49,2 | table Cupa, ligne R 100 |
| 30×20 | 12 cm | 117 mm | 91,5 mm | 54,37 | 10,93 ml | 54,37 | formule Cupa (hors table) |
| 30×20 | 13 cm | 127 mm | 86,5 mm | 57,52 | 11,56 ml | 57,52 | formule Cupa (hors table) |
| 30×20 | 14 cm | 137 mm | 81,5 mm | 61,04 | 12,27 ml | 61,04 | formule Cupa (hors table) |
| 30×20 | 15 cm | 147 mm | 76,5 mm | 65,03 | 13,07 ml | 65,03 | formule Cupa (hors table) |
| 30×20 | 16 cm | 157 mm | 71,5 mm | 69,58 | 13,99 ml | 69,58 | formule Cupa (hors table) |
| 30×18 | 8 cm | 77 mm | 111,5 mm | 49 | 8,97 ml | 49 | table Cupa, ligne R 77 |
| 30×18 | 9 cm | 87 mm | 106,5 mm | 51,3 | 9,39 ml | 51,3 | table Cupa, ligne R 87 |
| 30×18 | 10 cm | 97 mm | 101,5 mm | 53,8 | 9,85 ml | 53,8 | table Cupa, ligne R 97 |
| 30×18 | 11 cm | 100 mm | 100,0 mm | 54,6 | 10,00 ml | 54,6 | table Cupa, ligne R 100 |
| 30×18 | 12 cm | 117 mm | 91,5 mm | 60,38 | 10,93 ml | 60,38 | formule Cupa (hors table) |
| 30×18 | 13 cm | 127 mm | 86,5 mm | 63,87 | 11,56 ml | 63,87 | formule Cupa (hors table) |
| 30×18 | 14 cm | 137 mm | 81,5 mm | 67,79 | 12,27 ml | 67,79 | formule Cupa (hors table) |
| 30×18 | 15 cm | 147 mm | 76,5 mm | 72,22 | 13,07 ml | 72,22 | formule Cupa (hors table) |
| 30×18 | 16 cm | 157 mm | 71,5 mm | 77,27 | 13,99 ml | 77,27 | formule Cupa (hors table) |

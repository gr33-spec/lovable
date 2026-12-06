# Tableau des ardoises : format, pente et zone → recouvrement, pureau, crochet, ardoises, liteaux

Document généré par le code (`packages/domain/test/tableau-ardoises.test.ts`) : c'est exactement ce que Mobiiz applique.
Règle de Greg du 6 décembre 2026 (avant, 17 novembre : format + crochet → pureau).

## La règle, en clair

- On ne demande ni le pureau, ni la pente, ni la taille des crochets. La pente vient du devis ou de la voix, sinon de la valeur de la région (Bretagne : 45°) ; la zone vient de la commune.
- Recouvrement : le tableau du NF DTU 40.11 (annexe B, relu chez Cupa et Rathscheck), selon la pente, la zone et le rampant (ici ≤ 5,50 m).
- Pureau = (hauteur de l'ardoise − recouvrement) ÷ 2. Il ne se tire jamais du crochet.
- Crochet = recouvrement + 3 mm, arrondi au centimètre supérieur (Cupa, Frénéhard). Un crochet écrit qui ne va pas avec ce pureau fait une seule question : « Avec ce pureau, il faut des crochets de X. Je garde X ou tes crochets de Y ? ».
- Ardoises au m² : la valeur de la table des fabricants (Cupa) quand elle existe pour ce format et ce recouvrement ; sinon la formule 1 ÷ (pureau × (largeur + épaisseur du crochet)).
- Ardoises à commander = surface × ardoises au m² + **5 % de chutes**.
- Crochets = un par ardoise commandée. Pose à agrafe : 4 sur 5 à agrafe, le cinquième à pointe (au droit des chevrons), chacun arrondi au-dessus. Le tableau compte une pose à agrafe.
- Liteaux = un rang par pureau (surface ÷ pureau) + **10 % de chute au total**, aboutage compris (Greg, 22 novembre 2026).

## Le tableau (quantités pour 100 m² de toiture)

| Format | Pente | Zone | Recouvrement | Pureau | Crochet | Ardoises au m² | D'où vient le chiffre | Ardoises pour 100 m² | Crochets pour 100 m² (à agrafe + à pointe) | Liteaux pour 100 m² |
|---|---|---|---|---|---|---|---|---|---|---|
| 40×25 | 30° | 1 | 97 mm | 15,15 cm | de 10 | 26,3 | formule | 2 762 | 2 763 (2 210 + 553) | 726 ml |
| 40×25 | 30° | 2 | 107 mm | 14,65 cm | de 11 | 27,19 | formule | 2 856 | 2 857 (2 285 + 572) | 751 ml |
| 40×25 | 30° | 3 | 119 mm | 14,05 cm | de 13 | 28 | table des fabricants | 2 940 | 2 940 (2 352 + 588) | 783 ml |
| 40×25 | 35° | 1 | 87 mm | 15,65 cm | de 9 | 25,46 | formule | 2 674 | 2 675 (2 140 + 535) | 703 ml |
| 40×25 | 35° | 2 | 94 mm | 15,3 cm | de 10 | 26,04 | formule | 2 735 | 2 735 (2 188 + 547) | 719 ml |
| 40×25 | 35° | 3 | 106 mm | 14,7 cm | de 11 | 27,1 | formule | 2 846 | 2 847 (2 277 + 570) | 748 ml |
| 40×25 | 40° | 1 | 80 mm | 16 cm | de 9 | 24,9 | formule | 2 615 | 2 615 (2 092 + 523) | 688 ml |
| 40×25 | 40° | 2 | 89 mm | 15,55 cm | de 10 | 25,62 | formule | 2 691 | 2 692 (2 153 + 539) | 707 ml |
| 40×25 | 40° | 3 | 97 mm | 15,15 cm | de 10 | 26,3 | formule | 2 762 | 2 763 (2 210 + 553) | 726 ml |
| 40×25 | 45° | 1 | 73 mm | 16,35 cm | de 8 | 24,37 | formule | 2 559 | 2 560 (2 048 + 512) | 673 ml |
| 40×25 | 45° | 2 | 80 mm | 16 cm | de 9 | 24,9 | formule | 2 615 | 2 615 (2 092 + 523) | 688 ml |
| 40×25 | 45° | 3 | 89 mm | 15,55 cm | de 10 | 25,62 | formule | 2 691 | 2 692 (2 153 + 539) | 707 ml |
| 40×25 | 50° | 1 | 73 mm | 16,35 cm | de 8 | 24,37 | formule | 2 559 | 2 560 (2 048 + 512) | 673 ml |
| 40×25 | 50° | 2 | 80 mm | 16 cm | de 9 | 24,9 | formule | 2 615 | 2 615 (2 092 + 523) | 688 ml |
| 40×25 | 50° | 3 | 89 mm | 15,55 cm | de 10 | 25,62 | formule | 2 691 | 2 692 (2 153 + 539) | 707 ml |
| 40×25 | 60° | 1 | 65 mm | 16,75 cm | de 7 | 23,79 | formule | 2 498 | 2 499 (1 999 + 500) | 657 ml |
| 40×25 | 60° | 2 | 69 mm | 16,55 cm | de 8 | 24,07 | formule | 2 528 | 2 529 (2 023 + 506) | 665 ml |
| 40×25 | 60° | 3 | 77 mm | 16,15 cm | de 8 | 24,67 | formule | 2 591 | 2 592 (2 073 + 519) | 681 ml |
| 40×22 | 30° | 1 | 97 mm | 15,15 cm | de 10 | 29,6 | table des fabricants | 3 108 | 3 109 (2 487 + 622) | 726 ml |
| 40×22 | 30° | 2 | 107 mm | 14,65 cm | de 11 | 30,6 | table des fabricants | 3 213 | 3 214 (2 571 + 643) | 751 ml |
| 40×22 | 30° | 3 | 119 mm | 14,05 cm | de 13 | 31,8 | table des fabricants | 3 339 | 3 340 (2 672 + 668) | 783 ml |
| 40×22 | 35° | 1 | 87 mm | 15,65 cm | de 9 | 28,91 | formule | 3 036 | 3 037 (2 429 + 608) | 703 ml |
| 40×22 | 35° | 2 | 94 mm | 15,3 cm | de 10 | 29,3 | table des fabricants | 3 077 | 3 078 (2 462 + 616) | 719 ml |
| 40×22 | 35° | 3 | 106 mm | 14,7 cm | de 11 | 30,78 | formule | 3 233 | 3 234 (2 587 + 647) | 748 ml |
| 40×22 | 40° | 1 | 80 mm | 16 cm | de 9 | 28,28 | formule | 2 970 | 2 970 (2 376 + 594) | 688 ml |
| 40×22 | 40° | 2 | 89 mm | 15,55 cm | de 10 | 29,1 | formule | 3 056 | 3 057 (2 445 + 612) | 707 ml |
| 40×22 | 40° | 3 | 97 mm | 15,15 cm | de 10 | 29,6 | table des fabricants | 3 108 | 3 109 (2 487 + 622) | 726 ml |
| 40×22 | 45° | 1 | 73 mm | 16,35 cm | de 8 | 27,68 | formule | 2 906 | 2 907 (2 325 + 582) | 673 ml |
| 40×22 | 45° | 2 | 80 mm | 16 cm | de 9 | 28,28 | formule | 2 970 | 2 970 (2 376 + 594) | 688 ml |
| 40×22 | 45° | 3 | 89 mm | 15,55 cm | de 10 | 29,1 | formule | 3 056 | 3 057 (2 445 + 612) | 707 ml |
| 40×22 | 50° | 1 | 73 mm | 16,35 cm | de 8 | 27,68 | formule | 2 906 | 2 907 (2 325 + 582) | 673 ml |
| 40×22 | 50° | 2 | 80 mm | 16 cm | de 9 | 28,28 | formule | 2 970 | 2 970 (2 376 + 594) | 688 ml |
| 40×22 | 50° | 3 | 89 mm | 15,55 cm | de 10 | 29,1 | formule | 3 056 | 3 057 (2 445 + 612) | 707 ml |
| 40×22 | 60° | 1 | 65 mm | 16,75 cm | de 7 | 27,01 | formule | 2 837 | 2 838 (2 270 + 568) | 657 ml |
| 40×22 | 60° | 2 | 69 mm | 16,55 cm | de 8 | 27,34 | formule | 2 871 | 2 872 (2 297 + 575) | 665 ml |
| 40×22 | 60° | 3 | 77 mm | 16,15 cm | de 8 | 28,02 | formule | 2 942 | 2 943 (2 354 + 589) | 681 ml |
| 35×25 | 30° | 1 | 97 mm | 12,65 cm | de 10 | 31,2 | table des fabricants | 3 276 | 3 277 (2 621 + 656) | 870 ml |
| 35×25 | 30° | 2 | 107 mm | 12,15 cm | de 11 | 32,5 | table des fabricants | 3 413 | 3 414 (2 731 + 683) | 905 ml |
| 35×25 | 30° | 3 | 119 mm | 11,55 cm | de 13 | 34,49 | formule | 3 622 | 3 623 (2 898 + 725) | 952 ml |
| 35×25 | 35° | 1 | 87 mm | 13,15 cm | de 9 | 30,3 | formule | 3 182 | 3 183 (2 546 + 637) | 837 ml |
| 35×25 | 35° | 2 | 94 mm | 12,8 cm | de 10 | 30,8 | table des fabricants | 3 234 | 3 235 (2 588 + 647) | 859 ml |
| 35×25 | 35° | 3 | 106 mm | 12,2 cm | de 11 | 32,66 | formule | 3 429 | 3 430 (2 744 + 686) | 902 ml |
| 35×25 | 40° | 1 | 80 mm | 13,5 cm | de 9 | 29,51 | formule | 3 099 | 3 100 (2 480 + 620) | 815 ml |
| 35×25 | 40° | 2 | 89 mm | 13,05 cm | de 10 | 30,2 | table des fabricants | 3 171 | 3 172 (2 537 + 635) | 843 ml |
| 35×25 | 40° | 3 | 97 mm | 12,65 cm | de 10 | 31,2 | table des fabricants | 3 276 | 3 277 (2 621 + 656) | 870 ml |
| 35×25 | 45° | 1 | 73 mm | 13,85 cm | de 8 | 28,77 | formule | 3 021 | 3 022 (2 417 + 605) | 794 ml |
| 35×25 | 45° | 2 | 80 mm | 13,5 cm | de 9 | 29,51 | formule | 3 099 | 3 100 (2 480 + 620) | 815 ml |
| 35×25 | 45° | 3 | 89 mm | 13,05 cm | de 10 | 30,2 | table des fabricants | 3 171 | 3 172 (2 537 + 635) | 843 ml |
| 35×25 | 50° | 1 | 73 mm | 13,85 cm | de 8 | 28,77 | formule | 3 021 | 3 022 (2 417 + 605) | 794 ml |
| 35×25 | 50° | 2 | 80 mm | 13,5 cm | de 9 | 29,51 | formule | 3 099 | 3 100 (2 480 + 620) | 815 ml |
| 35×25 | 50° | 3 | 89 mm | 13,05 cm | de 10 | 30,2 | table des fabricants | 3 171 | 3 172 (2 537 + 635) | 843 ml |
| 35×25 | 60° | 1 | 65 mm | 14,25 cm | de 7 | 27,96 | formule | 2 936 | 2 937 (2 349 + 588) | 772 ml |
| 35×25 | 60° | 2 | 69 mm | 14,05 cm | de 8 | 28,36 | formule | 2 978 | 2 979 (2 383 + 596) | 783 ml |
| 35×25 | 60° | 3 | 77 mm | 13,65 cm | de 8 | 29,19 | formule | 3 065 | 3 065 (2 452 + 613) | 806 ml |
| 35×22 | 30° | 1 | 97 mm | 12,65 cm | de 10 | 35,4 | table des fabricants | 3 717 | 3 718 (2 974 + 744) | 870 ml |
| 35×22 | 30° | 2 | 107 mm | 12,15 cm | de 11 | 36,9 | table des fabricants | 3 875 | 3 875 (3 100 + 775) | 905 ml |
| 35×22 | 30° | 3 | 119 mm | 11,55 cm | de 13 | 39,18 | formule | 4 114 | 4 115 (3 292 + 823) | 952 ml |
| 35×22 | 35° | 1 | 87 mm | 13,15 cm | de 9 | 34,41 | formule | 3 614 | 3 615 (2 892 + 723) | 837 ml |
| 35×22 | 35° | 2 | 94 mm | 12,8 cm | de 10 | 35 | table des fabricants | 3 675 | 3 675 (2 940 + 735) | 859 ml |
| 35×22 | 35° | 3 | 106 mm | 12,2 cm | de 11 | 37,09 | formule | 3 895 | 3 895 (3 116 + 779) | 902 ml |
| 35×22 | 40° | 1 | 80 mm | 13,5 cm | de 9 | 33,52 | formule | 3 520 | 3 520 (2 816 + 704) | 815 ml |
| 35×22 | 40° | 2 | 89 mm | 13,05 cm | de 10 | 34,3 | table des fabricants | 3 602 | 3 603 (2 882 + 721) | 843 ml |
| 35×22 | 40° | 3 | 97 mm | 12,65 cm | de 10 | 35,4 | table des fabricants | 3 717 | 3 718 (2 974 + 744) | 870 ml |
| 35×22 | 45° | 1 | 73 mm | 13,85 cm | de 8 | 32,67 | formule | 3 431 | 3 432 (2 745 + 687) | 794 ml |
| 35×22 | 45° | 2 | 80 mm | 13,5 cm | de 9 | 33,52 | formule | 3 520 | 3 520 (2 816 + 704) | 815 ml |
| 35×22 | 45° | 3 | 89 mm | 13,05 cm | de 10 | 34,3 | table des fabricants | 3 602 | 3 603 (2 882 + 721) | 843 ml |
| 35×22 | 50° | 1 | 73 mm | 13,85 cm | de 8 | 32,67 | formule | 3 431 | 3 432 (2 745 + 687) | 794 ml |
| 35×22 | 50° | 2 | 80 mm | 13,5 cm | de 9 | 33,52 | formule | 3 520 | 3 520 (2 816 + 704) | 815 ml |
| 35×22 | 50° | 3 | 89 mm | 13,05 cm | de 10 | 34,3 | table des fabricants | 3 602 | 3 603 (2 882 + 721) | 843 ml |
| 35×22 | 60° | 1 | 65 mm | 14,25 cm | de 7 | 31,75 | formule | 3 335 | 3 335 (2 668 + 667) | 772 ml |
| 35×22 | 60° | 2 | 69 mm | 14,05 cm | de 8 | 32,21 | formule | 3 382 | 3 383 (2 706 + 677) | 783 ml |
| 35×22 | 60° | 3 | 77 mm | 13,65 cm | de 8 | 33,15 | formule | 3 481 | 3 482 (2 785 + 697) | 806 ml |
| 33×23 | 30° | 1 | 97 mm | 11,65 cm | de 10 | 36,8 | table des fabricants | 3 864 | 3 865 (3 092 + 773) | 944 ml |
| 33×23 | 30° | 2 | 107 mm | 11,15 cm | de 11 | 38,4 | table des fabricants | 4 032 | 4 033 (3 226 + 807) | 987 ml |
| 33×23 | 30° | 3 | 119 mm | 10,55 cm | de 13 | 41,03 | formule | 4 309 | 4 310 (3 448 + 862) | 1 043 ml |
| 33×23 | 35° | 1 | 87 mm | 12,15 cm | de 9 | 35,3 | table des fabricants | 3 707 | 3 708 (2 966 + 742) | 905 ml |
| 33×23 | 35° | 2 | 94 mm | 11,8 cm | de 10 | 36,3 | table des fabricants | 3 812 | 3 813 (3 050 + 763) | 932 ml |
| 33×23 | 35° | 3 | 106 mm | 11,2 cm | de 11 | 38,65 | formule | 4 059 | 4 060 (3 248 + 812) | 982 ml |
| 33×23 | 40° | 1 | 80 mm | 12,5 cm | de 9 | 34,63 | formule | 3 637 | 3 638 (2 910 + 728) | 880 ml |
| 33×23 | 40° | 2 | 89 mm | 12,05 cm | de 10 | 35,6 | table des fabricants | 3 738 | 3 739 (2 991 + 748) | 913 ml |
| 33×23 | 40° | 3 | 97 mm | 11,65 cm | de 10 | 36,8 | table des fabricants | 3 864 | 3 865 (3 092 + 773) | 944 ml |
| 33×23 | 45° | 1 | 73 mm | 12,85 cm | de 8 | 33,69 | formule | 3 538 | 3 539 (2 831 + 708) | 856 ml |
| 33×23 | 45° | 2 | 80 mm | 12,5 cm | de 9 | 34,63 | formule | 3 637 | 3 638 (2 910 + 728) | 880 ml |
| 33×23 | 45° | 3 | 89 mm | 12,05 cm | de 10 | 35,6 | table des fabricants | 3 738 | 3 739 (2 991 + 748) | 913 ml |
| 33×23 | 50° | 1 | 73 mm | 12,85 cm | de 8 | 33,69 | formule | 3 538 | 3 539 (2 831 + 708) | 856 ml |
| 33×23 | 50° | 2 | 80 mm | 12,5 cm | de 9 | 34,63 | formule | 3 637 | 3 638 (2 910 + 728) | 880 ml |
| 33×23 | 50° | 3 | 89 mm | 12,05 cm | de 10 | 35,6 | table des fabricants | 3 738 | 3 739 (2 991 + 748) | 913 ml |
| 33×23 | 60° | 1 | 65 mm | 13,25 cm | de 7 | 32,67 | formule | 3 431 | 3 432 (2 745 + 687) | 830 ml |
| 33×23 | 60° | 2 | 69 mm | 13,05 cm | de 8 | 33,17 | formule | 3 484 | 3 485 (2 788 + 697) | 843 ml |
| 33×23 | 60° | 3 | 77 mm | 12,65 cm | de 8 | 34,22 | formule | 3 594 | 3 595 (2 876 + 719) | 870 ml |
| 32×22 | 30° | 1 | 97 mm | 11,15 cm | de 10 | 40,2 | table des fabricants | 4 221 | 4 222 (3 377 + 845) | 987 ml |
| 32×22 | 30° | 2 | 107 mm | 10,65 cm | de 11 | 42,49 | formule | 4 462 | 4 463 (3 570 + 893) | 1 033 ml |
| 32×22 | 30° | 3 | 119 mm | 10,05 cm | de 13 | 45,02 | formule | 4 728 | 4 729 (3 783 + 946) | 1 095 ml |
| 32×22 | 35° | 1 | 87 mm | 11,65 cm | de 9 | 38,4 | table des fabricants | 4 032 | 4 033 (3 226 + 807) | 944 ml |
| 32×22 | 35° | 2 | 94 mm | 11,3 cm | de 10 | 39,6 | table des fabricants | 4 158 | 4 159 (3 327 + 832) | 973 ml |
| 32×22 | 35° | 3 | 106 mm | 10,7 cm | de 11 | 42,29 | formule | 4 441 | 4 442 (3 553 + 889) | 1 028 ml |
| 32×22 | 40° | 1 | 80 mm | 12 cm | de 9 | 37,3 | table des fabricants | 3 917 | 3 918 (3 134 + 784) | 917 ml |
| 32×22 | 40° | 2 | 89 mm | 11,55 cm | de 10 | 38,8 | table des fabricants | 4 074 | 4 075 (3 260 + 815) | 952 ml |
| 32×22 | 40° | 3 | 97 mm | 11,15 cm | de 10 | 40,2 | table des fabricants | 4 221 | 4 222 (3 377 + 845) | 987 ml |
| 32×22 | 45° | 1 | 73 mm | 12,35 cm | de 8 | 36,3 | table des fabricants | 3 812 | 3 813 (3 050 + 763) | 891 ml |
| 32×22 | 45° | 2 | 80 mm | 12 cm | de 9 | 37,3 | table des fabricants | 3 917 | 3 918 (3 134 + 784) | 917 ml |
| 32×22 | 45° | 3 | 89 mm | 11,55 cm | de 10 | 38,8 | table des fabricants | 4 074 | 4 075 (3 260 + 815) | 952 ml |
| 32×22 | 50° | 1 | 73 mm | 12,35 cm | de 8 | 36,3 | table des fabricants | 3 812 | 3 813 (3 050 + 763) | 891 ml |
| 32×22 | 50° | 2 | 80 mm | 12 cm | de 9 | 37,3 | table des fabricants | 3 917 | 3 918 (3 134 + 784) | 917 ml |
| 32×22 | 50° | 3 | 89 mm | 11,55 cm | de 10 | 38,8 | table des fabricants | 4 074 | 4 075 (3 260 + 815) | 952 ml |
| 32×22 | 60° | 1 | 65 mm | 12,75 cm | de 7 | 35,49 | formule | 3 727 | 3 728 (2 982 + 746) | 863 ml |
| 32×22 | 60° | 2 | 69 mm | 12,55 cm | de 8 | 35,7 | table des fabricants | 3 749 | 3 750 (3 000 + 750) | 876 ml |
| 32×22 | 60° | 3 | 77 mm | 12,15 cm | de 8 | 36,9 | table des fabricants | 3 875 | 3 875 (3 100 + 775) | 905 ml |
| 30×22 | 30° | 1 | 97 mm | 10,15 cm | de 10 | 44,1 | table des fabricants | 4 631 | 4 632 (3 705 + 927) | 1 084 ml |
| 30×22 | 30° | 2 | 107 mm | 9,65 cm | de 11 | 46,89 | formule | 4 924 | 4 925 (3 940 + 985) | 1 140 ml |
| 30×22 | 30° | 3 | 119 mm | 9,05 cm | de 13 | 50 | formule | 5 250 | 5 250 (4 200 + 1 050) | 1 215 ml |
| 30×22 | 35° | 1 | 87 mm | 10,65 cm | de 9 | 42,1 | table des fabricants | 4 421 | 4 422 (3 537 + 885) | 1 033 ml |
| 30×22 | 35° | 2 | 94 mm | 10,3 cm | de 10 | 43,5 | table des fabricants | 4 568 | 4 569 (3 655 + 914) | 1 068 ml |
| 30×22 | 35° | 3 | 106 mm | 9,7 cm | de 11 | 46,65 | formule | 4 899 | 4 900 (3 920 + 980) | 1 134 ml |
| 30×22 | 40° | 1 | 80 mm | 11 cm | de 9 | 40,7 | table des fabricants | 4 274 | 4 275 (3 420 + 855) | 1 000 ml |
| 30×22 | 40° | 2 | 89 mm | 10,55 cm | de 10 | 42,5 | table des fabricants | 4 463 | 4 464 (3 571 + 893) | 1 043 ml |
| 30×22 | 40° | 3 | 97 mm | 10,15 cm | de 10 | 44,1 | table des fabricants | 4 631 | 4 632 (3 705 + 927) | 1 084 ml |
| 30×22 | 45° | 1 | 73 mm | 11,35 cm | de 8 | 39,5 | table des fabricants | 4 148 | 4 149 (3 319 + 830) | 969 ml |
| 30×22 | 45° | 2 | 80 mm | 11 cm | de 9 | 40,7 | table des fabricants | 4 274 | 4 275 (3 420 + 855) | 1 000 ml |
| 30×22 | 45° | 3 | 89 mm | 10,55 cm | de 10 | 42,5 | table des fabricants | 4 463 | 4 464 (3 571 + 893) | 1 043 ml |
| 30×22 | 50° | 1 | 73 mm | 11,35 cm | de 8 | 39,5 | table des fabricants | 4 148 | 4 149 (3 319 + 830) | 969 ml |
| 30×22 | 50° | 2 | 80 mm | 11 cm | de 9 | 40,7 | table des fabricants | 4 274 | 4 275 (3 420 + 855) | 1 000 ml |
| 30×22 | 50° | 3 | 89 mm | 10,55 cm | de 10 | 42,5 | table des fabricants | 4 463 | 4 464 (3 571 + 893) | 1 043 ml |
| 30×22 | 60° | 1 | 65 mm | 11,75 cm | de 7 | 38,51 | formule | 4 044 | 4 045 (3 236 + 809) | 936 ml |
| 30×22 | 60° | 2 | 69 mm | 11,55 cm | de 8 | 38,8 | table des fabricants | 4 074 | 4 075 (3 260 + 815) | 952 ml |
| 30×22 | 60° | 3 | 77 mm | 11,15 cm | de 8 | 40,2 | table des fabricants | 4 221 | 4 222 (3 377 + 845) | 987 ml |
| 30×20 | 30° | 1 | 97 mm | 10,15 cm | de 10 | 48,5 | table des fabricants | 5 093 | 5 094 (4 075 + 1 019) | 1 084 ml |
| 30×20 | 30° | 2 | 107 mm | 9,65 cm | de 11 | 51,56 | formule | 5 414 | 5 415 (4 332 + 1 083) | 1 140 ml |
| 30×20 | 30° | 3 | 119 mm | 9,05 cm | de 13 | 54,97 | formule | 5 773 | 5 774 (4 619 + 1 155) | 1 215 ml |
| 30×20 | 35° | 1 | 87 mm | 10,65 cm | de 9 | 46,2 | table des fabricants | 4 851 | 4 852 (3 881 + 971) | 1 033 ml |
| 30×20 | 35° | 2 | 94 mm | 10,3 cm | de 10 | 47,8 | table des fabricants | 5 019 | 5 020 (4 016 + 1 004) | 1 068 ml |
| 30×20 | 35° | 3 | 106 mm | 9,7 cm | de 11 | 51,29 | formule | 5 386 | 5 387 (4 309 + 1 078) | 1 134 ml |
| 30×20 | 40° | 1 | 80 mm | 11 cm | de 9 | 44,7 | table des fabricants | 4 694 | 4 695 (3 756 + 939) | 1 000 ml |
| 30×20 | 40° | 2 | 89 mm | 10,55 cm | de 10 | 46,6 | table des fabricants | 4 893 | 4 894 (3 915 + 979) | 1 043 ml |
| 30×20 | 40° | 3 | 97 mm | 10,15 cm | de 10 | 48,5 | table des fabricants | 5 093 | 5 094 (4 075 + 1 019) | 1 084 ml |
| 30×20 | 45° | 1 | 73 mm | 11,35 cm | de 8 | 43,4 | table des fabricants | 4 557 | 4 558 (3 646 + 912) | 969 ml |
| 30×20 | 45° | 2 | 80 mm | 11 cm | de 9 | 44,7 | table des fabricants | 4 694 | 4 695 (3 756 + 939) | 1 000 ml |
| 30×20 | 45° | 3 | 89 mm | 10,55 cm | de 10 | 46,6 | table des fabricants | 4 893 | 4 894 (3 915 + 979) | 1 043 ml |
| 30×20 | 50° | 1 | 73 mm | 11,35 cm | de 8 | 43,4 | table des fabricants | 4 557 | 4 558 (3 646 + 912) | 969 ml |
| 30×20 | 50° | 2 | 80 mm | 11 cm | de 9 | 44,7 | table des fabricants | 4 694 | 4 695 (3 756 + 939) | 1 000 ml |
| 30×20 | 50° | 3 | 89 mm | 10,55 cm | de 10 | 46,6 | table des fabricants | 4 893 | 4 894 (3 915 + 979) | 1 043 ml |
| 30×20 | 60° | 1 | 65 mm | 11,75 cm | de 7 | 41,9 | table des fabricants | 4 400 | 4 400 (3 520 + 880) | 936 ml |
| 30×20 | 60° | 2 | 69 mm | 11,55 cm | de 8 | 42,6 | table des fabricants | 4 473 | 4 474 (3 579 + 895) | 952 ml |
| 30×20 | 60° | 3 | 77 mm | 11,15 cm | de 8 | 44,1 | table des fabricants | 4 631 | 4 632 (3 705 + 927) | 987 ml |
| 30×18 | 30° | 1 | 97 mm | 10,15 cm | de 10 | 53,8 | table des fabricants | 5 649 | 5 650 (4 520 + 1 130) | 1 084 ml |
| 30×18 | 30° | 2 | 107 mm | 9,65 cm | de 11 | 57,25 | formule | 6 012 | 6 013 (4 810 + 1 203) | 1 140 ml |
| 30×18 | 30° | 3 | 119 mm | 9,05 cm | de 13 | 61,05 | formule | 6 411 | 6 412 (5 129 + 1 283) | 1 215 ml |
| 30×18 | 35° | 1 | 87 mm | 10,65 cm | de 9 | 51,3 | table des fabricants | 5 387 | 5 388 (4 310 + 1 078) | 1 033 ml |
| 30×18 | 35° | 2 | 94 mm | 10,3 cm | de 10 | 53 | table des fabricants | 5 565 | 5 565 (4 452 + 1 113) | 1 068 ml |
| 30×18 | 35° | 3 | 106 mm | 9,7 cm | de 11 | 56,96 | formule | 5 981 | 5 982 (4 785 + 1 197) | 1 134 ml |
| 30×18 | 40° | 1 | 80 mm | 11 cm | de 9 | 49,6 | table des fabricants | 5 208 | 5 209 (4 167 + 1 042) | 1 000 ml |
| 30×18 | 40° | 2 | 89 mm | 10,55 cm | de 10 | 51,7 | table des fabricants | 5 429 | 5 430 (4 344 + 1 086) | 1 043 ml |
| 30×18 | 40° | 3 | 97 mm | 10,15 cm | de 10 | 53,8 | table des fabricants | 5 649 | 5 650 (4 520 + 1 130) | 1 084 ml |
| 30×18 | 45° | 1 | 73 mm | 11,35 cm | de 8 | 48,1 | table des fabricants | 5 051 | 5 052 (4 041 + 1 011) | 969 ml |
| 30×18 | 45° | 2 | 80 mm | 11 cm | de 9 | 49,6 | table des fabricants | 5 208 | 5 209 (4 167 + 1 042) | 1 000 ml |
| 30×18 | 45° | 3 | 89 mm | 10,55 cm | de 10 | 51,7 | table des fabricants | 5 429 | 5 430 (4 344 + 1 086) | 1 043 ml |
| 30×18 | 50° | 1 | 73 mm | 11,35 cm | de 8 | 48,1 | table des fabricants | 5 051 | 5 052 (4 041 + 1 011) | 969 ml |
| 30×18 | 50° | 2 | 80 mm | 11 cm | de 9 | 49,6 | table des fabricants | 5 208 | 5 209 (4 167 + 1 042) | 1 000 ml |
| 30×18 | 50° | 3 | 89 mm | 10,55 cm | de 10 | 51,7 | table des fabricants | 5 429 | 5 430 (4 344 + 1 086) | 1 043 ml |
| 30×18 | 60° | 1 | 65 mm | 11,75 cm | de 7 | 46,5 | table des fabricants | 4 883 | 4 884 (3 907 + 977) | 936 ml |
| 30×18 | 60° | 2 | 69 mm | 11,55 cm | de 8 | 47,3 | table des fabricants | 4 967 | 4 968 (3 974 + 994) | 952 ml |
| 30×18 | 60° | 3 | 77 mm | 11,15 cm | de 8 | 49 | table des fabricants | 5 145 | 5 145 (4 116 + 1 029) | 987 ml |

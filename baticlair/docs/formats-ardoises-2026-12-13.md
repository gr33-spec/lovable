# Formats d'ardoise : inventaire (13 décembre 2026)

Demande de Greg (point 13, dictée « ardoise fibres-ciment losangée 40×40, 55 m² ») : les formats courants d'ardoise naturelle
et fibres-ciment, rectangulaires et losangés, avec le nombre au m², les fixations et le conditionnement, d'après les fiches
fabricants. Ce qui est dans le moteur (`packages/domain/src/referential/data/roofing.ts`) est marqué « au catalogue ».

## 1. Ardoise naturelle (rectangulaire)

Calcul : recouvrement du NF DTU 40.11 selon la pente et la zone, nombre au m² de la table Cupa quand elle existe, sinon la
formule (détail complet, toutes pentes et zones : `docs/tableau-ardoises.md`, généré par le code).

| Format | Au m² à 45°, zone 3 | Fixation | Vente | Au catalogue |
|---|---|---|---|---|
| 30×18 | 51,7 | 1 crochet par ardoise (inox, à agrafe ou à pointe) | à la pièce | oui |
| 30×20 | 46,6 | idem | à la pièce | oui |
| 30×22 | 42,5 | idem | à la pièce | oui |
| 32×22 | 38,8 | idem | à la pièce | oui |
| 33×23 | 35,6 | idem | à la pièce | oui |
| 35×22 | 34,3 | idem | à la pièce | oui |
| 35×25 | 30,2 | idem | à la pièce | oui |
| 40×22 | 29,1 | idem | à la pièce | oui |
| 40×25 | 25,6 | idem | à la pièce | oui |

Sources : Cupa Pizarras, tables de pose ; NF DTU 40.11 annexe B (relu chez Cupa et Rathscheck, jamais recopié). Crochets
vendus en boîtes chez le négoce : la liste les compte en pièces (règle du 7 décembre 2026).

## 2. Ardoise fibres-ciment rectangulaire

Calcul (manuel de pose Eternit) : au m² = 1 ÷ [(longueur − recouvrement) ÷ 2 × (largeur + joint de 6,3 mm)], recouvrement
de 70 à 120 mm ; valeur retenue à 45° (85 mm). Fixation : 2 clous inox par ardoise et 1 crochet d'antivent (fiche §4).

| Format | Au m² (70 à 120 mm) | Retenu | Liteaux au m² | Au catalogue |
|---|---|---|---|---|
| 30×20 | 42,2 à 53,9 | 45,1 | 9,30 m | oui |
| 32×22 | 35,4 à 44,2 | 37,6 | 8,51 m | oui |
| 32×23 | 33,9 à 42,3 | 36,0 | 8,51 m | oui |
| 33×23 | 32,6 à 40,3 | 34,5 | 8,16 m | oui |
| 33×24 | 31,2 à 38,7 | 33,1 | 8,16 m | oui |
| 40×22 | 26,8 à 31,6 | 28,1 | 6,35 m | oui |
| 40×24 | 24,6 à 29,0 | 25,8 | 6,35 m | oui |
| 40×27 | 21,9 à 25,9 | 23,0 | 6,35 m | oui |
| 45×30 | 17,2 à 19,8 | 17,9 | 5,48 m | oui |
| 60×30 | 12,3 à 13,6 | 12,7 | 3,88 m | oui |
| 60×40 | 9,3 à 10,3 | 9,6 | 3,88 m | oui |

Conditionnement (manuel Cedral 2022, colonnes « pièces par palette ») : 33×23 : 2 400 ; 40×22 : 1 920 ; 40×24 : 1 980 ;
45×30 : 1 440 ; 60×30 : 1 080. Vente à la pièce dans la liste ; le négoce donne sa palette.

## 3. Ardoise fibres-ciment losangée 40×40 (NOUVEAU au catalogue)

Source : manuel de pose Cedral (Etex, 2024), §4.3 à §4.5, pose en diagonale.

| Modèle | Au m² | Fixation | Recouvrement | Liteaux au m² |
|---|---|---|---|---|
| Losangée standard | 10,20 | 2 clous + 1 crochet de 120 mm | 84 mm | 5,18 m |
| N° 1 (Artoit) | 10,32 | 1 crochet de 130 mm (ou 2 clous + 1 crochet) | 84 mm | 5,26 m |
| N° 5 | 11,20 | 2 clous + 1 crampon tempête | 100 mm | 5,26 m |

- Retenu dans Mobiiz : 10,32 au m² (n° 1), ⓘ « de 10,2 à 11,2 au m² selon la pose » sur la ligne.
- 55 m² → 55 × 10,32 = 568 ardoises, plus 5 % de chutes : **596 ardoises** (Greg disait « environ 570 » : c'est le chiffre
  sans les chutes).
- Palette : 1 080 ardoises (manuel Cedral 2024, §1.3 ; le manuel 2022 disait 1 008).
- « Paquets de 14 » (relevé d'un négoce) : NON CONFIRMÉ sur une fiche fabricant. La liste compte en pièces ; le négoce dit
  son paquet.
- Crochets : 1 par ardoise ; clous : 2 par ardoise (en Suggestion, déjà calculés, jamais d'office).

## 4. Ce qui n'est pas au catalogue

- Ardoise naturelle losangée (« en écaille », « à pointe ») : pas de table fabricant lue ; une ligne qui la nomme part telle
  qu'écrite.
- Ardoise fibres-ciment 60×40 losangée et formats spéciaux de façade : hors couverture, non ajoutés.

## 5. Le mot « crochet cosinus »

Recherche web du 13 décembre 2026 : aucune page de fabricant ni de négoce ne cite ce terme. Ajouté au lexique sur la parole
de Greg (mot d'atelier : crochet légèrement coudé), source `greg-2026-12-13` (`referentiels/lexique/ajouts.json`).

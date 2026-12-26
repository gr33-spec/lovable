# Les questions que Mobiiz pose encore en couverture (6 décembre 2026)

Liste tirée du référentiel couverture (`packages/domain/src/referential/data/roofing.ts`, fiche `roofing-2026.12.06`). Elle répond au point 3d de Greg : pour chaque question, « garder » ou « valeur par défaut X avec ⓘ », avec la source.

**Rien ici n'est encore changé dans le code.** Greg valide ligne par ligne. Seuls les points a à c sont faits (voir en bas).

Rappels :
- Une donnée écrite au devis, dite à la voix ou tapée n'est jamais redemandée.
- Une valeur par défaut avec ⓘ se change d'un toucher sur la ligne, et la liste se recalcule aussitôt.
- Les valeurs par défaut sont rangées par région dans la fiche métier (`DEFAUTS_PAR_REGION_COUVERTURE`). Seule la Bretagne est remplie pour l'instant.

## 1. Les mesures : garder (jamais inventées)

Ces questions demandent une mesure du chantier. Les règles disent : « l'app ne demande jamais une quantité » et « aucune quantité inventée ». Elles ne se posent que si le devis ou la voix ne donnent pas la mesure.

| Question | Proposition | Source |
|---|---|---|
| Surface du toit ? | garder | règle numéro un (rien d'inventé) |
| Longueur de gouttière ? / de noue ? / d'arêtier ? / du faîtage ? / des rives ? / du chéneau ? / de bande zinc ou plomb ? | garder | idem |
| Hauteur d'une descente ? | garder | idem |
| Combien de descentes ? / d'angles ? / d'arêtiers ? / de fenêtres de toit ? / de cheminées ? / de sorties de toit ? | garder | idem |
| Pour [la pièce], combien de feuilles de zinc ? (si l'artisan plie) | garder | Greg, 10 octobre : « on veut juste un nombre de feuilles » |
| Quelle longueur d'égout ? (après « non » à l'égout compris) | garder | Greg, 21 novembre 2026 |
| Tu vas remanier. Je te prévois des ardoises ? | garder | règle du fondateur |

## 2. Ce que le négoce doit savoir pour servir : garder

| Question | Proposition | Source |
|---|---|---|
| Ton ardoise : 1er choix, 2e choix ou NF ? | garder (habitude retenue ensuite) | règle du comptoir §47.8 |
| Agrafe ou pointe ? | garder | règles du fondateur : « pas de défaut » |
| Tes pièces pliées : tu les plies ou tu les achètes faites ? | garder (obligatoire) | §48.6, Greg 17 novembre 2026 |
| Développé de la bande zinc ? (pièce commandée faite) | garder | §48.6 |
| Gouttière : quel modèle ? / de 25, 28, 33 ou 40 ? | garder | §48.7, comptoir |
| Crochets de gouttière : sur chevrons ou en bandeau ? | garder | comptoir (change l'article) |
| Descentes en Ø 80, 100 ou 120 ? | garder | comptoir |
| Arêtier en tuiles ou en zinc ? / bande de 25 ou 33 ? | garder | comptoir |
| Écran sous toiture ? | garder | règles du fondateur (jamais d'office) |
| Teintes (bac acier, gouttière PVC, fibres-ciment, zinc prépatiné) | garder | comptoir |
| Bac acier : avec ou sans feutre ? | garder | comptoir |
| Sortie de toit : diamètre, usage, support | garder | comptoir |
| Fenêtre de toit : quelle taille ? | garder | comptoir |
| Rampant de plus de 10 m : bobine sur place ou bacs en plusieurs longueurs ? | garder | §36 |
| Un dauphin en pied de descente ? | garder | comptoir |

## 3. Questions qui pourraient devenir une valeur par défaut avec ⓘ (à valider par Greg)

| Question | Proposition | Source |
|---|---|---|
| Tes m² d'ardoise comprennent déjà l'égout et les coupes ? | valeur par défaut « compris », avec ⓘ | Greg, 29 novembre 2026 : c'est déjà la valeur prise sur « Je ne sais pas » |
| Tes descentes : en zinc, en PVC ou en alu ? | valeur par défaut = la matière de la gouttière, avec ⓘ | logique du chantier (pas de chiffre) |
| Tes bacs font quelle largeur : 500 ou 650 ? | valeur par défaut 650 mm (500 en bord de mer, zone 3), avec ⓘ | VMZINC, déjà la règle de secours du code |
| Tes pans finissent comment, de chaque côté ? (joint debout, tasseaux) | valeur par défaut « 2 rives », avec ⓘ | logique (un pan simple a deux rives) |
| Raccord de fenêtre de toit : pour tuiles, ardoises ou tuiles plates ? | valeur par défaut = la couverture du devis, avec ⓘ | logique du chantier |

## 4. Déjà des valeurs par défaut avec ⓘ (rien à faire)

Pente (45° en Bretagne), crochets d'ardoise (tirés du pureau), espacement des crochets de gouttière (50 cm), épaisseur du zinc (0,65 mm), aspect du zinc (naturel), longueur des pièces pliées (2 m), tubes de descente (2 m), coudes (2 par descente), noue (dév. 50), plomb (30 cm, 1,5 mm), cuivre (0,6 mm), bac acier (simple peau, 2 pans), rampant (5,5 m pour l'ardoise), entraxe (60 cm), zone et situation (lues à la commune).

La seule question de lieu reste « Ton chantier est où ? » (une fois, si ni l'adresse, ni le devis, ni la voix ne la donnent). Elle donne la zone du NF DTU 40.11, donc le recouvrement, le pureau et la taille des crochets.

## Fait le 6 décembre 2026 (points a à c)

- Pente : jamais demandée ni « à confirmer » ; 45° en Bretagne, ⓘ, un toucher change tout.
- Ardoise : recouvrement du NF DTU 40.11 (pente, zone, rampant) → pureau → crochet → ardoises au m². Le pureau ne vient plus jamais du crochet.
- Crochet d'ardoise : jamais demandé. Un crochet écrit qui ne va pas avec le pureau : une seule question, « Avec ce pureau, il faut des crochets de X. Je garde X ou tes crochets de Y ? ».
- Crochets de gouttière : un tous les 50 cm, ⓘ ; « 40 cm » recalcule. Le NF DTU 40.5 donne 50 cm au plus ; aucun chiffre officiel pour la neige (40 cm reste une pratique, l'artisan le choisit d'un toucher).
- Zinc 0,65 mm, un crochet par ardoise, zone par la commune, écran en rouleaux : déjà en place.

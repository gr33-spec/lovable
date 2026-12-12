# Conditionnements écrits en dur : inventaire (30 novembre 2026)

Demande de Greg : « Aucun chiffre de conditionnement sans source vérifiée ; sinon, c'est le négoce qui le donne. »

## D'où venait « palettes de 480 »

Écrit le 7 novembre 2026 (commit dc2ac2d7, achats groupés V1) comme valeur d'exemple, sans aucune source. Repris
ensuite dans l'écran « Je compte en », la conversation et les tests. Retiré le 30 novembre 2026.

## Achats groupés (corrigé dans cette discussion)

Les 10 conditionnements du catalogue du groupé (`PRODUITS_V1`) sont retirés : ardoise (palette de 480), tuile (palette),
gouttière (longueur de 4 m), liteau et contre-liteau (bottes), volige (paquet), ardoise fibres-ciment (palette), câble
R2V (couronne de 100 m), peinture murs et façade (pot de 15 L). Unités de base : ardoises, pièces, m, m², litres. Le
négoce écrit son conditionnement dans son offre (« Comme sur votre devis (palette, botte, paquet…) »).

Bois (volige, liteau, contre-liteau) : vérifié, ils se comptent en m² (volige) et en mètres (liteaux), l'unité du métier ;
plus de botte ni de paquet.

Peinture : le pot de 15 L était une décision de Greg (16 novembre 2026) ; il tombe avec la nouvelle règle. La peinture
se compte en litres.

## Moteur du quantitatif : couverture (banc d'essai, rien modifié)

Les conditionnements du tiroir couverture (`referential/data/roofing.ts`, environ 120 valeurs) citent tous une source :
référentiel du fondateur, fiches Edilians, Terreal, Soprema, recherche fixations du 20 novembre, fiche couverture
produits. Rien à retirer.

## À envoyer au banc d'essai (partagé avec le moteur, non modifié ici)

1. Catalogue des articles (`packages/domain/src/catalogue/donnees/*.ts`), utilisé par « Saisir ma liste », l'assistant
   (`assistant/comprehension.ts`) et la lecture du groupé. Unités écrites sans source sur la ligne :
   - couverture : crochet d'ardoise inox et inox teinté « boîtes de 1000 » ; crochet de tuile « boîtes de 250 » ; vis
     autoperceuse bac acier « boîtes de 100 » ; crochet d'ardoise galvanisé et à agrafe « boîtes de 500 » ; tire-fond et
     pointe pour plaque « boîtes de 100 » ; pièces de zinguerie et de couverture « longueurs de 2 m » / « longueurs de
     4 m » (une quarantaine d'articles) ; pattes de joint debout et à tasseau « boîtes de 100 » ;
   - charpente : boulons « boîtes de 25 », vis charpente « boîtes de 100 », tire-fond « boîtes de 50 », pointes annelées
     « boîtes de 2000 » ;
   - autres métiers : vis agglo « boîtes de 200 », rail, fourrure, lisse et cornière « longueurs de 3 m », suspentes
     « boîtes de 100 », vis TTPC « boîtes de 1000 », profilé carrelage « longueurs de 2,50 m », collier plomberie « boîtes
     de 50 », câbles et gaines électriques « couronnes de 100 m », boîtes d'encastrement « boîtes de 25 ».
   Pour chacune : la source, ou l'unité de base (pièces, m) et le négoce donne son conditionnement.
2. Les autres tiroirs du moteur (hors couverture) : environ 27 conditionnements en brouillon (`draft`), déjà affichés en
   orange « à confirmer ». À sourcer ou à retirer.
3. Électricité (moteur) : câbles et gaines en couronnes de 100 m, grade 2 en boîtes de 100 m (référentiel électricité
   §2, §3, « ratios en cours de validation »).

## Écrans hors catalogue (décor ou exemple, rien de commandé)

Retirés (Greg, 30 novembre 2026 : « aucun chiffre sans source, même en décor ») :
- `apps/web/src/components/landing-illustrations.tsx` : « 3 couronnes de 100 m » de câble → « 300 m ».
- `apps/web/src/lib/exemple.ts` : « Tube multicouche en couronne de 50 m, 2 couronnes » → « 100 m » ; « Collier, 1 boîte
  de 100 » → « 60 pièces » ; « Vis TTPC, 2 boîtes de 1 000 » → « 1 500 pièces ».
Gardés : les longueurs de 2 m et de 4 m (zinc façonné, gouttières, descentes), écrites dans le référentiel du fondateur.
Test : `apps/web/scripts/decors-sans-conditionnement.test.mjs` (`pnpm test` dans `apps/web`).

## Suite (Greg, 7 décembre 2026)

Tranché et appliqué : voir `docs/conditionnements-bretagne-2026-12-07.md` (crochets d'ardoise en pièces arrondies à la centaine, crochet de tuile 400, pointes annelées au kilo, le reste sans source en unité de base). Restent tels quels : le moteur électricité (point 3) et les conditionnements confirmés.

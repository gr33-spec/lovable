# Passe « parfait avant lancement » du quantitatif : état

> À relire après chaque résumé automatique, avant de continuer (Greg, 24 décembre 2026). Mis à jour à chaque étape.

Dernière mise à jour : 24 décembre 2026, après le 4e passage à la vraie IA (code final).

## Règles de la passe

- Branche de test uniquement ; jamais `main`, jamais la production, aucune clé de production.
- Aucune migration destructive, aucun vrai e-mail ni SMS, aucune dépense hors IA. IA : 8 € au total, plafond vérifié avant chaque appel.
- Verrou `banc-quantitatif/COORDINATION.md` ; ne pas toucher aux fichiers de la voix et de la conversation (`modules/voix`, `voix-realtime.ts`, `conversation-en-direct.tsx`, `mode-conversation.tsx`).
- Agents autorisés. Tests concernés pendant le travail, suite complète à la fin, vérification GitHub verte.
- Corriger dans le moteur, le lexique ou les règles, jamais au cas par cas. But : 9/10 de moyenne, aucun cas sous 7, aucune ligne fausse au négoce.
- Ne pas s'arrêter pour poser des questions : option la plus prudente, notée pour Greg.

Règles du quantitatif à ne pas casser :

- Le moteur calcule, l'IA remplit son tableau ; rien d'inventé ; un doute = une question courte.
- Ce qui est dit ne se redemande jamais ; une quantité donnée est finale ; « je façonne » vaut pour tout le chantier.
- Ni DTU, ni pente, ni exposition vérifiés.
- Ardoises : ratios Cupa (format et crochet, 11 cm par défaut), pureau jamais demandé, 5 % de perte une fois, arêtiers ardoise 3 biaises, rang d'égout = 2 rangs.
- Rives zinc : développé 33 cm, modifiable. Tubes : longueur totale (zinc 2 m, PVC 4 m). Crochets : boîtes de 500, une à pointe pour 5.
- Des fournitures, jamais « à façonner ». Les mots de l'artisan sont gardés.
- Ajout à la main sans IA, quantité finale. « Voir le calcul » reste. Le plafond IA reste visible.

## Étapes

1. [fait] 48 cas de couvreur breton (24 dictées T, 15 devis P, 9 saisies S) : `apps/api/test/passe-lancement/`.
2. [fait] Quatre passages à la vraie IA, notés par le code (`apps/api/scripts/noter-passe.mjs`).
3. [fait] Corrections générales ; dernier rejeu avec les lectures enregistrées : P05 passe à 9, S06 à 10.
4. [fait] Nettoyage du relecteur senior (d95ba5bd), comportement identique, fusionné.
5. [fait] Suite complète ; en ligne sur le site de test (3e0fac59, site et API vérifiés). Parcours « la dictée des questions » réparé : le faux micro du test, rouge depuis avant la passe. Vérification GitHub entièrement verte sur la branche de test (cce19947).
6. [fait] Compte rendu à Greg ; ses réponses aux règles à trancher sont attendues.

## Notes à la vraie IA

| Passage | Cas | Moyenne | Sous 7 | Lignes fausses | Coût |
|---|---|---|---|---|---|
| 1, avant | 39 | 8,87 | T04, T13, T23 | 9 | 1,13 $ |
| 2 | 48 | 9,46 | T07, T12, T18 | 4 | 1,16 $ |
| 3 | 48 | 9,85 | aucun | 0 | 1,17 $ |
| 4, code final, grille durcie | 48 | 9,92 | aucun | 0 | 1,18 $ |

**Coût total : 4,63 $ (environ 4,30 €) sur 8 €.** La grille a ensuite été durcie (un nom à trou, « 2 × 1 m, mm », est une faute) : le passage 3 vaut alors 9,81, P05 à 5, une ligne fausse ; défaut corrigé, P05 à 10 au passage 4.

Quatre attentes ont été assouplies en route, à raison : P06 (pliage, question légitime), P09 (6 ou 7 longueurs en PVC), P15 (modèle de gouttière), T09 (épaisseur du joint debout, question voulue par Greg).

| Cas | Titre | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| T01 | Longère ardoise deux pans, « autant de gouttière de chaque côté » | 8 | 10 | 10 | 10 |
| T02 | Ardoise 30×20 et quatre Velux, « finalement six » | 10 | 10 | 10 | 10 |
| T03 | Gouttière et descentes, « c'est pas 10 c'est 12 » pendant les questions | 10 | 10 | 10 | 10 |
| T04 | Penty, joint debout façonné un seul pan, bobine de 650 | 6 | 10 | 10 | 10 |
| T05 | Havraise, jambons et dauphins fonte | 8 | 10 | 10 | 10 |
| T06 | Fibres-ciment losangé 40×40, crochets cosinus, faîtage zinc tout fait | 10 | 10 | 10 | 10 |
| T07 | Réparation tempête, 18 ardoises et le solin | 10 | 3 | 10 | 10 |
| T08 | Toit à quatre pans, arêtiers, gouttière nantaise tout le tour | 10 | 10 | 10 | 10 |
| T09 | Toit d'ardoise et petite terrasse zinc dans la même phrase | 8 | 8 | 10 | 10 |
| T10 | Tuiles HP10 deux pans, faîtage scellé | 10 | 10 | 10 | 10 |
| T11 | Hangar bac acier deux pans, faîtière et rives | 8 | 10 | 10 | 10 |
| T12 | Gouttière PVC, « autant de l'autre côté », coudes par descente | 10 | 5 | 10 | 10 |
| T13 | Quantités données : trois boîtes de crochets, deux feuilles pour la cheminée | 5 | 10 | 10 | 10 |
| T14 | Je plie, puis « finalement je les prends toutes faites » | 10 | 10 | 10 | 10 |
| T15 | Tuiles, faîtage à sec, « enlève le closoir » | 10 | 10 | 10 | 9 |
| T16 | Gouttière zinc 9 m, puis « mets 14 m de gouttière » | 10 | 10 | 10 | 10 |
| T17 | Dictée mal entendue : « fête âge », « goûts tierce », « bonnes portes » | 7 | 10 | 10 | 10 |
| T18 | Chien-assis, jouées en ardoise, « toit compliqué » | 10 | 2 | 10 | 10 |
| T19 | Zinc à tasseaux deux pans, façonné | 10 | 10 | 10 | 10 |
| T20 | Rive « autant à gauche », faîtage, tout plié | 7 | 10 | 10 | 10 |
| T21 | Reprise du rang d'égout et gouttière neuve | 10 | 10 | 10 | 10 |
| T22 | « Je me suis trompé de chantier, on recommence » | 10 | 10 | 10 | 10 |
| T23 | Entourage de cheminée façonné, puis « il y a deux cheminées » | 1 | 10 | 10 | 10 |
| T24 | Format corrigé après la liste, puis une gouttière ajoutée | 10 | 9 | 10 | 10 |
| P01 | Réfection d'un penty en ardoise 30×20, crochets de 9 | 10 | 10 | 10 | 10 |
| P02 | Tuiles Volnay PV, devis plein de fautes | 7 | 10 | 10 | 10 |
| P03 | Hangar bac acier 240 m², visserie au forfait | 10 | 10 | 10 | 10 |
| P04 | Ardoise fibres-ciment 40×24, 110 m² | 10 | 10 | 10 | 10 |
| P05 | Souche : entourage, porte-solin et mortier | 10 | 9 | 7 | 10 |
| P06 | Maison mixte : ardoise, noues, Velux, cheminée, gouttières | 9 | 10 | 10 | 10 |
| P07 | Reprise du rang d'égout 30×20 et chanlatte | 10 | 10 | 10 | 10 |
| P08 | Joint debout en bacs tout faits, bord de mer | 10 | 10 | 10 | 10 |
| P09 | Gouttières PVC, lignes sans unité | 8 | 10 | 10 | 10 |
| P10 | Descentes : jambons, jambonneaux, dauphins | 10 | 10 | 10 | 10 |
| P11 | Tempête : 40 ardoises et faîtage terre cuite | 8 | 10 | 10 | 8 |
| P12 | Longère 180 m² à croupes, volige, arêtiers ardoise | 10 | 9 | 10 | 10 |
| P13 | Tuiles plates et Velux, « finalement deux » | 7 | 10 | 10 | 10 |
| P14 | Maison en ardoise et appentis en fibres-ciment | 10 | 10 | 10 | 10 |
| P15 | Fournitures écrites à la pièce avec les mots du métier | 9 | 10 | 10 | 10 |
| S01 | Commande au comptoir : ardoises et boîtes de crochets | – | 10 | 10 | 10 |
| S02 | Gouttière tapée en mètres, puis soudure ajoutée | – | 10 | 10 | 10 |
| S03 | Feuilles de zinc et quincaillerie, mots gardés | – | 9 | 9 | 9 |
| S04 | Tuiles au m² tapées, accessoires ajoutés ensuite | – | 10 | 10 | 10 |
| S05 | Bois et écran, fautes de frappe | – | 10 | 10 | 10 |
| S06 | PVC au comptoir, longueurs et tubes déjà comptés | – | 10 | 7 | 10 |
| S07 | Petit toit d'ardoise au m², crochets ajoutés à la main | – | 10 | 10 | 10 |
| S08 | Lignes ajoutées au mètre et au m², parties telles quelles | – | 10 | 10 | 10 |
| S09 | Bobine de zinc et pattes, puis « 15 m de bardelis » | – | 10 | 10 | 10 |

## Corrigé

- Nombres dits en lettres ; « je façonne » seul sur sa ligne ; épaisseur « 0,65 » sans « mm » ; « un jambon chacune » ; « autant de l'autre côté ».
- Boîtes et tubes donnés = finals ; support « déjà en place » jamais commandé ; faîtière et rives de bac acier.
- Pans propres à chaque toit ; terrasse dite par rampant et largeur ; jouées ajoutées au toit ; coudes après une virgule.
- « Réparation, 18 ardoises » = 18 ; ardoises cassées au devis avec leurs crochets ; arêtiers ardoise d'un devis calculés.
- Volnay PV reconnue ; raccord EDP pour tuiles plates ; section des liteaux gardée ; mortier de solin au forfait ; plus de « mm » sans nombre.
- Ligne ajoutée à la main jamais « Interdit ». E-mail à confirmer : la vraie raison est dite.

## À faire trancher par Greg

1. « Rives de chaque côté » sur un toit à deux pans : 4 rampants comptés (avant : 2).
2. Crochets ajoutés à la main : remplacent-ils les crochets calculés, ou s'ajoutent-ils ?
3. Petite réparation : 18 crochets à la pièce, ou une boîte de 500 ?
4. Gouttière sur deux côtés : « une longueur de plus » une fois au total (gardé), ou par côté ?
5. Gouttière PVC : « une de plus si le compte tombe juste » aussi, ou seulement en zinc (gardé) ?
6. Entourage de cheminée : 1 feuille calculée ; un tour complet en demande plutôt 1,5 à 2.
7. Dauphin en fonte de 1 m : le retirer de la longueur des tubes ? (gardé : non)

## Reste connu

- Pendant la passe, la conversation en direct (voix) est en pause telle quelle : recette pas finie, pas essayée sur l'iPhone ; registre RGPD et page de confidentialité à revoir.
- P11 (8) : devis « 40 ardoises cassées », les 40 crochets manquent selon la façon dont l'IA range la ligne. T15 (9) : des contre-liteaux non dits ajoutés sous des tuiles. S03 (9) : une question de trop.
- Sans l'IA, le code seul comprend moins bien une correction après la liste (T02, T15, T24) ; avec l'IA, ces cas sont justes.

## Suite : les 8 décisions de Greg (24 décembre 2026, soir), EN COURS

1. Rives « de chaque côté » sur deux pans : 4 rampants. 2. Crochets ajoutés à la main : même article → sa quantité remplace le calcul ; article différent (cosinus) → s'ajoute. 3. Petite réparation : au conditionnement de vente (1 boîte de 500, « 18 nécessaires » sous la ligne). 4. Gouttière zinc sur deux côtés : une longueur de plus par côté, ⓘ « Une longueur de chute par côté, modifiable ». 5. PVC qui tombe juste : rien en plus. 6. Tour de cheminée complet : 1 feuille, ⓘ « Selon la taille de la cheminée, ajuste si besoin ». 7. Dauphin fonte de 1 m : retiré de la longueur des tubes, dit dans « Voir le calcul ». 8. « 40 ardoises cassées » au devis : 40 crochets, toujours.
Aussi : plus de contre-liteaux non demandés sur les tuiles. Ajouter les 8 cas au banc, rejouer tout (9/10 au moins, aucun sous 7, aucune ligne fausse), IA dans le reste des 8 €, sans agents, mise en ligne, compte rendu court (score, changements, coût IA).

## Ensuite : écran « Photo ou voix » simplifié (Greg, 24 décembre 2026, soir), À FAIRE

L'écran « Nouveau quantitatif » (trois choix) ne change pas. En touchant « Photo ou voix » :
1. On arrive directement dans la conversation avec Mobiiz, façon ChatGPT, sans deuxième menu.
2. En haut : « Décris-moi ton chantier, ou envoie une photo. », puis 2 étiquettes d'exemple à toucher (« Réfection ardoise 32×22, 2 pans de 60 m² », « Gouttière zinc 12 m + 2 descentes »), à la place de « Voir un exemple ».
3. En bas, une seule barre : un appareil photo (prendre ou galerie, un seul bouton), le champ « Écris ou parle… », un seul gros micro jaune qui lance la conversation vocale ; pas disponible : bascule toute seule en dictée.
4. Dès le premier message, la liste se construit et reste visible (téléphone : bouton « Ma liste » avec le nombre de lignes ; ordinateur : liste à droite).
5. Aucun texte ne parle de pente, d'exposition ou de DTU.
6. Garder tout ce qui marche derrière (moteur, photo, dictée, conversation) ; seul cet écran change.
Skill frontend-design ; tester iPhone Safari, iPhone installé, Android, ordinateur ; mise en ligne sur le test ; compte rendu court avec capture avant / après.

## État au 24 décembre 2026 (soir)

- Les 8 règles sont codées (b1561b80), 10 cas ajoutés au banc (58 cas : T25 à T30, S10, S11, P16, P17).
- Rejeu à la vraie IA des 58 cas : 9,57 / 10 (1,26 $). Sous 7 : T25, T26, T29. Causes corrigées ensuite (test `rejeu-vraie-ia-24-decembre`) : « vingt-cinq douze mètres » refusé, « petite réparation à <commune> », « que j'achète toutes faites », « toit en place », « Descentes : Ø100 » lu comme 100 descentes, matière d'un jambon redemandée.
- Coût IA cumulé : 5,89 $ (environ 5,5 € sur 8 €). Rejeu à la vraie IA des 15 cas touchés : 10 / 10, aucune ligne fausse (0,53 $).
- Écran « Photo ou voix » : codé (`barre-conversation.tsx`, `liste-en-direct.tsx`, `nouveau-quantitatif.tsx`) ; reste les parcours, les captures « après » et la mise en ligne.
- Bilan : chaque cas du banc est à 10 / 10 à la vraie IA (43 au premier passage, 15 après correction) ; coût IA cumulé 6,42 $ (environ 6 € sur 8 €). Vérification GitHub complète verte (8f212c4f).
- Reste : essai sur un vrai iPhone et un vrai Android (voix, photo).

# PASSE 2 : « le ChatGPT du quantitatif » (Greg, 24 décembre 2026, nuit)

> Reprise : lire cette section. Branche de travail `claude/vigilant-hopper-qyd4ds` (partie de la branche de test) ; à la fin seulement, fusion dans `claude/saas-achat-artisans-prompt-1lyihx` et poussée (= mise en ligne du test). Le banc à la vraie IA se lance sur la branche de travail (`gh api … workflows/lecture-reelle.yml/dispatches -f ref=claude/vigilant-hopper-qyd4ds`). Verrou posé dans `banc-quantitatif/COORDINATION.md` (3d3f855e).

Règles : celles de la passe 1, plus : plafond IA de CETTE passe 8 € (compté à part des 6 € de la passe 1), noter chaque lancement ci-dessous ; Stripe test seulement ; pas de DNS ; ne remonter à Greg que les décisions de produit ou de prix.

## Dépense IA de la passe 2

| Lancement | Cas | Coût |
|---|---|---|
| « Avant », 58 cas existants, code de départ (run 51609740393, artefact gardé 7 jours ; copie locale scratchpad/avant58) | 58 | 1,2967 $ (97 appels) : 10,00 / 10 de justesse, aucune ligne fausse |
| « Avant », 25 nouveaux cas L01-L17, A01-A08 (run 51612585442 ; copie scratchpad/avantLA) | 25 | 0,5751 $ (43 appels) : justesse 8,16, guidage 9,44 ; sous 8 : L02, L04, L05, L12, L17, A02, A03, A07 ; pas au bout : L04, L17 ; 6 lignes fausses, 0 doublon, 0 geste à la main écrasé |
| « Après », 83 cas demandés (run 51626517589 ; copie scratchpad/apres1) : **CRÉDIT ANTHROPIC ÉPUISÉ** (« Your credit balance is too low ») après L01 à L08. Seuls L01-L08 ont été rejoués avec le nouveau code ; les 75 autres notes de ce lancement ne valent rien (IA en panne). | 8 valables | 0,1087 $ |
| **Cumul** | | **1,98 $ ≈ 1,82 €** sur 8 € |

> **BLOCAGE (24 décembre, nuit) : le crédit de la clé Anthropic de test est épuisé.** Plus aucun rejeu à la vraie IA possible tant que Greg ne recharge pas le compte (une dépense : sa décision). En attendant : tout le reste se fait sans IA (tests, parcours, rejeux avec lectures enregistrées). À rejouer dès que le crédit revient : `gh api -X POST repos/gr33-spec/lovable/actions/workflows/lecture-reelle.yml/dispatches -f ref=<branche> -f 'inputs[banc]=true' -f 'inputs[dossier]=test/passe-lancement/scenarios' -f 'inputs[chantiers]=L*,A*,T*,P*,S*' -f 'inputs[budget]=3'`.

## Étapes

0. [fait, 0fb50846] Étape des questions : un seul gros micro jaune (`BarreSaisie` : conversation à voix haute, dictée si indisponible, `repli` dans `journey.tsx`) ; page Confidentialité et registre (ligne 38) : la conversation vocale passe par OpenAI. Reste : adapter les parcours qui cliquent « Dicter » là où la conversation existe (fait par le lot « écrans »).
1. [fait, 14b6999a, d26fedc1, 319a6aad] Lot A1 (serveur) : contrat `docs/contrat-discussion-chantier.md`, messages de la discussion gardés en base, fiche chantier structurée avec origine de chaque donnée, modification champ par champ.
2. [fait, e4e92dd6 et 0a2eb991] Lot B (banc) : pilote étendu (pièce jointe en cours de route, modification à la main, départ et retour), note de guidage, 20 nouveaux cas au moins.
2 bis. [G2 fait : e7083ba7, 7ade794a, 59c0aea1 (pans `param:partie_*@pN`, question gouttières du débutant, abréviations, consigne de l'assistant) ; G fait en partie, c669750f, ab20ce42 ; suite = lot G2 en cours : pans nommés (A03), question gouttières en fin de guidage, jargon brut, consigne « demande la quantité » de l'assistant ; relance guidée `cerveau/relance-guidee.ts` à brancher par le lot A2] Lot G (guidage et défauts du rejeu « avant ») : L04 « Toit : c'est quoi ? », L17 quantité de liteaux demandée, L05 un pan sur deux, A03 « le pan nord fait 8 m » sans effet, A04 descentes ajoutées sans tubes, L13 volige absente, L10 et L11 question reposée mot pour mot (reformuler et récapituler), L02 modèle de tuile, L03 bobine.
2 ter. [fait, 4a69b701 captures « avant » (23 images, script de reprise scratchpad/captures.spec.ts), 4f365dd1 parcours ; bug trouvé : la conversation en direct gardait la première question (`onDire` figé), corrigé dans `journey.tsx`, la racine `conversation-en-direct.tsx` confiée au lot W ; WebKit absent en local : les parcours Safari ne tournent qu'en CI] Lot W0 : parcours adaptés au micro unique, captures « avant » dans `docs/captures/passe2/`.
3. [fait, 760ab2bf, e5e03e15 : `POST …/pieces` (fusion `fiche-chantier/fusion.ts`, conflits à deux boutons), versions dans `price_request.packet` sans migration, un chantier = un quantitatif, relance guidée branchée ; coûts mesurés (≈ 0,022 $ par quantitatif), économies candidates non appliquées : second point de cache dans la boucle d'outils, repérage en Haiku, fil réduit] Lot A2 (serveur) : photo ou devis ajouté à la même fiche, conflits demandés, versions après envoi, contexte et coût des appels IA.
4. [en cours] Lot W (écrans) : une discussion par chantier rouverte depuis Demandes, « Mon chantier » (fiche + liste), tout modifiable, ⓘ par ligne.
5. [à faire] Rejeu à la vraie IA (avant / après), agents testeurs (négoce, UX, moteur, coûts), corrections.
6. [à faire] Suite complète, fusion, mise en ligne, compte rendu.

## Décisions qui attendent Greg (passe 2)

- Messages de la discussion : gardés aussi longtemps que le quantitatif, sans durée propre (supposé ; à confirmer). Le texte n'est pas anonymisé (ce sont les mots de l'artisan).
- Une réponse donnée à la voix sur l'écran des questions est notée « écrit » (pas « voix ») pour l'instant.
- L03 : la règle du 9 décembre (bobine de 500 par défaut, modifiable) empêche la question « Bobine de 500 ou 650 ? ». Poser la question, ou garder le défaut ? (attendu aligné sur la règle en vigueur en attendant)
- L02 : « couverture tuile » sans modèle prend la tuile moyenne (règle du 12 décembre). Demander le modèle (HP10…), ou garder ? (attendu aligné sur la règle en vigueur en attendant)
- (à compléter)

## Fin de la passe 2 (25 décembre 2026, matin)

- Tout le travail est commité ; branche de test fusionnée plusieurs fois (packs métier, sites 2026, landing, écran d'écriture de l'e-mail).
- Suites complètes : moteur 268 fichiers verts, serveur 232 fichiers / 1 203 tests verts, lint et types propres, site construit, parcours 464 + 116 passés (un test adapté : la phrase dictée se relit dans la discussion gardée).
- Vraie IA : crédit de la clé de test épuisé pendant le rejeu « après ». Rejoués après corrections : L01 à L08 (tous 10/10). PAS rejoués après corrections : L09 à L17, A01 à A08 et les 58 anciens cas (75 cas). Cible 9,9 non prouvée. Commande de rejeu plus haut.
- Mise en ligne : poussée sur la branche de test, vérifiée par `/version` (voir COORDINATION.md).

# FAIT LE 25 DÉCEMBRE 2026 : « RETROUVER SON QUANTITATIF EN 2 SECONDES » (Greg, 24 décembre 2026, retour iPhone)

Règles : branche de test, aucune dépense (donc aucun appel IA), sans agents, au plus court, pas de migration destructive, verrou, tests concernés puis suite complète, GitHub vert.
1. Rien ne se perd : conversation, fiche et liste enregistrées en continu ; sorti par erreur, tout se retrouve à l'identique (repose sur le lot A1 de la passe 2).
2. Retour : depuis la conversation, le bouton retour va à la liste des quantitatifs ; depuis l'écran d'après, le retour du téléphone ramène dans la conversation. À tester iPhone Safari et appli installée.
3. Carte « Reprendre : <nom> · il y a 10 min » en haut de Demandes et sur l'Accueil : rouvre la conversation du dernier quantitatif en cours.
4. Chaque quantitatif de la liste : nom parlant créé tout seul (« Réfection ardoise 32×22 · 2 pans »), modifiable d'un geste ; commune ou client si connus ; date lisible (« Aujourd'hui 13:22 », « Hier », « 18 déc. ») ; état (En cours / Envoyé aux négoces / Réponses reçues) ; nombre de lignes.
5. En haut de la liste, rien d'autre : recherche (nom, commune, client, matériau) ; étiquettes Tous / En cours / Envoyés ; tri Récents (défaut, dernier modifié en haut) ou A à Z.
6. L'existant reste derrière : seuls la liste, le retour et la carte changent.
Tests : iPhone Safari, appli installée, Android, ordinateur. Mise en ligne sur le test, compte rendu court, capture de la liste avant / après (prendre la capture « avant » AVANT de toucher à l'écran Demandes).

# FIN DE LA PASSE (Greg, 25 décembre 2026) : SES DÉCISIONS ET LE REJEU COMPLET

- Décisions appliquées : plus aucune pente ; tuile sans modèle → le modèle se demande, « Je ne sais pas » = « à préciser avec ton négoce » ; bobine de 650 (500 en zone 3) ; messages gardés aussi longtemps que le quantitatif ; question abandonnée à la 3e réponse à côté = ligne « à préciser ».
- Banc : 86 cas (58 anciens, 28 nouveaux). Contrôle « zéro pente » ajouté au noteur.

| Rejeu à la vraie IA | Cas | Résultat | Coût |
|---|---|---|---|
| 1 (51822212857) | L12, L17, A02, A03, A07, L18, L19, A09 | L12 7, L18 0, A09 0, le reste 10 | 0,5116 $ |
| 2 (51824292017) | 17 nouveaux | justesse 10, guidage 9,59 (L10 8, L11 9, L18 défaut du noteur) | 0,5343 $ |
| 3 (51824950557) | 58 anciens, L10, L11, L18, A09 | 9,94 ; T01 8, P13 8 | 1,3984 $ |
| 4 (51847048586) | 32, dont T01, P13 et tous les nouveaux restants | 9,94 ; A04 8, aucune ligne fausse | 0,7557 $ |
| 5 (51847903402) | A04, L09, L16 | 10 | 0,1281 $ |
| **Total** | | **dernière note de chacun des 86 cas : 10 / 10** | **3,33 $ ≈ 3,1 €** sur 5 € |

- Limite honnête : un même devis lu deux fois par l'IA peut varier (P13 et T01 étaient à 10 avant, 8 au rejeu 3) ; les 58 anciens n'ont été rejoués qu'une fois après les corrections, sauf T01, T02, T23, T24, T25, T27, P13.
- Défauts corrigés grâce au rejeu 3 et 4 : « gouttière 14 m de chaque côté » dite en discussion (14 m au lieu de 28) ; quantité dite sur une ligne reprise du devis perdue à l'enregistrement ; « 2 descentes de 3 m » lu comme des m² et refusé.
- Reste connu : la surface des Velux n'est pas retirée des ardoises.

# FAIT LE 25 DÉCEMBRE 2026 (Greg, 25 décembre 2026, après la fin de la passe) : ÉCRAN « TA LISTE EST PRÊTE »

Règles : branche de test, aucune dépense, sans agents, au plus court, du rangement (pas de refonte), suite complète une fois, GitHub vert.
1. Plus aucun bouton flottant sur la liste : rangée du bas = rond jaune micro/ondes (« Parler avec Mobiiz », conversation vocale, bascule en dictée) · « Demander les prix » (le plus large) · « Aperçu ». Rien ne recouvre une ligne.
2. Retirer « Étape 1 sur 4 · Liste prête ».
3. UN avertissement : « Vérifie ta liste avant l'envoi. » (« tirée de ton devis » si c'est le cas), refermable, ne revient pas pour ce chantier.
4. Titre et sous-titre sur une ligne ; au moins 4 fournitures visibles sur un iPhone standard ; tout accessible au défilement.
5. Garder : ⓘ, crayon, « Voir le calcul », « Dispo en groupé », « Envoyer une partie », « Demander les prix », « Aperçu ».
Tests : iPhone Safari, appli installée, Android, ordinateur. En ligne sur le test, capture avant / après.

# Dernières décisions : crochet, Velux, CGU (Greg, 26 décembre 2026)

- Fait : surface des fenêtres de toit retirée de tout ce qui se compte au m² (`lecture/fenetres-de-toit.ts`), taille demandée une fois, ⓘ ; ⓘ du crochet par défaut ; CGU 5.3, version du 26/12/2026.
- Banc : cinq cas de plus (V01 code connu, V02 dimensions dites, V03 taille demandée, V04 « Je ne sais pas », V05 devis complet) ; attendus de L12, A09, T02, P13 recalculés à la main (Velux retirés).
- Rejeu à la vraie IA du 26 décembre (V01 à V05, L12, A09, T02, P13 ; run 51915422317) : 10 / 10 sur les 9 cas, aucune ligne fausse, 0,3753 $. L'attendu de L12 et A09 oubliait le rang d'égout de la gouttière de 12 m (58 ardoises, caché par l'ancienne tolérance de 8 %) : corrigé à 2 593, tolérance 1 %.
- « Autre taille » écrite (« 80 x 120 », « MK08 ») : lue par le code au serveur, sans IA (test API `taille-de-fenetre-demandee`).
- Rejeux de contrôle après les dernières retouches : V03, V04, L12, A09 (run 51916197937, 0,2676 $) puis V01, V02, T02 (run 51918250879) : 10 / 10, aucune ligne fausse. Coût détaillé dans le compte rendu de chaque run ; total de la mission sous 1 €.
- « avec un Velux MK04 et 10 m de gouttière » (dictée sans l'IA) : trois articles, avant la fenêtre restait dans le nom de l'ardoise.

# Test réel de Greg (26 décembre 2026) : voix, mots du métier, pointes, rien ne se perd

- Banc : 16 cas de plus (G01 à G09, F01 à F07) ; G01 est sa session, rejouée d'après le texte remis au propre (la dictée brute n'est pas gardée en base).
- Rejeux à la vraie IA : run 51940922928 (16 cas, 9,88, 0,0548 $) ; 51941406221 (81 cas, 9,84, 0,862 $) ; 51942955444 (46 cas, 9,87 ; les 16 nouveaux à 10, 0,3385 $).
- Trouvé par ces rejeux et corrigé : « 0,65 » dit puis redemandé, « Noquets 10 », « chevrons tous les 45 cm » pris pour un article, dauphins collés au jambon, « un jambon par descente », « bobine 650 », pans de l'ardoise appliqués à la terrasse, matière jamais dite ajoutée par l'IA, « …, le toit est déjà en place » qui effaçait la ligne.
- Vraies conversations à voix haute : `apps/web/scripts/conversation-reelle.mjs`, workflow « Vraie lecture », case `voix` (site de test ; comptes jetables créés et supprimés sur place).
- Premières vraies conversations (26 décembre 2026, format iPhone et ordinateur, 3 minutes chacune) : la voix arrive, aucune erreur. Corrigé : la carte des valeurs se dit et se valide à la voix ; « ajouté » jamais dit quand le serveur a refusé.
- Rejeu du banc 51943772095 (48 cas) : 9,98 / 10, justesse 10,00.

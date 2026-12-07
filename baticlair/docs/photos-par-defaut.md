# Photos par défaut du site d'artisan

Greg, 17 novembre 2026. Chaque métier a une vraie photo de couverture, libre de droits, qui autorise l'usage commercial. Elle sert tant que l'artisan n'a pas mis la sienne. Code : `packages/domain/src/page-entreprise/photos-defaut.ts`. Fichiers : `apps/web/public/site/photos/` (`<id>.webp|avif`, 1920 px au plus ; `<id>-800.webp|avif`).

## Règles

- La photo suit le métier principal ; une entreprise de plusieurs métiers prend la photo neutre `neutre-1`.
- L'artisan peut en choisir une autre dans la galerie (`photo_defaut`), ou mettre la sienne : elle passe devant.
- Crédit : pour une licence CC BY ou CC BY-SA, « Photo d'accueil : auteur, licence, Wikimedia Commons » en petit en pied de page, seulement quand la photo par défaut est affichée. CC0 : rien.
- CC BY-SA : une photo recadrée garde la même licence (recadrages : `roofing`, `tiling`).
- Aucune photo générée par une IA : aucun outil de génération d'images n'est branché. Les premières photos (17 novembre 2026) viennent de Wikimedia Commons ; depuis le 29 novembre, Unsplash seulement pour les nouvelles (couverture, étanchéité, galerie couvreur).

## Métiers sans photo propre

- Chauffage, ventilation (`hvac`) : chaque pompe à chaleur montrait sa marque ; la seule propre était couverte de givre. Photo neutre.
- Menuiserie intérieure, agencement (`interior_joinery`) : rien de moderne sans visage ; prend la photo de la menuiserie.
- Constructeur, entreprise générale, autre métier : photo neutre.

## Crédits

| Photo | Ce qu'elle montre | Auteur | Licence | Source |
|---|---|---|---|---|
| `roofing` | Longère bretonne en pierre, toit d'ardoise et lucarnes (29 novembre 2026 ; avant : un toit de tuiles en cours, Hauserphoton, CC BY-SA 3.0, Wikimedia Commons) | Pascal Bernardon | Licence Unsplash (usage commercial permis, crédit non exigé) | [source](https://unsplash.com/photos/Qv-JS6ROxno) |
| `masonry` | Murs en parpaings montés sur soubassement en briques, extension en chantier | Kolforn | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:-2021-01-22_Cavity_wall_construction,_Trimingham,_Norfolk_(4).JPG) |
| `drywall` | Cloisons en plaques de plâtre sur ossature métallique, joints enduits | Asurnipal | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Dornbirn-Krankenhaus-Neubau-Operation-OP4-01.jpg) |
| `painting` | Bac et rouleau de peinture sur bâche de protection, mur fraîchement peint | James Lee from Chester, NH, USA | CC BY 2.0 | [source](https://commons.wikimedia.org/wiki/File:Finish_Line_(4477301427).jpg) |
| `tiling` | Pose de grands carreaux au sol : ventouse, colle peignée, croisillons de calage | Frank Winkelmann | CC0 | [source](https://commons.wikimedia.org/wiki/File:Verlegen_von_Fliesen_mit_einem_Nivelliersystem.jpg) |
| `flooring` | Pose de lames de parquet stratifié sur sous-couche | Raphael Mecke | CC BY 4.0 | [source](https://commons.wikimedia.org/wiki/File:CLASSEN_Verlegung_Laminat.jpg) |
| `electrical` | Raccordement d'une prise : fils phase, neutre et terre dans le boîtier | Santeri Viinamäki | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Electrician_installing_socket.jpg) |
| `plumbing` | Brasure d'un tube cuivre au chalumeau sur l'établi | Le plombier du désert | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Brasure_sur_tube_cuivre,_la_brasure.jpg) |
| `joinery` | Ponçage d'un panneau de porte en bois massif à l'atelier | Minette Lontsie | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Menuisier_10.jpg) |
| `carpentry` | Charpente neuve : chevrons en bois sous un ciel bleu | Leo Miregalitheo | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Dachstuhl_Mansardgiebeldach2.jpg) |
| ~~`waterproofing`~~ | RETIRÉE (Greg, 5 décembre 2026 : « pas de photo plutôt qu'une photo qui ne montre pas le métier ») : le toit-terrasse sous la neige ne montrait pas l'étanchéité ; avant lui, la membrane Wikimedia (CC BY-SA 4.0). L'étancheur prend la photo neutre. Pexels cherché le même jour : quatre vraies photos de membrane au chalumeau (Bulat843), écartées car marques lisibles (rouleau du fabricant, chaussures), visages reconnaissables et format en hauteur. | | | |
| `cladding` | Bâtiment neuf entièrement bardé de lames de bois horizontales | Des Blenkinsopp | CC BY-SA 2.0 | [source](https://commons.wikimedia.org/wiki/File:Timber_Cladded_House,_Ampney_Crucis_-_geograph.org.uk_-_6960047.jpg) |
| `facade` | Maison enduite en cours de ravalement, échafaudage en façade | Mafo | CC BY 4.0 | [source](https://commons.wikimedia.org/wiki/File:75_Gda%C5%84ska_St.jpg) |
| `ceiling` | Faux plafond : ossature métallique, dalles en cours de pose, isolant au-dessus | MTA Capital Construction Mega Projects | CC BY 2.0 | [source](https://commons.wikimedia.org/wiki/File:Running_wiring_and_installing_circuitry_in_the_ceiling_of_the_future_LIRR_concourse._10-09-2019_(48882249506).jpg) |
| `kitchen` | Cuisine équipée moderne ouverte sur la salle à manger | Shixart1985 | CC BY 2.0 | [source](https://commons.wikimedia.org/wiki/File:Modern_kitchen_and_dining_area_with_stylish_furnishings_and_natural_light_in_a_contemporary_home_setting.jpg) |
| `solar` | Pose de panneaux photovoltaïques sur un toit en tuiles | Stefan Thiesen | CC BY-SA 3.0 | [source](https://commons.wikimedia.org/wiki/File:Installation_of_photovoltaic_modules_on_roof.jpg) |
| `decking` | Terrasse en lames de bois devant une maison | Øyvind Holmstad | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Kebony_terrassebord_8.JPG) |
| `paving` | Pavage en pavés de granit en arcs, chantier en cours | BrankaVV | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Sett_paving_process.jpg) |
| `earthworks` | Pelle mécanique en terrassement sur un terrain à bâtir | Triplec85 | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Bagger_auf_einer_Baustelle_in_Tauberbischofsheim_2.jpg) |
| `irrigation` | Arroseurs escamotables en marche sur une pelouse | Angelo DeSantis from Berkeley, US | CC BY 2.0 | [source](https://commons.wikimedia.org/wiki/File:Sprinklers_%2B_good_light_%2B_400mm_lens_(7894662586).jpg) |
| `metalwork` | Soudure à l'arc sur une structure en acier, soudeur masqué | Kgequipment | CC BY-SA 3.0 | [source](https://commons.wikimedia.org/wiki/File:Welding_Steel_Plate.JPG) |
| `neutre-1` | Maisons neuves en construction : murs montés, fermettes posées, échafaudage | Sebastiandoe5 | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:New-build_Under_Construction.jpg) |
| `neutre-2` | Façade d'immeuble ancien entièrement rénovée | Wikibenchris | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Renovated_facade_5_Krasinskiego.jpg) |
| `neutre-3` | Chantier de maisons neuves en blocs, grues, terrain propre | Geolina163 | CC BY-SA 4.0 | [source](https://commons.wikimedia.org/wiki/File:Neubaugebiet_Efferen_West_41.jpg) |
| `neutre-4` | Maisons neuves terminées, enduit clair et toit en ardoise | Retired electrician | CC0 | [source](https://commons.wikimedia.org/wiki/File:Borovsky_district_-_Oct.2023_new_house_construction_(DXO).jpg) |

## Galerie couvreur de lancement (Greg, 5 décembre 2026)

Dix à quinze belles photos de toits variés, que le couvreur essaie dans sa vitrine puis choisit comme photo d'accueil. Licence Unsplash seulement (usage commercial permis, crédit non exigé ; aucune photo « Unsplash+ »), droits vérifiés une par une sur la page de chaque photo (« Free to use under the Unsplash License ») le 5 décembre 2026. Aucune photo de Wikimedia, aucune image générée par IA. La galerie complète (30 à 40 photos) viendra après le lancement. Elles illustrent la vitrine, jamais un chantier de l'artisan.

| Photo | Ce qu'elle montre | Auteur | Licence | Source |
|---|---|---|---|---|
| `roofing` | Longère bretonne en ardoise (déjà là depuis le 29 novembre) | Pascal Bernardon | Licence Unsplash | [source](https://unsplash.com/photos/Qv-JS6ROxno) |
| `couverture-ardoise-lucarnes` | Deux lucarnes à pignon sur un toit d'ardoise (Peak District) | Mark Stuckey | Licence Unsplash | [source](https://unsplash.com/photos/gabled-dormer-windows-on-slate-roof-u7F0MrTkjSI) · `photo-1789265176945-f8eda3e598a6` |
| `couverture-lauzes` | Toit en lauzes de pierre sous un ciel nuageux (Angleterre) | Vladimir Khoteev | Licence Unsplash | [source](https://unsplash.com/photos/stone-roof-tiles-under-a-cloudy-sky-a8HSfbSQp8s) · `photo-1777547314567-00ec923dffbe` |
| `couverture-zinc-paris` | Toits de zinc à Paris, Sacré-Cœur au fond | Francisco Mamani | Licence Unsplash | [source](https://unsplash.com/photos/gray-and-beige-buildings-YGH2qAQIbCc) · `photo-1544244790-9aebdd40c942` |
| `couverture-zinc-opera` | Toits de Paris vus d'en haut (boulevard Haussmann) | Barry Talley | Licence Unsplash | [source](https://unsplash.com/photos/rooftop-view-of-paris-on-a-cloudy-day-DU6xuOx-s8E) · `photo-1747246630708-dd91b294fca4` |
| `couverture-joint-debout` | Couverture métallique à joint debout et lucarnes | Meg | Licence Unsplash | [source](https://unsplash.com/photos/grey-metal-roof-white-siding-and-a-dormer-window-YldJ2NIz1Yo) · `photo-1779941373840-a93f6e0d5db0` |
| `couverture-joint-debout-lucarne` | Lucarne blanche sur une couverture à joint debout | Meg | Licence Unsplash | [source](https://unsplash.com/photos/white-dormer-window-on-a-standing-seam-metal-roof-szK65IvJ5OQ) · `photo-1779941674155-429b26d214c4` |
| `couverture-metal-vert` | Toit métallique vert à joints debout (la page ne dit pas le métal : jamais présenté comme du cuivre) | Faith Lehman | Licence Unsplash | [source](https://unsplash.com/photos/a-house-with-a-green-roof-and-two-windows-xqbZHmP8IT8) · `photo-1694468697341-f290abe184fe` |
| `couverture-gouttiere` | Gouttière métallique en gros plan | Ian Talmacs | Licence Unsplash | [source](https://unsplash.com/photos/a-close-up-view-of-a-metal-gutter-ccJ_tLTYvpE) · `photo-1677945451878-de79f98149c9` |
| `couverture-tuiles-lucarnes` | Maison en briques, toit de tuiles et lucarnes (Beaulieu, Royaume-Uni) | T (@tanyabarrow) | Licence Unsplash | [source](https://unsplash.com/photos/brick-house-with-tiled-roof-and-dormer-windows-y4iBCffm3n0) · `photo-1759329935140-86037c3beaa5` |
| `couverture-tuiles-fenetre` | Toit de tuiles rouges et fenêtre de toit | Jan Antonin Kolar | Licence Unsplash | [source](https://unsplash.com/photos/red-brick-roof-0AadJgqvLw8) · `photo-1557671009-600c3a1973ca` |
| `couverture-pose` | Mains qui fixent une couverture métallique (aucun visage) | Sergio Martins | Licence Unsplash | [source](https://unsplash.com/photos/hands-using-a-tool-to-fasten-metal-roofing-E07VvBCSSNE) · `photo-1780445392484-5fb7d5610708` |

Aucune photo de cuivre n'a pu être vérifiée comme telle (seulement des flèches de clocher) : à chercher pour la galerie complète. Écartées : photos « Unsplash+ », rendus 3D (toit-terrasse), voitures avec plaques lisibles, flèches de clocher, façades où le toit se voit à peine.

Les candidates écartées et leurs raisons (visages, marques, pose douteuse) : gardées hors du dépôt, dans le rapport de recherche.


## Photos du catalogue des achats groupés (Greg, 7 décembre 2026)

RÈGLE CHANGÉE (Greg, 7 décembre 2026, soir : « l'ardoise de plus près, c'est le matériau lui-même qu'on met en achat
groupé ») : avant, un toit d'ardoise vu de loin → deux gros plans d'ardoises rectangulaires en rangs, une photo par article
(`photoArticle`, `lib/ag-v1.ts`, fichiers `public/site/groupe/`, 400 × 400 px, WebP) :

| Fichier | Ce qu'on voit | Auteur | Licence | Source |
|---|---|---|---|---|
| `ardoise-32x22-400` | Gros plan d'une couverture en ardoises rectangulaires, rangs droits | Jacob McGowin | Licence Unsplash (vérifiée sur la page le 7 décembre 2026) | [source](https://unsplash.com/photos/a-close-up-of-a-gray-slate-tiled-roof-_GzLLc4wduk) · `photo-1743292831470-44c75f2b9701` |
| `ardoise-30x20-400` | Ardoises rectangulaires mouillées, de près (recadrée sans la gouttière) | Jacob McGowin | Licence Unsplash (vérifiée le 7 décembre 2026) | [source](https://unsplash.com/photos/wet-slate-roof-tiles-glistening-in-the-sunlight-GHOJXcFiunk) · `photo-1743292830660-0537938c46ac` |

Écartées : ardoises à l'allemande (écailles, losanges), tuiles, photos floues de trop près.

RÈGLE CHANGÉE (Greg, 7 décembre 2026) : la volige, les liteaux et les contre-liteaux avaient `carpentry-1` (une charpente en
fermettes, pas de la volige) → une icône, tant qu'une vraie photo de volige libre de droits n'est pas trouvée. Cherché le
7 décembre 2026 : Unsplash (« roof sheathing », « roof boards », planches de toit : plafonds, bardages, charpentes),
Wikimedia Commons (« voligeage » : deux photos sous CC BY-SA, crédit obligatoire, non téléchargées), Pexels (contreplaqué
et charpentes seulement). Le plus simple : une photo d'un chantier de Greg.

## Réalisations d'exemple (Greg, 29 novembre 2026)

Tant qu'un artisan n'a mis aucun chantier, l'aperçu de son site (éditeur, « Voir mon site ») montre deux ou trois chantiers de son métier, marqués « Exemple ». Ils ne sont JAMAIS publiés : à la publication, l'éditeur dit ce qui reste à remplacer, et le site en ligne ne montre que ce que l'artisan a rempli. Même chose pour la présentation « À propos » (texte d'exemple par métier, `PRESENTATIONS_EXEMPLE`).

- Photos : Unsplash seulement (licence Unsplash : usage commercial permis, sans crédit obligatoire ; aucune photo « Unsplash+ »), aucune photo de Wikimedia, aucune photo générée par IA. Couvreurs : ardoise de style breton ; plus tard, selon la région.
- Fichiers : `apps/web/public/site/exemples/<id>[-800].webp|avif` (1920 × 1440 au plus, 800 px). Code : `packages/domain/src/page-entreprise/realisations-exemple.ts`.
- Métiers couverts pour l'instant : couverture, peinture, charpente, maçonnerie, carrelage, sols, plomberie, électricité, menuiserie, terrasse bois, cuisine. Les autres suivront.

| Photo | Ce qu'elle montre | Auteur | Licence | Source |
|---|---|---|---|---|
| `roofing-1` | Réfection de la couverture en ardoise naturelle d'un manoir | Pascal Bernardon | Licence Unsplash | [source](https://unsplash.com/photos/I4blUoFvgMQ) · `images.unsplash.com/photo-1542321204-23959c19158b` |
| `roofing-2` | Lucarnes et couverture en ardoise | Mark Stuckey | Licence Unsplash | [source](https://unsplash.com/photos/u7F0MrTkjSI) · `images.unsplash.com/photo-1789265176945-f8eda3e598a6` |
| `roofing-3` | Toiture en ardoise d'une maison de maître | Pascal Bernardon | Licence Unsplash | [source](https://unsplash.com/photos/qu7WRIg2qdw) · `images.unsplash.com/photo-1542321204-2dba0ee7c39f` |
| `painting-1` | Mur de séjour peint en bleu gris | Virender Singh | Licence Unsplash | [source](https://unsplash.com/s/photos/painted-living-room) · `images.unsplash.com/photo-1634638415860-cef1aafb60c4` |
| `painting-2` | Séjour repeint en blanc, plafond et boiseries | Bailey Alexander | Licence Unsplash | [source](https://unsplash.com/s/photos/painted-living-room) · `images.unsplash.com/photo-1649083048269-8bfb755e7b87` |
| `painting-3` | Pièce de vie, murs et plafonds en blanc mat | Point3D Commercial Imaging Ltd. | Licence Unsplash | [source](https://unsplash.com/s/photos/painted-living-room) · `images.unsplash.com/photo-1668911491756-efb778ca35a6` |
| `carpentry-1` | Charpente neuve en bois | Nate Johnston | Licence Unsplash | [source](https://unsplash.com/s/photos/timber-roof-frame) · `images.unsplash.com/photo-1634255970497-78ffb2b08ae8` |
| `carpentry-2` | Fermettes posées sur une maison neuve | Troy Mortier | Licence Unsplash | [source](https://unsplash.com/s/photos/timber-roof-frame) · `images.unsplash.com/photo-1676802037786-3697d60497ae` |
| `carpentry-3` | Ossature et charpente bois | Salvador Rios | Licence Unsplash | [source](https://unsplash.com/s/photos/timber-roof-frame) · `images.unsplash.com/photo-1741916540147-9be1d2b20d32` |
| `masonry-1` | Maison en pierre restaurée | Patrik Bloudek | Licence Unsplash | [source](https://unsplash.com/s/photos/stone-wall-house) · `images.unsplash.com/photo-1690450659154-241a8892d26d` |
| `masonry-2` | Mur en pierres sèches | Bernd Dittrich | Licence Unsplash | [source](https://unsplash.com/s/photos/stone-wall-house) · `images.unsplash.com/photo-1648100897661-169908c085e3` |
| `tiling-1` | Salle de bains en grands carreaux gris | Bilal Mansuri | Licence Unsplash | [source](https://unsplash.com/s/photos/modern-bathroom-tiles) · `images.unsplash.com/photo-1643949719317-4342d8d4031e` |
| `tiling-2` | Salle de bains, faïence grand format | Ela De Pure | Licence Unsplash | [source](https://unsplash.com/s/photos/modern-bathroom-tiles) · `images.unsplash.com/photo-1753605788101-04d1e653e74a` |
| `tiling-3` | Douche à l'italienne en carrelage effet marbre | Puscas Adryan | Licence Unsplash | [source](https://unsplash.com/s/photos/modern-bathroom-tiles) · `images.unsplash.com/photo-1744025098626-66c0b9cb1ba8` |
| `flooring-1` | Parquet à bâtons rompus | Alex Cooper | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-floor-interior) · `images.unsplash.com/photo-1761053130711-2515ef532bb5` |
| `flooring-2` | Séjour en parquet chêne | Julia | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-floor-interior) · `images.unsplash.com/photo-1598718544285-7180f670198b` |
| `flooring-3` | Séjour en parquet clair | Sayless studios | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-floor-interior) · `images.unsplash.com/photo-1769736436809-eab3de70b175` |
| `plumbing-1` | Salle d'eau refaite, meuble vasque et WC suspendu | serjan midili | Licence Unsplash | [source](https://unsplash.com/s/photos/plumber-bathroom) · `images.unsplash.com/photo-1661107259637-4e1c55462428` |
| `plumbing-2` | Douche à l'italienne et WC | 99.films | Licence Unsplash | [source](https://unsplash.com/s/photos/plumber-bathroom) · `images.unsplash.com/photo-1587527901949-ab0341697c1e` |
| `plumbing-3` | Salle de bains complète, douche et vasque | POOJAN THANEKAR | Licence Unsplash | [source](https://unsplash.com/s/photos/plumber-bathroom) · `images.unsplash.com/photo-1742134131017-44d377a611b1` |
| `electrical-1` | Contrôle d'un tableau électrique | Toolmash Expo | Licence Unsplash | [source](https://unsplash.com/s/photos/electrician) · `images.unsplash.com/photo-1758101755915-462eddc23f57` |
| `electrical-2` | Armoire électrique câblée | Raymond Sime | Licence Unsplash | [source](https://unsplash.com/s/photos/electrician) · `images.unsplash.com/photo-1780034766312-73825064806c` |
| `electrical-3` | Tableau électrique : disjoncteurs et câblage | mostafa mahmoudi | Licence Unsplash | [source](https://unsplash.com/s/photos/electrician) · `images.unsplash.com/photo-1635335874521-7987db781153` |
| `joinery-1` | Fenêtre et volets en bois | Waldemar Brandt | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-window-house) · `images.unsplash.com/photo-1565633114821-7448ef07c2c7` |
| `joinery-2` | Fenêtre bois à petits carreaux et volets | Waldemar Brandt | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-window-house) · `images.unsplash.com/photo-1596916355321-0ba9de8bb6e9` |
| `decking-1` | Terrasse bois en bordure de maison | Eli Chamoun | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-deck) · `images.unsplash.com/photo-1787491581050-46697aa48ab6` |
| `decking-2` | Terrasse en lames de bois | Eli Chamoun | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-deck) · `images.unsplash.com/photo-1787491581115-1d9a0e9f11ec` |
| `decking-3` | Terrasse bois avec garde-corps | Clay Banks | Licence Unsplash | [source](https://unsplash.com/s/photos/wooden-deck) · `images.unsplash.com/photo-1716904519810-349244919824` |
| `kitchen-1` | Cuisine avec îlot en bois | Sosey Interiors | Licence Unsplash | [source](https://unsplash.com/s/photos/kitchen-renovation) · `images.unsplash.com/photo-1628797285815-453c1d0d21e3` |
| `kitchen-2` | Cuisine blanche avec îlot central | Aaron Huber | Licence Unsplash | [source](https://unsplash.com/s/photos/kitchen-renovation) · `images.unsplash.com/photo-1507089947368-19c1da9775ae` |
| `kitchen-3` | Cuisine rénovée, îlot et plan de travail | Smart Renovations | Licence Unsplash | [source](https://unsplash.com/s/photos/kitchen-renovation) · `images.unsplash.com/photo-1772016127953-19bb88908950` |

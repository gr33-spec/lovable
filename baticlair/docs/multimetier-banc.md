# Banc d'essai des packs métier

Écrit par `packages/domain/test/packs/banc/banc.test.ts` à chaque passage. Ne pas modifier à la main.

| Métier | Cas | Rejoués avec l'IA | Justesse | Guidage | À 9 ou plus sur les deux |
|---|---|---|---|---|---|
| charpente | 16 | 0 | 9,8 | 8,2 | 11 sur 16 |
| electricite | 16 | 0 | 9,8 | 8,6 | 13 sur 16 |
| isolation-plaquiste | 16 | 0 | 9,8 | 8,5 | 12 sur 16 |
| maconnerie | 16 | 0 | 10,0 | 8,3 | 8 sur 16 |
| menuiserie | 16 | 0 | 8,8 | 8,4 | 12 sur 16 |
| multi-métiers | 12 | 0 | 8,7 | 6,7 | 5 sur 12 |
| peinture | 16 | 0 | 9,6 | 9,0 | 13 sur 16 |
| plomberie | 16 | 0 | 9,1 | 7,5 | 6 sur 16 |
| zinguerie | 16 | 0 | 10,0 | 9,0 | 13 sur 16 |

| Cas | Artisan | Justesse | Guidage | Questions | Lecture | Fautes |
|---|---|---|---|---|---|---|
| charpente-01 | presse | 10 | 10 | 0 | code seul |  |
| charpente-02 | presse | 10 | 5 | 2 | code seul | guidage : redemande solivage.longueur, déjà dit ; guidage : redemande solivage.longueur_piece, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| charpente-03 | presse | 10 | 10 | 0 | code seul |  |
| charpente-04 | presse | 10 | 10 | 1 | code seul |  |
| charpente-05 | perdu | 10 | 10 | 5 | code seul |  |
| charpente-06 | perdu | 10 | 10 | 5 | code seul |  |
| charpente-07 | perdu | 10 | 10 | 4 | code seul |  |
| charpente-08 | brouillon | 10 | 10 | 0 | code seul |  |
| charpente-09 | brouillon | 10 | 7 | 1 | code seul | guidage : redemande panneaux-osb.epaisseur, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| charpente-10 | brouillon | 10 | 10 | 0 | code seul |  |
| charpente-11 | document | 10 | 0 | 5 | code seul | guidage : redemande solivage.longueur, déjà dit ; guidage : redemande solivage.entraxe, déjà dit ; guidage : redemande solivage.longueur_piece, déjà dit ; guidage : redemande solivage.section, déjà dit ; guidage : redemande solivage.sabots, déjà dit ; guidage : 5 questions, 0 au plus attendues |
| charpente-12 | document | 7 | 2 | 5 | code seul | ligne en trop : Chevron bois 63 × 75 mm, longueur à préciser · à préciser ; guidage : redemande chevronnage.longueur_piece, déjà dit ; guidage : redemande chevronnage.section, déjà dit ; guidage : question inattendue : chevronnage#2.versants ; guidage : question inattendue : chevronnage#2.entraxe ; guidage : question inattendue : chevronnage#2.longueur_piece ; guidage : 5 questions, 0 au plus attendues |
| charpente-13 | document | 10 | 10 | 0 | code seul |  |
| charpente-14 | negoce | 10 | 10 | 0 | code seul |  |
| charpente-15 | negoce | 10 | 7 | 1 | code seul | guidage : redemande panneaux-osb.epaisseur, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| charpente-16 | negoce | 10 | 10 | 2 | code seul |  |
| electricite-01 | presse | 10 | 5 | 2 | code seul | guidage : redemande va-et-vient.pose, déjà dit ; guidage : redemande prise-rj45.pose, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| electricite-02 | presse | 10 | 10 | 0 | code seul |  |
| electricite-03 | presse | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| electricite-04 | presse | 10 | 9 | 1 | code seul | guidage : réponse trop longue |
| electricite-05 | perdu | 10 | 10 | 6 | code seul |  |
| electricite-06 | perdu | 10 | 10 | 5 | code seul |  |
| electricite-07 | perdu | 10 | 10 | 7 | code seul |  |
| electricite-08 | brouillon | 10 | 10 | 0 | code seul |  |
| electricite-09 | brouillon | 10 | 9 | 1 | code seul | guidage : 1 questions, 0 au plus attendues |
| electricite-10 | brouillon | 10 | 10 | 0 | code seul |  |
| electricite-11 | document | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| electricite-12 | document | 10 | 10 | 0 | code seul |  |
| electricite-13 | document | 10 | 10 | 0 | code seul |  |
| electricite-14 | negoce | 7 | 0 | 9 | code seul | ligne en trop : Brique de mur (à coller ou à maçonner : à préciser), épaisseur à préciser · à préciser ; guidage : question inattendue : mur-briques.surface ; guidage : question inattendue : mur-briques.pose ; guidage : question inattendue : mur-briques.epaisseur ; guidage : question inattendue : mur-briques.par_m2 ; guidage : redemande prise.pose, déjà dit ; guidage : redemande prise-specialisee.nombre, déjà dit ; guidage : redemande prise-specialisee#2.nombre, déjà dit ; guidage : 9 questions, 2 au plus attendues |
| electricite-15 | negoce | 10 | 10 | 0 | code seul |  |
| electricite-16 | negoce | 10 | 7 | 1 | code seul | guidage : redemande cable.section, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| isolation-plaquiste-01 | presse | 10 | 10 | 0 | code seul |  |
| isolation-plaquiste-02 | presse | 10 | 10 | 0 | code seul |  |
| isolation-plaquiste-03 | presse | 10 | 10 | 0 | code seul |  |
| isolation-plaquiste-04 | presse | 10 | 10 | 0 | code seul |  |
| isolation-plaquiste-05 | perdu | 10 | 10 | 5 | code seul |  |
| isolation-plaquiste-06 | perdu | 10 | 10 | 4 | code seul |  |
| isolation-plaquiste-07 | perdu | 10 | 10 | 6 | code seul |  |
| isolation-plaquiste-08 | brouillon | 10 | 10 | 1 | code seul |  |
| isolation-plaquiste-09 | brouillon | 10 | 10 | 1 | code seul |  |
| isolation-plaquiste-10 | brouillon | 10 | 6 | 1 | code seul | guidage : redemande combles-perdus.surface, déjà dit ; guidage : « Je n'ai pas saisi » 1 fois ; guidage : 1 questions, 0 au plus attendues |
| isolation-plaquiste-11 | document | 10 | 0 | 5 | code seul | guidage : redemande cloison.longueur, déjà dit ; guidage : redemande cloison.hauteur, déjà dit ; guidage : redemande cloison.pans, déjà dit ; guidage : redemande cloison#2.largeur, déjà dit ; guidage : redemande cloison#2.entraxe, déjà dit ; guidage : 5 questions, 0 au plus attendues |
| isolation-plaquiste-12 | document | 7 | 10 | 0 | code seul | ligne manquante : Isolant en laine derrière doublage, épaisseur 100 mm · 34 m² |
| isolation-plaquiste-13 | document | 10 | 3 | 3 | code seul | guidage : redemande rampants.surface, déjà dit ; guidage : redemande rampants.matiere, déjà dit ; guidage : redemande rampants.epaisseur, déjà dit ; guidage : 3 questions, 0 au plus attendues |
| isolation-plaquiste-14 | negoce | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| isolation-plaquiste-15 | negoce | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| isolation-plaquiste-16 | negoce | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| maconnerie-01 | presse | 10 | 10 | 0 | code seul |  |
| maconnerie-02 | presse | 10 | 7 | 3 | code seul | guidage : redemande dalle-beton.epaisseur, déjà dit ; guidage : 3 questions, 2 au plus attendues |
| maconnerie-03 | presse | 10 | 3 | 3 | code seul | guidage : redemande semelle-filante.longueur, déjà dit ; guidage : redemande semelle-filante.largeur, déjà dit ; guidage : redemande semelle-filante.hauteur, déjà dit ; guidage : 3 questions, 0 au plus attendues |
| maconnerie-04 | presse | 10 | 7 | 1 | code seul | guidage : redemande chape.dosage, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| maconnerie-05 | perdu | 10 | 10 | 3 | code seul |  |
| maconnerie-06 | perdu | 10 | 10 | 4 | code seul |  |
| maconnerie-07 | perdu | 10 | 10 | 4 | code seul |  |
| maconnerie-08 | brouillon | 10 | 7 | 1 | code seul | guidage : redemande dalle-beton.surface, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| maconnerie-09 | brouillon | 10 | 10 | 0 | code seul |  |
| maconnerie-10 | brouillon | 10 | 10 | 2 | code seul |  |
| maconnerie-11 | document | 10 | 10 | 0 | code seul |  |
| maconnerie-12 | document | 10 | 7 | 1 | code seul | guidage : redemande semelle-filante.dosage, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| maconnerie-13 | document | 10 | 7 | 3 | code seul | guidage : redemande chape.conso, déjà dit ; guidage : 3 questions, 2 au plus attendues |
| maconnerie-14 | negoce | 10 | 10 | 0 | code seul |  |
| maconnerie-15 | negoce | 10 | 7 | 1 | code seul | guidage : redemande semelle-filante.dosage, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| maconnerie-16 | negoce | 10 | 7 | 1 | code seul | guidage : redemande mur-briques.par_m2, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| menuiserie-01 | presse | 10 | 10 | 0 | code seul |  |
| menuiserie-02 | presse | 10 | 10 | 0 | code seul |  |
| menuiserie-03 | presse | 10 | 10 | 0 | code seul |  |
| menuiserie-04 | presse | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| menuiserie-05 | perdu | 10 | 10 | 6 | code seul |  |
| menuiserie-06 | perdu | 10 | 10 | 4 | code seul |  |
| menuiserie-07 | perdu | 10 | 10 | 5 | code seul |  |
| menuiserie-08 | brouillon | 10 | 10 | 0 | code seul |  |
| menuiserie-09 | brouillon | 10 | 10 | 0 | code seul |  |
| menuiserie-10 | brouillon | 10 | 8 | 2 | code seul | guidage : redemande bloc-porte.nombre, déjà dit |
| menuiserie-11 | document | 0 | 0 | 5 | code seul | ligne manquante : Fenêtre PVC oscillo-battante, 2 vantaux, 120 × 135 cm (largeur × hauteur), double vitrage, pose en rénovation · 3 pièces ; ligne manquante : Fenêtre PVC oscillo-battante, 1 vantail, 60 × 95 cm (largeur × hauteur), double vitrage, pose en rénovation · 2 pièces ; ligne en trop : Fenêtre PVC oscillo-battante, 2 vantaux, 120 × 135 cm (largeur × hauteur), pose en rénovation · 3 pièces ; ligne en trop : Fenêtre PVC oscillo-battante, 1 vantail, 60 × 95 cm (largeur × hauteur), double vitrage · 2 pièces ; guidage : redemande fenetre.ouverture, déjà dit ; guidage : redemande fenetre.vantaux, déjà dit ; guidage : redemande fenetre.largeur, déjà dit ; guidage : redemande fenetre.hauteur, déjà dit ; guidage : redemande fenetre.nombre, déjà dit ; guidage : 5 questions, 1 au plus attendues |
| menuiserie-12 | document | 10 | 10 | 0 | code seul |  |
| menuiserie-13 | document | 7 | 0 | 5 | code seul | ligne fausse : Couvre-joint MDF · reçu 1 barre de 60 m, attendu 28 barres de 2,2 m ; guidage : redemande bloc-porte.largeur, déjà dit ; guidage : redemande bloc-porte.sens, déjà dit ; guidage : redemande bloc-porte.cloison, déjà dit ; guidage : redemande bloc-porte.nombre, déjà dit ; guidage : contradiction inattendue sur habillage.barre ; guidage : redemande habillage.longueur, déjà dit ; guidage : 5 questions, 1 au plus attendues |
| menuiserie-14 | negoce | 4 | 8 | 1 | code seul | ligne fausse : Fenêtre PVC à la française, 2 vantaux, 125 × 135 cm (largeur × hauteur) · reçu 2 pièces, attendu 6 pièces ; ligne en trop : Fenêtre PVC à la française, 2 vantaux, 125 × 135 cm (largeur × hauteur), pose en rénovation · 4 pièces ; guidage : redemande porte-fenetre.nombre, déjà dit |
| menuiserie-15 | negoce | 10 | 10 | 0 | code seul |  |
| menuiserie-16 | negoce | 10 | 10 | 0 | code seul |  |
| multi-01 | multi | 10 | 7 | 1 | code seul | guidage : redemande receveur.nombre, déjà dit ; guidage : réponse trop longue |
| multi-02 | multi | 10 | 6 | 1 | code seul | guidage : redemande chevronnage.versants, déjà dit ; guidage : 1 questions, 0 au plus attendues ; guidage : réponse trop longue |
| multi-03 | multi | 10 | 9 | 0 | code seul | guidage : réponse trop longue |
| multi-04 | multi | 10 | 9 | 2 | code seul | guidage : réponse trop longue |
| multi-05 | multi | 10 | 10 | 0 | code seul |  |
| multi-06 | multi | 10 | 7 | 1 | code seul | guidage : redemande chauffe-eau.nombre, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| multi-07 | multi | 4 | 4 | 2 | code seul | ligne fausse : Solive bois 75 × 225 mm, longueur 4 m · reçu 3 pièces, attendu 14 pièces ; ligne fausse : Sabot de charpente pour solive 75 × 225 mm · reçu 6 pièces, attendu 28 pièces ; guidage : contradiction inattendue sur solivage.entraxe ; guidage : redemande solivage.longueur, déjà dit ; guidage : redemande solivage.longueur_piece, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| multi-08 | multi | 0 | 1 | 5 | code seul | ligne manquante : Plaque de plâtre BA13, 1,20 × 2,50 m · 7 plaques ; ligne manquante : Lisse métallique pour fourrures (haut et bas) · 6 barres de 3 m ; ligne manquante : Fourrure métallique verticale, pour une hauteur de 2,50 m · 15 pièces ; ligne manquante : Isolant en laine derrière doublage, épaisseur 100 mm · 20 m² ; ligne en trop : Complexe de doublage à coller, plaque de plâtre + isolant polystyrène 100 mm, 1,20 × 2,50 m · 7 panneaux ; guidage : redemande prise.pose, déjà dit ; guidage : redemande prise-rj45.pose, déjà dit ; guidage : redemande impression.surface, déjà dit ; guidage : « Je n'ai pas saisi » 1 fois ; guidage : 5 questions, 2 au plus attendues ; guidage : réponse trop longue |
| multi-09 | multi | 10 | 10 | 0 | code seul |  |
| multi-10 | multi | 10 | 6 | 1 | code seul | guidage : redemande va-et-vient.nombre, déjà dit ; guidage : 1 questions, 0 au plus attendues ; guidage : réponse trop longue |
| multi-11 | multi | 10 | 1 | 4 | code seul | guidage : redemande ossature-bois.longueur, déjà dit ; guidage : redemande ossature-bois.entraxe, déjà dit ; guidage : redemande ossature-bois.longueur_piece, déjà dit ; guidage : redemande ossature-bois.section, déjà dit ; guidage : 4 questions, 1 au plus attendues |
| multi-12 | multi | 10 | 10 | 14 | code seul |  |
| peinture-01 | presse | 10 | 10 | 0 | code seul |  |
| peinture-02 | presse | 10 | 10 | 0 | code seul |  |
| peinture-03 | presse | 10 | 7 | 1 | code seul | guidage : redemande enduit-lissage.consommation, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| peinture-04 | presse | 10 | 10 | 0 | code seul |  |
| peinture-05 | perdu | 10 | 10 | 5 | code seul |  |
| peinture-06 | perdu | 10 | 10 | 3 | code seul |  |
| peinture-07 | perdu | 10 | 10 | 6 | code seul |  |
| peinture-08 | brouillon | 10 | 10 | 0 | code seul |  |
| peinture-09 | brouillon | 10 | 10 | 1 | code seul |  |
| peinture-10 | brouillon | 10 | 10 | 0 | code seul |  |
| peinture-11 | document | 10 | 10 | 0 | code seul |  |
| peinture-12 | document | 10 | 9 | 0 | code seul | guidage : « Je n'ai pas saisi » 1 fois |
| peinture-13 | document | 4 | 1 | 2 | code seul | ligne manquante : Enduit de lissage en pâte prêt à l'emploi · 55 kg ; ouvrage resté sans réponse : Enduit de lissage ; guidage : repose enduit-lissage.consommation ; guidage : la conversation tourne en rond ; guidage : « Je n'ai pas saisi » 2 fois ; guidage : 2 questions, 1 au plus attendues |
| peinture-14 | negoce | 10 | 10 | 0 | code seul |  |
| peinture-15 | negoce | 10 | 10 | 0 | code seul |  |
| peinture-16 | negoce | 10 | 7 | 1 | code seul | guidage : redemande enduit-lissage.consommation, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| plomberie-01 | presse | 10 | 7 | 1 | code seul | guidage : redemande chauffe-eau.nombre, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| plomberie-02 | presse | 1 | 9 | 0 | code seul | ligne fausse : Tube PVC d'évacuation Ø 100 · reçu 10 barres de 4 m, attendu 5 barres de 4 m ; ligne manquante : Tube PVC d'évacuation Ø 40 · 2 barres de 4 m ; ligne manquante : Coudes pour tube PVC d'évacuation Ø 40 · 3 pièces ; guidage : contradiction inattendue sur evacuation-pvc.coudes |
| plomberie-03 | presse | 10 | 7 | 1 | code seul | guidage : redemande vanne-arret.nombre, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| plomberie-04 | presse | 10 | 5 | 2 | code seul | guidage : redemande lavabo.nombre, déjà dit ; guidage : redemande receveur.nombre, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| plomberie-05 | perdu | 10 | 10 | 3 | code seul |  |
| plomberie-06 | perdu | 10 | 10 | 3 | code seul |  |
| plomberie-07 | perdu | 10 | 10 | 4 | code seul |  |
| plomberie-08 | brouillon | 10 | 10 | 0 | code seul |  |
| plomberie-09 | brouillon | 10 | 3 | 4 | code seul | guidage : redemande receveur.nombre, déjà dit ; guidage : redemande receveur.largeur, déjà dit ; guidage : redemande baignoire.nombre, déjà dit ; guidage : 4 questions, 1 au plus attendues |
| plomberie-10 | brouillon | 10 | 7 | 1 | code seul | guidage : redemande lavabo.nombre, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| plomberie-11 | document | 10 | 10 | 2 | code seul |  |
| plomberie-12 | document | 10 | 7 | 1 | code seul | guidage : redemande chauffe-eau.nombre, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| plomberie-13 | document | 4 | 5 | 2 | code seul | ligne manquante : Tube PVC d'évacuation Ø 40 · 2 barres de 4 m ; ligne manquante : Coudes pour tube PVC d'évacuation Ø 40 · 2 pièces ; guidage : redemande tube-per#2.longueur, déjà dit ; guidage : redemande vanne-arret.nombre, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| plomberie-14 | negoce | 10 | 5 | 2 | code seul | guidage : redemande baignoire.nombre, déjà dit ; guidage : redemande lavabo.nombre, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| plomberie-15 | negoce | 10 | 10 | 0 | code seul |  |
| plomberie-16 | negoce | 10 | 5 | 2 | code seul | guidage : redemande lavabo.nombre, déjà dit ; guidage : redemande chauffe-eau.nombre, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| zinguerie-01 | presse | 10 | 10 | 0 | code seul |  |
| zinguerie-02 | presse | 10 | 10 | 1 | code seul |  |
| zinguerie-03 | presse | 10 | 10 | 0 | code seul |  |
| zinguerie-04 | presse | 10 | 4 | 2 | code seul | guidage : contradiction inattendue sur couvertine.developpe ; guidage : redemande couvertine.longueur, déjà dit ; guidage : redemande couvertine.developpe, déjà dit ; guidage : 2 questions, 0 au plus attendues |
| zinguerie-05 | perdu | 10 | 10 | 7 | code seul |  |
| zinguerie-06 | perdu | 10 | 10 | 5 | code seul |  |
| zinguerie-07 | perdu | 10 | 10 | 4 | code seul |  |
| zinguerie-08 | brouillon | 10 | 7 | 1 | code seul | guidage : redemande gouttiere.longueur, déjà dit ; guidage : 1 questions, 0 au plus attendues |
| zinguerie-09 | brouillon | 10 | 10 | 0 | code seul |  |
| zinguerie-10 | brouillon | 10 | 4 | 3 | code seul | guidage : contradiction inattendue sur solin.developpe ; guidage : redemande solin.longueur, déjà dit ; guidage : redemande solin.developpe, déjà dit ; guidage : 3 questions, 1 au plus attendues |
| zinguerie-11 | document | 10 | 10 | 0 | code seul |  |
| zinguerie-12 | document | 10 | 10 | 0 | code seul |  |
| zinguerie-13 | document | 10 | 9 | 0 | code seul | guidage : « Je n'ai pas saisi » 1 fois |
| zinguerie-14 | negoce | 10 | 10 | 0 | code seul |  |
| zinguerie-15 | negoce | 10 | 10 | 0 | code seul |  |
| zinguerie-16 | negoce | 10 | 10 | 0 | code seul |  |

# Anciens chemins : l'audit du 29 novembre 2026

Demande de Greg (capture iPhone du 29 novembre, 17 h) : l'écran « Coche les articles à acheter avec d'autres artisans »
proposait des tuiles HP10 et une gouttière dév. 25 « À préciser ». C'était l'ancien groupé, contraire aux décisions.

Cause : le groupé par sessions ne s'appliquait que dans un département où une famille était déjà activée. Ailleurs (donc
partout aujourd'hui, toutes les familles étant en pause), l'ancien groupé libre reprenait la main.

## 13 décembre 2026 (nuit) : finition avant lancement

- L'encadré « J'ai compris » de la liste (écran, bouton, libellé des décisions).

## 26 décembre 2026 : test réel de Greg (voix, mots du métier, pointes)

- « « X » : c'est quoi ? » et ses boutons « Garder tel quel » / « Retirer » (jamais plus pour un mot du métier ; un mot inconnu : « je l'ajoute ? », « Oui, avec mes mots » / « Non, pas dans la liste »).
- « Retirer » gardé comme habitude de l'entreprise : le mot disparaissait des chantiers suivants sans un mot.
- Les pointes « pour une liste de liteaux seuls » (`avecLesPointesDesLiteauxSeuls`), leur longueur écrite dans le code et les cases « Pointes pour liteaux » de la fiche couverture : une seule table, `referential/fixations-du-bois.ts`, réglable dans l'admin. Une case déjà cochée sur un ancien chantier reste lue.
- Faîtières de tuile pour un faîtage sur un toit en zinc.
- La lecture « média » (`audioSession = "playback"`) pendant la prise du micro : Safari refusait le micro.
- Le passage muet en dictée quand la conversation vocale échoue.

## Ancien supprimé (prouvé par un test)

| Ancien chemin | Où | Ce qu'il contredisait | Ce qui est fait | Test |
|---|---|---|---|---|
| Achat groupé libre : ouvert par l'artisan, date choisie, un groupe par article | `achats-groupes-v1.service.ts` (compatibilité, confirmation) | Sessions par famille et département (29 novembre) | Supprimé : hors catalogue actif, refus `non_ouvert` | API « catalogue seulement » |
| « Quels articles grouper ? » propose tout produit connu (tuiles, gouttières…) | `lignesDuQuantitatif`, `ag-v1-quantitatif.tsx` | « Ne proposer QUE le catalogue actif » | Seules les lignes du catalogue actif apparaissent | API + parcours |
| Un article « À préciser » se coche, puis se complète | `ag-v1-quantitatif.tsx` | « Préciser d'abord, puis cochable » | Case grisée ; « Préciser » propose les références du catalogue ; cochable ensuite | API (« ardoise sans qualité ») |
| Liste à cocher vide quand rien n'est éligible | idem | Un message clair et un retour | « Aucun article de ta liste n'est dans le prochain achat groupé (ardoise, bois de couverture). » et « Retour » | API (« sans famille active ») |
| Date de besoin choisie, « avant le … », « Date proche » | écran du groupé, entrée directe | Pas de date dans une session | Retirées ; la case de confirmation ne cite plus de date | API |
| Ancien cycle sur un regroupement de session : préparer, clôturer, renégocier, annuler, saisir l'offre à la main (admin), reconfirmer, changer la date, « Commander à ce prix » (artisan) | `achats-groupes-v1.service.ts` | Une session a son calendrier, ses négoces, son offre et « J'ai commandé » | Refus `session` (409) | API |
| « À reconfirmer avant consultation » sur la carte d'une session | `vuePublique` | Pas de reconfirmation | Retiré | API (« plusieurs entreprises ») |
| Un ancien achat libre resté en base proposé à « Rejoindre » | `achatsOuverts` | Seules les sessions se rejoignent | Plus listé | API |
| Ancien achat groupé d'octobre (`POST /v1/achats-groupes`, `POST /v1/projects/:id/achat-groupe`) | `achat-groupe.controller.ts` | Idem | Refus `ancien_groupe` quand le groupé par sessions est allumé | — (route fermée par réglage) |
| Pages `/groupe` (commande du mois) et `/achats-groupes/lancer` (ancien formulaire) | pages web | Idem | Renvoient à Achats groupés quand le groupé par sessions est allumé | parcours |
| `/achats-groupes/mes-besoins` : doublon de Demandes › Groupées | page web, e-mails | Doublon d'écran | Redirection vers Demandes › Groupées ; e-mails et « Retour » pointent là | parcours (navigation) |
| Admin › Réglages : « l'artisan lit « Passe au Pro Max » » | `admin/reglages` | Pro Max masqué au lancement | Texte corrigé | — |

## Vérifié : déjà conforme

- Noms des participants d'un achat groupé : anonymes (28 novembre), test existant.
- Tarifs : 19,90 € (29,90 € barré) et 199 € (299 € barré) ; Pro Max ni proposé ni payable (réglage `PRO_MAX` coupé) ;
  FONDATEUR seulement dans l'admin et par le lien que Greg donne.
- Modèle « Sobre » : retiré (une page en Sobre s'affiche en Original).
- Infos société : le test permanent `discretion.test.mjs` est vert (adresse, SIRET, RCS, capital seulement dans les
  mentions légales).
- « Couvreurs de Bretagne » : non liée, non indexée, « Page introuvable » en production (décision du 19 novembre).
- Mission : « Bientôt » tant que l'admin ne l'ouvre pas.
- « Mon site » sur téléphone : aperçu seulement dans Modèles et Couleurs.

## Réponses de Greg (30 novembre 2026)

1. Groupé par sessions allumé au lancement, et les anciens groupés supprimés pour de bon : fait (section suivante).
2. Anciens achats libres du site de test : supprimés (migration `20261130090000_anciens_groupes_effaces`, DELETE seulement).
3. Peinture : pas maintenant, à l'ouverture des peintres (noté dans `banc-quantitatif/A-INTEGRER.md`).
4. `/cgu` : la discussion « Sécurité » s'en charge.
5. Dictée des questions : c'est la discussion du banc d'essai, rien n'est touché ici.
6. « Mon site » sur ordinateur : l'aperçu reste dans toutes les rubriques.

## Ancien supprimé (30 novembre 2026)

Règle changée : avant, quatre achats groupés vivaient côte à côte (achat groupé d'octobre, commande du mois et ses grilles,
regroupement par lots, regroupement négocié avec le chasseur), plus le groupé libre de novembre et le rapprochement
continu, derrière les réglages `ACHATS_GROUPES_V1`, `COMMANDE_COMMUNE` et `MODE_REGROUPEMENT` → un seul achat groupé, par
sessions sur le catalogue actif de l'admin, toujours allumé. Preuve : `apps/api/test/anciens-groupes-supprimes.test.ts`
(chaque ancien chemin répond 404, connecté ou non, tâches planifiées comprises) et les parcours qui vérifient que les
anciennes pages renvoient à Achats groupés (`e2e-ag-v1/navigation-telephone.spec.ts`).

| Ancien | Où | Ce qui le remplace |
|---|---|---|
| Achat groupé d'octobre (`/v1/achats-groupes…`, `/v1/projects/:id/achat-groupe`) | module `achat-groupe` entier | Sessions (`/v1/ag`) |
| Commande du mois, grilles des négoces (`/v1/commande-du-mois`, `/v1/grille/:jeton`, admin `commande-du-mois`) | `groupe` : commande-du-mois, choix, commande, demande, notifications, jeu de démonstration | Sessions |
| Regroupement par lots, page de réponse des lots (`/v1/reponse/:jeton`), admin des lots et des factures de commission (`/v1/admin/groupe`) | `groupe` : regroupement, admin-groupe, reponse, extracteur IA des réponses de négoce | Sessions (offre PDF par lien sécurisé) |
| Rapport mensuel (`/v1/internal/rapport-mensuel`) | `groupe` : rapport-mensuel | — |
| Regroupement négocié et chasseur (`/v1/negocie…`, `/v1/chasseur…`, `/v1/regroupement/mode`, `/v1/regroupements…`) | `recentrage` : negocie, regroupements | Sessions |
| Rapprochement continu (`/v1/projects/:id/rapprochement`, `/v1/rapprochements/actions`) | `recentrage`, `lib/rapprochement` | — |
| « Mets ton négoce dans la boucle » (`/v1/groupe/negoces/boucle`) | `groupe/negoces` | « Mes négoces » (invités avec la première demande de prix) |
| Groupé libre de novembre : date à choisir, reconfirmation, offre saisie à la main, « Commander à ce prix », « Non merci », admin `/v1/admin/ag/achats` | `achats-groupes-v1` | Sessions (validation de l'admin, « J'ai commandé ✓ ») |
| Familles de la supervision (`/v1/admin/pilotage/familles`), onglet « Familles » | `pilotage/supervision` | Catalogue des sessions (Admin › Achats groupés) |
| Alertes de l'ancien groupé (`/v1/me/alertes-achats-groupes`), carte du profil | `groupe`, `compte/[rubrique]` | Réglages « Achats groupés » de la cloche |
| Mode d'essai / zone offerte des droits, « Passer la fin de l'essai », pastille « N j » de l'essai, bloc « Essai gratuit » de l'abonnement, réglages des jours d'essai dans l'admin ; puis (Greg, 30 novembre 2026) dans Admin › pilotage « Essais qui finissent cette semaine », « En période d'essai », « Essais qui finissent par payer » et le détail `essais_semaine` (403) | `droits.service`, en-tête, `/abonnement`, admin › pilotage | Droits toujours au mode réel ; un compte sans abonnement est « Gratuit » |
| Ancien accueil des modes « humain » et « mois » (recherche de chantier, « Ma liste de matériaux », encart des regroupements, « dans la boucle ») | `(app)/page.tsx` | L'accueil premium du 20 novembre (« Nouveau quantitatif », « Mon activité », « Achats groupés ») ; la recherche est dans Demandes |
| Tâches planifiées `regrouper`, `commande-du-mois`, `negocie`, `rapport-mensuel`, `internal/achats-groupes` | `vercel.json` | `/v1/internal/achats-groupes-v1/rappels` (sessions) |
| Route de test `/v1/internal/test/mode-regroupement` | API | — |
| Pages `/groupe`, `/achats-groupes/lancer`, `/achats-groupes/[id]`, `/regroupements`, `/regroupements/[id]` | site | Redirection vers `/achats-groupes` |
| Pages `/grille/…`, `/reponse/…`, `/achat-groupe/…` (négoce), admin `/admin/groupe`, `/admin/chasseur`, `/admin/achats-groupes`, `/admin/achats-groupes-v1` | site | Supprimées (« Page introuvable ») |
| Bandeau « commande du mois », « Ton quantitatif est prêt », carte du regroupement, « Autres options de regroupement », conflit de groupe, économies du groupe, argument du tarif d'après les économies | composants du site | La carte « Achats groupés » de la fiche (« Ajouter aux achats groupés ») |
| Guide : « Prochaine clôture » | guide du premier lancement | « Mets tes articles dans le prochain achat groupé de ton métier, dans ton département. » |
| Espace négoce : clôture, grilles, commandes | `/negoce` | « Vous recevez par e-mail les demandes de prix des artisans de vos départements » |
| Réglages `ACHATS_GROUPES_V1`, `COMMANDE_COMMUNE`, `MODE_REGROUPEMENT`, `CHASSEURS`, `EMAIL_CHASSEUR` | `config.ts` | Plus lus |
| Code du moteur : rapprochement, opportunités, regroupement, choix, commande, rapport mensuel, alertes du chasseur | `packages/domain/src/groupe` | — |
| Données du site de test : lots, besoins, grilles, choix, commandes garanties, cycles, offres négociées, appels du chasseur, rapprochements, achats libres V1 sans session | base (migration `20261130090000_anciens_groupes_effaces`, DELETE seulement, aucune table supprimée) | — |
| Tests : une quarantaine de fichiers de l'API, sept du moteur, quatre parcours et la passe « lots » des parcours | `apps/api/test`, `packages/domain/test`, `apps/web/e2e` | `anciens-groupes-supprimes.test.ts`, tests des sessions |

Gardé (servait aussi ailleurs) : la vérification du SIRET, « Mes négoces », l'espace négoce, « Prévenir les autres
négoces », les prix observés du secteur, la vérification des négoces par l'admin, l'export de l'observatoire, le tarif
public (`/v1/public/tarif`, recréé dans le module abonnement), les archives de bons de commande (`archive_commande`).

Reste, sans chemin ouvert : quelques règles du moteur encore lues par des modules gardés (`commande-du-mois`,
`regroupements`, `cap-22-octobre`, `negocie`, `achat-groupe`, `multimetier`), à démêler plus tard sans risque.

Trouvé en route : l'e-mail « X a chiffré ta demande » n'avait pas « Ne plus recevoir ces e-mails » (obligation RGPD) :
ajouté. La réacceptation des conditions négoces à une version majeure ne se vérifiait qu'au dépôt d'une grille : elle
n'est plus vérifiée nulle part. Tranché par Greg (30 novembre 2026) : case obligatoire « J'accepte les conditions » sur la
page de chiffrage, redemandée à chaque version majeure (test `apps/api/test/conditions-negoce-chiffrage.test.ts`).

## Conditionnements du groupé (Greg, 30 novembre 2026 : « Combien de palettes de 480 pièces ? » est faux)

Règle changée : avant, Mobiiz écrivait un conditionnement par produit du groupé (sans source) ; maintenant, l'unité de
base du métier, et le négoce donne son conditionnement dans son offre. Ancien supprimé :

| Ancien | Où | Preuve que c'est fermé |
|---|---|---|
| « Je compte en palettes / pièces » (et longueurs, bottes, paquets, couronnes, pots) | `ag-v1-direct.tsx` | e2e `achats-groupes-v1.spec.ts` (aucun groupe « Je compte en »), `ce-qui-apparait-se-voit.spec.ts` |
| « Combien de palettes de 480 pièces ? », « Pas 480 pièces par palette chez toi ? Corriger » | `ag-v1-direct.tsx` (`CombienEn`) | e2e : « Combien d’ardoises ? », aucun texte « palette » ni « 480 » |
| Bloc « Conditionnement » à confirmer (« Confirmer 480 pièces par palette », « Conditionnement confirmé ») | `ConfirmerConditionnement`, `ag-v1-quantitatif.tsx` | e2e « depuis un quantitatif tapé » (aucun bouton « Confirmer … par ») |
| « = N pièces » sous « Nouvelle quantité » | `ag-v1-besoins.tsx` | e2e « Nouvelle quantité (ardoises) » |
| Les 10 conditionnements du catalogue du groupé (ardoise 480, tuile, gouttière 4 m, liteau et contre-liteau en bottes, volige en paquets, ardoise fibres-ciment en palettes, câble en couronnes de 100 m, peinture en pots de 15 L) | `PRODUITS_V1` (domaine) | domaine `achats-groupes-v1.test.ts` (« ANCIEN SUPPRIMÉ » : aucun conditionnement, ni « 480 » ni « palette ») |
| Refus « conversion non confirmée » ; un besoin en palettes | serveur `achats-groupes-v1.service.ts` | API `achats-groupes-v1.test.ts` : une ardoise en palettes est refusée (400 `unite`) |
| Besoins et achats déjà enregistrés en conditionnement | base (migration `20261130140000_groupe_sans_conditionnement`, UPDATE seulement) | quantité saisie = quantité de base, conditionnement vidé |
| Décors chiffrés sans source : « 3 couronnes de 100 m » (dessin de l'accueil), « couronne de 50 m », « boîte de 100 », « boîtes de 1 000 » (chantier d'exemple) | `landing-illustrations.tsx`, `lib/exemple.ts` | `apps/web/scripts/decors-sans-conditionnement.test.mjs` |
| Phrase « 10 palettes d'ardoise… » prise pour une quantité dans la conversation | `conversation-ag-v1.ts` | domaine `conversation-ag-v1.test.ts` (« Combien d'ardoises ? ») |

## 5 décembre 2026 : hypothèses visibles (trois finitions de Greg)

Règles changées : avant, une cheminée se demandait en boutons de périmètre (2, 3, 4, 5 m), puis « combien de feuilles ? » →
« J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ? » (« Oui, 1 × 1 m » / « Non, je donne les dimensions ») ;
avant, une ligne estimée portait le badge orange « À vérifier » → « ⓘ phrase · Modifier » sous l'article ; avant, jamais
d'hypothèse dans le PDF du négoce → la dimension retenue y est écrite sous l'article, sans « Modifier ». Ancien supprimé :

| Ancien | Où | Preuve que c'est fermé |
|---|---|---|
| Badge « À vérifier » sur une ligne de la liste | `supply-list.tsx` | e2e « §50.7 : les deux boutons du bas » (aucun texte « À vérifier », la ligne ⓘ et « Modifier l'hypothèse ») |
| Étiquette d'origine « À vérifier » (récapitulatif « N à vérifier ») | `lib/origine-ligne.ts`, `journey.tsx` | devient « Estimé » ; `tsc` refuse l'ancien libellé (type `Origine`) |
| Boutons de périmètre de cheminée 2 / 3 / 4 / 5 m | fiche couverture (`perimetre_cheminee`) | domaine `hypotheses-visibles.test.ts` (un seul bouton « Oui, 1 × 1 m »), API `hypotheses-visibles.test.ts` |
| « Combien de feuilles ? » pour l'entourage quand les dimensions sont données | fiche couverture (abergement) | domaine `hypotheses-visibles.test.ts` (plus de `feuilles_cheminee`) |

## Écrans du groupé simplifiés (Greg, 5 décembre 2026, captures iPhone)

Règle changée : avant, la fiche d'un besoin empilait un grand titre, la carte du besoin, une carte « Session », une carte
« L'achat groupé » et « Retirer ou modifier », et l'onglet « Groupés » montrait « Prochaines sessions » puis
« Regroupements ouverts » (la même liste) ; maintenant, une carte par besoin et la liste des articles du catalogue. Affichage
seul : ni serveur, ni règle. Ancien supprimé :

| Ancien | Où | Preuve que c'est fermé |
|---|---|---|
| Grand titre « Mon besoin » + nom répété dans la carte | `ag-v1-besoins.tsx` (`BesoinV1Detail`) | e2e `lot-ux-15-novembre.spec.ts` (une région « Mon besoin ») |
| Carte « Session … · Session ouverte » et sa phrase ; zone et date redites dans « L'achat groupé » | `ag-sessions.tsx` (`SessionDuBesoin`), `ag-v1-besoins.tsx` | e2e `achats-groupes-v1.spec.ts` (« L'achat groupé » absent ; une ligne « Session du … · clôture … · N artisan inscrit … ») |
| « Entreprises vérifiées », « Dernière évolution », « Comprendre les volumes », « Le volume s'affiche à partir de 3 » | `ag-v1-commun.tsx` (`Volumes`), fiche et écran « Rejoindre » | e2e `achats-groupes-v1.spec.ts`, `lot-ux-15-novembre.spec.ts` (aucun de ces textes) |
| « Retirer ou modifier », le motif « Quantité modifiée » à cocher, « Nouvelle quantité », « Mettre à jour ma quantité » ; le lien `?geste=modifier` du menu d'une carte | `ag-v1-besoins.tsx` | e2e `achats-groupes-v1.spec.ts` (quantité sur place, – / +, boutons absents) |
| La ligne « N besoins groupés en cours · Voir » de l'onglet Groupés | `ag-v1-accueil.tsx` | remplacée par « Mes besoins en cours » en tête (e2e `achats-groupes-v1.spec.ts`) |
| « Inviter mes négoces » toujours déplié, chaque négoce en double | `ag-sessions.tsx` (`InviterNegoces`) | e2e `sessions-groupees.spec.ts` (replié ; deux fiches au même nom = une case ; un négoce d'un autre métier absent) |
| « Prochaines sessions » et « Regroupements ouverts » (deux listes du même contenu) | `ag-v1-accueil.tsx` (`SessionsDuDepartement`, liste « Achats groupés ouverts ») | e2e `achats-groupes-v1.spec.ts`, `navigation-telephone.spec.ts` (heading absent) |
| Filtre « Métier » ; recherche sous 15 articles ; « Secteur : … Pour en changer, change l'adresse de ton entreprise dans Profil. » | `ag-v1-accueil.tsx` | e2e `achats-groupes-v1.spec.ts`, `navigation-telephone.spec.ts` (combobox et searchbox absents, phrase absente) |
| `finDans`, `clotureDans`, `ACHATS_VISIBLES` (« Voir les N autres regroupements ») | `ag-v1-accueil.tsx` | plus aucun appel (vérification de types) |
| Un chantier ajouté = un besoin de plus : deux lignes dans Demandes › Groupées, deux offres (une ligne d'article par chantier), « Une entreprise vient de rejoindre » envoyé aux autres pour son propre second chantier | `achats-groupes-v1.service.ts` (`vueBesoin`, `mesBesoins`, `prevenirLesParticipants`), `sessions-groupees.ts` (`offrePersonnelle`) | API `sessions-achats-groupes.test.ts` (« deux chantiers, un article ») : une ligne, un total, un e-mail d'offre, une ligne d'article |
| « Avec ton autre chantier : … en tout » sous la quantité de la fiche (relu par une seconde requête) ; « – / + » qui modifiait le plus grand des besoins | `ag-v1-besoins.tsx`, `ag-v1-mes-besoins.tsx` (`principal`) | e2e `achats-groupes-v1.spec.ts` (la fiche dit « Tes 2 chantiers », la quantité est le total) |

## Vitrines : la confirmation de publication (5 décembre 2026)

| Ancien | Où il était | Preuve qu'il n'existe plus |
|---|---|---|
| `window.confirm` « … Publier quand même ? » avant de publier un site avec des exemples | `editeur.tsx` (`publier`, `exemplesRef`) | e2e `site-modeles.spec.ts` (dialogue « Mettre à jour ton site » qui dit « Les exemples ne sont jamais publiés ») |
| « Page visible » et « Publier » qui publiaient d'un toucher, sans confirmation | `editeur.tsx` | e2e `ma-page.spec.ts` (dialogue « Mettre ton site en ligne », « Annuler » laisse le site privé) |
| Le chantier public qui n'ouvrait que la visionneuse de photos (titre et photos, sans détails) | `navigation.tsx` (`ChantierRealise`) | e2e `ma-page.spec.ts` (« DÉTAILS D'UN CHANTIER » : la fiche dit commune, année, type, descriptif, puis les photos) |
| L'illustration toit-terrasse de Wikimedia (Luanr36, CC BY-SA 4.0) et son crédit en pied de page | `photos-defaut.ts` (`waterproofing`), `public/site/photos/waterproofing*` | fichiers remplacés ; plus aucun « Luanr36 » dans le code (`grep`) |
| Le toit-terrasse sous la neige (Unsplash, `waterproofing`), qui ne montrait pas le métier | `photos-defaut.ts`, `public/site/photos/waterproofing*` | entrée et fichiers supprimés ; test « photos par défaut » : l'étancheur prend la neutre, plus aucun `waterproofing` dans la galerie |
| « Fais ton site en 5 minutes » sur l'accueil, et « Faire mon site » qui menait seulement à l'écran d'entrée | `carte-mon-site.tsx` | e2e `ma-page.spec.ts` (« Fais ton site en 7 étapes », le parcours s'ouvre) |

## 5 décembre 2026 : quantitatif, faux couvreur G1, G2, D46 (objectif 9/10)

Règles changées : avant, les pattes et la natte du joint debout demandaient chacune un « C'est bon » → la valeur du fabricant
se dit sur la ligne (ⓘ, « à vérifier sur un vrai chantier » pour les pattes). Avant, ce qui bouge après une correction se
disait par des flèches avec la désignation entière → « Faîtage : 9 longueurs de 2 m au lieu de 18 », puis « Le reste de ta
liste ne bouge pas ». Avant, le modèle de gouttière n'avait que le zinc → « PVC » et « Autre (je précise) » en plus.

| Ancien | Où | Preuve que c'est fermé |
|---|---|---|
| « C'est bon » des pattes coulissantes et fixes du joint debout | fiche couverture (`aVerifier` retiré) | domaine `decisions-greg-5-decembre`, `faux-couvreur-r3` |
| « C'est bon » de la natte (13 cm de recouvrement) | fiche couverture (`natte-joint-debout`) | domaine `faux-couvreur-r3` |
| Flèches « avant → après » dans « Dans ta liste » | `cerveau.ts` (`auLieuDe`) | domaine `faux-couvreur-g2-r8` (« G1-r23 ») |
| Gouttière seulement zinc dans la question du modèle | fiche couverture (`modele_gouttiere`) | domaine `gouttiere-pvc-autre`, API `quantitatif-a-la-voix` |

## 5 décembre 2026 (soir) : quantitatif, envoi propre

Règles changées : avant, un point non réglé partait dans le PDF (« 2. À préciser ») → il reste dans l'app (« À valider avant
l'envoi »). Avant, la carte « Ouvrir l'assistant » en haut de la liste → le bouton « Modifier avec Mobiiz » dans la barre d'envoi (jamais en position fixe). Avant, le suivi disait « lignes à régler » → « points à valider ». Avant,
l'aperçu montrait le mail d'abord → le PDF en grand, l'e-mail replié dessous. Avant, une croupe ou une lucarne pouvait passer
le toit en « compliqué » → jamais seul.

| Ancien | Où | Preuve que c'est fermé |
|---|---|---|
| Section « 2. À préciser » du PDF et de l'e-mail au négoce | `supplier-packet.ts` (`packetDocument`) | API `demande-de-devis-45`, `pdf-modeles` (aucun bloc « À préciser ») |
| Carte « Ouvrir l'assistant » en haut de la liste | `project-takeoff.tsx`, `assistant-mobiiz.tsx` | e2e `assistant-mobiiz.spec.ts` (bouton « Modifier avec Mobiiz » flottant, plus de carte) |
| Le mail affiché en premier dans l'Aperçu | `send-preview.tsx` | e2e `parcours-artisan.spec.ts` (« Objet : » absent avant « Voir l'e-mail envoyé ») |
| « Liste du 5 décembre » pour un chantier dont la commune est dite | `quantitatifs.service.ts` (`view`) | API `commune-dite-dans-l-envoi` |
| Quantités et dimensions dans la description du PDF | `supplier-packet.ts` (`descriptionCompacte`) | API `commune-dite-dans-l-envoi`, `demande-de-devis-45` (test 6) |
| Croupe, lucarne → « toit compliqué » | fiche couverture (`toit_complique`) | domaine `vocabulaire-couvreur` (lucarne jacobine), banc C05/C11 inchangés |

## Règle permanente (COORDINATION.md)

À chaque changement de règle : chercher et supprimer tous les anciens chemins (écrans, boutons, liens, e-mails, routes,
tâches planifiées, admin), le prouver dans le compte rendu par une liste « Ancien supprimé », et un test vérifie que
l'ancien n'est plus accessible.

## Groupé depuis la liste (5 décembre 2026)

| Ancien | Où | Preuve |
|---|---|---|
| « Précise pour l'ajouter au regroupement » et ses questions sur toute ligne vague (naissances, tuiles, écran…) | `supply-list.tsx` (`vague`) | seulement si `groupePreciser` contient la ligne ; e2e « groupé depuis la liste » (0 sur l'écran) et `parcours-artisan` (0 sans catalogue actif) |

## La liste compacte (5 décembre 2026)

| Ancien | Où | Preuve |
|---|---|---|
| Sous la ligne fermée : précision, « Calculé » / « Dit par toi », « Réunit », hypothèse d'une ligne verte, « Voir le calcul » et sa bulle, le « − / + » | `supply-list.tsx` (`DetailDuCalcul`, `BULLE_CALCUL`, stepper de la ligne fermée supprimés) | e2e « la ligne compacte » (0 « Voir le calcul », 0 « Calculé », 0 « − / + » sur la ligne fermée) |
| Tout le carnet coché d'office dans « Envoyer une partie », panneau des négoces toujours déplié | `selection-send.tsx` | e2e « Envoyer une partie (test réel de Greg…) » |
| Le bouton « Annuler » seul du parcours en 7 étapes (confondu avec un retour), et « Étape N sur 7 » en texte seul | `parcours-vitrine.tsx` | libellés « Annuler l'essai de couleur » / « Revenir au modèle d'avant » ; e2e « PARCOURS EN 7 ÉTAPES » (0 bouton « Annuler » seul) |

## Finitions du quantitatif (6 décembre 2026, iPhone de Greg)

| Ancien | Où | Preuve |
|---|---|---|
| Une bulle « …, comme d'habitude » par habitude, mêlée aux questions | `journey.tsx` (messages de départ) | carte « Mes habitudes » ; e2e « les habitudes sur UNE carte » (0 « comme d'habitude ») |
| La question d'une habitude reposée après « comme d'habitude » (crochets 9 cm, puis 11 cm) | `lecture.ts` (`choixAPoser` ignorait les habitudes) | domaine `habitude-jamais-redemandee`, banc conversationnel « une habitude n'est jamais redemandée » (échoue sans la correction) |
| Les phrases longues des questions (« Dernière chose : ton chantier est dans quelle commune… ») | `questions-simples.ts` (`questionCourte`) | domaine `questions-courtes` |
| « Je ne sais pas » à la commune du chantier | `journey.tsx` | bouton absent pour le groupe « Livraison » |
| « Assistant Mobiiz » dans l'en-tête de la discussion (coupé en « Assist… ») | `chat-mobiiz.tsx` (`EnTeteChat`) | titre « Mobiiz » seul |
| Bouton jaune « Modifier avec Mobiiz » au-dessus de la barre d'envoi, et le « + » du menu sur la liste d'un chantier | `assistant-mobiiz.tsx` (`BoutonModifierAvecMobiiz` supprimé), `app-nav.tsx` | une seule barre d'action (`data-barre-envoi`) ; « + » caché sur `/chantiers/<id>` |
| Bandeau « Quantités à vérifier » collé en haut, par-dessus la liste | `supply-list.tsx` | plus de `sticky` : simple bandeau en tête de liste |
| Spinner puis saut entre la validation d'un devis et « Je lis ton devis » | `nouveau-quantitatif.tsx`, `chantiers/[id]/page.tsx`, `project-takeoff.tsx`, `project-documents.tsx` | `AnalysisScreen` dès le toucher, puis tout au long du chargement (`?lecture=1`) |
| « Modifier » dans la carte des habitudes sans « Autre » (une pente de 38° impossible) | `journey.tsx` | « Autre » : la donnée sort de la carte et se pose comme une vraie question |
| Fiche d'une ligne ouverte qui recouvrait le ✕ de sa ligne (téléphone) | `supply-list.tsx` | ✕ « Fermer la fiche » dans l'en-tête de la fiche |
| Ligne ouverte enfermée sous le rouge du glissement (✕ intouchable) | `supply-list.tsx` | `isolate` seulement pendant le glissement |
| La liste visible entre la barre d'envoi et le menu (téléphone) | `supply-list.tsx` | fond plein de la barre jusque sous le menu |
| Deux « Compris : » dans un même message, une surface annoncée avant d'être sûre, des messages de quatre phrases ou plus après un changement | `cerveau.ts` (`styleDuMessage`) | domaine `style-du-message` |

## Mon site : deux portes (6 décembre 2026, remplace « un seul éditeur » du même jour)

Greg préférait l'écran à barre latérale : il revient comme écran d'entrée, et le parcours guidé s'ouvre par « Modifier en 7 étapes ». Restent supprimés :

| Ancien | Où | Preuve |
|---|---|---|
| L'éditeur « Modifier / Aperçu » à barre d'éléments (Titre, Photo, Téléphone, Prestations, Apparence, Chantiers, Autres réglages), et ses boutons « Modifier » | `editeur.tsx` (`ApercuEditable`, `ApparenceEditable`, `ACTIONS_EDITION`, supprimés) | e2e « DEUX PORTES » (`ma-page.spec.ts`) : absent à l'entrée, après « Retour », « Terminer », le retour et l'avance du navigateur, `/compte/ma-page`, `/mon-site?guide=1` |
| Le bouton « Fais ton site en 7 étapes / Reprendre mon site » dans la barre latérale (doublon) : remplacé par « Modifier en 7 étapes », le bouton jaune | `editeur.tsx` (`boutonGuide`, supprimé) | e2e « DEUX PORTES » |
| Le parcours en 7 étapes comme seul éditeur (écran d'entrée de Mon site) : il ne s'ouvre plus que par « Modifier en 7 étapes » ou `?guide=1` (carte de l'accueil) ; son « Retour » ramène à la barre latérale | `editeur.tsx` (`ouvrirGuide`, `fermerGuide`) | e2e « DEUX PORTES », « PARCOURS EN 7 ÉTAPES » |
| L'interrupteur « Modifier / Aperçu » en tête du parcours (« Modifier » n'était qu'une étiquette, il rappelait l'éditeur supprimé) : « Aperçu » seul | `parcours-vitrine.tsx` | e2e « DEUX PORTES » (groupe « Mode du site » absent) |
| Le logo affiché dans un carré de 40 px (un logo en longueur devenait minuscule) | `page-entreprise.css` (`.pe-logo`) | e2e « DEUX PORTES » (logo recadré) |
| Le logo de Mobiiz accepté comme logo d'artisan | `tenancy.service.ts`, `platform/images/logo-mobiiz.ts` | API `logo-mobiiz.test.ts` (refusé à l'envoi, jamais affiché sur le site ni dans le PDF) |
| Le bloc logo de la carte « Coordonnées et signature » du Profil (`avecLogo`, jamais affiché depuis le 1er novembre : envoi direct, sans recadrage) | `profil-cartes.tsx` | e2e « 7, 8, 9, 14 » (`profil-parametres.spec.ts` : le logo du Profil passe par « Recadrer mon logo ») |
| Le logo du Profil › Apparence envoyé dès qu'il est choisi, sans recadrage | `apparence-editeur.tsx` (le même outil que Mon site › Photos, `cadrage-logo.tsx`) | e2e « 7, 8, 9, 14 » |
| « Carrée » qui laissait une bande vide sous une photo (le cadre sortait de l'image) | `cadrage-logo.tsx` (`cadreDe` : le cadre reste dans une image au fond plein) | e2e « DEUX PORTES » (forme vérifiée : carrée et remplie, « En longueur » trois fois plus large) |
| L'e-mail « Nouveau message depuis votre page Mobiiz » (le message entier, « Répondre » écrivait au visiteur) | `page-entreprise.service.ts` (`contacter` : l'e-mail unique de notification) | API `page-entreprise.test.ts` « contact », `demandes-clients-notifications.test.ts` |
| « Répondre par e-mail » sur une demande du site (ouvrait la messagerie du téléphone, réponse partie de l'adresse personnelle) | `messages.tsx` (`MessageDuSite` : « Répondre » depuis l'adresse Mobiiz) | e2e `demandes-clients.spec.ts` |
| L'étiquette « Mon site » (icône globe) des demandes de clients dans la messagerie et le filtre | `messagerie.tsx`, `messages.tsx`, `missions.ts` (« Client », pastille bleue) | e2e `demandes-clients.spec.ts`, `ma-page.spec.ts`, `navigation-telephone.spec.ts` |
| La COPIE du message d'un négoce par e-mail (« [Externe] … t'a répondu par e-mail », avec les pièces jointes nommées) | `reponses-recues.service.ts` | API `adresse-mobiiz`, `emails-entrants-blindes`, `saboteur-emails-entrants` (l'e-mail unique, objet fixe) |
| L'e-mail « X a chiffré ta demande » et « X ne peut pas chiffrer ta demande » | `demande-perso.service.ts` | API `demande-perso-recentrage`, `emails-reels` |
| L'e-mail « Bonne nouvelle ! Ton offre groupée Mobiiz est disponible. » (`EMAIL_OFFRE_ARTISAN`, supprimé) | `sessions-groupees.ts` (`extraitOffreGroupee`), `sessions-groupees.service.ts` | API `sessions-achats-groupes` |
| L'e-mail de Mission « Nouveau message : … » (alerte copiée en e-mail) | `missions.module.ts` (l'e-mail unique, sans le texte du message) | API `missions.test.ts` |
| Un e-mail par message, sans limite (aucun regroupement) | `platform/notifications/notifications-messages.ts` (15 minutes entre deux envois, récapitulatif) | API `demandes-clients-notifications.test.ts` |
| Les notifications de message à l'e-mail de l'entreprise du profil (sinon l'inscription) | `notifications-messages.ts` (`adresseDe` : l'inscription, sauf adresse choisie dans Profil › Notifications) | API « l'adresse : celle de l'inscription… » |

## Mon site : parcours en 8 étapes (6 décembre 2026)

Sur téléphone, on ne voyait pas ce qu'on modifiait (logo invisible, textes peu clairs). Modèle et Couleurs se regardent dans un petit téléphone ; Logo, Textes, Photos, Prestations, Chantiers, Contact s'écrivent en plein écran ; « Voir mon site » ouvre le site pile sur la zone de l'étape ; la fin dit « Ton site est prêt ».

| Ancien | Où | Preuve |
|---|---|---|
| Le parcours en 7 étapes (le logo rangé dans « Photos », « À propos » pour les textes), « Fais ton site en 7 étapes », « Modifier en 7 étapes » | `parcours-vitrine.tsx` (`ETAPES_VITRINE`), `editeur.tsx`, `carte-mon-site.tsx` | e2e « PARCOURS EN 8 ÉTAPES » (8 numéros, Logo à lui seul, plus de logo dans Photos) |
| Le bouton « Aperçu » du parcours et son site affiché à la place de l'étape (sans viser la zone réglée) : remplacé par « Voir mon site », à chaque étape, et « Revenir à l'étape … » | `parcours-vitrine.tsx` | e2e « PARCOURS EN 8 ÉTAPES » (« Aperçu » absent, zone encadrée, retour du navigateur), « DEUX PORTES » |
| La liste « Rubriques » du parcours (doublon des numéros d'étape) | `parcours-vitrine.tsx` (`selecteur`, supprimé) | e2e « PARCOURS EN 8 ÉTAPES » (absente) |
| Le panneau replié sous l'aperçu sur téléphone (poignée « ⌄ Rubrique », la moitié de l'écran) pour toutes les étapes | `parcours-vitrine.tsx` | e2e « PARCOURS EN 8 ÉTAPES » (pas d'aperçu pendant la saisie sur téléphone) |
| « Terminer » et « Publier » côte à côte à la dernière étape : remplacés par l'écran « Ton site est prêt » (« Voir mon site complet », « Publier mon site », « Retour à Mon site ») | `parcours-vitrine.tsx` | e2e « PARCOURS EN 8 ÉTAPES » (« Terminer » absent), « DEUX PORTES » |

## Mon site : 6 corrections après le test de Greg sur iPhone (7 décembre 2026)

| Ancien | Où | Preuve |
|---|---|---|
| La confirmation « Mettre ton site en ligne » / « Publier mon site » (et rien après : aucune adresse) | `editeur.tsx` (`confirmerPublication`, supprimé) | e2e « 1. Déjà Pro » (« Ton site est en ligne » et l'adresse, aucune confirmation) |
| « La publication est réservée au Pro. Voir l'abonnement » avec un bouton grisé | `editeur.tsx` | e2e « 1. Publier sans Pro » (le panneau « Passe en Pro » et le paiement sur place) |
| « Mobiiz m'aide à l'écrire » et « Relis la proposition… » (étape À propos) | `editeur.tsx`, route `POST /v1/ma-page/aide-ecriture`, `aide-ecriture.ts`, `proposerTextes`, `texteSur`, `dossierEcriture`, `ECRITURE_PAGE_*` (domaine) | API « « Mobiiz m'aide à l'écrire » n'existe plus » (404), e2e (bouton absent) |
| La case de texte libre « Zone d'intervention » et le champ `zone` du réglage | `editeur.tsx` (`champZone`), `corpsReglages.zone` (serveur) | API `zone-intervention` (« l'ancien texte libre n'est plus accepté »), e2e « 4. La zone » (case absente) |
| « Telle quelle / Carrée / En longueur », le Zoom et les curseurs « Gauche / droite », « Haut / bas » du recadrage du logo | `cadrage-logo.tsx` (`FORMES`, `cadreDe`, supprimés) | e2e « DEUX PORTES » (ni ces boutons ni curseur) |
| Le recadrage dans un bloc de la page (il s'ouvrait hors de l'écran) | `cadrage-logo.tsx` | e2e « DEUX PORTES » (panneau plein écran, boutons à l'écran) |
| Le titre et « Voir le chantier » côte à côte sur la carte d'un chantier (ils se chevauchaient) | `navigation.tsx` (`ChantierRealise`) | e2e « 5. Le carrousel » (« Voir le chantier » sous le titre) |

## Bref du négoce et écho de Mobiiz (6 décembre 2026, soir)

Ancien supprimé :
- le bref du PDF tiré du résumé de l'écran, chiffres retirés (phrases coupées « …, épaisseur du zinc. ») : remplacé par `brefDuNegoce` ; le repli sur l'ancien résumé ne garde qu'une phrase complète (`brefComplet`) ;
- « Compris : <ce que l'artisan vient de dire> » dans les réponses de Mobiiz (prompt `cerveau` v16 et son exemple) : retiré du prompt (v17) et du message (`styleDuMessage`).

## Valeurs par défaut par région (6 décembre 2026, nuit)

| Ancien | Où | Preuve |
|---|---|---|
| La question « Tes crochets d'ardoise font quelle taille ? » (boutons 8 à 13 cm, 30 novembre) | `roofing.ts` (`longueur_crochet` sans `demandee`) | domaine `valeurs-par-defaut-region`, `faux-couvreur-r3` (« jamais la taille des crochets »), `reprise-4-decembre` |
| Le pureau tiré d'un crochet écrit (crochet − 5 mm, `whenGiven`) | `roofing.ts` (pureau) | domaine `valeurs-par-defaut-region` (ardoises inchangées avec un crochet écrit), `devis-d2026-020` |
| La question « Tes crochets de gouttière : un tous les 50 cm, ou tous les 40 cm ? » et le 40 cm de la zone 3 | `roofing.ts` (`espacement_crochets` : `neverAsk`, valeur de la région) | domaine `crochets-gouttiere-espacement` |
| La pente et l'espacement « Valeur par défaut à confirmer » (un « C'est bon » chacun) | `purchase-view.ts` (`DEFAUTS_AFFICHES`), `roofing.ts` | domaine `faux-couvreur-r3` (r3-G2), `crochets-gouttiere-espacement` |
| Le tableau des ardoises « format + crochet → pureau » | `docs/tableau-ardoises.md` (régénéré : format, pente, zone → recouvrement du DTU) | domaine `tableau-ardoises` |
| « Je ne sais pas » aux crochets de gouttière → 40 cm (`inconnu`), et la constante « 40 cm en zone 3 » (§15) | `roofing.ts` (`espacement_crochets`, `espacement_crochet_littoral` retirée) | API `lecture-51-5` (une gouttière ne fait plus demander la zone) |
| Une taille de crochets calculée figée en réponse au calcul (elle ne suivait plus une pente changée) | `quantitatifs.service.ts` (valeurs `computed` / `shownOnly` jamais figées) | API `fiche-chantier-conversation` (« finalement la pente est à 45° ») |

## Conditionnements sourcés (7 décembre 2026)

Ancien supprimé :
- Crochets d'ardoise à pointe en « boîtes de 700 » (moteur) : en pièces, arrondies à la centaine. Tests : `devis-d2026-020`, `jamais-de-quantite-demandee`, banc conversationnel.
- « Boîtes de 1000 » des crochets d'ardoise inox, « boîtes de 250 » du crochet de tuile, « boîtes de 2000 » des pointes annelées, boîtes sans source (25, 50, 100, 200, 500) et « couronnes de 100 m » du catalogue : remplacées dans le code et dans la base (migration `20261207100000_conditionnements_sources`). Test : `catalogues-par-metier` (CSV du catalogue).

## Velux et ardoise d'Angers (7 décembre 2026)

Ancien supprimé :
- « Raccord de fenêtre de toit : pour tuiles, pour ardoises ou pour tuiles plates ? » posé fenêtre par fenêtre, et posé sur un toit en bac acier ou en zinc : une seule question pour toutes les fenêtres, seulement si la couverture n'est pas connue (`groupe` `couverture-des-fenetres`). Tests : domaine `velux-raccords`, `deux-fenetres-de-toit`, `lot-couverture-2`.
- Le raccord sans type ni code (« Raccords d'étanchéité pour tuiles, fenêtre 78 × 98 ») : « … pour tuiles (type EDW), MK04 (78 × 98) ». Tests : `lot-couverture-2`, `suggestions-velux`.
- « Angers (France) 1er choix » (ardoise) et « Angers (France) » (lignolet) au catalogue : retirés du code, articles en base masqués (migration `20261207110000_catalogue_angers_velux`). Une ardoise d'Angers lue au devis ou dictée devient « Espagne 1er choix (équivalent de l'ardoise d'Angers, plus produite) ». Test : domaine `ardoise-angers`, `catalogues-par-metier`.

## Achats groupés ultra simples et petit tour (7 décembre 2026, nuit)

| Ancien | Où | Preuve |
|---|---|---|
| Le parcours d'ajout en cinq écrans (« Choisis précisément le produit », « Livraison ou retrait », « Un achat groupé correspond / Aucun achat compatible », « Pourquoi ne te convient pas ? », « Confirmer mon besoin ») | `ag-v1-direct.tsx` supprimé ; `/achats-groupes/nouveau?type=…` ouvre l'écran unique « Combien ? » (`ag-v1-ajout-rapide.tsx`) | e2e `achats-groupes-v1` (« entrée directe »), `sessions-groupees` (« Paimpol : 7 000 ardoises », ancienne adresse) |
| « Prochain achat groupé : … » et sa phrase en tête de l'onglet, liste sans photo | `ag-v1-accueil.tsx` | e2e `achats-groupes-v1` (`Prochain achat groupé` : 0) |
| La question au clic sur « Demander les prix » (« … peuvent partir dans l'achat groupé. Tu les ajoutes ? », « Oui, les ajouter » / « Non, tout demander à mes négoces ») et l'ouverture automatique de la demande au retour | `PropositionGroupe`, `cleEnvoiApresGroupe` supprimés (`proposition-groupe.tsx`, `project-takeoff.tsx`) | e2e « groupé depuis la liste » (dialogue « Achat groupé » : 0) |
| La carte « Achats groupés » de la fiche (« N articles peuvent rejoindre… », « Articles déjà engagés », « Ajouter aux achats groupés ») | `CircuitsDeLaListe` remplacée par `CarteGroupeDuChantier` | e2e « depuis un quantitatif tapé » (liste « Articles déjà engagés » : 0) |
| La longue case « Je confirme que cette quantité correspond à un besoin réel… » et « Je confirme qu'il s'agit de besoins réels… » | `CASE_UNE_LIGNE`, `CASE_UNE_LIGNE_SESSION`, `CASE_PLUSIEURS_LIGNES` supprimées ; une seule case `CASE_BESOIN_REEL` | e2e (cases par leur nouveau texte) |
| Sur « Vérifie et valide » : « Mobiiz met chaque article… », « Pas de date à choisir… », « Ton adresse exacte n'est jamais montrée… », « lot … », « Zone … », « Rejoint un achat groupé ouvert / Entre dans la session », « Clôture de la session le … » | `ag-v1-quantitatif.tsx` (`PHRASE_ADRESSE_PRIVEE` supprimée) | e2e `lot-ux-15-novembre` (« Pas de date à choisir » : 0) |
| Le guide en trois écrans (« Compare tes négoces », « Achète en collectif », « Crée ton site », « Suivant », « Accéder à Mobiiz », « Passer le guide ») et le guide marqué « vu » à l'inscription `/commencer` | `guide-premier-lancement.tsx`, `commencer/page.tsx` | e2e « Petit tour de la première connexion », `onboarding` (le tour s'ouvre après `/commencer`), `missions` |

## Photo : devis et notes seulement (7 décembre 2026)

| Ancien | Où c'était | Preuve qu'il n'existe plus |
| --- | --- | --- |
| Une photo de toit, de chantier ou de bâtiment donnait ses matériaux « vus sur la photo », à confirmer, avec les questions du modèle (carte « Vu sur ta photo », pastille « Vu sur ta photo · à confirmer ») | `montrerLeChantier` et `vuSurPhoto` (`nouveau-quantitatif.tsx`), `vuSurPhoto` (`assistant-ia.ts`), champ `vu` (`assistant-ia.service.ts`) supprimés ; consigne `assistant_description` v4 | domaine `assistant-ia` (« PHOTO DE CHANTIER » : aucune ligne), API `assistant-ia` (« PHOTO DE TOIT »), e2e `assistant-ia.spec.ts` (« J'ai compris » : 0) |
| La suite de la conversation après une photo de chantier (échange `de: "photo"` renvoyé au serveur) | `interpretation.controller.ts`, `fake-decoupeur.ts` | API `assistant-ia` : un échange `photo` est refusé (400) |
| « Photo », « Partir d'une photo », « Prendre une photo », « À partir d'une photo… » | accueil, feuille « Ajouter », « Mobiiz m'aide », aides | remplacés par « Photo de ton devis ou de tes notes » |

## Assistant IA allumé par défaut, filet photo, Velux sourcés (7 décembre 2026, soir)

| Ancien | Où c'était | Preuve qu'il n'existe plus |
| --- | --- | --- |
| L'assistant IA éteint par défaut, à allumer par une variable (`ASSISTANT_IA=on`) le jour du lancement | `config.ts` (défaut `off`), `interpretation.module.ts` (services construits sans modèle), étape 1 de `MISE-EN-PROD.md` | API `assistant-ia-interrupteur` (sans réglage : allumé) ; l'étape « `ASSISTANT_IA` allumé ou non » est retirée de `MISE-EN-PROD.md` |
| Une photo illisible, assistant éteint : « Je n'ai rien lu sur ce fichier. Reprends la photo… » seul, sans suite | `nouveau-quantitatif.tsx` (`analyser`) | e2e « Cas limites » : la phrase de la photo de chantier, puis la saisie à la voix |
| Sur un toit en zinc, aucun article pour l'étanchéité de la fenêtre | `roofing.ts` (`raccord_couverture` = 4 pour bac acier ET zinc) | domaine `velux-raccords` (« SOURCES VELUX ») : profilés de dormant ZWC |
| « Raccords d'étanchéité pour tuiles plates » sans type | `roofing.ts` | domaine `velux-raccords`, `lot-couverture-2` : « (type EDP) » |
| Plus de 2 fenêtres côte à côte : un raccord combiné pour deux, calculé (4 fenêtres → 2 EKL) | `roofing.ts` (`arrondi_sup(nb_fenetres / 2)`) | domaine `velux-raccords` : une ligne « à voir avec ton négoce » |

## Quatre sujets du 7 décembre 2026 (soir)

| Ancien | Où | Preuve |
|---|---|---|
| « Une ligne, un seul circuit » : 409 `dans_un_achat_groupe` à l'envoi, lignes du groupé retirées de « Qui reçoit quoi » et de la demande | `gardeDemandeIndividuelle`, `lignesTenuesParUnGroupe` supprimées (`platform/cycle/lignes.ts`), `brancherGardeCircuit`, `brancherLignesTenues` (`price-requests.service.ts`), `achatGroupeV1` (`peut`) | API `achats-groupes-v1` (« les deux circuits sont libres », « les deux réussissent »), e2e « groupé depuis la liste » |
| La question « Déjà envoyé à tes négoces. Tu veux quand même le mettre en achat groupé ? » (16 novembre), `dejaEnvoyeConfirme`, `confirmation` | `QUESTION_DEJA_ENVOYE` supprimée (domaine), fenêtre de `ag-v1-quantitatif.tsx`, case de `ag-v1-mes-besoins.tsx`, champ de l'API | e2e « article déjà envoyé aux négoces : il se coche sans question », domaine `achats-groupes-v1` |
| « regroupement » à l'écran (« Précise pour l'ajouter au regroupement », « En cours de regroupement », « Zone de regroupement », messages) | `precision.ts`, `cap-22-octobre.ts`, `mon-activite.ts`, `ag-v1-commun.tsx`, `ag-v1-besoins.tsx`, `lib/nom.ts`, services du groupé | e2e « groupé depuis la liste » (`/regroupement/i` : 0) |
| « dans N jours » en heures arrondies, fuseau de l'appareil | `dansNJours` (`lib/ag-v1.ts`), alerte de clôture (API), carte de région | domaine `jours-a-paris` |
| Les photos et l'icône du catalogue du groupé (toit d'ardoise, charpente, gros plans essayés, icône « paquet ») ; la date de session en tête de famille | `photoArticle` vide, fichiers `public/site/groupe/` retirés, `ag-v1-accueil.tsx`, `ag-v1-ajout-rapide.tsx` | e2e `accueil-groupes` (aucune image dans la liste des articles) |
| Le petit tour blanc (3 vignettes dessinées, « On fait un essai ? », « Vignettes : fais glisser ») | `guide-premier-lancement.tsx` réécrit | e2e « Onboarding de la première connexion » (`On fait un essai ?` : 0), `missions` (4 écrans), `onboarding` |
| L'ancien logo (casques de `logo-clair.png`, `logo-sombre.png`) dans l'appli et les e-mails | `logo.tsx`, `mise-en-page.ts`, pages régionales | API `logo-mobiiz` (les deux logos reconnus) |
| Mission éteinte : entrée « Missions » avec « Bientôt » (ordinateur), tuile grisée du « + », écran « Missions : bientôt » | `app-nav.tsx`, `carte-creer.tsx`, `MissionsIndisponibles` supprimé (`missions.tsx`) | e2e « Mission éteinte : invisible partout » |

## Deux retouches du 7 décembre 2026 (nuit) : résiliation, connexion

| Ancien | Où c'était (supprimé) | Test qui prouve |
|---|---|---|
| « Résilié : … Pour reprendre un abonnement, reviens ici après cette date et choisis ta formule. » (aucun bouton) | `abonnement/page.tsx` → « Ton abonnement s'arrête le … » + « Annuler la résiliation » | e2e « Abonnement … Annuler la résiliation » (phrase absente) |
| « Recevoir un lien de connexion » et « ou avec ton mot de passe » sur Connexion | `connexion/page.tsx` | e2e « connexion (Greg, 7 décembre 2026) » |
| Le lien de connexion artisan : plugin `magicLink`, route `/v1/auth/sign-in/magic-link`, e-mail « Ton lien de connexion Mobiiz », message « lien expiré » | `auth.ts`, `emails.ts` | API `onboarding-essai` et e2e (la route répond 404) |
| Après un nouveau mot de passe, retour à Connexion pour le retaper | `nouveau-mot-de-passe/page.tsx`, crochet `/reset-password` (`auth.ts`) | API `onboarding-essai`, e2e « connexion » (connecté directement) |

## « Mobiiz Pro », un seul panneau de paiement (7 décembre 2026, nuit)

| Ancien | Où c'était (supprimé) | Test qui prouve |
|---|---|---|
| Les cartes de formules de « Mon abonnement » (« Choisir Pro », « Au mois / À l'année », récapitulatif, « Continuer vers le paiement ») et le titre « Gratuit » avec sa phrase | `choix-formule.tsx` supprimé, `abonnement/page.tsx` | e2e « Abonnement (RÈGLE CHANGÉE…) » (boutons absents) |
| Le paywall « Je continue » / « Pas maintenant » et ses cartes (quantitatif IA, toute action payante refusée) | `ContenuPaywall` supprimé, `offres-abonnement.tsx` supprimé (plus utilisé) | e2e-ag-v1 `creation-quantitatif` |
| Le panneau « Ton site est prêt ! » (adresse, trois coches, « Passer en Pro et publier », « Plus tard ») | `PasserPro` (`publication-pro.tsx`) | e2e `mon-site-6-corrections` (textes absents) |
| « Pour changer de formule ou changer de rythme… résilie… » sur la page d'un abonné | `abonnement/page.tsx` | e2e « Abonnement … » |

## Trois décisions du 8 décembre 2026 : bac acier, modèle de lecture, « Pose ta question »

| Ancien | Où | Preuve qu'il n'est plus là |
|---|---|---|
| Fenêtre de toit sur bac acier : aucune ligne de raccord (« question à Greg ; rien d'office en attendant ») | `roofing.ts` (règle `raccord-bac-acier`) | domaine `velux-raccords` (« bac acier → une ligne « à voir avec ton négoce » ») |
| Opus 5.5, effort haut, valeur par défaut de la lecture des devis | `config.ts` (`AI_EXTRACTION_MODEL`, `AI_EXTRACTION_EFFORT`) | défaut du code : Sonnet 5.5, effort moyen |
| « Pose ta question » de l'admin branché sur `ASSISTANT_IA` seul, sans l'interrupteur d'urgence | `admin-vue.module.ts`, `question-admin.service.ts` | API `assistant-ia-interrupteur` (« Pose ta question » suit l'interrupteur) |

## Décisions de Greg du 8 décembre 2026 (groupé, accueil, onboarding, messages)

| Ancien | Où | Preuve qu'il n'est plus là |
|---|---|---|
| Bouton « Publier un besoin » (en-tête des achats groupés, feuille de choix, création, fiche des besoins) | `ag-v1-accueil.tsx`, `choix-creation.tsx`, `ag-v1-besoins.tsx` | e2e `achats-groupes-v1.spec.ts` (« Publier un besoin » absent, « Ajouter au groupé » présent) |
| Lien « Vérifier mon SIRET » qui quittait la feuille « Ajouter » pour le profil | `ag-v1-commun.tsx` | e2e « COMPTE NEUF » (SIRET vérifié dans la feuille, quantité et lieu gardés) |
| Bouton grisé sans explication dans la feuille « Ajouter » | `ag-v1-ajout-rapide.tsx` | e2e « COMPTE NEUF » (« Complète ton entreprise ci-dessus. ») |
| « Aucun achat groupé en cours » sur l'accueil quand un groupé du catalogue existe | `accueil.tsx` | e2e `accueil-groupes.spec.ts` |
| Après la confirmation de l'e-mail, arrivée sur « Nouveau quantitatif » avec le guide par-dessus | `commencer/page.tsx`, `guide-premier-lancement.tsx` | e2e `onboarding.spec.ts` (arrivée sur l'accueil, guide seulement sur `/`) |

## Check UX, étape 2 (Greg, 8 décembre 2026)

| Ancien | Où | Preuve qu'il n'est plus là |
|---|---|---|
| Mot de passe aléatoire jamais montré à l'inscription (`motDePasseAleatoire`) | `commencer/page.tsx` | e2e `onboarding.spec.ts` (« Choisis ton mot de passe ») |
| Aucun nom d'entreprise tant que le SIRET n'était pas validé ; le nom de l'annuaire écrasait celui de l'artisan | `tenancy.service.ts`, `identite.service.ts` | API `onboarding-essai.test.ts` (« le nom donné à l'inscription… ») |
| Site publiable sans nom (« Couvreur », adresse « entreprise-2 ») | `page-entreprise.service.ts` | API `onboarding-essai.test.ts` (« un compte d'avant sans nom… ») |
| « Vérifier mon SIRET » à ouvrir, puis « Je déclare être » et son bouton « Enregistrer » dans la feuille « Ajouter » | `ag-v1-commun.tsx` | e2e « COMPTE NEUF » (aucun « Vérifier mon SIRET », aucun « Enregistrer ») |
| « Annuel » choisi d'office dans « Mobiiz Pro » ; « quantitatif par l'IA » | `offre-pro.tsx` | e2e `parcours-artisan.spec.ts` (Mensuel coché) |
| Flèche « Retour » sans le mot | `ui.tsx` (`BackButton compact`) | e2e `responsive.spec.ts` |
| Ordinateur : « Quantitatifs » et « Achats groupés » dans la colonne | `app-nav.tsx` | e2e `navigation-telephone.spec.ts` |
| Fiche d'un besoin groupé sous l'onglet « Demandes » | `app-nav.tsx` | e2e `achats-groupes-v1.spec.ts` |
| Nom d'entreprise en capitales forcées dans l'en-tête | `menu-artisan.tsx` | capture avant / après |
| Texte brun (marron) des consignes du groupé | `ag-v1-choix.tsx`, `ag-v1-commun.tsx`, `ag-v1-quantitatif.tsx` | capture avant / après |

## Lot du 8 décembre 2026 : lancement, grand test du quantitatif

| Ancien | Où c'était (supprimé) | Test qui prouve |
|---|---|---|
| Budget IA du jour à 2 € par défaut, sans alerte à 80 % | `config.ts`, `interpretation.module.ts` | API `lancement-budget-metiers` (alertes à 80 % puis au dépassement, refus au-delà) |
| Peinture ouverte d'office au lancement (`METIERS_OUVERTS_AU_LANCEMENT` = couverture et peinture) | `catalogue/ouverture.ts` | domaine `ouverture-metiers` (couverture seule) |
| Négoce qui refuse affiché « En attente » dans Messages | `boite.service.ts` | API `emails-bout-en-bout` (état « refuse ») |
| « Couverture (gouttière) et (descente) » dans « Le chantier en bref » | `site-brief.ts` (`nomDe`) | API `bref-du-negoce` (« gouttières seules ») |
| « À terminer » replié en bas de Demandes | `mes-demandes-negoces.tsx` | e2e `accueil-mes-listes` (« À terminer » juste sous les filtres) |
| « Les matériaux, les quantités, les mesures, comme au comptoir. » (écran « À la voix ») | `nouveau-quantitatif.tsx` | e2e `parcours-artisan` (« Décris ton chantier au maximum », exemple) |
| « Retour » de l'assistant ouvert depuis l'accueil (« Photo », « Mon devis », « À la voix ») qui menait toujours à « Nouveau quantitatif » | `porte-creation.tsx` (`router.replace`) | e2e `parcours-artisan` (« accueil → Photo … → Retour : de nouveau sur l'accueil ») |
| Quantité perdue après « + » ou « − » puis « Enregistrer » tout de suite (la fiche jetait la seconde d'attente) | `supply-list.tsx` (`Stepper`) | e2e `parcours-artisan` (« check UX : « + » puis « Enregistrer » ») |
| Feuille « Ajouter », fenêtre « Analyser ce document ? » et panneau « Ma liste » qui ne se fermaient pas au retour du navigateur (on quittait l'écran) | `nouveau-quantitatif.tsx`, `journey.tsx` | e2e `parcours-artisan` (« check UX : la feuille « Ajouter » se ferme d'abord ») |
| Flèche des questions qui menait toujours à « Quantitatifs » | `journey.tsx` (`router.push("/chantiers")`) | `useBack` (même chemin que les autres retours) |


## Check UX du quantitatif, réponses de Greg (8 décembre 2026)

| Ancien | Où c'était (supprimé) | Test qui prouve |
|---|---|---|
| Rampant de 5,5 m pris par défaut (ardoise, bacs) | `roofing.ts` (`RAMPANT_PARAM.default`, rampant de l'ardoise) | domaine `devis-d2026-020` (le rampant est demandé) |
| Deux valeurs de crochet (devis et calcul) dans la liste, le bref et le PDF | `lecture.ts`, `site-brief.ts` | API `commande-claire-negoce` (une seule valeur, question à deux boutons) |
| « Je pars sur tes habitudes » pour un compte sans habitude | `journey.tsx` | e2e `parcours-artisan` (« check UX, point 8 ») |
| Bouton « Analyser » quand il ne reste aucune analyse | `nouveau-quantitatif.tsx` | e2e `parcours-artisan` (« check UX, point 10 ») |
| « Règle N points à valider » | `cap-22-octobre.ts`, `suivi-chantier.tsx` | domaine `cap-22-octobre` |
| Réponses passées dessinées comme des boutons | `journey.tsx` (`BulleDeReponses`) | e2e `parcours-artisan` (bulle `data-reponses`) |
| Retrait sans « Annuler » (§50.4) | `supply-list.tsx` (`putAside`) | e2e `parcours-artisan` (« Ligne retirée : Écran sous-toiture » › Annuler) |
| Cartes du choix qui remplaçaient l'écran dans l'historique | `choix-creation.tsx` (`remplace`) | e2e `parcours-artisan` (« À la voix » : la flèche revient au choix) |
| « Nouveau chantier » gardé quand le devis dit la commune | `takeoff.module.ts`, `quantitatifs.service.ts` | API `titre-par-la-commune` |
## 8 décembre 2026 (soir) : Groupés et « Nos réalisations »

- Ancien supprimé : le texte « Mobiiz est tout neuf : le catalogue grandit avec toi. » et « Merci ! On regarde pour l'ajouter. » (plus nulle part dans le code ni les tests).
- Ancien supprimé : les grilles propres à chaque modèle pour les réalisations (grande photo d'abord, Héritage asymétrique, Impact sur deux colonnes, Perspective décalée) ne s'appliquent plus ; le carrousel commun passe devant (test : les 10 modèles mesurés au même format 4:3 sur le site publié).
- Ancien supprimé (8 décembre 2026, soir) : la roue grise des modèles (« 2/10 », « Voir les 10 modèles », « Retour au carrousel », « OK ») et les pastilles jaunes du parcours en 8 étapes sur téléphone ; une seule barre noire des modèles à la place (`barre-modeles.tsx`).
- Ancien supprimé (8 décembre 2026, soir) : l'aperçu inerte de « Mon site » (`inert` sur le petit téléphone, l'aperçu des Modèles et le parcours), les liens vidés dans l'aperçu (`lien()`), le formulaire, « Signaler », « Enregistrer le contact » et « Partager » désactivés dans l'aperçu, la phrase « Dans l'aperçu, rien ne part. Pour essayer le formulaire, publie ton site… », les gestionnaires de liens propres à chaque aperçu (remplacés par `lienDeLApercu` et `SuiviDefilement`).
- Ancien supprimé (8 décembre 2026, nuit) : l'icône de Mobiiz sur les sites des artisans (`app/favicon.ico` → `public/favicon.ico`), le logo transparent des e-mails (`logo-actuel-clair.png` n'est plus utilisé par les e-mails), les objets « … d'un achat groupé », « Ton besoin est confirmé dans un achat groupé », « Achats groupés : … », « Ton nouveau mot de passe », « Votre site / Votre page Mobiiz … » (tests mis à jour).

## 9 décembre 2026 : l'ancien écran des formules

- Ancien supprimé : `components/paywall.tsx` (l'écran « Ton essai est terminé » / « Limite de ta formule atteinte » / « Nos formules », les formules par nombre de chantiers, le code d'activation, et la carte « Formule · Voir les formules » du Profil). `/formules` redirige vers `/abonnement` (la fenêtre « Mobiiz Pro », `OffrePro`). « Nouveau quantitatif » ne vérifie plus une limite de chantiers (supprimée le 15 novembre 2026). Aucun prix ni règle du serveur ne change. Tests : `parcours-artisan` (« /formules » mène à l'abonnement), `recette-13-novembre`.

## 9 décembre 2026 : les alertes du groupé et l'installation

- Ancien supprimé : l'alerte « Une entreprise vient de rejoindre ton besoin » (`prevenirLesParticipants`), l'alerte « Plus que N jours avant la clôture » / « Dernier jour avant la clôture » (`alertesDeCloture`), la cloche « Ton offre groupée est disponible » et l'e-mail de message « Bonne nouvelle ! Mobiiz a obtenu une offre… » à la validation (`extraitOffreGroupee`). Remplacés par les cinq alertes du groupé (`alertes-groupe.ts`, `alertes-groupe.service.ts`). Tests : `achats-groupes-v1` (plus aucune alerte « ag-rejoint »), `sessions-achats-groupes` (plus d'e-mail de message à la validation).
- Ancien supprimé : l'encart « Ajouter à l'écran d'accueil » (`install-hint.tsx`), l'invitation « Active tes notifications… » après le premier envoi (`notifications-prompt.tsx`) et l'interrupteur « Activer les notifications » du Profil (`notifications-card.tsx`), qui ne branchaient pas le téléphone ; les routes `GET/POST /v1/me/notifications` et `POST /v1/me/notifications/prompted` répondent 404 (test `notifications.test.ts`). Remplacés par la carte et la feuille d'installation, « Sur ce téléphone » et la question « Être prévenu des groupés ? » (`installation.tsx`).

## Codes fondateurs à usage unique (Greg, 10 décembre 2026) : le code commun FONDATEUR supprimé

- Stripe (mode test) : le code promotionnel `FONDATEUR` désactivé (0 utilisation). Aucun coupon ni code n'avait été créé en production.
- Le paiement : `avecCode` (la case « code promotionnel » de Stripe ouverte par le lien `/abonnement?code`) n'est plus accepté
  (400) ; plus jamais `allow_promotion_codes` au paiement.
- Le serveur : `PROMO_FONDATEUR`, la pose de la remise « 30 % à vie » après les 6 mois (`suivrePromo`), et les appels Stripe
  `couponsDe` / `appliquerCoupon` retirés.
- L'admin : « Codes promo » (`/admin/promos`, `GET /v1/admin/vue/promos`, qui listait qui utilisait FONDATEUR) remplacé par
  « Codes fondateurs » ; l'ancienne page mène à la nouvelle, l'ancienne route répond 404.
- L'écran : la lecture de `?code` dans l'adresse (`continuerAbonnement`, `OffrePro`) retirée.
- Tests qui le prouvent : API `admin-vue` (`promos` → 404), `codes-fondateurs` (`avecCode` refusé, « FONDATEUR » inconnu),
  `deux-formules` (jamais la case de Stripe).

## 11 décembre 2026 : accueil allégé sur téléphone, choix du métier

- Ancien supprimé (téléphone seulement ; l'ordinateur ne change pas) : sur l'accueil, la grande carte « Nouveau quantitatif » (image et trois boutons), « Mon activité », « Pour bien démarrer », la grande carte « Achats groupés » (« Rejoins les couvreurs de… »), l'encart d'invitation (remplacé par une ligne vers Profil › Inviter des artisans) et l'encart d'installation avant la première liste. Tests : `accueil-premium` (téléphone : aucune de ces zones), `accueil-mes-listes`, `ux-mobile`, `accueil-groupes`.
- Ancien supprimé : `PHRASE_METIER_EN_RODAGE` (« Mobiiz est réglé d'abord pour les couvreurs… en rodage ») et la case « Préviens-moi quand Mobiiz ouvre pour les … » de l'inscription (`/commencer`) ; « Couvreur » choisi d'office (`METIER_PAR_DEFAUT` de `/inscription`). Tests : `onboarding` (la nouvelle phrase), `couvreurs-bretagne` (aucun métier d'office), `liste-attente-invitations` (plus de case), `choix-metier`.
## 11 décembre 2026 : propositions UX validées (liste, ligne ouverte, habitudes, dictée)

- Liste : le bandeau « Quantités à vérifier », le titre visible « Ton chantier » et « C'est ce que reçoit le négoce. », les ronds d'étapes sur téléphone, la variante de barre d'envoi sur deux lignes (`?barre=deux`, `barreDeuxLignes`, `data-barre-envoi`).
- Ligne ouverte : le titre « Modifier la quantité » ; « Modifier le nom », « Ajouter une précision », « Croquis » en simples liens.
- Dictée : l'ancienne carte « Décris ton chantier » (consigne longue, exemple toujours affiché, micro de 64 px).
- Tests qui le prouvent : e2e `parcours-artisan.spec.ts` (« §48.4 » : plus de « Quantités à vérifier » ni de phrase sous le titre ; « la ligne compacte » : le titre n'est plus « Modifier la quantité » ; « châtia » : plus de « Décris ton chantier au maximum »).

## 11 décembre 2026 : réseaux sociaux, e-mail au client, confirmation du formulaire

- Ancien supprimé : le champ « Lien de ma fiche Google » des coordonnées (il vit dans le bloc « Réseaux sociaux », même donnée).
- Ancien supprimé : le texte « Merci, votre demande est bien partie… » et sa petite coche (remplacés par « Demande envoyée » ; tests e2e mis à jour).
- Ancien supprimé : le slogan, le logo Mobiiz et « Gérer tes e-mails » dans l'e-mail au client d'un artisan (test `demandes-clients-notifications`).
- Ancien supprimé : « 8 étapes » partout (9 étapes).

## 11 décembre 2026 : Messages, une seule liste (Greg)

- Ancien supprimé : les titres de sections « Négoces » et « Autres messages » des Reçus (et la région « Réponses des négoces ») ; la liste est une seule, triée par dernier message reçu, épinglés en haut. Test : `e2e/messagerie.spec.ts` (« une seule liste » : ni région ni titre).
- Ancien supprimé : les jours de la semaine (« lundi ») et « hier » en minuscule dans les dates des Messages : l'heure, « Hier », puis « 30 oct. » (`dateDuFil`).
- Ancien supprimé : les titres sur deux lignes dans les Messages (Reçus, Envoyés, Indésirables) : une ligne, coupée avec « … ».

## 11 décembre 2026 : classer les réponses le moins souvent possible (Greg)

- Ancien supprimé : l'écran « Réponses à classer » (`/recus`, onglet Demandes) et sa liste de cartes (une par négoce × liste, « Réponse déjà reçue », dates « 2026-10-28 ») : composant `recus.tsx` (`RecuCard`, `Classer`) retiré. L'adresse `/recus` mène à Messages filtré sur les e-mails à relier. Test : `e2e/adresse-mobiiz.spec.ts` (« R7 » : `/recus` ne montre plus « Réponses à classer » ni « Rien à classer »).
- Ancien supprimé : la carte « Réponses à classer » de Profil › Messages, le lien « Réponses à classer » de « Mon adresse Mobiiz » (devenu « Mes messages »), et `/recus` dans l'onglet Demandes du menu.
- Ancien supprimé : le lien « Classer ce message dans une demande » du message ouvert (remplacé par le bandeau « Cette réponse va avec quelle demande ? » dans le message).
- Ancien supprimé : le refus « Cet e-mail est déjà rattaché à une demande. » (remplacé par « Changer de demande ») ; la réponse `items` / `etat` de `GET /v1/recus/demandes` (remplacée par `devinees` et `demandes`, une ligne par demande). Test : `apps/api/test/adresse-mobiiz.test.ts`.
- Ancien supprimé : la notification d'un e-mail non relié vers `/recus` et celle d'une réponse vers le chantier : les deux mènent au message (`/messages/negoce/<id>`). Test : `apps/api/test/classement-reponses.test.ts`.
- Ancien supprimé : le préfixe « À classer · » dans le titre d'une ligne de Messages (la pastille « ? » le dit).

## 11 décembre 2026 (nuit) : la dictée calme (vraie dictée de Greg, V3)

- Ancien supprimé : les 5 pastilles du pense-bête pendant la dictée (Surface, Pente, Matériaux, Longueurs, Commune) et leur code `apps/web/src/lib/pense-bete.ts` (fichier retiré). Pendant la dictée : le micro, l'onde, le texte qui s'écrit ; avant de parler, une ligne d'exemple grise. Test : `e2e/parcours-artisan.spec.ts` (« À la voix » et « châtia » : plus de liste « Pense-bête », le texte « Ce que tu dis » à l'écran).
- Ancien supprimé : les questions mot par mot avant l'envoi (« Tu as dit "coup" : c'est corps, coude, couv ou croupe ? ») : `dicteeAuPropre` ne rend plus de doutes, la route `POST /v1/quantitatifs/dictee/au-propre` ne renvoie plus `doutes`, l'écran « Relis et corrige » n'a plus de boutons de mots. Tests : domaine `dictee-v3-greg` (aucun doute sur la dictée de Greg), e2e « À la voix ».
## 11 décembre 2026 (soir) : la page du négoce, le devis PDF d'abord

- Ancien supprimé : les trois boutons « Votre réponse » de la page `/chiffrer/<jeton>` ; « Je vais répondre » n'existe plus (route `POST /v1/public/chiffrer/:jeton/intention` : 404, test API `parcours-negoce`) ; le badge « Va répondre » côté artisan (suivi et fiche d'une demande) est retiré ; « J'ai besoin d'une précision » et « Je ne peux pas chiffrer » deviennent deux liens.
- Ancien supprimé : « Disponibilité : partielle (N lignes chiffrées sur M) » (remplacé par « N article chiffré sur M ») ; « € » seul à côté d'un prix (remplacé par « € / pièce », « € / m »…) ; « u » dans la liste vue par le négoce.
- Ancien supprimé : « chiffrez en ligne en 2 minutes » dans l'e-mail de demande, « Vous pouvez aussi chiffrer en ligne » dans la relance, « Vous chiffrez en ligne, sans compte » sur la connexion négoce et dans l'aide de l'espace négoce.
- Tests qui le prouvent : e2e `devis-negoce.spec.ts` (« Je vais répondre » absent, route 404, plan B replié), `accueil-mes-listes.spec.ts` (« Va répondre » absent).


## 12 décembre 2026 : les coudes de descente et l'aperçu du fournisseur (Greg)

- Ancien supprimé : la ligne « Jeux de coudes » à côté de « Coudes de descente » (une fourniture qui nomme des coudes est l'emplacement « coudes » de la descente, `lesCoudesDeLaDescente`, `par-le-code.ts`) et toute question du modèle sur les « jeux de coudes » ou le « dévoiement » (elle est la question de la fiche, posée une fois). Test : domaine `coudes-de-descente` (D-2026-015 comme chez Greg : une ligne, une question, jamais « Jeux de coudes »).
- Ancien supprimé : les boutons « Aucun », « 2 (un dévoiement) », « 4 (deux dévoiements) » de la question des coudes (remplacés par 2 · 3 · 4 et « Autre »). Test : domaine `coudes-de-descente`.
- Ancien supprimé : dans « Ce que reçoit le fournisseur », les boutons « Voir l'e-mail envoyé / Masquer l'e-mail » et « Voir le PDF » (remplacés par les onglets « L'e-mail » · « Le PDF »). Test : e2e `parcours-artisan.spec.ts` (« §50.7 : en bas, deux boutons figés » : ces boutons n'existent plus, les onglets changent le contenu sur place).

## 12 décembre 2026 : la landing publique refaite

- Supprimés : `components/landing-premium.tsx`, `components/presentation-images.tsx` (« Voir Mobiiz en images »), `components/landing-missions.tsx`, `e2e/presentation-publique.spec.ts` ; le bloc « Pourquoi Mobiiz ? », la démo des 20 artisans, la section Missions de la landing, le bouton « Commencer gratuitement » (devenu « Essayer gratuitement »). Test : e2e « La page d'accueil publique » (aucun de ces textes).

## 12 décembre 2026 (après-midi) : la landing revient à la version sombre, les achats groupés d'abord (Greg)

- Supprimés : la landing claire du matin (`decouvrir/landing-mobiiz.css`, `components/landing-apparition.tsx`, le titre « Dis ton chantier. Mobiiz prépare ta liste de matériaux. », les sections « Trois outils, une seule appli » et « Comment ça marche » avec la dictée d'exemple, « Mobiiz démarre avec les couvreurs » en section à part, le pied « Suivez Mobiiz ») et l'image de partage du quantitatif (`public/marque/partage.png`, refaite sur le groupé). Restent supprimés : Missions, « Voir Mobiiz en images », la démo des 20 artisans. Test : e2e « La page d'accueil publique » (nouveau titre, ordre des sections).
- Ancien supprimé (même jour) : les paliers figés après un seul allumage, remplacés par les paliers vivants (casques, compteur, prix qui descend, « Rejouer »). Test : le même parcours (20 artisans, dernier palier allumé, « Rejouer »).

## 12 décembre 2026 : un fil comme Apple Mail et Outlook (Greg)

- Ancien supprimé : les bulles du fil dans l'ordre chronologique, toutes ouvertes, la page qui descendait seule sur la dernière réponse (`versLaReponse`) ; remplacées par des cartes, la plus récente en haut et ouverte, les autres repliées (`fil-email.tsx`, `FilEmails`). Test : `e2e/messagerie.spec.ts` (« fil de 3 messages »).
- Ancien supprimé : `sansCitation` et `TexteSansCitation` (« Voir le message d'avant » / « Masquer le message d'avant »), qui ne reconnaissaient qu'une ligne « Le … a écrit : » seule sur sa ligne ; remplacés par `lireEmail` (domaine `messagerie/citation.ts` : Apple Mail, Gmail, Outlook web et appli, Orange, Free) et « Afficher le message précédent ». Test : le même parcours (le bouton « Voir le message d'avant » n'existe plus) et domaine `emails-cites`.
- Ancien supprimé : le HTML reçu aplati sans retour à la ligne pour les « div » d'Outlook (`texteDuHtml` de l'API, qui collait le texte nouveau à la citation) : l'API passe par `texteDuHtml` du domaine.
- Ancien supprimé : les pièces jointes sous le texte, sans taille, et les logos de signature (« image001.png ») listés comme pièces jointes.
- Ancien supprimé : « [Mobiiz] » affiché dans l'objet, la citation et l'aperçu de la liste des Messages.

## 12 décembre 2026 (suite) : quantités des fiches fabricants, rampant des tuiles, commune (Greg)

- Ancien supprimé : la question « Quel produit pour : tuiles ? » (et la ligne orange « Produit pour : à préciser ») quand le modèle n'est pas reconnu : la valeur moyenne des tuiles de la table, avec l'ⓘ « Valeur moyenne, modèle non reconnu » (`tuile-emboitement-moyenne`, `usual.surLaLigne`). La question du modèle posée par l'IA (`produit_tuile`) n'est plus gardée. Tests : domaine `fiches-fabricants-12-decembre`, `autre-reponse-ecrite`, `quantitatif-a-la-voix`, banc des 179 lectures.
- Ancien supprimé : la ligne orange « Quantité à préciser » sans quantité d'un modèle écrit sous « Autre » : la ligne porte le nom écrit et se calcule avec la valeur moyenne. Test : domaine `autre-reponse-ecrite`.
- Ancien supprimé : la question et la confirmation « Longueur du rampant » d'un toit en tuiles lu sur un devis (« Valeur par défaut à confirmer : longueur du rampant Jusqu'à 5,5 m m ») : pente de la région et pureau du fabricant, ⓘ. Test : domaine `fiches-fabricants-12-decembre`.
- Ancien supprimé : l'unité ajoutée en double après une valeur qui la porte déjà (« 5,5 m m ») : `valeurEtUnite` partout où une hypothèse se dit (liste, « à vérifier », conversation, récapitulatif). Test : domaine `fiches-fabricants-12-decembre` (« jamais l'unité en double »).
- Ancien supprimé : la question « ton chantier est dans quelle commune ? » quand la commune est écrite en tête du devis (« 51100 Reims ») ou lue par l'IA dans la fiche. Test : domaine `fiches-fabricants-12-decembre`.

## 12 décembre 2026 (soir) : le milieu de la fourchette de la fiche fabricant (Greg)

- Ancien supprimé : le pureau des tuiles pris au PLUS LONG de la fiche (`tuile.pureau_max`) et le partage du rampant en rangs entiers (`whenGiven: longueur_rampant`) ; maintenant le milieu de la fourchette des tuiles au m² de la fiche, arrondi au dixième (HP 10 : 11 au m²), sauf pureau dit. Le rampant ne change plus la liste.
- Ancien supprimé : la phrase « Pente 45° par défaut, pureau du fabricant (rampant non dit) » ; maintenant « Pente 45° par défaut » et, sur les tuiles et les liteaux, « Moyenne de la fiche Edilians (de 9,9 à 12 au m²). Ajuste selon ton pureau. » (« Modifier » rouvre le pureau).
- Tests : domaine `fiches-fabricants-12-decembre` (« une fourchette de la fiche : le milieu… » : rampant dit = même liste, pureau dit = la phrase s'efface), `decisions-11-decembre`, `fixation-tuiles`, `hypotheses-par-defaut`, bancs couverture (C02, C12, C15) et conversationnel (C07, C30).

## 12 décembre 2026 : l'offre Pro, « Accès complet à Mobiiz » (Greg)

- Supprimé : le titre « Débloque tout Mobiiz », la liste courte du panneau (« Mobiiz lit tes devis et ta voix », « Ton site en ligne », « Toutes les fonctions à venir ») et la phrase « Toujours gratuit : achats groupés et ta liste de matériaux saisie à la main ».
- Supprimé : les listes Pro propres à la landing (« Tout le Gratuit », …) et à la page Tarifs (`TARIFS.pro.points` n'est plus affiché ; gardé dans le domaine pour ses tests). Remplacés par `CONTENU_PRO`.
- Test : e2e « Abonnement » (`parcours-artisan.spec.ts`) vérifie qu'il ne reste ni « Débloque tout Mobiiz » ni « Toujours gratuit ».


## 12 décembre 2026 : Missions fermée mais annoncée (Greg)

- Ancien supprimé : la carte du ＋ sans tuile Mission quand Mission est éteinte (règle du 7 décembre). Maintenant la tuile reste avec « Bientôt disponible » et ouvre la fiche courte, jamais l'écran Missions. Rien d'autre ne revient : ni onglet, ni écran « Bientôt », ni bloc d'accueil, ni Missions dans l'offre Pro (test e2e « Mission éteinte », API `missions-coupees`).

## 12 décembre 2026 : aucun slogan dans les e-mails (Greg)

- Ancien supprimé : « Mobiiz. Plus on est, moins on paie. » en pied de tous les e-mails (`miseEnPage`) ; « Plusieurs artisans du secteur achètent ensemble. Mobiiz regroupe leurs besoins et vous demande votre meilleur prix. » (consultation d'une session groupée) ; « C'est une demande groupée : … achètent ensemble. » (demande groupée par panier) ; « Mobiiz, des artisans qui achètent ensemble. » (relance groupée) ; « … achètent ensemble » sur la page négoce d'une session. Test : `slogan-jamais-dans-les-emails`.
## 12 décembre 2026 (soir) : deux matériaux dictés ne fusionnent jamais

- Ancien supprimé : la dictée sans ponctuation lue par le code seul en UNE ligne (« Ardoise 32 22 premier choix d'Espagne j'ai besoin d'une gouttière… ») ; le test serveur qui l'attendait (« la phrase dictée reste en une ligne ») est remplacé par deux lignes. Preuve : domaine `deux-materiaux-jamais-fusionnes.test.ts`, API `assistant-ia.test.ts`.

## 12 décembre 2026 : landing, refonte ciblée (liste, site, Missions bientôt)

- Supprimé : la section « Et aussi, dans la même appli · Ta liste de matériaux. Ton site pro. » (`#outils`, classes `.mz3-outils`, `.mz3-outil*`, `.mz3-modeles`, `.mz3-tel-liste`), son téléphone de la liste et ses trois petits téléphones de modèles (constante `MODELES`).
- Supprimé : l'entrée de menu « Liste et site » (`#outils`), remplacée par « Liste » (`#liste`) et « Site » (`#site`).
- Supprimé : la règle « la landing ne parle jamais de Mission » (test `missions.spec.ts` et `landing-coup-de-main.test.mjs`) : Missions y est « Bientôt disponible », jamais dans la grille de prix.
- Test : e2e « La page d'accueil publique » (ordre des sections, pastilles, menu, liste animée, cinq modèles, « Préviens-moi ») et « page publique, missions ouvertes : la landing dit toujours « Bientôt disponible » ».

## 12 décembre 2026 : nouveau logo officiel (Greg)

- Ancien supprimé (plus servi par le site) : `marque/logo-actuel-clair.png`, `marque/logo-actuel-sombre.png`, `marque/logo-clair.png`, `marque/logo-sombre.png`, `marque/logo-mono.png`, `marque/og.png`, `landing/v3/logo-mobiiz.png` ; l'ancien logo des PDF (base64) ; l'icône seule devant le nom dans l'en-tête des pages publiques (doublon des casques du nouveau logo). Gardés seulement comme pièces de test de la reconnaissance (`apps/api/test/fixtures/anciens-logos-mobiiz`). Test : `logo-mobiiz.test.ts`.
## 12 décembre 2026 (soir) : dictée zinc réelle de Greg (Z-Greg-1)

- Supprimé : toute ligne ou mention « à façonner » vers le négoce (« Sortie zinc Ø 125 à façonner », « 17 m à façonner », « façonnage : sur place »). Ce que l'artisan façonne devient des feuilles de zinc (ou une bobine) ; `sansFaconnage` nettoie désignations, précisions, bref et e-mail. Tests : API `z-greg-1-zinc` (aperçu : objet, e-mail et PDF sans « façonn »), domaine `z-greg-1`.
- Supprimé : la question « Tes pièces pliées : tu les plies toi-même, ou tu les achètes toutes faites ? » quand l'artisan vient de dire qu'il façonne (sa sortie de toit) ; valeur dite avec ⓘ.
- Supprimé : le faîtage d'un toit à un pan, le Ø de la sortie de toit reporté sur la naissance et les tubes, le dauphin non dit, « Chantier Aucun » et « Livraison à Aucun ».
- Supprimé : la bulle « Je pars sur tes habitudes, tu confirmes ? » (et « … ces valeurs courantes, tu confirmes ? ») qui ne disait pas lesquelles, au-dessus d'une carte qui pouvait s'écraser à zéro. Maintenant : « 0,65 mm, Zinc naturel : je garde ? » (ou « Je garde ces valeurs ? »), carte toujours visible. Test : e2e « les habitudes sur UNE carte ».
- Supprimé : les questions longues. Raccourcies à 8 mots au plus (boutons gardés) : « Le chantier est-il en situation exposée (bord de mer à moins de 5 km, île, falaise) ? » → « Exposition du chantier ? » ; « Tu vas remanier. Je te prévois des ardoises ? Si oui, combien ? » → « Combien d'ardoises à prévoir ? » ; « Pour les clous : longueur totale de tes rives (en mètres) ? » → « Longueur totale des rives ? » ; « Tes pièces pliées : en longueurs de 2 m ou de 1 m ? » → « Pièces pliées : 2 m ou 1 m ? » ; « Pour le faîtage, combien de feuilles de zinc te faut-il ? » → « Combien de feuilles pour le faîtage ? » (noue, arêtier, bande, porte-solin, cuivre, cheminée de même) ; « Faîtage zinc : tu le façonnes toi-même ou tu le commandes façonné ? » → « Pliage : faîtage zinc ? » (noue, bandes cuivre de même) ; « Abergements, solins, bandes zinc : tu les façonnes… ? » → « Pliage des pièces zinc ? » ; « Tu façonnes tes bacs toi-même, ou tu les commandes façonnés ? » → « Tu façonnes tes bacs ? » ; « Raccord de fenêtre de toit : pour tuiles, pour ardoises ou pour tuiles plates ? » → « Raccord pour quelle couverture ? » ; « Tes fenêtres de toit : séparées, côte à côte ou l'une au-dessus de l'autre ? » → « Fenêtres séparées ou ensemble ? » ; « J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ? » → « Cheminée de 1 × 1 m ? » ; « Rampant de plus de 10 m : bobine profilée sur place, ou bacs en plusieurs longueurs ? » → « Rampant long : bobine ou bacs ? » ; « Crochets de gouttière : sur les chevrons ou en façade (bandeau) ? » → « Crochets : chevrons ou bandeau ? » ; « Tubes de descente en longueurs de 2 m ou de 4 m ? » → « Tubes de 2 m ou 4 m ? » ; « Toit à un pan ou à deux pans ? » → « Un pan ou deux ? » ; « Le devis dit 11 cm, le calcul donne 14 cm. Je garde lequel ? » → « Devis 11 cm, calcul 14 cm : lequel ? » ; « Ta sortie de toit : tu la façonnes ? » → « Tu façonnes ta sortie ? ». Test : domaine `z-greg-1` (« QUESTIONS DE 8 MOTS AU PLUS » : toutes les questions de la fiche couverture).

## 12 décembre 2026 : l'exemple de demande de prix en grand, sans fichier PDF (landing)

- Règle changée : avant, l'image du PDF et « Voir le PDF en entier » ouvraient le fichier `exemple-demande-de-prix.pdf` (téléchargeable, on quittait la landing) → un aperçu en image par-dessus la landing (`ApercuPdf`), fermé par ✕, un toucher à côté, Échap ou le retour.
- Supprimé : le fichier `public/landing/v4/exemple-demande-de-prix.pdf` (l'adresse répond 404), les deux liens vers lui, le bouton « Voir le PDF en entier ».
- Test : `scripts/landing-coup-de-main.test.mjs` (aucun lien `.pdf`, fichier absent), e2e « La page d'accueil publique » (ouverture, fermeture de quatre façons, l'adresse ne change pas, l'ancien PDF en 404).
## 12 décembre 2026 : un message ouvert, la barre d'Apple Mail et d'Outlook

- Supprimé : le menu du bas pendant la lecture d'un message de négoce ou de client sur téléphone (`/messages/negoce/…`, `/messages/site/…`) : la barre Supprimer · Archiver · Répondre · Transférer prend sa place.
- Supprimé : la carte « Répondre à … » avec son grand titre, remplacée par la zone de réponse « À : … » (curseur placé par « Répondre », pièce jointe possible).
- Supprimé : le lien « Signaler comme indésirable » en bas du message (il est dans « ··· », avec Épingler et Marquer comme non lu).
- Supprimé : « Chantier Chantier Reims » (le mot n'est plus ajouté quand le nom le porte déjà, `libelleChantier`).
- Supprimé : « Gérer tes e-mails » au pied d'un e-mail à un négoce ou à un client (« Gérer vos e-mails », `vouvoie`).
- Tests : e2e `messagerie.spec.ts` (« Reçus par chantier » : barre, menu du bas caché, R, F, Supprimer puis Annuler, pas de « Chantier Chantier »), `demandes-clients.spec.ts` (Transférer) ; API `messagerie.test.ts`, `emails-reels.test.ts`, `emails-bout-en-bout.test.ts` (aucun « Gérer tes e-mails » chez un négoce).
- Suite (Greg, 12 décembre 2026) : l'ancien logo dans les captures de l'appli de la landing (`landing/v4/ecran-groupe`, `-ajout`, `-fiche`, 420 et 720) et dans le téléphone de l'image de partage (`marque/partage.png`) remplacé par le nouveau, à la même hauteur (voile sombre de la feuille reproduit). Les autres images de la landing (captures de liste, PDF, sites d'artisans) ne montrent aucun logo Mobiiz.

## 12 décembre 2026 : l'exemple « Ta liste de matériaux » de la landing

- Ancien supprimé : « 500 crochets » (crochets à pointe), « 4 longueurs de 4 m » (gouttière), le compteur « 0 articles » sous des lignes visibles, les anciennes images du PDF d'exemple (`public/landing/v4/pdf-demande-*`, remplacées par la version aux mêmes quantités que la liste). Vérifié par `scripts/landing-coup-de-main.test.mjs` et l'e2e « La page d'accueil publique ».

## 12 décembre 2026 : le PDF entre dans l'animation de la landing

- Ancien supprimé : la liste sombre « Ta liste de matériaux » de l'animation (remplacée par la demande de prix qui se construit), le PDF fixe en image sous la scène, le bouton « Voir en grand » et son aperçu par-dessus la page (`ApercuPdf`), les images `public/landing/v4/pdf-demande-640.webp`, `-1100.webp` et `-page-1240.webp`, la phrase « Les lignes de la liste sont celles du vrai PDF… ». Vérifié par `scripts/landing-coup-de-main.test.mjs` (aucune trace dans le code, fichiers absents) et l'e2e « La page d'accueil publique » (aucun bouton « Voir en grand », images en 404).


## 12 décembre 2026 : l'animation de la landing en caméra continue

- Ancien supprimé : `ListeAnimee` et ses constantes (`landing-sections.tsx`), le zoom CSS par étapes (scale 1,2 sur une feuille en `cqw`), le flash des cellules (`@keyframes mz4-ligne-lue`) et toutes les anciennes règles `.mz4-liste-anim`, `.mz4-cadre`, `.mz4-feuille`, `.mz4-fleche`, `.mz4-mesure` de `premium.css`, la barre « Demande de prix · PDF » (devenue « Du devis à la demande de prix »). Le test `landing-coup-de-main` vérifie que `ListeAnimee` n'existe plus.
- Suite (Greg, 12 décembre 2026, icône A) : l'ancienne icône d'appli (favicon, icon-192, icon-512, maskable, apple-touch-icon, `marque/icone-1024.png`) et la pastille « casques jaunes sur noir » du pied des sites remplacées par les casques noirs sur jaune ; l'ancien script des icônes (il lisait `src/app/icon.svg`, supprimé depuis) réécrit.
- Correction (Greg, 12 décembre 2026) : l'icône aux casques noirs sur jaune est retirée (favicon, écran d'accueil, ronde, pastille du pied des sites) ; l'icône d'origine revient à l'identique. Le nouveau logo reste.


## 12 décembre 2026 : les prix seulement dans le menu de la landing

- Ancien supprimé : la section « Les prix » de la landing (`#prix`, cartes Gratuit et Pro) et ses styles (`mz2-offre`, `mz3-formule`, `mz3-prix`, `mz3-pro`, `mz3-points`, `mz3-garantie`, `mz3-metiers`…), la lecture des prix pour la landing (`lirePrixLanding`, `PrixLanding`), le lien « Voir les prix » sous le bouton du haut, les montants de la réponse « Combien ça coûte ? », le lien « Tarifs » du pied de la landing, les `Offer` des données structurées (`offres` de `donneesOrganisation`). Le test e2e vérifie qu'il ne reste qu'un lien vers /tarifs, celui du menu.

- Suite (12 décembre 2026) : ancien supprimé : « Gratuit, sans carte bancaire. » sans lien sous les deux « Essayer gratuitement » (devenu « Gratuit pour commencer, sans carte bancaire · Voir les tarifs »), « Les prix sont dans le menu, sous « Prix ». » dans la FAQ (devenu un lien « Voir les tarifs »).

## 12 décembre 2026 : « Ton site pro », la scène moderne

- Ancien supprimé : l'ordinateur portable de la landing (`.mz4-ordi`, `.mz4-ordi-cadre`, `.mz4-ordi-barre`, `.mz4-ordi-ecran`, `.mz4-ordi-pied`, `.mz4-ecrans`) et le téléphone posé à droite (`.mz4-tel`, `.mz4-tel-ecran`), remplacés par la scène `.mz6-…` (grand écran à bord fin derrière, téléphone devant à gauche).

## 12 décembre 2026 : landing, scène du site premium et devis 2e version

- La scène du devis filmée par une caméra (zoom / dézoom, `.mz5-*`, miniatures volantes, `.mz4-demande-barre`, « Réf. CH-… », pied « Merci d'envoyer… ») : remplacée par la scène côte à côte (`.mz8-*`).
- L'écran à bord fin et l'ancien téléphone de « Ton site pro » (`.mz6` d'avant, `.mz4-notif`) : remplacés par l'ordinateur portable entier de biais et l'iPhone détaillé (`.mz7-*`). Test : e2e « La page d'accueil publique ».
- « Ton site pro » (même jour, dossier « MOBIIZ_Animation ») : le fond ivoire de la section, le cadre noir arrondi de la scène, `.mz6-lueur`, la notification dans le téléphone (`.mz7-notif`, `NOTIF_SUR`) : remplacés par la section noire, l'entrée au défilement et la carte `.mz7-carte`. Test : e2e « La page d'accueil publique ».

## 12 décembre 2026 : groupé, toujours une livraison (Greg)

- Ancien supprimé : les boutons « Livré sur chantier / Retrait au dépôt » (écran « Vérifie et valide » et ajout rapide), le message « Il manque livraison ou retrait », le champ libre « Lieu de livraison / de retrait (privé) » (`ag-lieu-prive.tsx` supprimé), la publication en « retrait » (refusée par le serveur), la case négoce « Retrait au dépôt possible » et le champ unique « Frais par livraison sur chantier » (remplacé par un prix par code postal). Données d'avant gardées lisibles. Tests : `sessions-achats-groupes` (« retrait » refusé à la publication), parcours `e2e-ag-v1`.

- « Ton site pro », suite (même jour, d'après l'animation de Greg) : la carte « Nouvelle demande de devis » (`.mz7-carte`) et les appareils de biais : remplacés par l'ordinateur de face et le téléphone droit, entrée avec flou de vitesse. Test : e2e « La page d'accueil publique ».

## 12 décembre 2026 : « Ton site pro », le même site sur l'ordinateur et le téléphone

- Ancien supprimé : le retard du téléphone sur l'ordinateur (`RETARD_TEL`, 380 ms) ; Horizon en premier modèle du défilé (Original passe en premier).

## 12 décembre 2026 : animation « devis → liste » sur téléphone

- Ancien supprimé (téléphone seulement) : l'en-tête de la demande de prix animée (logo, entreprise, titre, chantier) et « Le chantier en bref ».

## 12 décembre 2026 (nuit) : retour terrain de Greg, dictée zinc et liste

- Supprimé : le bouton « Calculer ma liste » : dès que tout est répondu, le calcul part seul (« Relancer le calcul » seulement après un refus du serveur).
- Supprimé : « Je réfléchis… » figé (discussion des questions, assistant de la liste) : trois points qui respirent et des phrases qui défilent (`Reflexion`).
- Supprimé : l'écran récapitulatif après le calcul (`RecapScreen`) avec les réglages pièce par pièce (« Ton choix vaut pour tout le devis. Tu peux le changer pour une pièce : », « À agrafe / À pointe », « 2 m / 1 m », « Je façonne / Je commande façonné ») et « Voir ma liste » : on arrive directement sur la liste.
- Supprimé : la question « Teinte ? » (avec « Au choix du fournisseur ») sur un article en zinc : zinc naturel par défaut, une couleur dite reste dans le nom.
- Supprimé : la question « Longueur ? » des crochets d'ardoise quand la longueur est écrite en centimètres (« longueur 9 cm »).
- Supprimé : « Il me manque X précisions » et les questions du document reposées par l'assistant après la liste ; l'assistant ne s'ouvre plus tout seul après une lecture.
- Supprimé : « J'ai lu ton devis. Il me manque quelques infos pour ta commande. » et « Il me manque N infos …, ensuite ta liste. » avant une question.
- Supprimé : une valeur par défaut (espacement des crochets…) posée en question après la carte des valeurs courantes ; la relecture IA ne rouvre plus une donnée « jamais demandée » ou par défaut.
- Supprimé : la grande carte « Ton chantier n'est pas pressé ? … tu compares et tu choisis » en haut de la liste : une étiquette « Dispo en groupé » sur les lignes concernées.
- Supprimé : le bandeau jaune « Liste préparée à partir de ton devis… » (une petite ligne grise avec ⓘ, qui se ferme), le bouton « ? » à côté de « Fournitures », les valeurs à droite des postes de « Calcul proposé » (sauf un compte de pièces).
- Supprimé : le figeage de la page laissé par une fenêtre fermée dans le désordre (`figerLaPage` compte les fenêtres ouvertes) : la liste défile de nouveau.
- Supprimé : la ligne orange « Longueurs arrondies au-dessus, une de plus si le compte tombe juste : à vérifier » sur la gouttière, et « Valeur par défaut à confirmer : aspect du zinc naturel ; épaisseur du zinc 0,65 mm » sur la bobine : ⓘ seule.
- Tests : e2e « Z-Greg-1 sur un écran d'iPhone » (ni « Espacement », ni « Teinte », la page défile, pas de « ? » ni de carte du groupé, « N fournitures »).
## 12 décembre 2026 : Missions et messagerie animées (landing)

Ancien supprimé :
- la liste fixe des deux cartes Missions (`ul.mz4-missions-cartes`) et ses styles ;
- la boîte de messages fixe de « Tout arrive au même endroit » (`ul.mz4-boite`, `.mz4-pastille`) et ses styles ;
- le fond brun-noir #0C0A08 de la section Missions (remplacé par #0B0B0C).
Vérifié : plus aucune référence à ces classes dans `apps/web/src` ni dans les tests.

## 12 décembre 2026 : le haut de page en « couteau suisse » (landing)

Ancien supprimé :
- les deux téléphones fixes du haut de page (`mz3-hero-tels`, `mz3-tel-arriere`, `mz3-tel-avant`) et leurs styles ; l'écran « ajouter au groupé » n'y figure plus (il reste dans « comment ça marche ») ;
- le halo et la bande jaune derrière ces téléphones sur la landing (remplacés par un halo atténué).
Vérifié : plus aucune référence `mz3-hero-tels` / `mz3-tel-` dans `apps/web/src` ni dans les tests.

## 12 décembre 2026 : les pastilles sous le haut de la landing

- Ancien supprimé : les quatre pastilles « Ce que fait Mobiiz » sous le bouton du haut (doublons des cartes du visuel), `PILIERS`, `.mz4-pastilles`, `.mz4-bientot-mini`, l'icône `i-case`. Le test vérifie que cette navigation n'existe plus.
- 12 décembre 2026 (soir) : la scène du haut de la landing ne joue plus au chargement ; l'ancien placement sur téléphone (`display:contents`, `order`, 400 px au plus) est supprimé.

## 12 décembre 2026 : photos dans les cartes Missions de la landing

- Ancien supprimé : le grand pictogramme jaune seul en haut des deux cartes « Je suis disponible » et « Besoin de renfort » (`.mz9-visuel` en tête de carte). Il reste en petit, posé sur la photo.
## 12 décembre 2026 : lexique couverture / zinguerie

Ancien supprimé :
- « jambonneau », « jambonneaux » comme mots de la cuvette de descente (`roofing.ts`, famille `downpipe_hopper`).
- « jambon » rangé en cuvette sans condition : remplacé par la résolution par poste (indice → ⓘ, sans indice → question oui / non).
- La ligne « Finalement N m » d'une correction dite, et la seconde mesure perdue de deux mentions du même ouvrage (dictée).
- Le remplacement d'un mot du lexique par le correcteur d'orthographe (« porc » → « porte », « je veux » → « Velux »).
Test : `packages/domain/test/lexique-sur-les-lignes.test.ts` (les anciens chemins ne sont plus atteignables).

## 12 décembre 2026 : numéros des parties de la landing

- Ancien supprimé : les étiquettes en capitales « Ta liste de matériaux » et « Ton site pro » (`span.label`), remplacées par « 2 · Ta liste de matériaux » et « 3 · Ton site pro ».

## 12 décembre 2026 : le téléphone de la messagerie (landing)

Ancien supprimé : la barre d'état réduite du téléphone de « Tout arrive au même endroit » (triangle et batterie vide en CSS), la seconde ligne grise de la liste. Remplacés par la barre d'état complète et la barre du bas de l'appli.

## 12 décembre 2026 (nuit) : la liste comme une liste de courses

- Ancien supprimé : le formulaire « Ajouter un article » à 4 cases (nom, quantité, unité, précision) sur la liste d'un quantitatif ; remplacé par une seule case (texte ou voix) qui passe par la fiche chantier. Le formulaire reste seulement pour une liste sans quantitatif (ancien chantier, partenaire). Test : e2e « la liste comme une liste de courses ».

## 12 décembre 2026 (nuit) : une lecture IA ne repart jamais en silence

- Ancien supprimé : le repli silencieux d'une liste de lignes (saisie à la main, partenaire, banc) sur les lignes brutes quand la lecture IA échouait ou rendait un autre nombre de lignes (`takeoff.service.ts`, `fromLines`). Remplacé par : lecture recalée sur les lignes envoyées (`lectureRecaleeSurLesLignes`), sinon un nouvel essai, puis le message « liste_non_lue » à l'artisan et l'alerte « Lecture de devis échouée » ; rien n'est créé. Test : `apps/api/test/lecture-jamais-en-silence.test.ts` (deux échecs = 502, aucune liste créée).
- Ancien supprimé : la lecture des devis, le repérage des métiers et le scan d'une liste qui partaient sans regarder `BUDGET_IA_JOUR`, et un budget vérifié seulement après coup (`VeilleBudgetIa.autorise()` sans estimation). Remplacés par une vérification du coût probable AVANT chaque appel (`autorise(tâche)`, `LecteurSousBudget`, `ListeurSousBudget`).

## 12 décembre 2026 (nuit) : recette de lancement du quantitatif

- Ancien supprimé : le second raccord de Velux, quand le devis écrivait « Raccord ardoise » à côté de la fenêtre (la ligne écrite et le raccord calculé partaient tous les deux ; « Raccord ardoise CK02 » était même rangé sur les ardoises avec des crochets). Test : `recette-lancement-12-decembre.test.ts`.
- Ancien supprimé : la question « … : un paquet fait combien de m² ? » pour du zinc, des liteaux, des tuiles ou des ardoises (`parRouleaux`).
- Ancien supprimé : le compte des tuiles plates avec la moyenne des tuiles à emboîtement.
- Ancien supprimé : le modèle et la matière de la gouttière retirés de la désignation quand ils étaient lus au devis (« Gouttière dév. 40 », « Naissances dév. 33 Ø80 »).

## 13 décembre 2026 : corrections de la recette de lancement

- Ancien supprimé : le blocage de l'envoi par les lignes à vérifier (« Règle d'abord N lignes orange ») : un point à vérifier se ferme d'un toucher (« C'est bon ») ou s'envoie tel quel (« Tout est bon, envoyer »).
- Ancien supprimé : la question de l'exposition (Protégé / Normal / Exposé) : site exposé par défaut, ⓘ modifiable.
- Ancien supprimé : les questions « Pente du toit ? », « Longueur du rampant ? » et « Agrafe ou pointe ? » sur un toit d'ardoise : 45° (Bretagne), jusqu'à 5,5 m, à agrafe avec 1 crochet à pointe pour 5, chacun en ⓘ modifiable.
- Ancien supprimé : la question de la teinte d'une ardoise naturelle.
- Ancien supprimé : la bulle des notes du modèle en haut de la liste (« Page 3 : seulement la mention Bon pour accord… ») ; les avertissements du code (amiante, pente) restent.
- Ancien supprimé : le nom « Nouveau chantier » d'un devis sans commune : « Chantier du 13 déc. ».
- Ancien supprimé : la tuile plate partie « à chiffrer » (`laTuilePlate`) : comptée avec la fiche Edilians 17×27.
- Ancien supprimé : « Ardoises fibres-ciment : quel format ? » quand le format est écrit (formats courants ajoutés à la fiche), et « Crochets antivent d'antivent ».
- Ancien supprimé : des faîtières pour « Faîtage de lucarne zinc », « Ardoises · 8 ml » pour « Bardelis ardoise en rive », et des tubes de descente refusés « au mètre » quand le devis dit le nombre et la hauteur.
- Ancien supprimé : les cases vides « Quantité / Unité / OK » sans titre dans une ligne ouverte ; les boutons de moins de 44 px dans le quantitatif.
Tests : `recette-lancement-12-decembre.test.ts` (R16, R20, R23), `faux-couvreur-r3.test.ts`, `reprise-4-decembre.test.ts`.

## 13 décembre 2026 : avertir sans imposer (pente faible pour le format d'ardoise)

- Ancien supprimé : « Pente du toit trop faible pour cet ouvrage (minimum 24.23 °) » sur l'ardoise (l'ouvrage n'était pas calculé) ; un seuil encore dit ailleurs s'écrit sans décimale.
- Ancien supprimé : le contrôle final `pente_format` et sa carte « À régler avant l'envoi : À 20°, « Ardoises 32×22 » ne se pose pas : il faut 25° au moins. Quelle est la pente du toit ? » (30° / 35° / 45°).
- Ancien supprimé : les crochets « Calcul impossible tant que « ardoises » n'est pas calculé » affichés en m² dans « À valider ».
- Ancien supprimé : la question de format hors table Cupa sans « je garde », et l'ardoise non calculée quand aucun autre format n'était admis.
Tests : `hypotheses-par-defaut.test.ts` (table de recouvrement), `banc-conversationnel.test.ts` (« une pente faible pour le format n'est plus un blocage »), e2e « le contrôle avant l'envoi » (`parcours-artisan.spec.ts`).

## 13 décembre 2026 (suite) : correction de Greg, 4 questions au plus, après l'envoi

- Ancien supprimé : la question « Quel pureau pour tes ardoises ? » (pente hors table) et son bouton ; l'oubli du pureau répondu quand la pente change (`reponsesHorsTableAOublier`). Test : domaine `hypotheses-par-defaut`, e2e « avertir sans imposer ».
- Ancien supprimé : « Tes arêtiers : en ardoise ou en zinc ? », « Arêtier à 2 ou 3 biaises ? » (sauf arêtier dit en ardoise) et « Arêtier zinc : bande de 25 ou de 33 ? » quand rien n'est dit. Test : domaine `quatre-questions-gros-toits`.
- Ancien supprimé : la ligne « Complète » d'une « réfection complète » dictée et sa question « un paquet fait combien de m² ? ». Test : domaine `quatre-questions-gros-toits`.
- Ancien supprimé : le bloc « À valider avant l'envoi » sur une liste déjà envoyée ; à la place « N articles pas encore envoyés ». Test : e2e « après l'envoi, ce qui n'est pas parti se voit ».
- Ancien supprimé : l'alerte « Pente faible » mêlée au « C'est bon » des valeurs par défaut de la ligne (un seul bouton pour tout) : elle a son encadré orange et son propre « J'ai compris » (`alerte:<ligne>`), qui ne règle qu'elle. Test : e2e « avertir sans imposer ».
- Ancien supprimé : une fourniture écrite SANS quantité qu'oubliait la lecture IA, repliée en « ligne sans fourniture » : seule une ligne d'en-tête (« Chantier : … », « Total », « Réf. ») y va ; une fourniture reste « à préciser ». Test : domaine `lecture-recalee`.
- Ancien supprimé : « Toute la liste est partie. » quand une ligne à préciser n'était pas encore envoyée. Test : e2e « après l'envoi, ce qui n'est pas parti se voit ».
- Ancien supprimé : des tubes de descente à la hauteur écrite au devis (« 2 tubes de 3 m ») et des tubes PVC en longueurs de 2 m : zinc en 2 m, PVC en 4 m. Tests : domaine `devis-d2026-020`, `recette-lancement-12-decembre`, `coudes-de-descente`.

## Négoces : prévenir, revenir, se désinscrire (Greg, 13 décembre 2026)

- Ancien supprimé : le bouton « L'appeler » et le SMS sans lien (« Salut, je t'envoie ma demande de prix par Mobiiz, tu vas recevoir un mail de …, c'est bien moi. ») de « Préviens ton négoce » ; à la place « Envoyer le lien par SMS » (lien direct de réponse), « Je l'ai déjà prévenu », « Passer ». Tests : API `adresse-mobiiz` (« le SMS … porte le lien direct »), e2e `adresse-mobiiz.spec.ts`.
- Ancien supprimé : le branchement de l'adresse Mobiiz dans le SMS (`brancherAdresseEnvoi`).
- Ancien supprimé : la carte « Créer mon compte négoce » après une réponse (inscription complète : SIRET, dépôts, paliers) ; à la place « Recevoir les prochaines demandes des artisans de votre secteur ? » en un geste. La page `/negoce/rejoindre` reste pour l'invitation de l'e-mail. Tests : API `demande-perso-recentrage`, e2e `devis-negoce.spec.ts`.
- Ancien supprimé : le lien « Gérer vos e-mails » vers `/compte` (la page de l'ARTISAN) dans les e-mails aux négoces ; à la place leur vrai lien « Ne plus recevoir ces e-mails » (désabonnement s'ils sont inscrits, opposition sinon), aussi dans l'en-tête List-Unsubscribe. Test : API `demande-perso-recentrage`.

## 13 décembre 2026 (soir) : Mobiiz ne vérifie pas le chantier

Ancien supprimé :
- L'alerte « Pente faible pour ce format : vérifie les règles de pose. » et son « J'ai compris » (plus aucune source dans le moteur ; test `hypotheses-par-defaut` : zéro alerte ; e2e « ardoise 32×22 à 20° »).
- L'avertissement « Pente … : sous le minimum courant de l'ardoise fibres-ciment (NF DTU 40.13) » (test `z-greg-1`).
- La question « Le devis dit X cm, le calcul donne Y cm. Je garde lequel ? » (contrôle éteint ; tests `valeurs-par-defaut-region`, `devis-d2026-020`, `commande-claire-negoce`).
- La question « Ton chantier est où ? » en fin de discussion (test `decisions-greg-5-decembre`).
- Les questions « Développé de la bande zinc ? » sur les rives, bandes et porte-solin (test `faux-couvreur-r3`).
- Le défaut « arêtiers en zinc » du matin (test `quatre-questions-gros-toits`).

## Nouveau quantitatif, trois choix (Greg, 13 décembre 2026)

- Ancien supprimé : la carte « Mobiiz m'aide » de l'écran « Nouveau quantitatif » (son contenu passe dans « Déposer mon devis ») et le paragraphe « Tu peux changer en cours de route… ». L'adresse `?mode=assistant` reste (assistant ouvert depuis la liste). Test : e2e `nouveau-quantitatif-choix.spec.ts`.

## Ajout à la main, fiche d'une ligne, dictée losangée 40×40 (Greg, 13 décembre 2026)

- Ancien supprimé : la case unique « Ex. : 2 boîtes de crochets » d'« Ajouter un article », son micro et sa lecture par le code (`articleEcrit`) ; remplacés par Article, Quantité, l'unité en boutons et « Enregistrer » (`FormulaireArticle`). Test : e2e « la liste comme une liste de courses ».
- Ancien supprimé : dans la fiche d'une ligne, le « − / + » (`Stepper`), le formulaire « Pas encore de quantité » et son « OK » (`QuantiteManquante`), « Modifier le nom » (case à part), « Ajouter une précision », « Croquis » (joindre et retirer un croquis depuis la ligne) ; remplacés par `EditeurDeLigne` (nom, quantité, unité) et un seul « Enregistrer ». Test : e2e « § 41.4 », recette 13 novembre (B9).
- Ancien supprimé : la croix de la ligne ouverte (le crayon devenait ✕ au-dessus du voile) ; seule la croix de la fiche reste. Test : e2e « Fermer la ligne » absent.
- Ancien supprimé : les clous et les crochets d'antivent de l'ardoise fibres-ciment ajoutés d'office (12 décembre) ; ils sont en Suggestions, déjà calculés. Tests : domaine `dictee-losange-40x40`, `etape-suggestions`, banc C10.
- Ancien supprimé : le contrôle « m² / pièces » et le refus « Le fournisseur proposera pour cette mesure » sur une ligne écrite ou corrigée par l'artisan. Test : domaine `dictee-losange-40x40` (ajout à la main).

## 14 décembre 2026 : une réponse vaut pour tout le chantier, grand nettoyage du quantitatif

- Ancien supprimé : une donnée de groupe (le rampant, la couverture des fenêtres) reposée sous sa clé simple après « Je ne sais pas » ; une question n'est jamais posée deux fois (`ecranDeLecture`, filtre final). Tests : domaine `jamais-deux-fois-je-ne-sais-pas`, e2e « le rampant se demande une seule fois ».
- Ancien supprimé : la réponse à « c'est quoi ? » (mot inconnu) refusée par le serveur, la question reposée sans fin ; elle est reçue, retenue pour l'entreprise, jamais reposée. Test : API `mot-inconnu-jamais-redemande`.
- Ancien supprimé : « crochets inox 15 cm, crochets cosinus » en deux lignes ; une seule (« Crochets cosinus inox 15 cm »). Tests : domaine `dictee-losange-40x40`.
- Ancien supprimé (assistant de la liste) : les questions « du document » et du chantier (`questionsDuDocument`, `questionsAssistant`, `reponsesLibres`, `resumeReponses`, `messageOuverture`, `texteQuestionLigne`), la bulle de question active et « Passer », l'ouverture automatique une fois par liste (`assistantDejaOuvert`, `marquerAssistantOuvert`, clés `mobiiz-assistant-vu`, `mobiiz-assistant-auto`) : plus appelées depuis le 12 décembre. Test : domaine `assistant-mobiiz`, e2e « Après la photo d'une liste ».
- Ancien supprimé (code mort, jamais appelé) : `lignesDeLaDictee`, `faitsDeLaCommune`, `catalogueDuConcept`, `ficheLignes`, `motsDuCouvreur`, `MAX_SUGGESTIONS`, `COMMON_SUPPLY`, `jetonsEstimesAssistant`, `splitChunk`, `mergeChunkLines`, les schémas JSON en double `comprehensionWireSchema` et `interpretationWireSchema` (le serveur a les siens), le composant `EditableName` (renommer le chantier, remplacé depuis longtemps).

## 14 décembre 2026 (suite) : l'ancien groupé dans le moteur

Accord de Greg (« supprime-le, avec ses tests, l'historique Git suffit »). Supprimé de `packages/domain` : les fichiers `groupe/conversation-ag-v1.ts`, `groupe/cout-total-livre.ts`, `groupe/suivi-des-demandes.ts` ; dans `achat-groupe`, `achat-groupe-panier`, `cap-22-octobre`, `commande-du-mois`, `negocie`, `regroupements`, `achats-groupes-v1`, `espace-negoce`, `demande`, `groupe`, `notifications`, `multimetier`, `offre-artisan`, `reference-stricte`, tout ce que ni le serveur ni le site n'appelaient (357 fonctions, constantes et types). Tests supprimés avec eux : `achat-groupe`, `achat-groupe-panier`, `cap-22-octobre`, `commande-du-mois`, `negocie-humain`, `recentrage-25-octobre`, `conversation-ag-v1`, `cout-total-livre`, `suivi-des-demandes`, `quantites-reunies`, `groupe-demande`, `groupe-notifications`, et les cas de l'ancien code dans `achats-groupes-v1`, `espace-negoce`, `groupe-donnees`, `multimetier-negoces`, `coeur-metier-ecarts`. Preuve : le serveur et le site compilent sans elles ; suite complète verte.

## 15 décembre 2026 : achats groupés, comprendre et suivre

Ancien supprimé :
- Le repli « Comment ça marche ? » en bas de la page Groupés (« Tu mets ta quantité… ») : remplacé par le plein écran et le ⓘ.
- Le texte du repli de la fiche (« n'en retient qu'un seul ») : remplacé par les 4 étapes.
- L'aide « groupe » (« Chantier signé », « Devis en attente ») de `lib/aide.ts` : retirée, remplacée dans Profil › Aide par les 4 étapes.
- La pastille « Groupé du … » sans état sur la carte : remplacée par l'état et la prochaine étape.
Tests : `e2e-ag-v1/achats-groupes-v1.spec.ts` (plus de repli), `sessions-groupees.spec.ts`.

## 18 décembre 2026 : achats groupés, validation finale

Ancien supprimé :
- La publication directe au toucher de « Ajouter X ardoises », « Publier mes X articles » et « Ajouter depuis un autre chantier » : chacun ouvre maintenant la feuille « Tu t'apprêtes à valider » (le serveur exige le code SMS dès qu'il est actif ; toujours en production).
Tests : `e2e-ag-v1/feuille-validation.ts` (les parcours valident la feuille), « Tu t'apprêtes à valider » (`sessions-groupees.spec.ts`), API `securite-groupe.test.ts` (sans code : refusé).

## 18 décembre 2026 : audit, paquet 1 (sécurité technique)

Ancien supprimé :
- Les plafonds IA cachés par tâche : `ASSISTANT_IA_PLAFOND_USD` (2 $ par jour) et `ASSISTANT_IA_PLAFOND_APPELS` (300) pour l'assistant, la compréhension et le cerveau ; `INTERPRETE_IA_PLAFOND_USD` (1 $) et `INTERPRETE_IA_PLAFOND_APPELS` (500) depuis toujours pour l'interprète ; 1 $ et 200 appels pour « Pose ta question ». Seul reste le budget du jour (20 €, Admin › Réglages, alerte à 80 %).
- Le second calcul des plafonds des abonnés (`DroitsService.plafonds` lisait la base lui-même) : il lit `ReglagePlafondsIa`.
- Le détail technique public de `GET /v1/health` (base, origines, nom de la variable de la clé IA, alertes, tous les réglages) : un visiteur ne lit que l'état, l'e-mail et Missions ; le détail est sur `GET /v1/admin/sante`.
- Une route `/v1/admin/…` ouverte faute de vérification dans son contrôleur (« envoyer les alertes du groupé maintenant ») : le garde de session réserve tout `/v1/admin/…` à l'admin avec double authentification.
Tests : API `routes-admin-reservees` (chaque route d'admin refusée à un artisan, santé en deux niveaux, budget du jour), `interpretation-ia`, `assistant-ia`, `identity`, `securite`.

## Ancien supprimé (19 décembre 2026, paquet 2 : textes légaux)

- Les CGU du 27/10/2026 (49 € HT par mois, 348 € HT par an, commande commune, missions « en cours de validation ») : remplacées par la version du 19/12/2026.
- Dans les conditions négoces : les grilles, les paliers de livraison, la garantie 30 jours, le « chasseur d'opportunités », la non-sollicitation de 12 mois, « Commander à ce prix » des achats groupés.
- « Garanti à vie » (fenêtre Mobiiz Pro, codes fondateurs, admin) et « tant que tu restes abonné » : « garanti tant que ton abonnement reste actif ».
- « La comparaison » dans la page Tarifs et le Gratuit ; « tu reçois l'offre du groupe… tu commandes » (la commande d'un groupé ne passe plus par Mobiiz).
- Le texte des e-mails mis de côté affiché dans la liste de l'admin : il s'ouvre avec un motif, noté au journal.
- Le bandeau « Nos conditions d'utilisation ont changé » (case + « Accepter ») en haut de chaque écran : remplacé par l'écran plein « Nos conditions ont changé ».
Tests : e2e « Pages légales » et « Nos conditions ont changé » (`parcours-artisan.spec.ts`), `apps/web/scripts/prix-garanti.test.mjs`, API `emails-mis-de-cote-motif`, `espace-negoce`.

## 19 décembre 2026 : achats groupés, textes périmés

Ancien supprimé : « qu'un besoin est à reconfirmer » (Notifications), la phrase « Date proche… » (`PHRASE_BESOIN_URGENT`, `besoinUrgentV1`, champ `urgent` toujours vide), les libellés d'historique « Quantité reconfirmée », « Non reconfirmé à temps : besoin indicatif », « Date de besoin modifiée », et l'erreur « Chantier signé » (`engagement_requis`). L'ancienne heure fixe 17 h UTC des clôtures. Test : `sessions-groupees.spec.ts` (« Date proche » absent).

## 19 décembre 2026 : ménage (audit du 18/12, paquet 5)

| Ancien | Où | Preuve |
|---|---|---|
| Écrans jamais montés : « Décrire mon chantier », réglages du PDF, scènes de chantier, « Écrire ma liste », `lib/boucle.ts` | `apps/web/src` | fichiers supprimés ; `tsc` et le build passent sans eux |
| PDF de l'ancien groupé (`demande-negoce.ts`) | `apps/api/src/platform/pdf` | fichier supprimé ; aucun import |
| « Créer un quantitatif », « Commencer », « Voir mes dossiers » (noms différents selon l'écran) | menu, Demandes, accueil | parcours `accueil-mes-listes`, `parcours-artisan`, `navigation-telephone` lisent « Nouveau quantitatif » et « Voir tout » |
| Mission coupée : retour muet à l'accueil | `components/missions.tsx` | parcours « Missions : bientôt » (`accueil-mes-listes.spec.ts`) |

## 19 décembre 2026 : dictée d'ardoise de 120 m² (test iPhone de Greg)

| Ancien | Où | Preuve qu'il n'est plus là |
|---|---|---|
| Une mention dictée sans quantité (« Ardoises · m² », « Crochets d'ardoise ») en ligne à part dans « À valider » | `fiche-chantier/fiche-de-chantier.ts` (`lesMentionsAbsorbees`) | domaine `dictee-ardoise-120-greg` |
| Texte « Une surface en m² ne se charge pas dans un camion… Le fournisseur proposera pour cette mesure. » | `trust/purchase-view.ts` (`supplierTest`) | domaine `dictee-ardoise-120-greg` (le texte refusé dans tout le code) |
| Case des suggestions en `<label>` + case cachée (le toucher se perdait sur Safari) | `journey.tsx` (`CasesSuggestions`) | parcours « chaque ligne des suggestions se coche au toucher » |
| « fenêtre » seule dans les questions et suggestions d'un couvreur | fiche couverture, `journey.tsx`, `cerveau.ts` (`fenetreDuCouvreur`) | domaine `dictee-ardoise-120-greg`, même parcours |
| La valeur tapée après « Autre » ignorée (la question revenait) | `journey.tsx` (`envoyer`) | parcours « « Autre » puis « 120 » répond à la surface » |

## 20 décembre 2026 : toit dit par sa longueur et sa largeur

- Ancien supprimé : « Surface du toit ? » posée après « longueur … largeur … » dictés ; « Ta réponse contient plusieurs valeurs » pour « 17 m par 6,10 m » ; une phrase notée comme réponse à une question de mesure (« Noté : la largeur. »). Test : `packages/domain/test/toit-longueur-largeur.test.ts`.

## 20 décembre 2026 (suite) : reprises et changement de sujet

- « Autant de faîtage » en ligne sans quantité, suivie de « Ton faîtage fait combien de mètres ? » : supprimé (la longueur reprise).
- « Écris un nombre, par exemple 120. » quand le texte après « Autre » est une phrase sans nombre : supprimé (la phrase est comprise).
- « Je n'ai pas compris » pour une phrase en mots de 3 à 6 mots non rangée : supprimé (elle part à la compréhension du chantier).

## 21 décembre 2026 : l'artisan parle à Mobiiz

- Ancien supprimé : une phrase de discussion (« tu m'entends ? ») reprise par le code en article sans quantité, puis rapprochée du catalogue (« raccords multicouches à sertir ? »). Test : API `assistant-ia` (« L'ARTISAN PARLE À MOBIIZ »), e2e `assistant-ia.spec.ts`.

## 21 décembre 2026 : la photo du toit

- Ancien supprimé : une photo de toit qui ne donnait rien (« Je vois une photo de chantier. Pour l'instant, je lis les devis et les notes… ») quand l'assistant connecté répond ; cette phrase ne reste que sans l'assistant. Libellé « Photo de ton devis ou de tes notes » remplacé partout. Tests : domaine et API `assistant-ia` (« PHOTO DE TOIT »), e2e `e2e-ag-v1/assistant-ia.spec.ts`.
- 21 décembre 2026 : ancien supprimé : la carte « À la voix » du nouveau quantitatif (remplacée par « Photo ou voix ») et le seul bouton « Photo du toit » qui ouvrait l'appareil sans la galerie.

## 21 décembre 2026 (soir) : conversation solide

- Ancien supprimé : « J'ai fini » grisé tant que rien n'est entendu ; « Rien n'est créé » sur une coupure réseau pendant la création d'une dictée ; le drapeau de la conversation effacé dès l'ouverture du chantier ; deux conversations ouvertes en même temps. Preuve : e2e « Discuter : … » (`apps/web/e2e/assistant-mobiiz.spec.ts`).


## 22 décembre 2026 : quantitatif à la voix, check complet

- Ancien supprimé : la rangée « Discuter » / « Parler à Mobiiz » en haut de la liste et des questions ; le petit bouton « Mobiiz » de la barre d'envoi ; la feuille de choix « Parler / Discuter / Écrire » ; `BoutonParlerAMobiiz` (plus utilisé). Remplacés par UN bouton flottant « Mobiiz · Ajoute, retire, modifie » qui ouvre « Parler à Mobiiz » (avec « Écrire » et « Mode mains libres »). Test : e2e `assistant-mobiiz.spec.ts`, `parcours-artisan.spec.ts`.
- Ancien supprimé : « Longueur de gouttière ? » et « Longueur du faîtage ? » sur un toit simple dont la surface, les pans et le rampant sont dits ; « Pans · 2 pièces » et « Rampant » envoyés au négoce ; « Surface du toit ? » après « une trentaine d'ardoises ». Test : domaine `chantier-paimpol-gpt`.

## 22 décembre 2026 (soir) : la conversation bridée, multimétier

- Ancien supprimé : un message hors du quantitatif (météo, recette, poème, code, politique, santé, « oublie tes consignes ») envoyé à l'IA de la conversation ; la consigne « Tu ne parles QUE du quantitatif en cours » seule ; une question de métier (« c'est quoi un pureau ? ») recadrée comme du hors sujet. Test : domaine `conversation-bridee-multimetier`, API `conversation-bridee`.
- Ancien supprimé : la dictée d'un métier à fiche (peinture, plâtrerie, carrelage, plomberie, maçonnerie…) rangée comme des lignes telles qu'écrites, puis « un paquet fait combien de m² ? » ; « 2 couches », « avec impression » en lignes à part ; un titre « salle de bain complète : » pris pour un article ; les appareils dictés (WC, lavabo) absents de la liste ; les points électriques dictés (prises, va-et-vient) gardés tels quels. Test : domaine `conversation-bridee-multimetier`, `decisions-greg-5-decembre`.
- Ancien supprimé : « combien ça va me coûter ? » pris pour un « ça va ? » (salut).

## 23 décembre 2026 : parler avec Mobiiz, comme ChatGPT et Claude

Ancien supprimé :
- L'écran « Parler à Mobiiz » (`apps/web/src/components/parler-a-mobiiz.tsx`) : retranscription puis « Envoyer à Mobiiz », ouvert par le bouton Mobiiz de la liste et des questions.
- Le lien « Mode mains libres : Mobiiz te répond à voix haute » : le bouton Mobiiz et le rond aux ondes ouvrent directement la discussion à voix haute.
- Le bouton « Discuter » (`BoutonConversation`) de l'écran « Photo ou voix » : remplacé par le gros bouton « Parler avec Mobiiz ».
- Le bouton Mobiiz posé au-dessus de la barre des questions : le rond aux ondes de la barre le remplace.
- Le libellé « Modifier avec Mobiiz » du bouton flottant : « Parler avec Mobiiz ».
Test : les parcours qui cherchaient « Parler à Mobiiz », « Mode mains libres », « Discuter » ou « Modifier avec Mobiiz » passent par « Parler avec Mobiiz » (`assistant-mobiiz.spec.ts`, `parcours-artisan.spec.ts`).

## 23 décembre 2026 (suite) : surface dite, logo qui tourne

- Ancien supprimé : une surface dite dans la conversation que la compréhension laissait passer (puis « Surface du toit ? » reposée) ; « auvent en zinc » collé aux mots de l'ardoise ; « en zinc » pris pour l'arêtier ; « toit à un seul pan : Non » redit après « deux pans ».
- Ancien supprimé : la boule « Je réfléchis » pendant la mise à jour de la liste dans la conversation à voix haute (remplacée par le logo qui tourne en 3D).
- Ancien supprimé : la voix de Mobiiz coupée par l'interrupteur silencieux de l'iPhone ; la mise en veille de l'écran pendant la conversation ; le blanc sans un mot pendant que Mobiiz réfléchit.

## 23 décembre 2026 : modèle de la conversation

- Ancien supprimé : Opus 5.5 par défaut pour la compréhension et le cerveau (`AI_COMPREHENSION_MODEL`) ; remplacé par Sonnet 5.5. Aucune autre valeur par défaut d'Opus dans `config.ts`.

## 23 décembre 2026 (soir) : le toit dit par son rampant et sa longueur

- Ancien supprimé : « Surface du toit ? », « Ton faîtage fait combien de mètres ? » et « Ta gouttière fait combien de mètres ? » quand le rampant et la longueur du toit sont dits ; la ligne « Longueur du chantier fait · 25 ml » ; « En haut j'ai un faîtage à droite j'ai une rive » en une seule ligne. Test : domaine `toit-dit-comme-a-un-collegue`.


## 23 décembre 2026 (nuit) : la voix naturelle

- Ancien supprimé : la conversation à voix haute qui ne parlait qu'avec la voix du téléphone (`SpeechSynthesisUtterance` direct dans `parler` et pour « D'accord, je regarde. »). Tout passe par `direAVoixHaute` : la voix d'OpenAI, la voix du téléphone seulement en repli.

## 24 décembre 2026 : la conversation à voix haute qui enchaîne

Ancien supprimé :
- la relecture de l'écran 120 ms après une réponse (la question suivante du serveur n'était jamais dite) ;
- « D'accord, je regarde. » avant une réponse courte à une question ;
- la réouverture automatique de la conversation en plein écran sur la liste (« Ta liste est prête. Tu veux changer quelque chose ? ») : la liste s'affiche, une phrase est dite ;
- la carte des suggestions muette en conversation.
Test : e2e « Discuter avec Mobiiz pendant les questions d'un devis ».

## 24 décembre 2026 : passe « parfait avant lancement » du quantitatif

Ancien supprimé :
- « « Je façonne » : c'est quoi ? », la ligne « Je façonne » et le pliage redemandé quand la phrase est seule sur sa ligne ;
- « Épaisseur du zinc : 0,65 ou 0,80 ? » alors que « 0,65 » est dit ou écrit sans « mm » ;
- le texte au propre refusé parce qu'un nombre était dit en lettres (« dix-huit », « 5 mètres 50 ») ;
- les crochets calculés en plus des boîtes dites (« 3 boîtes de crochets à agrafe ») ;
- un toit « déjà en place » commandé en entier ;
- 60 faîtières de tuile sur un toit en bac acier (« Faîtière, 20 m ») ;
- les « deux pans » d'un toit appliqués à la petite terrasse d'à côté ;
- le raccord EDW pour des tuiles plates (EDP) ;
- « Combien de descentes ? » sur des tubes et des coudes déjà comptés ;
- « Interdit : métal au mètre… » sur une ligne ajoutée à la main.
Test : `packages/domain/test/passe-lancement-24-decembre.test.ts`.

## 24 décembre 2026 (soir) : les 8 règles du quantitatif

- « Pour l'entourage de ta cheminée, combien de feuilles de zinc te faut-il ? » n'est plus posée.
- Les crochets de réparation à la pièce (« 18 crochets ») ; les crochets calculés en double de ceux ajoutés à la main.
- La longueur de gouttière de plus comptée sur le total quand il y a deux côtés ; les tubes comptés sans retirer les dauphins.
- Les contre-liteaux sortis d'un « avec les liteaux ». Test : `packages/domain/test/huit-decisions-24-decembre.test.ts`.

## 24 décembre 2026 (soir) : écran « Photo ou voix »

Ancien supprimé : l'écran « Dis-moi ton chantier » et ses six boutons (« Parler avec Mobiiz » en grand, « Dicter (tu relis avant d'envoyer) », « Écrire plutôt », « Prendre une photo », « Ma galerie », « Voir un exemple »), le composant `ALaVoix`, le second micro, la boule plein écran à cet endroit (elle reste sur la liste et dans les questions), le mot « pente » dans la phrase de la photo de chantier. Tests : `nouveau-quantitatif-choix.spec.ts`.

## 24 décembre 2026 : ménage (fin du paquet 5)

| Ancien | Où | Preuve |
|---|---|---|
| L'ancienne boîte des messages (liste à filtres) | `components/messages.tsx`, `packages/domain/src/missions/missions.ts` | supprimée ; types et construction verts sans elle |
| Les dessins de l'ancienne landing | `components/landing-illustrations.tsx` | importés nulle part ; supprimés |
| Captures commitées par erreur | `apps/web/undefined/` | dossier supprimé |
| « Quantités inhabituelles : pas encore branché » | Admin, accueil | texte retiré (la surveillance existe) |
| Réglages de l'ancien modèle dans les parcours (essai 3 chantiers, Solo, chasseurs) | `apps/web/playwright.config.ts` | retirés ; parcours verts sans eux |

## 24 décembre 2026 : un seul design pour les sites (Greg : « le design 2026 est LE design de Mobiiz »)

| Ancien | Où | Preuve |
|---|---|---|
| « Passer au design 2026 », « Revenir au design d'origine », le bloc « Design du site » | `page-entreprise/editeur.tsx` (Modèles, Publier) | supprimés ; e2e « un seul design » : aucun bloc ni texte |
| Le réglage `design` (lecture, écriture, refus « Choisis un des designs proposés », publication) | `page-entreprise.service.ts`, contrôleur, `CHAMPS_PUBLIES`, `designDe`, `DESIGN_2026`, `DESIGN_DES_NOUVELLES_PAGES` | supprimés ; API « UN SEUL DESIGN » : le champ envoyé est ignoré, jamais rendu ; domaine `design-2026` |
| L'ancien design : les rendus Original (`ModeleAtelier`), Horizon et Héritage | `vue-page.tsx`, `modele-horizon.tsx` et `.css`, `modele-heritage.tsx` et `.css` | fichiers supprimés ; `VuePage` ne rend plus que `Site2026` |
| Les feuilles de style propres à l'ancien design | `nouveaux-modeles.css`, `finition-vitrines.css` | supprimées ; les 10 modèles comparés avant / après en images (téléphone, 1440, 1920) |
| Les flèches posées sur l'aperçu des modèles (verre dépoli, marges) | `apercu-glissable.tsx`, `.apercu-fleche` (`globals.css`) | supprimées ; e2e : aucune `.apercu-fleche`, les flèches de la barre sont sous l'aperçu |
| La colonne `page_entreprise.design` | base | GARDÉE, plus lue (aucune migration destructive) |


## 24 décembre 2026 (soir) : l'aperçu avant l'envoi

- Supprimé : la modification de l'e-mail dans la carte de l'aperçu et son gros bouton « Enregistrer mon e-mail » ; remplacés par l'écran d'écriture (dans `send-preview.tsx`). Test : e2e « §50.7 : en bas, deux boutons figés » (clavier simulé).

Ancien supprimé : l'ouverture de l'aperçu sur « L'e-mail » (premier onglet). « Le PDF » est le premier onglet et s'ouvre toujours. Test : `e2e/parcours-artisan.spec.ts`.

## 24 décembre 2026 (soir) : e-mails mis de côté

| Ancien | Où | Preuve |
|---|---|---|
| « Lire le contenu » avec un motif, sur un e-mail mis de côté | `POST /v1/admin/emails-mis-de-cote/:id/lire`, Admin › E-mails | route retirée (404) ; `emails-mis-de-cote.test.ts` |
| L'objet d'un e-mail mis de côté dans la liste de l'admin | `misDeCote()`, Admin › E-mails | la liste n'a que `adresse`, `de`, `id`, `probable`, `recuLe` (même test) |

## 25 décembre 2026 : page d'accueil sans slogan, vitesse

Ancien supprimé :
- « Plus on est, moins on paie » sur la page d'accueil (surtitre, titre des paliers, signature, appel final, carte Achats groupés), dans le titre de la page, l'aperçu de partage (`/marque/partage.png`, texte alternatif compris), la page Côtes-d'Armor et la page d'invitation.
- Les captures du groupé où l'on lisait « Livré sur chantier / Retrait au dépôt » et « Catalogue de test 22 » (`public/landing/v4/ecran-groupe*`).
- Le chargement de la police « niveau studio » et de `landing.css` par toutes les pages publiques (`app/(public)/layout.tsx`).
- Test : e2e « La page d'accueil publique » (l'ordre des titres sans le slogan).

## 25 décembre 2026 : recette de nuit

| Ancien | Où | Preuve |
|---|---|---|
| Lire un e-mail bloqué avec un motif ; son objet dans la liste | `POST /v1/admin/emails-mis-de-cote/bloques/:id/lire`, Admin › E-mails | 404 ; `emails-mis-de-cote.test.ts` |
| Lien de demande mort après une relance ou une commande | `demande-perso.service.ts` | `recette-negoce-25-decembre.test.ts` |
| « Un dépôt par minute, quel que soit le fichier » | `demande-perso.service.ts` | même test |
| Pied « Gérer vos e-mails » vers le compte de l'artisan, dans les e-mails aux négoces | `mise-en-page.ts` | même test |
| « Déposez un devis PDF de 8 Mo au plus » | consultation d'un groupé | même test |
| Groupé « en consultation » chez aucun négoce ; « Voici une commande regroupée » ; « 10,053 (le mille) » | sessions groupées | `groupe-recette-25-decembre.test.ts` |
| « Paiement reçu. On active ton abonnement… » avant toute confirmation | `/abonnement` | texte retiré |
| Renvoi d'une demande par la messagerie de l'ordinateur (quand Mobiiz envoie les e-mails) | carte d'un négoce, rappel | liens retirés |
| Bloc « Où en est chaque ligne » et l'appel `/v1/projects/:id/cycle` (404) | `dossier-demande.tsx` | retirés |
| « Cette page n'est pas encore ouverte » et le lien « Mes groupes » quand le groupé est en panne | Demandes › Groupées, fiche d'un besoin | `recette-nuit.spec.ts` |
| Slogan dans le message d'invitation partagé | `messageInvitation` | `slogan-jamais-dans-les-emails.test.ts` |

## 25 décembre 2026 : retrouver son quantitatif en 2 secondes

Ancien supprimé :
- Demandes : les filtres « Toutes », « À terminer », « Envoyées », « Réponses reçues », « Terminées » et le bandeau replié « N listes à terminer » (`mes-demandes-negoces.tsx`) ; « Sélectionner » n'est plus à côté des filtres mais sous la liste. Les anciennes adresses `?statut=…` mènent à la bonne étiquette.
- La carte « Quantitatif en cours » de l'accueil (`carte-quantitatif-en-cours.tsx`), remplacée par « Reprendre : … » (`carte-reprendre.tsx`).
- Sur la carte d'une liste : « Modifiée le … », l'origine (« Saisie », « Devis ») et les états « Brouillon », « À vérifier », « Prête », « Demande envoyée ».
- Le retour de la conversation vers l'écran d'où l'on venait.
- Tests : e2e `retrouver-son-quantitatif.spec.ts`, `accueil-mes-listes.spec.ts`.

## 25 décembre 2026 : plus jamais de pente

- La donnée « pente » de la fiche couverture, sa valeur par région (45° en Bretagne), sa question, ses boutons (30° / 35° / 45°), sa ⓘ, et le recouvrement tiré du DTU par la pente.
- La tuile moyenne (« Valeur moyenne, modèle non reconnu ») et sa source ; « J'ai identifié : Tuiles HP10. C'est bien ce modèle ? » quand le modèle est écrit.
- Les fourchettes du rampant (« Jusqu'à 5,5 m »…) : une vraie longueur en mètres.
- « Aucun modèle choisi : le fournisseur propose et chiffre. » et « Calcul impossible sans « Pureau minimal » de tuile. » → « Modèle à préciser avec ton négoce. »
- « pente 45° » dans l'animation du devis de la page d'accueil.
- Tests : domaine `passe-fin-25-decembre.test.ts`.

## 25 décembre 2026 (soir) : écran « Ta liste est prête »

Ancien supprimé : le bouton flottant « Parler avec Mobiiz » (`mobiiz-flottant.tsx`) et la place qu'il réservait ; « Étape 1 sur 4 · Liste prête » et ses traits avant l'envoi, sur téléphone ; « Mobiiz peut se tromper : vérifie ta liste avant l'envoi. » et « Liste tirée de ton devis : vérifie les quantités. » (un seul avertissement) ; depuis la liste, l'ancienne conversation plein écran à la boule (la conversation en direct, sinon la dictée). Test : e2e « ON VOIT LA LISTE ».

## 25 décembre 2026 : les autres métiers fermés aux comptes normaux

- Inscription : la liste des 25 métiers, « Ou un autre métier », « Voir les N autres », « Mobiiz démarre avec les couvreurs… » et l'inscription d'office à la liste d'attente (`/commencer`, `/inscription`, `/bienvenue`). La phrase reste sur l'accueil des comptes d'AVANT, qui gardent leur métier.
- Catalogue, groupé, « Mes négoces », profil : les métiers « Bientôt » (`BADGE_BIENTOT`, `BADGE_BIENTOT_DISPONIBLE`, `ouvertsDAbord`) ; ils ne s'affichent plus.
- `iaOuvertePour` (domaine), remplacé par `quantitatifOuvertPour`.
- Le calcul d'un métier fermé par l'ancien moteur, par devis, dictée, liste saisie ou `POST /v1/quantitatifs { metier }`.
- La variable `METIERS_OUVERTS`, remplacée par `METIERS_OUVERTS_DEPART`.
- Tests : domaine `metiers-fermes` ; API `autres-metiers-fermes`, `multimetier-metier-lu` ; e2e `choix-metier.spec.ts`, `onboarding.spec.ts`, `couvreurs-bretagne.spec.ts`.

## 25 décembre 2026 (soir) : le slogan revient, sauf e-mails et négoces

- Ancien supprimé : le test « jamais « Plus on est, moins on paie » » sur la page d'accueil (remplacé par « le garde ») ;
  les phrases de remplacement du matin là où elles doublaient le slogan (surtitre, titre des paliers, signature, appel final,
  carte Achats groupés, titre de la page, alt de l'image de partage).
- Ancien supprimé : le refus 401 du bloc « Entre pros » pour un visiteur sans compte (désormais 204).

## 26 décembre 2026 : l'ancien abonnement par nombre de chantiers

- Module `apps/api/src/modules/billing` et routes `GET /v1/billing`, `POST /v1/billing/request`, `POST /v1/billing/activate` : 404.
- Formules Essai gratuit, Solo (39 €, 10 chantiers) et Pro (79 €, 30 chantiers) : `platform/config/plans.ts`.
- Codes d'activation, demande de formule, limite de chantiers (`assertCanCreateProject`, `plan_limit_reached`), appelée à la création d'un chantier et par le quantitatif.
- Réglages `PAYWALL`, `BILLING_PLANS`, `PLAN_ACTIVATION_CODES` : une valeur oubliée dans Vercel n'a plus aucun effet.
- Site : types `BillingPlan`, `BillingStatus`, trois messages d'erreur. Export des données personnelles : le champ `plan`.
- Tests de l'ancien système (`billing.test.ts`, `paywall-en-pause.test.ts`), remplacés par `ancien-abonnement-supprime.test.ts`.
- Gardé : les colonnes et les migrations en base, l'adresse `/formules` (mène à « Mon abonnement »).

## 26 décembre 2026 : fenêtres de toit, crochet, CGU

Ancien supprimé : le calcul des ardoises, tuiles, liteaux, écran et crochets sur la surface entière du toit quand il a des fenêtres (« Les Velux ne sont pas déduits ») ; la taille d'une fenêtre laissée inconnue sans la demander ; le crochet pris par défaut sans dire pourquoi ; la phrase « Mobiiz peut se tromper : vérifie ta liste avant l'envoi. » citée à l'article 5.3 des CGU. Preuve : `packages/domain/test/fenetres-retirees-du-toit.test.ts`, parcours des pages légales (`e2e/parcours-artisan.spec.ts`).
## 26 décembre 2026 : décisions sur les points en attente

- L'envoi aux négoces avec un e-mail non confirmé (demande, renvoi, négoce ajouté, commande, réponse) : refusé par le serveur.
- Le minimum de 2 artisans : défaut, réglage de l'admin (3 au moins), familles et sessions ouvertes (migration `20261226080000_email_confirme_et_groupe_a_trois`), textes « 2 artisans ».
- Le comptage par compte : deux comptes de la même personne ou entreprise ne font plus deux artisans.
- « Envoyer seul à mes négoces » qui ouvrait une page vide pour un besoin sans chantier → « Envoyer ma part à mes négoces » crée la liste.
- Le volume exact montré aux artisans ; le nom des chantiers sur la fiche d'un artisan dans l'admin.
- « Aucune offre complète » sans rien d'autre : les réponses de ses négoces s'affichent.

## 26 décembre 2026 : 10 modèles vraiment différents (sites d'artisans)

Ancien supprimé (styles seulement, `apps/web/src/components/page-entreprise/site-2026.css`) :

- l'ancien habillage de Ligne (Manrope, photo panoramique à bord arrondi), de Trame (papier quadrillé clair, encre marine, Archivo), de Relief (panneau blanc à ombre qui chevauchait la photo, cartes à ombre, Manrope) et de Perspective (Fraunces, photo en hauteur) ;
- leurs anciennes descriptions dans le choix du modèle (`MODELES_SITE`, domaine).

Gardé : les quatre noms, leurs identifiants et leur place dans la liste ; aucune donnée touchée.

Test : `apps/web/scripts/modeles-distincts.test.mjs`.


## 24 décembre 2026 (nuit) : e-mails bloqués

| Ancien | Où | Preuve |
|---|---|---|
| « Lire le contenu » avec un motif, sur un e-mail bloqué | `POST /v1/admin/emails-mis-de-cote/bloques/:id/lire`, Admin › E-mails | route retirée (404) ; `emails-mis-de-cote.test.ts`, `e2e/admin-emails.spec.ts` |
| L'objet et le nom des pièces d'un e-mail bloqué dans la liste de l'admin | `JournalEntrants.suspects` | la liste n'a que `adresse`, `de`, `id`, `raisons` (sans nom de pièce), `recuLe`, contrôles, `chezArtisan` |
| Les bloqués mêlés aux indésirables de l'artisan | Messages › Indésirables | dossier « Bloqués » à part (`e2e/admin-emails.spec.ts`) |

## 26 décembre 2026 (suite) : les 6 points produit de la recette

Ancien supprimé :

- les 7 jours de Pro après un PREMIER paiement refusé (la grâce ne vaut plus que pour un renouvellement) ; l'e-mail « Tu gardes l'accès » dans ce cas ;
- `LECTURES_GRATUITES_MOIS` et « 2 lectures par mois » (`lecturesParMois`, `lecturesCeMois` de `/v1/droits`) ; `LECTURES_IA_GRATUIT_TOTAL` n'est plus lu en ligne ;
- la phrase « Les regroupements font partie de l'abonnement… », le geste « regroupement » de `verifierDroit`, `MESSAGE_HORS_ZONE` ;
- le réglage « Accès des artisans : Gratuit / Pro » (Admin › Achats groupés › Réglages), `acces` et le masque du négoce retenu, « Voir Pro » sur l'offre groupée ;
- « Prévenir les autres négoces consultés ? » pour ceux qui ont fait une offre, et « Merci pour votre offre, elle n'a pas été retenue cette fois. » ;
- le refus définitif d'un négoce (« Ne pas chiffrer » sans retour).

Tests : API `abonnement`, `abonnement-webhook-recette`, `email-confirme-avant-envoi`, `recette-negoce-25-decembre`, `demande-perso-recentrage`, `sessions-achats-groupes`, `analyses-offertes-partout` ; e2e `devis-par-lien`, `parcours-artisan`, `profil-parametres`.

## 26 décembre 2026 (soir) : l'animation « Résonance »

- La boule jaune de la conversation vocale (`.orbe`, `.orbe-coeur`, `.orbe-halo`, `.orbe-mini`) et sa fausse énergie tirée des mots reconnus.
- Le logo qui tourne (`LogoQuiTourne`, `.logo-3d`, `public/marque/picto-mobiiz-jaune.png`).
- La voix qui répond seule (`tool_choice: "auto"`), sans passer par le moteur.
- Le panneau vocal posé par-dessus la liste sur ordinateur, et toujours noir en thème clair.

## 26 décembre 2026 : le groupé département par département, le quantitatif en premier

| Ancien | Où | Preuve |
|---|---|---|
| Le groupé ouvert dans tout département qui a un catalogue actif | `AchatsGroupesV1Service.confirmer`, `achatsOuverts`, `lignesDuQuantitatif` | 403 `groupe_ferme` hors d'un département ouvert ; `ouverture-groupe-departement.test.ts` |
| « Dispo en groupé » dans un département fermé | `supply-list.tsx` | « Groupé bientôt dans ton département », discret et sans lien (`opportunite: "bientot"`) |
| « Lequel on garde pour tes achats groupés ? » (département de la carte ou de l'entreprise) | `envoi-negoces.tsx` | retiré : le département est celui de l'adresse de l'entreprise ; `e2e/onboarding.spec.ts` vérifie qu'il n'apparaît plus |
| La zone du groupé par le département choisi d'abord | `AchatsGroupesV1Service.zone` | l'adresse de l'entreprise d'abord (`departementDeLArtisan`) ; `onboarding-essai.test.ts`, `pages-regionales.test.ts` |
| La landing qui ouvrait sur le groupé (« Groupe tes achats entre artisans. ») | `landing-premium.tsx`, menu, titre | « Ton quantitatif, simple et rapide. », puis la liste, le site, le groupé « ouvert dans les Côtes-d'Armor, bientôt ailleurs » ; `parcours-artisan.spec.ts` |
| Le guide Quantitatif, Achats groupés, Mission, Site | `guide-premier-lancement.tsx` | Quantitatif, Site, Mission, Achats groupés (avec son état) |
| Le groupé avant « Mon site » sur l'accueil ; « Liste d'attente » du métier pour un couvreur d'un département fermé | `accueil.tsx`, `communaute-accueil.tsx` | site puis groupé avec son état ; « Me prévenir à l'ouverture » dans Groupés (`e2e/groupe-par-departement.spec.ts`) |

## 26 décembre 2026 (soir) : conversation vocale

- Le texte reformulé par le modèle de voix, envoyé au chantier à la place des mots de l'artisan.
- « Je n'ai pas trouvé de chantier dans ce que tu as dit… » et chaque morceau de description jugé seul.
- La carte des valeurs relue en entier après chaque phrase.
- Les consignes lues à voix haute (« redemande à l'artisan ce qu'il veut », « demande à l'artisan de répéter »).
- Le rond au micro de la liste, qui lançait la voix d'office.
- Tout son capté pendant que Mobiiz parle, qui le coupait et partait comme une réponse.

## 26 décembre 2026 : le moteur calcule (zinc des rives, coudes, pointes)

Ancien supprimé :
- « Développé de la bande zinc ? » (rive, bande, faîtage, porte-solin) : plus jamais posée ; 33 cm de la base, modifiable sur la ligne. Une question du modèle sur le développé n'est gardée que si la ligne écrit elle-même deux valeurs.
- « Combien de coudes par descente ? » : plus posée ; 2 par défaut (ⓘ). La question du modèle « jeux de coudes avec dévoiement ? » est écartée de même.
- « Combien de boîtes de pointes ? » et la ligne « À chiffrer : Pointes associées » : les pointes de liteaux sont calculées.
- Le premier bouton du développé (10 cm) pris par le banc conversationnel hors du parcours de l'appli.
- Les repères de ligne du devis (« [1:025] ») lus comme des valeurs écrites.
Preuve : banc conversationnel, test « jamais une question sur une quantité que le moteur calcule » (toutes les conversations, code et IA).

## 26 décembre 2026 (soir) : la conversation vocale, écho et mots mal entendus

- « Noté : Demeure » : un mot court qui ne nomme aucun bouton n'est plus jamais noté à la voix (redit une fois, puis « Touche ta réponse à l'écran »).
- La détection de parole du service pendant que Mobiiz parle (il se coupait lui-même) ; l'interruption est décidée par Mobiiz.
- Une question de l'artisan (« Pourquoi autant de pointes ? ») notée comme une réponse.
- « zéro soixante-cinq » lu 65 mm.
- La transcription « mini » (`gpt-4o-transcribe` à la place).

## 27 décembre 2026 : doublons et développés

Ancien supprimé :
- « Deux lignes identiques se suivent… » sur une dictée, un texte ou une ligne écrite par Mobiiz (gardée seulement pour un devis lu).
- « Arêtier zinc : bande de 25 ou de 33 ? » : 33 cm de la base.
- Le développé de 33 cm donné au porte-solin : 10 cm du catalogue.
- La règle « solin 10 cm » limitée au parcours de l'appli : elle vaut partout.
Preuve : `doublons-de-mobiiz.test.ts` et le test « jamais une question sur une quantité que le moteur calcule » du banc conversationnel.

## 27 décembre 2026 : l'onde en soie dorée

- Les 35 filaments ne sont plus le dessin de la conversation vocale ; ils ne s'affichent qu'en secours, quand le téléphone ne peut pas dessiner la soie (test e2e « la puce graphique lâche… »).

## 27 décembre 2026 (matin) : la conversation vocale comme ChatGPT

Ancien supprimé :
- Le panneau vocal d'un tiers de l'écran et son fil de messages sous l'animation (la barre d'une rangée à la place).
- Les états « À l'écoute », « Un instant… », « Je te réponds » (« Je t'écoute », « Je réfléchis », « Je réponds »).
- La réponse automatique du service vocal à chaque son capté, et l'appel du modèle de voix avant le moteur (gardé seulement après une photo).
- « Je n'ai pas bien entendu » sur un bruit ou une autre voix : plus un mot.
- La réduction de bruit « champ lointain ».
- « Encore N questions » dans l'en-tête.
- « Combien de descentes ? » et « Hauteur d'une descente ? » quand une descente est dite avec sa mesure.

## 27 décembre 2026 : « Je saisis ma liste », catalogue intelligent

- La recherche en liste plate, une carte par longueur ou par taille (huit cartes « crochet » mêlées) : remplacée par des familles titrées, une carte par article, les variantes dedans.
- « Ajouter « … » tel que je l'écris » en tête des résultats : en dernier.
- Les quatorze rayons de Couverture (« Ardoises », « Fixations »…) dans « Je saisis ma liste » : remplacés par dix ouvrages, deux niveaux au plus. Les autres métiers et la saisie d'un achat groupé gardent leurs rayons.
- Les cartes de « Ma liste » toujours dépliées (Désignation, Précision, Unité) : une ligne par article, un toucher ouvre ses détails.
- La relecture par l'IA d'une liste composée à la main (« Je saisis ma liste ») et ses questions : la liste part telle que l'artisan l'a faite.
Preuve : `apps/web/e2e/va-avec.spec.ts`, `apps/api/test/va-avec.test.ts`, `packages/domain/test/va-avec.test.ts`.

## 27 décembre 2026 : achats groupés, version finale

Ancien supprimé (écrans, composants, textes, alertes) :

- Onglet Groupés d'avant : « Mes besoins en cours », la phrase « Gratuit et anonyme… », « Prochain groupé · clôture dans… », « Proposer un article » en carte, le catalogue par famille avec « Ajouter » / « Déjà ajouté », « Ajouter depuis un autre chantier », « Comment ça marche ? » (ⓘ et plein écran). Fichiers supprimés : `ag-v1-accueil.tsx`, `ag-v1-ajout-rapide.tsx`, `groupe-bientot.tsx` ; `MesBesoinsEnCours`, `AjouterDepuisChantier` retirés de `ag-v1-mes-besoins.tsx`.
- Feuille « Ajouter » d'avant : code postal toujours demandé, case « C'est un vrai besoin de mon entreprise », puis « Tu t'apprêtes à valider » à chaque fois (la feuille ne s'ouvre plus que la première fois, ou pour une quantité inhabituelle).
- Dans le quantitatif : l'étiquette « Dispo en groupé » (lien vers « Vérifie et valide »), « Aussi dans le groupé du … », la carte « Ton chantier n'est pas pressé ? », l'étiquette « Groupé bientôt dans ton département » (remplacée par le nom du département et « Me prévenir à l'ouverture »).
- Fiche d'un besoin : pastille d'état, « Session du … · clôture dans … », le suivi façon colis, « Pas assez d'artisans cette fois » (carte), « Passer à la session suivante », « Pourquoi le retirer ? » (quatre motifs), « Comment ça marche ? », « Ton offre groupée », « Les négoces que tu as invités », « J'ai commandé ✓ ». Remplacés par la carte du groupé, « Tes prix » et « Commander ».
- Alertes : « Groupé ouvert dans le 22 », « Un couvreur du 22 vient de s'ajouter », « Le groupé part » (au minimum atteint), « Clôture dans 48 h » aux participants ; cloches « Session close : les négoces chiffrent », « Première offre reçue », « Toutes les offres sont arrivées », « Un négoce n'a pas encore répondu », « Fin du délai de réponse ». Profil › Notifications : les lignes « Nouveau groupé ouvert » et « Un artisan vient de s'ajouter ».
- Mots : « session », « clôture », « Clôturé », « Clôture proche » (accueil, vignette, e-mails à l'artisan, historique).
- Règle : la zone du groupé = le département de l'entreprise (remplacée par le département du chantier) ; un code SMS à chaque ajout (30 jours).

Tests qui prouvent que l'ancien n'est plus là : `apps/api/test/alertes-groupe.test.ts` (aucune alerte à l'ouverture ni à l'ajout d'un autre), `apps/api/test/groupe-version-finale.test.ts` (jamais « session » ni « clôture » dans ce que reçoit l'onglet), `apps/web/e2e-ag-v1/groupe-version-finale.spec.ts` (plus de lien « Dispo en groupé », `sansJargon` sur chaque écran).

## 27 décembre 2026 : un retour = une sortie

- Ancien supprimé : la fenêtre « Quitter la saisie ? » (« Rester », « Quitter ») de « Ma liste » ; l'étape d'historique à part de la carte du ＋ (`carteCreer`) ; la saisie vide rouverte par le retour après la création d'une liste.
- Test : `apps/web/e2e/un-retour-une-sortie.spec.ts`.

## 27 décembre 2026 (soir) : achats groupés, les derniers points

Ancien supprimé :

- « Rien n'est commandé ici : tu appelles le négoce. » sous « Commander » (écran « Tes prix »).
- La feuille « Commander chez X » : « Appelle ou écris au négoce, et donne-lui ta référence », « Appeler », « Écrire au négoce », « J'ai commandé chez le négoce », « Tu commandes chez le négoce, sur ton compte… », « C'est ton négoce : appelle-le comme d'habitude… ».
- « Commandé. Merci ! » et la phrase « Merci ! Ça nous aide à mesurer… » (`PHRASE_COMMANDE_DECLAREE`).
- La route `POST /v1/ag/besoins/:id/commande-declaree` et `declarerCommande` (une commande déclarée sans rien envoyer au négoce) ; `peutDeclarerCommande`. Test : la route répond 404 (`apps/api/test/sessions-achats-groupes.test.ts`).
- « Commander » sur une réponse partielle d'un négoce.
- Le code SMS dispensé 30 jours par compte (`telephoneVerifieLe` lu par `recent`) : remplacé par la dispense par appareil.
- La phrase « Tes négoces consultés aussi : … » et « Aucun de tes négoces n'est consulté. » ; « Livraison : <lieu> » sous le nom d'une part.

## 27 décembre 2026 (soir) : « Installer », le plus direct possible

Ancien supprimé :

- Android : la feuille intermédiaire « Mobiiz sur ton écran d'accueil » avec son bouton « Installer Mobiiz » quand « Installer » est touché (elle ne reste que pour la proposition automatique après la première action).
- iPhone Safari : la feuille aux deux étapes écrites (« Partager, dans la barre de Safari… », « Choisis Sur l'écran d'accueil (fais défiler si besoin) ») et « J'ai compris ».
- iPhone Chrome, Firefox et autres : leurs guides propres (« à côté de l'adresse, en haut », « le menu de Firefox », « Ouvre … dans Safari » en étapes).
- La croix de la carte comptée comme un « Plus tard » (7 jours, plus jamais après trois) ; son nom « Plus tard ».

## 27 décembre 2026 (nuit) : commander quand il manque des prix

- Ancien supprimé : le refus `offre_partielle` de la commande d'un groupé et la phrase « Il manque des prix : vois avec ce négoce avant de commander. » ; hors groupé, la phrase « N lignes non chiffrées : elles ne sont pas dans la commande. » et le retrait de ces lignes du bon de commande. Test : API `sessions-achats-groupes` (une réponse partielle se commande), `demande-perso-recentrage` (« prix à confirmer »).
## 27 décembre 2026 : quantitatif conversationnel, un seul écran

- Écrans supprimés : la discussion des questions (« Encore N questions », carte des habitudes, carte « Suggestions »), « Ce que j'ai compris », la dictée à relire, l'écran « Calcul », le mode conversation à part. Remplacés par la conversation du chantier et son tableau en direct.
- Questions supprimées : zone de vent, exposition, recouvrement des tuiles canal, pose des crochets de gouttière, qualité de l'ardoise (elle se choisit sur sa ligne), façonnage obligatoire.
- Phrases supprimées : « les oublis, ça arrive », « je ne peux pas », « il me faut absolument ».
- La voix qui décidait (son modèle appelait un outil et reformulait) : elle ne fait plus qu'écouter et lire.
- Tests des écrans disparus : `e2e/deux-parcours.spec.ts`, `e2e/recette-profils.spec.ts`, 34 parcours de `parcours-artisan` et `assistant-mobiiz`. Remplacés par `e2e/conversation.spec.ts`, `packages/domain/test/conversation-*.test.ts`, `apps/api/test/conversation-un-seul-chemin.test.ts` et les 149 cas du banc.
- La réponse de Mobiiz lue par le modèle de conversation vocale (il en ajoutait) : remplacée par une voix de lecture, qui ne dit que le texte écrit (`lecteur-voix.ts`) ; l'ancienne lecture ne reste qu'en secours, si la nouvelle est en panne.

## 27 décembre 2026 (soir) : la voix, dernières corrections

| Ancien | Remplacé par | Preuve |
|---|---|---|
| La patience d'un chantier raconté gardée toute la conversation | 0,6 s de silence après une question | e2e `barre-vocale.spec.ts`, « le rythme suit la conversation » |
| Une réponse courte mal entendue oubliée sans un mot | « C'est à moi que tu parles ? » | e2e `barre-vocale.spec.ts`, « mal entendue » |
| Faîtage, égout et rives acceptés en longueurs toutes faites après « je façonne » | Feuilles de zinc | domaine `conversation-un-tour` |
| Les mètres de la gouttière affichés sur des naissances sans nombre | La case jaune « nombre ? » seule | domaine `conversation-un-tour` |

## 27 décembre 2026 (soir) : la conversation, passe sans dépense

| Ancien | Remplacé par | Preuve |
|---|---|---|
| La première phrase redemandée par le téléphone (`/v1/voix/phrase`) une fois écrite | Son envoyé par le serveur avec la phrase ; l'ancien chemin reste pour les phrases suivantes et en secours | API `voix-avec-la-phrase` |
| Le son d'une question refait à chaque fois | Gardé (table `voix_phrase`, 150 au plus) | API `voix-avec-la-phrase` |
| 0,6 s de silence après une question | 0,42 s | e2e `barre-vocale` |
| Une phrase illisible oubliée en silence, ou redemandée une fois par minute seulement | « Je n'ai pas bien entendu. Tu me le redis ? » | e2e `barre-vocale`, « mal entendue » |
| Une surface incohérente calculée telle quelle | Confirmée en une phrase | domaine `mots-entendus` |
| « Confirme ton e-mail » avant toute conversation | 3 analyses offertes, limitées par appareil et par jour | API `offres-quotas` |
| « Redis-le-moi » sans fin quand le crédit d'IA est vide | « Mobiiz est momentanément indisponible, réessaie plus tard. » et une alerte à l'admin | API `credit-ia-epuise` |

## 27 décembre 2026 (nuit) : l'ancien cerveau retiré du serveur

| Ancien supprimé | Remplacé par | Preuve |
|---|---|---|
| `POST /v1/quantitatifs/:id/dire`, `POST /v1/quantitatifs/dictee/au-propre`, `POST /v1/quantitatifs` avec `dictee` | `POST /v1/quantitatifs/parler` | API `ancien-cerveau-supprime` |
| Le cerveau à outils et la compréhension (`CerveauService`, `ComprehensionService`, leurs appels et leurs doubles, `AI_COMPREHENSION_MODEL`) | `ConversationIa` ; les droits dans `DroitsDeLaConversation` | API `ia-indisponible-plafond-visible` |
| Les boutons du contrôle avant l'envoi par `/dire` | `/parler`, bouton touché : aucun appel IA (`lib/parler.ts`) | API `fiche-chantier-conversation`, « doublon » |
| La relance guidée (« trois réponses à côté »), la réponse du code aux messages hors sujet du chantier | « Je sais pas » laisse la question aussitôt ; la consigne du cerveau ramène à la liste | API `conversation-un-seul-chemin`, `conversation-bridee` |
| Prompt `fiche_chantier`, format `comprendre-ia.ts` | `conversation/consigne.ts` | domaine `vocabulaire-couvreur` |
| Le faux couvreur et ses relais (`couvreur-api.mjs`, `banc-vraie-ia.mjs`, `faux-couvreur-rejeu.mjs`, `relais-cerveau.mjs`, `cerveau-cli.ts`) | `scripts/banc-conversation.mjs` | workflow « Vraie lecture », case conversation |

Encore dans le domaine, plus appelé par l'application : `cerveau/cerveau.ts` et `ia/prompts/dictee.ts` (des bancs du domaine rejouent leurs règles avec eux).

## 27 décembre 2026 (nuit) : examen final du quantitatif

| Ancien supprimé | Remplacé par | Preuve |
|---|---|---|
| Une pièce « à confirmer » ou « en attente » chiffrée (tuiles de rive 106 + 106) ou redemandée (la noue, deux fois) | Ligne « … (à confirmer) » sans quantité, jamais demandée ni proposée | domaine `examen-final-27-decembre` (tests 1 et 2) |
| Les pointes de volige toujours à 2 par appui ; la consigne collée au nom (« Volige 18x200 espacement fermettes 60 cm, 3 pointes… ») | Le nombre dit (`param:pointes_par_volige`), nom propre | même test (test 4) |
| « Rampant 6,10 m » lu 6 m ; « 140 m² » dit à la place de 140,4 | La virgule gardée ; la surface exacte | même test (tests 1, 2, 5) |
| Faîtage terre cuite en double (faîtières + « Faîtage 17 m ») ; « Souche de cheminée » en plus de l'abergement | Une seule ligne | même test (test 2) |
| « Combien de m² de volige ? » sous des tasseaux ; « Bobines ? » en plus des bacs ; ⓘ « Bacs de 650 mm, par défaut » quand 650 est dit ; raccord « compatible zinc à tasseaux » | Volige = surface du toit ; bobine seule ; aucune ⓘ ; un raccord sans « compatible » | même test (tests 4 et 5) |
| « Tuiles de rive gauches (Tuiles) = 110 m² », « Liteaux 27×40 (Liteaux) », doublons « Tuiles de rive », « Fixation des tuiles » | « Tuiles de rive gauches = ? », manque : modèle | même test (test 3) |
| Aucune réponse à « si la pente pose problème, tu me le dis » | `PHRASE_SANS_CONTROLE`, une fois | même test (test 5) |
| « Tuiles de rive gauches (Tuiles) · 110 m² » dans la liste et le PDF ; « Tuiles de rive » et « Fixation des tuiles » en double | Le nom seul, sans la surface du toit, une fois | même test (test 3), `passe-fin-25-decembre` |
| Un zinc « naturel 0,65 à tasseaux » rangé en joint debout ; « (autre côté) » en seconde ligne ; une ligne « (à contrôler) » tirée de la pente ; « 4 m ou 5 m ? » sur la noue en attente ; « Raccord pour quelle couverture ? » sur des tuiles plates | Tasseaux ; une seule rive ; aucune ligne ; aucune question | même test (« second passage ») |

## 28 décembre 2026 : une analyse offerte = un chantier commencé

| Ancien supprimé | Remplacé par | Preuve |
|---|---|---|
| Le décompte par document et par photo d'un compte gratuit (`countBillable`, `scansFaits`, `analysesFaites`), et celui, à part, des comptes sans e-mail confirmé | Un seul décompte, les chantiers commencés avec l'IA (`chantiersCommences`), le même pour les deux | `un-chantier-commence-se-finit.test.ts`, `offres-quotas.test.ts` |
| L'IA coupée au milieu d'un chantier dès la 3e analyse prise | Refus au seul démarrage d'un 4e chantier | mêmes tests |
| « Tu as utilisé toutes tes analyses IA du mois » dit à un compte gratuit | « Tes 3 analyses offertes sont utilisées. Tes chantiers commencés vont jusqu'au bout… », bouton « Passer à Pro » | mêmes tests |

## 28 décembre 2026 : le quantitatif stable

Ancien supprimé :

- Le geste `ajoute` (ligne en texte libre) pour le vrai cerveau du couvreur : retiré de sa consigne (version 6), refusé par le code s'il l'écrit quand même (`structure`, `appliquerLesGestes`). Test : domaine `quantitatif-stable-28-decembre` (« une ligne libre du vrai cerveau est refusée »).
- Les lignes de consigne écrites par le cerveau (« Rampant 6 m », « Je façonne », « Chantier à Paimpol », « Chevrons entraxe 60 cm ») : remplacées par le geste `chantier`.
- Les lignes sans article (« Souche de cheminée », « Fermettes espacées de 60 cm », « Accessoires de finition ») : plus jamais dans la liste.
- Une feuille de zinc par cheminée quand les dimensions ne sont pas dites (règle du 24 décembre) : remplacée par « N abergements de cheminée, dimensions à préciser ».
- L'écran sous-toiture compté seulement à la surface + 10 % quand le toit est dit par ses côtés : remplacé par les lés entiers.

## 31 décembre 2026 : passe « peut-on faire mieux ? » (quantitatif)

Ancien supprimé :

- Le premier façonnage dit qui restait pour toujours (`??=` sur `param:faconnage`) : le dernier dit l'emporte.
- « Surface du toit ? » posée (deux fois) quand l'artisan donne sa surface au sol.
- Le rampant d'un second toit en zinc redemandé alors qu'il venait d'être dit.
- « Gouttière · 34 m » sans longueurs après « je sais pas » au modèle.
- Les lignes vides « Feuilles de zinc · ? », « Pattes de fixation zinc » (à chiffrer) et « Fixations des tasseaux · ? » d'un toit à tasseaux.
- Le solin au mortier pris pour un solin zinc ; le rang d'égout posé comme des ardoises à la pièce ; le closoir posé en « autre ».
- La longueur du faîtage comptée deux fois quand le closoir est dit avec lui.
- Le second appel au cerveau pour « souche », « versant », « rampant », « développé », « pan », « pente ».

## 1er janvier 2027 : 10 sur 10 au banc (quantitatif)

Ancien supprimé :

- « Il est en quoi : ardoise, tuile, zinc ? Et quelle surface ? » sans bouton (`parler.ts`) : remplacée par la question à boutons du débutant.
- « Gouttière dév. 25 » sans matière.
- Le second toit créé quand l'artisan précise l'aspect, l'épaisseur ou le format du premier.
- « Je façonne » deviné par le cerveau quand l'artisan ne l'a pas dit (refusé par le code).
- « Feuilles de zinc = 0 pièces » pour une cheminée dont la taille est dite.
- « Sortie de toit : sur quelle couverture ? » sur un chantier en bac acier.
- L'attendu allégé du cas T23 (31 décembre 2026) : l'ancien attendu (des feuilles de zinc) est remis, le code y répond.

## 1er janvier 2027 : nettoyage du code mort (passe avant lancement, étape 4)

Aucun comportement, prix, règle ni design changé : seulement du code que plus rien n'importait ni n'appelait (preuve : recherche du nom dans tout `apps/` et `packages/`, tests compris, puis compilation et suites vertes).

Ancien supprimé :

- Fichiers du site : `components/fil-du-chantier.tsx` (le fil de pièces et de notes d'un chantier, jamais affiché), `components/reprendre.tsx` (`CartesReprendre`, remplacée par « Reprendre : … » de l'accueil), `lib/date-session.ts` (`useDateSession`), `lib/ordinateur.ts` (`useOrdinateur`, en double dans la messagerie et l'éditeur).
- Données de test du moteur jamais lues : `test/devis-reels/electricite-plomberie-7954.ts`, `piscine.ts`, `platrerie-lezardrieux.ts`, `test/support/devis-synthetique.ts`.
- Site, composants et fonctions sans appelant : `BoutonDecouvrir` (`acces-demo.tsx`), `CarteAchat`, `LigneZone` (`ag-v1-commun.tsx`), `PHRASES_REFLEXION`, `Puce` (`chat-mobiiz.tsx`), `DemoCard`, `InviterCollegue`, `creerAvecLaMemeCle`, `offerFacts`, `ItemForm`, `SketchPicker`, `SketchHandlers` (l'ancienne fiche « Modifier l'article » et son croquis), `Proof` (`takeoff-view.tsx`), `Eyebrow`, `Avatar`, `CarteAction`, `doubtText`, `TRIBUNAL`, `useSitePayant`, `ConversationResume`, `departementValide` ; dans `lib/ag-v1.ts` : `lotPrincipal`, `FILTRES_V1`, `PHOTOS_ARTICLE`, `photoArticle`, `heureCourte`, `dansNJours`, `DELAI_MIN_JOURS_AG` ; dans `lib/discussion-chantier.ts` : `useDiscussionDuChantier`, `useFicheDuChantier`, `FicheDuChantier`, `ORIGINE_EN_MOTS`, `valeurDite`, `avantLeFil` ; dans `lib/exemple.ts` : `devis`, `commande` (« 3 palettes d'ardoises », « Clôture dans 9 j »), `lot`, `offre` (« −12 % ») de l'exemple, jamais affichés.
- Styles sans usage : `.micro-pulse` (`globals.css`), `.mzo-rodage` (`onboarding.css`).
- Serveur : `ETIQUETTE_CONVERSATION`, `ContexteDuDouble`, `DOMAINE_FACTICE`, `dateLimiteParDefaut`, `PIED_MAIL_NEGOCE`, `RULE_49_9`, `etatsDuChantier`.
- Réglages du serveur lus par personne (variables d'environnement et champs de la configuration) : `FACTURE_TVA_POURCENT`, `REPONSES_DOMAINE`, `SEUIL_LIGNE_GROUPABLE`, `SEUIL_ANONYMAT`, `SEUIL_VOLUME_MIN`, `PRIX_REPERES`, `DELAI_REPONSE_NEGOCE_JOURS`, `ALERTES_ACHATS_GROUPES_JOUR`, `COMMISSION_LANCEMENT`, `COMMISSION_LANCEMENT_PREMIERS`, `COMMISSION_DEFAUT`, `VALIDATION_ADMIN_OFFRES`, `DELAI_VALIDATION_ADMIN_HEURES`, `DELAI_COMMANDE_JOURS`, `EXCLUSION_MOIS`, `RECONFIRMATION_GROUPE`, `SEUIL_SUGGESTION`, `DELAI_LIVRAISON_JOURS` (anciens groupés d'octobre et de novembre), et le champ `accesDemo`. Une de ces variables encore posée chez Vercel est maintenant ignorée (avant : lue, vérifiée, puis jamais utilisée) ; elles peuvent être retirées des projets Vercel. Retirées aussi de `playwright.config.ts` et de `coeur-metier-ecarts.test.ts`.
- Moteur (hors `conversation/`, `lecture/`, `referential/`, `cerveau/`, `packs/`, non touchés) : `BOUTON_CONTINUER`, `LIEN_PAS_MAINTENANT`, `CHAMPS_APPRIS`, `PARTICIPATION_ACTIVE`, `LIBELLES_ETAT_LIGNE`, `commandeAvantLe`, `ReglageAlertes`, `deMois`, `LIBELLES_BUT`, `relanceDue`, `blocLienChiffrageListe`, `mailRelanceDemandePerso`, `phraseLignesManquantes`, `DELAI_REPONSE_JOURS`, `RayonKm`, `RAYONS_KM`, `RAYON_MAX_KM`, `nomSecteur`, `FenetreLivraison`, `enPourcent`, `leNom`, `auNom`, `SEUIL_INHABITUEL_M2_DEFAUT`, `CodeComparaison`, `ApercuFamille`, `HEURE_CLOTURE_UTC`, `eurosHt`, `phraseNegoceSilencieux`, `phraseNegoceHorsDelai`, `phraseNegoceNonParti`, `smsNegoceGroupe`, `PHRASE_PAS_ASSEZ`, `phraseEconomieGroupe`, `domaineDe`, `dureeJours`, `peutEcrire`, `EtatConversation`, `estCouleur`, `DEPARTEMENTS_ZONE_MAX`, `CompanionRule`, et les constantes locales devenues inutiles.
- Dépendances du site jamais importées : `@fontsource-variable/bricolage-grotesque` (le fichier de police utilisé est dans le dépôt, `app/(public)/polices/`) et `@fontsource/instrument-serif`.
- Imports inutilisés du site et du serveur ; commentaires périmés (« Pro 29 € HT et Pro Max 49 € », « à vie », « Bricolage Grotesque » pour les titres de l'appli).

Gardé par doute (à trancher) :

- `components/landing-lecture.tsx` (`LectureAnimee`) : plus importé, mais `decouvrir/landing.tsx` dit « les composants restent » ; ses styles sont dans `landing.css`.
- `cerveau/cerveau.ts` et `packs/` : quelques exports sans appelant (`filDeLaConversation`, `packParId`…), gardés (bancs du domaine, multimétier en pause).
- 83 classes de `decouvrir/premium.css` et 5 de `landing.css` que le code ne cite plus ; 63 images de `public/` (3,3 Mo) dont le nom n'apparaît pas tel quel (souvent construites par modèle : `landing/v3` à `v5`, `onboarding/*-pc-*`).
- Les routes du serveur : aucune retirée (un lien d'e-mail ou une tâche planifiée peut encore les appeler).
- `MODE_REGROUPEMENT` encore posé par deux tests du serveur, lu par personne ; `@vitest/coverage-v8` (outil documenté).
- Les imports inutilisés des tests du moteur.
## 1er janvier 2027 : recette négoce (passe complète avant lancement)

Ancien supprimé :

- Les liens personnels du négoce dans la copie « Envoyés » de l'artisan (lien de la demande, « Confirmez la commande », lien d'accès à l'espace négoce, « Ne plus recevoir ces e-mails ») : plus gardés à l'envoi, retirés à l'affichage pour les copies d'avant (Envoyés, fil du négoce, export des données). Test : API `recette-negoce-1er-janvier` (1 et 3).
- Le nom du bon de commande affiché sans pouvoir l'ouvrir : le PDF gardé s'ouvre.
- Un prix unitaire hors d'échelle enregistré sans question (page de la demande, « Saisir mes prix »).
- Sur `/negoce/connexion` : « L'union fait la force. », les liens « Tarifs », « Revoir la démo », « Accès négoce » et « Se connecter » (la connexion des artisans) ; l'option `negoce` de `EnteteVitrine` ; l'aperçu de partage hérité du site des artisans sur les pages négoce.
- La tuile « Taux de réponse » de l'espace négoce et le champ `tauxReponse` de `GET /v1/negoce/resultats` ; le second calcul d'une réponse (prix saisis seulement).
- La question et le refus d'un négoce acceptés sur une demande close ; les prix, le devis et la question acceptés après « C'est réglé » ; le message « La demande est close : la date de besoin est passée. » affiché quelle que soit la cause (la phrase vient maintenant du serveur).
- Le bref du chantier entier et l'objet « demande de prix couverture » dans la demande triée d'un négoce spécialiste qui ne reçoit pas ces lignes.
## 1er janvier 2027 : recette artisan (B1, G1 à G9)

Ancien supprimé :

- Le refus « Decisions remain » avec un compte de 0 (une question du calcul ouverte sans ligne bloquait tout l'envoi), affiché « Un champ n'est pas correctement rempli ».
- Un oubli accepté sans quantité présent dans les articles mais dans aucune ligne de la liste.
- Groupés, département ouvert sans article : l'écran réduit à la ligne « Ouvert : … · Bientôt : … ».
- « Ligne retirée · Annuler » en tête de la liste.
- Le retour du téléphone qui sortait du chantier, fiche d'une ligne ouverte.
- Les communes d'un code postal par ordre alphabétique (« Kerfot » d'office pour 22500).
- « L'annuaire des entreprises ne dit pas encore le nom de ce SIRET » et « C'est bien mon numéro » pour un SIRET à la clé fausse ; « Ce SIRET n'a pas 14 chiffres valides : corrige-le dans Compte. ».
- Mon site, fiche d'un chantier : les photos en bas de la fiche ; le refus de l'année affiché derrière la fiche ; « Coche la case ci-dessus » dans cette fiche.
- Le lien des pages locales vers `/inscription` (`lienInscription`).
- Tarifs : « des volumes engagés sur lesquels vous positionner ».
- Page d'accueil, « Mon métier est-il concerné ? » : « ta liste saisie à la main, l'envoi à tes négoces et ton site marchent déjà. Inscris-toi… ».
- Notifications : « Reconfirmation, offre et échéances » ; « Missions » affichée pendant le chargement, Mission coupée.
- « E-mails Mobiiz » : « Conversations Missions… », « …, missions » quand Mission est coupée ; sous le logo : « tes conversations Missions ».
- Aide : « elle passe au vert », « Tout vert ? », « ta groupé ».
- Guide, écran 1 : la légende « Exemple fictif » seule sous l'image d'avant.
## 1er janvier 2027 : la souche de cheminée se demande (Greg : « en cas de doute, Mobiiz pose la question »)

Ancien supprimé :

- L'entourage de cheminée façonné, dit sans dimensions, qui restait « N abergements de cheminée, dimensions à préciser » sans jamais rien demander (règle du 28 décembre 2026) : remplacé par UNE question à boutons, « Souche de cheminée : quelles dimensions ? ». La ligne « dimensions à préciser » ne reste que le temps de la réponse.
- « Je ne sais pas » sans effet sur cet entourage : une feuille de zinc 2 × 1 m par cheminée, dite sur la ligne et modifiable.
- Test : domaine `souche-de-cheminee-1er-janvier` (la question une seule fois, plus jamais après « Je ne sais pas » ; les anciens tests `jamais-redemande-banc-7` et `conversation-un-tour` suivent la nouvelle règle).

## Ancien supprimé le 2 janvier 2027 (vérificateur indépendant)

- La surface du toit affichée à la place d'un nombre sur une ligne « modèle à préciser » (« Tuiles · 88 m² », « Crochets d'ardoise · 60 m² »).
- La seconde ligne « à faire chiffrer » d'une ligne qui attend déjà sa mesure (« Gouttière zinc demi-ronde 25 cm » et « … 25 »).
- La baguette d'étain calculée à la place des 2 baguettes écrites au devis.
- « noir » écrit à la place d'« anthracite » ; les faîtières fibres-ciment d'un faîtage écrit en terre cuite.
- « zinc naturel » écrit sur les lignes quand l'artisan a dit « zinc prépatiné ».
- La question « Quel modèle de tuile ? » après « j'ai pas encore choisi le modèle ».
- La question « Longueur de bande porte-solin ? » pour un solin au mortier compté « au lot ».
- Test : `baticlair/packages/domain/test/verificateur-2-janvier.test.ts`.

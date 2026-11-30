# Anciens chemins : l'audit du 29 novembre 2026

Demande de Greg (capture iPhone du 29 novembre, 17 h) : l'écran « Coche les articles à acheter avec d'autres artisans »
proposait des tuiles HP10 et une gouttière dév. 25 « À préciser ». C'était l'ancien groupé, contraire aux décisions.

Cause : le groupé par sessions ne s'appliquait que dans un département où une famille était déjà activée. Ailleurs (donc
partout aujourd'hui, toutes les familles étant en pause), l'ancien groupé libre reprenait la main.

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

## À faire trancher par Greg

1. **Production : le réglage `ACHATS_GROUPES_V1` est coupé par défaut.** Sans lui, l'onglet Groupés montrerait les TROIS
   anciens groupés (regroupement « humain », commande du mois, regroupement par lots). Proposition : l'allumer au
   lancement (ajouté à `MISE-EN-PROD.md`), puis supprimer pour de bon ces anciens modules, leurs pages, leur admin
   (Admin › Pilotage › achats groupés) et leurs tests (la série « lots »). C'est un gros retrait : je le fais sur ton accord.
2. **Données du site de test** : d'anciens achats libres (V1 et octobre) peuvent rester en base. Ils ne sont plus
   proposés ; leurs participants les voient encore jusqu'au bout. Les supprimer demande ton accord.
3. **Peinture** : le catalogue des sessions compare au mille, à la pièce, au mètre ou au m², jamais au litre. La peinture
   ne peut donc pas entrer dans un groupé (l'ancienne « peinture en achat groupé » est de fait arrêtée).
4. **`/cgu` publiée (27/10/2026)** affiche encore 49 € : texte juridique, la discussion « Sécurité » s'en charge.
5. **Dictée dans la zone de question du quantitatif** : la décision du 27 novembre a remis la dictée normale dans la case.
   Si tu veux la retirer, c'est la discussion du banc d'essai (questions du quantitatif).
6. **« Mon site » sur ordinateur** : l'aperçu reste à droite pour toutes les rubriques (« ordinateur inchangé », 29
   novembre). À garder ?

## Règle permanente (COORDINATION.md)

À chaque changement de règle : chercher et supprimer tous les anciens chemins (écrans, boutons, liens, e-mails, routes,
tâches planifiées, admin), le prouver dans le compte rendu par une liste « Ancien supprimé », et un test vérifie que
l'ancien n'est plus accessible.

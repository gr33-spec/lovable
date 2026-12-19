# Achats groupés par sessions (29 novembre 2026)

Demande de Greg : « QUATRE SUJETS », point 1. Ce qui est codé, sur la branche de test seulement.

## Le principe

- Une session par famille (ardoise, bois…) et par département, tous les 15 jours par défaut (7, 15 ou 30 jours au choix).
- Un seul groupement par référence, département et session. Rejoindre ne demande aucune reconfirmation.
- Minimum : 2 artisans différents par FAMILLE. Atteint : toutes les références de la famille partent, même celles d'un
  seul artisan. Pas atteint : le besoin passe à la session suivante, avec un message clair.
- Les artisans restent anonymes entre eux ; le volume total ne se dit qu'à partir de 3 entreprises (règle existante).
- À la clôture, les quantités sont figées : on ne les modifie plus, on peut toujours retirer son besoin.

## Les négoces

- L'artisan invite ses négoces (son carnet). Un négoce invité par plusieurs artisans reçoit UNE demande ; Mobiiz garde
  qui l'a invité. L'annuaire complète la liste, 8 négoces au plus par session.
- Le négoce répond par un lien sécurisé, sans compte : SIRET, prix HT par référence, conditionnement, disponibilité,
  livraison (frais, franco, retrait), validité, total, devis PDF obligatoire, case de conformité. Il lit d'abord ce
  qu'il doit savoir (pas de volume garanti, désistements possibles, son offre peut être montrée aux artisans qui l'ont
  invité).
- Délai : 3 jours ouvrés (jours fériés comptés), relance automatique à mi-délai, une fois, aux seuls silencieux.

## La comparaison et la transmission

- Le code compare : coût global = prix × quantités + frais par livraison. Un prix ou des frais manquants ne valent
  jamais 0 : l'offre est incomplète et n'est jamais retenue. Un total qui ne colle pas au détail est signalé.
  Deux offres du même SIREN sont signalées.
- Au lancement, l'admin valide à la main (ou « Aucune offre complète : prévenir les artisans »).
- Chaque artisan reçoit SON offre (ses quantités, sa livraison ou son retrait, la référence Mobiiz) et, s'il les a
  invités, les offres des autres négoces pour comparer. E-mail : « Bonne nouvelle ! Ton offre groupée Mobiiz est
  disponible. »
- « J'ai commandé ✓ » est facultatif et compté dans l'admin. Aucune commande ni aucun paiement ne passe par Mobiiz.

## L'admin, sans code

Admin › « Achats groupés : catalogue et sessions » (`/admin/sessions-groupees`) :
- Catalogue : par métier, des familles (départements, rythme, minimum, pause ou activation, effet à la prochaine
  session), leurs références avec l'unité de comparaison, et l'aperçu de ce que voit l'artisan.
- Sessions : groupements, négoces consultés, offres comparées, PDF, écarter, valider. « Clôturer maintenant » et
  « Fin du délai maintenant » sont des gestes d'essai, refusés en production.
- Réglages : accès gratuit (par défaut) ou réservé au Pro, délai des négoces, nombre de négoces au plus.

## Ce qui attend Greg

- Valider le catalogue de départ (`catalogue-de-depart.md`) : les familles sont EN PAUSE tant qu'il ne les active pas.
- Avocat : conditions négoces (changement majeur) et CGU.
- Durée de conservation des offres et des PDF (registre RGPD, ligne 26, proposée, non appliquée).

Tests : domaine `sessions-groupees.test.ts` ; serveur `sessions-achats-groupes.test.ts` ; parcours
`e2e-ag-v1/sessions-groupees.spec.ts` (iPhone SE, Android, ordinateur).

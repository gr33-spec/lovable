# Brancher Stripe (le vrai paiement)

> **À JOUR AU 15 NOVEMBRE 2026 (nouveaux tarifs de Greg).** Les formules sont maintenant **Pro** (29 € HT par mois, 290 € HT
> par an) et **Pro Max** (49 € HT par mois, 490 € HT par an). Quatre prix sont à créer chez Stripe (aucun ne l'est sans
> l'accord de Greg) et à poser dans ces variables, aux noms NEUFS : `STRIPE_PRIX_PRO`, `STRIPE_PRIX_PROMAX`,
> `STRIPE_PRIX_PRO_ANNUEL`, `STRIPE_PRIX_PROMAX_ANNUEL`. Les anciennes variables `STRIPE_PRICE_ID_ESSENTIEL`,
> `STRIPE_PRICE_ID_PRO` et leurs versions `_ANNUEL` ne sont plus lues : un ancien prix (19,90 € ou 39,90 €) ne peut plus
> être facturé. Le passage au prorata va de Pro à Pro Max. Le reste de ce document décrit la mise en place d'origine
> (Essentiel et Pro) : remplacer « Essentiel » par « Pro » et « Pro » par « Pro Max », avec les nouveaux montants.

Aujourd'hui, le paiement est **simulé** (`PAIEMENT=simule`) : la page « Paiement (simulation) » remplace Stripe, les factures portent le préfixe `TEST`, aucun argent ne bouge. Tout est prêt pour Stripe : il n'y a rien à reprogrammer, seulement des réglages chez Stripe et dans Vercel.

**Deux formules** (Greg, 30 octobre 2026) : **Essentiel** 19,90 € HT par mois et **Pro** 39,90 € HT par mois, sans engagement (avant : mensuel 49 € et annuel 348 €). Il faut donc **deux prix** chez Stripe. Les achats groupés sont gratuits : l'abonnement n'ajoute que des analyses de devis et des scans de liste (`OFFRES`, `packages/domain/src/groupe/offres.ts`).

**Mode test fait le 30 octobre 2026** : produit `prod_VXLG94Ej0tfogm`, `STRIPE_PRICE_ID_ESSENTIEL=price_1UWGZpCccHZLYpDQRZ7JjCgp`, `STRIPE_PRICE_ID_PRO=price_1UWGZpCccHZLYpDQuAwU8byf`, posés sur la prévisualisation de la branche. Rien en mode réel.

Compte environ 30 minutes. Fais-le d'abord en **mode test** de Stripe (les clés commencent par `sk_test_`), puis refais-le en **mode réel** (`sk_live_`) le jour du lancement.

## 1. Chez Stripe

1. Crée le compte sur stripe.com au nom de **BATI INVEST** (SIRET, IBAN, pièce d'identité du gérant).
2. **Réglages → Facturation → Taxes** : crée un taux de TVA « TVA 20 % », France, **non inclus dans le prix**. Note son identifiant (`txr_…`).
3. **Les deux prix**. Le plus simple : le script, qui crée le produit « Abonnement Mobiiz » et ses deux prix (ou les retrouve s'ils existent déjà) et affiche leurs identifiants :

   ```
   cd apps/api
   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-creer-prix.mjs
   ```

   Il refuse une clé réelle (`sk_live_`) sans `--reel`. À la main, c'est **Catalogue de produits → Ajouter un produit**, nom « Abonnement Mobiiz », puis deux prix sur ce produit :
   - **19,90 € HT**, récurrent, **mensuel** (Essentiel), « Taxes : non incluses » ;
   - **39,90 € HT**, récurrent, **mensuel** (Pro), « Taxes : non incluses ».

   Note les deux identifiants (`price_…`).
4. **Réglages → Portail client** : active le portail (changer de carte, voir les factures Stripe, **résilier en fin de période**). Coche « Les clients peuvent résilier » avec « À la fin de la période de facturation ». Laisse **décoché** « Les clients peuvent changer de formule » : le passage d'Essentiel à Pro se fait dans Mobiiz (« Mon abonnement » → « Passer à Pro »), au prorata.
5. **Réglages → Facturation → Abonnements → Prorata** : laisse « Créer des prorata » (c'est le défaut). Au passage à Pro, Mobiiz demande à Stripe de facturer tout de suite le mois de Pro, moins ce qui reste du mois d'Essentiel (`proration_behavior=always_invoice`).
6. **Rappel de renouvellement** : il ne concerne plus que les anciens abonnements annuels ; Mobiiz l'envoie lui-même. Dans **Réglages → Facturation → Abonnements → E-mails**, laisse « Envoyer un rappel avant le renouvellement » décoché, sinon l'artisan reçoit deux rappels.
7. **Réglages → Facturation → Abonnements → Gestion des échecs de paiement** : 3 nouvelles tentatives sur 7 jours, puis « annuler l'abonnement ». (Mobiiz laisse de son côté 7 jours de grâce avec un bandeau rouge et un e-mail.)
8. **Développeurs → Webhooks → Ajouter un point de terminaison** :
   - URL : `https://<adresse de l'API>/v1/abonnement/stripe/webhook` (en production : l'adresse du projet Vercel `baticlair-api`) ;
   - Événements à cocher, et seulement eux :
     - `checkout.session.completed`
     - `invoice.paid`
     - `invoice.payment_failed`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
     - `charge.refunded` (le registre du parrainage note les remboursements ; Greg, 29 novembre 2026)
   - Note le **secret de signature** (`whsec_…`).
9. **Développeurs → Clés API** : copie la **clé secrète** (`sk_test_…` ou `sk_live_…`). Ne la colle jamais dans une conversation ni dans un fichier : seulement dans Vercel.

## 2. Dans Vercel (projet `baticlair-api`)

**Settings → Environment Variables**, pour l'environnement voulu (Preview pour essayer, Production pour le lancement) :

| Variable | Valeur |
|---|---|
| `PAIEMENT` | `stripe` |
| `STRIPE_SECRET_KEY` | la clé secrète (`sk_…`) |
| `STRIPE_WEBHOOK_SECRET` | le secret du webhook (`whsec_…`) |
| `STRIPE_PRICE_ID_ESSENTIEL` | le prix d'Essentiel, 19,90 € (`price_…`) |
| `STRIPE_PRICE_ID_PRO` | le prix de Pro, 39,90 € (`price_…`) |
| `STRIPE_TAX_RATE_ID` | le taux de TVA 20 % (`txr_…`) |
| `ABONNEMENT` | `on` (déjà la valeur par défaut) |

Les anciennes variables `STRIPE_PRICE_ID`, `STRIPE_PRICE_ID_MENSUEL` et `STRIPE_PRICE_ID_ANNUEL` ne sont plus lues.

Puis **Redeploy**. Sans la clé, le secret du webhook et les deux prix, l'API refuse de démarrer avec `PAIEMENT=stripe` (elle le dit dans le journal de build). En production, `PAIEMENT=simule` est refusé : personne ne peut s'abonner sans payer.

## 3. Vérifier

1. Avec les clés de **test**, ouvre l'app, « Mon abonnement ». Les deux formules sont là, Essentiel coché. « M'abonner dès maintenant » : la page de paiement Stripe s'ouvre, à 19,90 € HT.
2. Paie avec la carte de test `4242 4242 4242 4242` (date future, code 123). Retour sur « Mon abonnement » : « Abonné au mois », et une facture `F-000001` dans « Mes factures ».
3. « Passer à Pro » → « Oui, payer … » : Stripe facture le mois de Pro moins ce qui reste du mois. Quelques secondes plus tard : « Abonné Pro », et une deuxième facture (« Passage à l'abonnement Mobiiz Pro »).
4. Dans Stripe → Webhooks, chaque événement doit être en **200**. Un 403 = mauvais `STRIPE_WEBHOOK_SECRET`.
5. Échec : carte `4000 0000 0000 0341` (refusée au renouvellement) ou, dans Stripe, « Envoyer un événement de test » `invoice.payment_failed` : bandeau rouge et e-mail « Ton paiement Mobiiz n'est pas passé ».
6. Résiliation : « Résilier » puis « Oui, résilier » : e-mail de confirmation, l'accès reste jusqu'à la fin du mois payé, sans remboursement.
7. Un autre compte, **Pro** directement : 39,90 € HT, « Abonné Pro », renouvellement dans un mois.

## Ce que fait le code

- **Checkout en abonnement** (`apps/api/src/modules/abonnement/infrastructure/stripe.ts`) : le prix de la formule choisie (Essentiel ou Pro), la TVA 20 %, l'adresse de facturation et le n° de TVA de l'artisan (facultatif) demandés par Stripe.
- **Passage à Pro** : le prix de l'abonnement Stripe est remplacé par le prix de Pro, avec facturation immédiate au prorata ; la facture arrive par `invoice.paid` (`billing_reason = subscription_update`) et Mobiiz l'émet comme « Passage à l'abonnement Mobiiz Pro ».
- **La formule** de chaque événement se lit au prix de la ligne de facture ou de l'abonnement (les deux identifiants de Vercel), sinon à la métadonnée `formule` posée au Checkout.
- **Rappel d'un ancien annuel** : la tâche horaire envoie l'e-mail 30 jours avant l'échéance (réglable dans l'admin), une fois par année, même quand l'artisan a coupé les relances (il touche au paiement).
- **Webhooks signés** : la signature `Stripe-Signature` est vérifiée (HMAC-SHA256, 5 minutes de tolérance) ; un événement rejoué n'est appliqué qu'une fois.
- **Factures** : à chaque `invoice.paid`, Mobiiz émet sa propre facture au nom de BATI INVEST, numérotée sans trou (`F-000001`, `F-000002`…), avec HT, TVA, TTC, raison sociale, SIRET et adresse du client. Les factures de test gardent leur suite à part (`TEST-…`).
- **Changer un prix** : dans l'admin (réglages : prix d'Essentiel, prix de Pro) **et** chez Stripe (nouveau prix, puis `STRIPE_PRICE_ID_ESSENTIEL` ou `STRIPE_PRICE_ID_PRO`). Les CGU imposent un préavis de 30 jours aux abonnés.

## À savoir

- Stripe envoie aussi ses propres reçus si tu l'actives (Réglages → E-mails clients). Ce n'est pas nécessaire : Mobiiz envoie la facture.
- Les factures se gardent 10 ans (obligation comptable), même si l'artisan supprime son compte.

## Abonnement annuel (12 novembre 2026)

Chaque formule se paie au mois ou à l'année. L'annuel est facturé dix mois pour douze mois de service, en une fois :
Essentiel 199 € HT par an, Pro 399 € HT par an.

Deux variables FACULTATIVES portent les identifiants des prix annuels (récurrence « year ») :
`STRIPE_PRICE_ID_ESSENTIEL_ANNUEL` et `STRIPE_PRICE_ID_PRO_ANNUEL`. Tant qu'elles manquent, l'annuel est affiché mais
ne peut pas être payé avec Stripe (le serveur refuse avant tout appel) ; le mensuel n'est pas touché. En paiement simulé,
l'annuel se paie toujours (facture de la série TEST).

Créer ces deux prix (en mode test d'abord), puis poser les deux variables, demande l'accord de Greg : rien n'est créé ni
modifié chez Stripe par le code ou par un script.

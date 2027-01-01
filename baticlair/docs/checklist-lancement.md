# Checklist de lancement de Mobiiz

Écrite le 1er janvier 2027, à partir du code de la branche de test (pas seulement des docs).
Pour toi, Greg : ce que tu dois faire toi-même pour passer du site de test à la production, dans l'ordre.
Aucune valeur de clé n'est écrite ici, et aucune ne doit l'être, ni ici ni dans une discussion.

Le détail pas à pas de chaque console reste dans `docs/groupe/MISE-EN-PROD.md` et `docs/groupe/STRIPE.md`.
Cette page est la liste courte, vérifiée dans le code.

Les deux projets Vercel : **baticlair-api** (le moteur) et **baticlair** (le site).
Toutes les variables se posent dans Vercel, Settings, Environment Variables, environnement **Production** seulement.

---

## À corriger avant (par Claude Code, pas par toi)

> **1. Le prix Pro Max est exigé alors que Pro Max est masqué.**
> Avec `PAIEMENT=stripe` en production, l'API refuse de démarrer sans `STRIPE_PRIX_PROMAX`
> (`apps/api/src/platform/config/config.ts`, ligne 574). Et même en dehors de ce refus, sans ce prix tout Stripe est
> coupé, Pro compris (même fichier, ligne 657 : la configuration Stripe vaut « rien » s'il manque).
> Tant que ce n'est pas corrigé : il faut créer un prix Pro Max chez Stripe et poser `STRIPE_PRIX_PROMAX`, même s'il
> ne sera jamais vendu (`PRO_MAX` reste absent, donc Pro Max reste masqué et refusé au paiement).

> **2. Supprimer son compte ne résilie pas l'abonnement chez Stripe.**
> `DELETE /v1/me` efface le compte et la ligne d'abonnement en base (`apps/api/src/modules/privacy/infrastructure/account-data.ts`,
> lignes 90 à 120), sans aucun appel à Stripe. La carte continuerait d'être prélevée. Les CGU (article 15.6) disent
> le contraire : « La suppression met fin à l'abonnement ». À corriger avant d'ouvrir le paiement réel.
> Détail dans `docs/rgpd-constat-2027-01-01.md`, écart 1.

> **3. La sauvegarde prévient encore l'API du site de test.**
> `MOBIIZ_API` vaut l'adresse de l'API de test dans `.github/workflows/sauvegarde-base.yml` (ligne 47) et
> `.github/workflows/veille-sauvegarde.yml` (ligne 25). À passer sur l'API de production le jour J (étape 14).

> **4. `main` se met en ligne sans attendre les vérifications.**
> Dans les deux `vercel.json`, seule la branche de test est réglée (`git.deploymentEnabled`) : `main` n'y figure pas,
> donc Vercel la met en ligne à chaque poussée, sans attendre que GitHub soit vert. Le job « mise en ligne seulement
> si tout est vert » de `.github/workflows/ci.yml` (ligne 225) ne vaut que pour la branche de test.

---

## Les étapes, dans l'ordre

### Avant le jour J

**1. Vercel en offre payante (Pro)**
- Où : Vercel, équipe gr33-spec, Settings, Billing.
- Quoi faire : vérifier que l'équipe est en Pro, et régler une limite de dépense.
- Pourquoi : `apps/api/vercel.json` a 13 tâches planifiées, dont une toutes les 5 minutes
  (`/v1/internal/notifications-messages`). L'offre gratuite n'accepte qu'une exécution par jour et interdit l'usage
  commercial.
- Comment vérifier : la page Billing dit « Pro ».

**2. Base de données de production (Neon)**
- Où : console Neon.
- Quoi faire : prendre l'adresse de connexion de la branche de production, avec un mot de passe neuf. La poser dans
  `DATABASE_URL` (projet baticlair-api).
- À savoir : les migrations se jouent toutes seules à chaque mise en ligne de l'API (`prisma migrate deploy`, dans la
  commande `vercel-build`). Rien à lancer à la main.
- Poser aussi `BASE_PRODUCTION_HOTE` (l'identifiant « ep-… » de la base de production) dans l'environnement
  **Preview** : le site de test refusera alors de démarrer s'il pointe par erreur sur la base de production.
- `BASE_TAILLE_MAX_MO` : la place accordée à la base, en Mo (512 par défaut, l'offre gratuite de Neon). Une alerte
  part à 70 %. À monter si tu prends une offre Neon payante.
- Comment vérifier : après la mise en ligne, `https://<ton API>/v1/health` dit que la base répond.

**3. Les secrets de l'application (projet baticlair-api)**

Chacun est une suite au hasard que tu fabriques toi-même (commande `openssl rand -base64 32`) :
- `AUTH_SECRET` : signe les sessions et les liens. Obligatoire, 32 caractères au moins, sinon l'API ne démarre pas.
- `CRON_SECRET` : le mot de passe des tâches planifiées. **Sans lui, aucune tâche de nuit ne tourne** (purges RGPD,
  rappels, achats groupés) : le code les refuse toutes.
- `CHIFFREMENT_CLE` : chiffre les fichiers gardés en base. Facultative, mais si tu la poses, **garde-en une copie
  hors de Vercel** : perdue, les fichiers sont illisibles.
- Comment vérifier : le lendemain, dans Vercel, onglet Cron Jobs, les tâches répondent 200.

**4. L'IA (Anthropic)**
- Où : console Anthropic.
- Quoi faire : créer une clé « production », recharger le crédit, régler un plafond de dépense mensuel chez Anthropic.
  La poser dans `BATICLAIR_ANTHROPIC_KEY` (lue avant `ANTHROPIC_API_KEY`).
- Rien d'autre à poser : le modèle (`AI_EXTRACTION_MODEL`, `CONVERSATION_MODEL`, `AI_ASSISTANT_MODEL`) a ses
  valeurs par défaut dans le code, et `ASSISTANT_IA` est allumé par défaut.
- Comment vérifier : `/v1/health` (connecté) dit le nom de la variable lue ; un vrai devis se lit.

**5. La voix (OpenAI)**
- Où : console OpenAI.
- Quoi faire : créer une clé, régler un plafond de dépense chez OpenAI, la poser dans `OPENAI_API_KEY`.
- Sans cette clé : pas de conversation à voix haute, le reste marche.
- Plafonds côté Mobiiz (voir étape 18) : `VOIX_PLAFOND_EUR` et `VOIX_GRATUIT_EUR`.
- Comment vérifier : le micro jaune répond à voix haute.

**6. Les e-mails (Resend)**
- Où : console Resend.
- Quoi faire :
  1. vérifier le domaine d'envoi mobiiz.fr (Resend donne les lignes SPF et DKIM à poser dans les DNS) ;
  2. créer une clé d'envoi, la poser dans `RESEND_API_KEY` ;
  3. poser `EMAIL_DOMAINE` (le domaine) ; l'expéditeur devient « Mobiiz <contact@…> » (`EMAIL_EXPEDITEUR` vaut
     « contact » par défaut) ;
  4. créer le webhook des e-mails reçus (événement `email.received`) vers `https://<ton API>/v1/webhooks/resend`,
     et poser son secret de signature dans `RESEND_WEBHOOK_SECRET`. Sans ce secret, le webhook reste fermé : les
     réponses des négoces et contact@ n'arrivent pas dans Mobiiz ;
  5. `CONTACT_RENVOI_VERS` : la boîte qui reçoit ce qui est écrit à contact@ (par défaut, la première adresse de
     `GROUPE_ADMINS`).
- Ne **pas** poser en production : `EMAILS_AUTORISES`, `EMAIL_REDIRECTION` (réservés au site de test, ignorés en
  production).
- `REPONSES_DOMAINE` : n'est plus lu par aucun module (seulement déclaré dans la configuration). Rien à poser.
- Comment vérifier : une inscription reçoit son e-mail de confirmation ; un e-mail écrit à contact@ arrive dans ta
  boîte ; un e-mail d'essai passe SPF, DKIM et DMARC (en-têtes du message reçu).

**7. Les SMS des achats groupés (Brevo)**
- Où : console Brevo.
- Quoi faire : créer une clé API, acheter des crédits SMS, faire valider l'expéditeur « Mobiiz ». Poser la clé dans
  `BREVO_API_KEY`.
- **Obligatoire pour le groupé** : en production, sans clé, le code refuse d'envoyer un code
  (« La validation par SMS n'est pas encore ouverte »), donc personne ne peut participer à un achat groupé.
- Ne jamais poser `CODE_SMS_GROUPE` ni `SMS_CODE_TEST` en production (le code les ignore de toute façon).
- Comment vérifier : un code arrive sur ton portable.

**8. Le SIRET (INSEE)**
- Où : portail de l'API Sirene de l'INSEE.
- Quoi faire : créer une clé d'intégration, la poser dans `INSEE_API_KEY`.
- Encore nécessaire : oui, pour les achats groupés (ils demandent un SIRET vérifié). En production, seule la
  vérification par l'INSEE est admise (`SIRET_VERIFICATION=forme` fait refuser le démarrage). Sans clé, la
  vérification répond « indisponible ».
- Comment vérifier : dans ton profil, ton SIRET passe « vérifié ».

**9. L'anti-robot (Cloudflare Turnstile)**
- Où : tableau de bord Cloudflare, Turnstile.
- Quoi faire : créer un widget pour mobiiz.fr. Poser la clé secrète dans `TURNSTILE_SECRET_KEY` (projet
  baticlair-api) et la clé publique dans `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (projet baticlair).
- Facultatif pour démarrer : sans ces deux clés, aucun défi n'est demandé. Recommandé au lancement.
- Attention : la clé publique est lue à la construction du site. Posée après coup, il faut redéployer le site.
- Comment vérifier : la page d'inscription montre la coche Cloudflare.

**10. Les photos des sites d'artisans (Vercel Blob)**
- Où : Vercel, Storage, Blob.
- Quoi faire : créer un stockage de production et le relier au projet baticlair-api (Vercel pose alors
  `BLOB_READ_WRITE_TOKEN` tout seul). Poser `PHOTOS_BLOB_URL` (l'adresse publique du stockage) sur le projet
  baticlair.
- Sans stockage : en production les photos sont coupées (« off »), le reste marche.
- Comment vérifier : une photo ajoutée dans « Mon site » s'affiche.

**11. Connexion Google et Microsoft**
- Facultatif, d'après le code : sans `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`, le bouton « Continuer avec
  Google » n'apparaît pas, et la connexion par e-mail et mot de passe marche. Pareil pour `MICROSOFT_CLIENT_ID` et
  `MICROSOFT_CLIENT_SECRET`.
- Si tu veux Google au lancement : créer un client Google de production (pas à pas :
  `docs/connexion-google-pas-a-pas.md`). Les deux variables d'un fournisseur vont ensemble, sinon l'API ne démarre
  pas.

### Le paiement

**12. Stripe réel**
- Où : tableau de bord Stripe, en mode réel (pas « test »).
- Quoi faire :
  1. activer le compte (identité, compte bancaire) ;
  2. créer les prix de Pro et poser leurs identifiants : `STRIPE_PRIX_PRO` et `STRIPE_PRIX_PRO_ANNUEL` (prix normal),
     `STRIPE_PRIX_PRO_LANCEMENT` et `STRIPE_PRIX_PRO_LANCEMENT_ANNUEL` (offre de lancement). Sans les deux prix de
     lancement, le paiement de Pro est refusé pendant l'offre (jamais le prix normal à la place) ;
  3. `STRIPE_PRIX_PROMAX` : voir l'encadré « À corriger avant », point 1 ;
  4. créer le taux de TVA à 20 %, non inclus, et poser son identifiant dans `STRIPE_TAX_RATE_ID` ;
  5. poser la clé secrète réelle dans `STRIPE_SECRET_KEY` ;
  6. créer le webhook vers `https://<ton API>/v1/abonnement/stripe/webhook` avec ces six événements :
     `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`,
     `customer.subscription.deleted`, `charge.refunded`. Poser son secret dans `STRIPE_WEBHOOK_SECRET` ;
  7. régler le portail client de Stripe (changer de carte, voir ses factures) ;
  8. poser `PAIEMENT` sur la valeur Stripe. En production, le paiement simulé fait refuser le démarrage.
- Ne plus poser : les anciennes `STRIPE_PRICE_ID_*` (acceptées mais plus lues).
- Ne pas poser : `PRO_MAX` (absent = Pro Max masqué).
- Comment vérifier : tu paies un vrai abonnement avec ta carte, la facture porte la TVA, l'écran dit « Paiement
  reçu », puis tu résilies et tu te rembourses depuis Stripe.

### Le domaine

**13. Domaine et DNS**
- Où : Vercel, Domains (et le bureau d'enregistrement de mobiiz.fr).
- Quoi faire :
  1. rattacher mobiiz.fr au projet baticlair ; rediriger www vers mobiiz.fr ;
  2. donner une adresse de production à l'API (un sous-domaine de mobiiz.fr) ;
  3. poser sur baticlair-api : `WEB_APP_URL` (l'adresse du site) et `API_PUBLIC_URL` (l'adresse par laquelle les
     navigateurs joignent l'API : c'est **l'adresse du site**, qui relaie `/v1/…` vers l'API) ;
  4. poser sur baticlair : `API_URL` (l'adresse de l'API) ;
  5. DNS des e-mails : les lignes SPF et DKIM données par Resend, la ligne MX de réception de Resend, et une ligne
     DMARC.
- Les sites des artisans n'ont pas de sous-domaine : ils sont sous `mobiiz.fr/e/<nom>`. Aucun DNS en plus.
- Les adresses e-mail des artisans sont sur le même domaine que `EMAIL_DOMAINE`. Aucun DNS en plus.
- Comment vérifier : `https://mobiiz.fr/version` et `https://<ton API>/version` répondent.

### La mise en ligne

**14. Sauvegardes**
- Où : GitHub, Settings, Environments, « sauvegarde » ; et l'éditeur SQL de Neon.
- Quoi faire :
  1. créer dans Neon, sur la base de production, un rôle en lecture seule pour la sauvegarde ;
  2. remplacer le secret GitHub `SAUVEGARDE_DATABASE_URL` par l'adresse directe (sans « pooler ») de ce rôle ;
  3. garder `SAUVEGARDE_CLE` (la phrase de chiffrement, 20 caractères au moins) et **en garder une copie hors de
     GitHub** : sans elle, une sauvegarde ne se déchiffre pas ;
  4. Claude Code change `MOBIIZ_API` dans les deux workflows (encadré, point 3).
- À savoir : la sauvegarde part chaque nuit depuis la branche `main`, teste une vraie restauration, chiffre le
  fichier et le garde 30 jours (90 jours pour celle du 1er du mois).
- Comment vérifier : lancer le workflow « Sauvegarde de la base » à la main ; dans Admin, la carte « Santé » dit
  « réussie ».

**15. Fusion dans `main` et mise en ligne**
- Fait par Claude Code, sur ton accord, après une suite complète verte.
- Juste avant : tu crées dans Neon une branche (ou un instantané) de la base de production.
- À ne **pas** avoir en Production, sinon l'API refuse de démarrer : `ACCES_DEMO`, `DEMO_PUBLIQUE`,
  `CHANTIER_FICTIF`, `SIRETS_DE_TEST`, `SIRET_VERIFICATION` sur « forme », `PAIEMENT` simulé, `RATE_LIMIT` coupé,
  `AI_PROVIDER` sur « fake » ou « enregistre », `EMAIL_PROVIDER` sur « console » ou « capture ».
- Les pages légales : la construction de production du site échoue tant qu'il reste un « [A COMPLETER] » dans une
  page (`apps/web/scripts/garde-a-completer.mjs`).
- Comment vérifier : `/version` du site et de l'API donnent le même commit ; `/v1/health` répond.

**16. Les admins**
- Où : Vercel (projet baticlair-api), puis l'espace Admin de Mobiiz.
- Quoi faire : poser `GROUPE_ADMINS` avec ton adresse seulement. C'est la seule liste qui ouvre l'admin.
- Double authentification : elle est dans le code, rien à régler. À chaque connexion à l'admin, un code part par
  e-mail à ton adresse (valable 10 minutes, session de 12 heures). Il faut donc que les e-mails marchent (étape 6)
  avant de pouvoir entrer dans l'admin.
- Dans Admin, Réglages : poser l'adresse d'alerte (là où arrivent les alertes de panne, de coût IA, de paiement
  refusé). `ALERT_EMAIL` et `ALERT_WEBHOOK_URL` ne sont qu'un repli.
- Comment vérifier : tu entres dans Admin avec le code reçu ; un compte qui n'est pas dans la liste ne voit pas
  « Espace administration ».

**17. Achats groupés : allumer et ouvrir le 22**
- `GROUPE` : à poser sur « on ». Sans lui, l'espace des négoces et « Mes négoces » répondent « introuvable »
  (`apps/api/src/modules/groupe/http/*.controller.ts`).
- Le département 22 : **ouvert d'office dans le code** (`DEPARTEMENTS_GROUPE_DE_DEPART`,
  `packages/domain/src/groupe/ouverture-groupe.ts`, ligne 11). Rien à poser.
- Pour ouvrir ou fermer un département ensuite : Admin, « Départements du groupé » (`/admin/departements-groupe`),
  bouton « Ouvrir les achats groupés » ou « Fermer », avec confirmation. Rien ne s'ouvre tout seul : le seuil
  (10 couvreurs par défaut) ne fait que te prévenir.
- Les familles (ardoise, bois) s'activent dans Admin, « Sessions groupées ».
- Comment vérifier : la page Admin montre « Côtes-d'Armor : ouvert » ; un compte du 22 voit l'onglet Achats
  groupés ouvert, un compte du 29 voit « Me prévenir à l'ouverture ».

**18. Métiers et plafonds**
- Métiers : ne rien poser. Sans `METIERS_OUVERTS_DEPART`, seules la Couverture et sa Zinguerie sont ouvertes
  (`packages/domain/src/catalogue/ouverture.ts`, ligne 33). Pour en ouvrir un autre plus tard : Admin, Réglages,
  « Métiers ouverts », sans redéploiement. `PACKS_METIERS` reste absent (packs cachés).
- Budget IA du jour : 20 € par défaut (`BUDGET_IA_JOUR`). Il se change dans Admin, Réglages, « Budget IA »
  (de 0 à 500 €), appliqué en 30 secondes. Au-delà, l'IA est coupée jusqu'à minuit et le code seul répond.
- Plafond par abonné : Admin, Réglages, « Plafond des analyses par abonné ».
- Analyses offertes à un compte gratuit : 3, fixé dans le code. `LECTURES_IA_GRATUIT_TOTAL` n'est pas lu en ligne.
- `AI_MONTHLY_BUDGET_EUR` (10 par défaut) : une prévision interne par entreprise, pas une coupure.
- `AI_ANALYSIS_MAX_EUR` (3 par défaut) : au-delà de ce coût estimé, un document n'est pas envoyé à l'IA.
- Voix : `VOIX_PLAFOND_EUR` vaut 10 € **par mois pour tous les comptes réunis** ; `VOIX_GRATUIT_EUR` vaut 0,50 €
  par mois et par compte gratuit. Ils ne se règlent pas dans l'admin : seulement par ces variables, avec un
  redéploiement. Voir « Décisions qui t'attendent ».
- Comment vérifier : Admin, Réglages affiche les valeurs.

**19. Publication des sites réservée aux abonnés**
- Quoi faire : poser `SITE_PUBLICATION_PAYANTE` sur « on » et `SITE_PUBLICATION_PAYANTE_DEPUIS` (la date du
  lancement) sur baticlair-api.
- Comment vérifier : un compte gratuit ne peut pas publier son site.

**20. Ouverture à Google (le jour même ou après)**
- `INDEXATION_SITE` sur « on », projet baticlair, Production seulement : ouvre la page d'accueil, `/tarifs`,
  la page des Côtes-d'Armor et les pages légales aux moteurs. Seul l'hôte mobiiz.fr est concerné.
- `PAGES_ENTREPRISES_INDEXEES` sur « on », sur les **deux** projets, seulement quand tu veux ouvrir les sites des
  artisans aux moteurs.
- Comment vérifier : `https://mobiiz.fr/robots.txt` cite le sitemap ; `/connexion` reste en « noindex ».

---

## Ce qui se fera tout seul

- **Les migrations de la base** : à chaque mise en ligne de l'API.
- **Les tâches planifiées** (`apps/api/vercel.json`), dès que `CRON_SECRET` est posé et seulement en production :
  - chaque nuit : purge RGPD et comptes inactifs depuis 3 ans (3 h 17 UTC), ménage des sites (3 h 41), reprises
    (4 h 23), base Sirene des négoces (5 h) ;
  - chaque jour : alertes du groupé (5 h 30 et 6 h 30), abonnements (7 h 11), veille de la sauvegarde (8 h 47),
    rappels de la liste d'attente (9 h 29), demandes aux négoces (9 h 35), rappels du groupé (10 h 23), pilotage
    (20 h 17) ;
  - toutes les 5 minutes : les e-mails « tu as un nouveau message ».
- **La sauvegarde** : chaque nuit (2 h 17 UTC), avec test de restauration ; une alerte part si elle échoue ou si
  rien n'arrive pendant 36 heures.
- **Les alertes** : budget IA à 80 % puis au dépassement, paiement refusé, base à 70 % de sa place, erreurs d'écran.
- **La double authentification de l'admin** : un code par e-mail à chaque connexion.
- **Le refus des mots de passe déjà fuités** : allumé d'office en ligne.
- **La limitation de débit** : allumée d'office, impossible à couper en ligne.
- **Les codes fondateurs** : le premier « Créer un code » dans l'admin crée tout seul le coupon chez Stripe.

---

## À ne pas oublier le jour J

- Des clés **neuves** pour la production : aucune clé du site de test ne va en production.
- Aucune clé dans une discussion, un e-mail ou un fichier : tu les colles toi-même dans Vercel ou GitHub.
- Une copie hors ligne de `CHIFFREMENT_CLE` et de `SAUVEGARDE_CLE`.
- Un instantané Neon juste avant la fusion.
- `GROUPE_ADMINS` : ton adresse seulement (pas l'admin de test).
- Le crédit Anthropic rechargé, avec un plafond de dépense chez Anthropic et chez OpenAI.
- Les crédits SMS chez Brevo.
- Un vrai paiement de bout en bout avec ta carte, puis résiliation et remboursement.
- Un vrai devis lu de bout en bout, à l'écrit et à la voix.
- Accepter les contrats de sous-traitance (Vercel, Neon, Anthropic, OpenAI, Resend, Brevo, Stripe, Cloudflare).
- Vérifier que les corrections de `docs/rgpd-constat-2027-01-01.md` sont en ligne avant d'ouvrir au public.

---

## Retour en arrière

- **Le code** : dans Vercel, « Promote » sur la mise en ligne précédente, pour le site **et** l'API ensemble.
  Les migrations ne font qu'ajouter : l'ancien code tourne sur la nouvelle base.
- **Les données** : l'instantané Neon pris juste avant la fusion, puis la sauvegarde chiffrée de la nuit.
  Jamais de restauration complète sans toi (procédure : `docs/securite-sauvegardes-couts-2026-11-27.md`, partie 4).
- **Le paiement** : `ABONNEMENT` sur « off » ouvre tout sans paywall ni facture, le temps de réparer.
- **L'IA** : Admin, Réglages, « Assistant IA » (interrupteur d'urgence), ou le budget IA du jour à 0.
- **Les achats groupés** : fermer le département dans Admin (immédiat), ou `GROUPE` sur « off » (redéploiement).
  Rien n'est effacé.
- **Un métier ouvert par erreur** : Admin, Réglages, « Métiers ouverts ».
- **L'anti-robot qui bloque** : retirer les deux clés Turnstile et redéployer.
- **Google** : retirer `INDEXATION_SITE` et redéployer le site.

---

## Décisions qui t'attendent (produit ou prix)

- **Le plafond de la voix** : 10 € par mois pour tous les comptes réunis, c'est vite atteint avec de vrais
  couvreurs. Une fois atteint, plus personne n'a la voix jusqu'au mois suivant. À toi de dire le montant.
- **Pro Max** : soit on corrige le code pour ne plus exiger son prix (recommandé), soit tu crées un prix chez
  Stripe pour rien.
- **Connexion Google au lancement** : oui ou non.
- **Garder la sauvegarde du site de test** après le lancement : oui ou non.

---

## À confirmer

Ce que le code ne permet pas de vérifier.

- **L'offre Vercel actuelle** : `docs/groupe/MISE-EN-PROD.md` dit « Pro depuis le 27 novembre 2026 » ; à vérifier
  dans la console.
- **La base Neon de production** : existe-t-elle déjà, et dans quelle offre ? Rien dans le dépôt ne le dit.
- **L'état des DNS de mobiiz.fr** (MX, SPF, DKIM, DMARC) : non vérifié, je n'ai touché à aucun DNS.
- **Le compte Stripe réel** : activé ou non, non vérifiable d'ici.
- **L'expéditeur SMS « Mobiiz » chez Brevo** : le code l'envoie en dur (`apps/api/src/platform/sms/sms.ts`) ; sa
  validation par Brevo et les opérateurs se vérifie dans la console Brevo.
- **La sauvegarde à heure fixe** : `MISE-EN-PROD.md` (étape 14) décrit une route
  `/v1/internal/sauvegarde/declencher` et une variable `GITHUB_SAUVEGARDE_JETON`. Ni l'une ni l'autre n'existe dans
  le code ni dans `vercel.json`. Aujourd'hui, seul l'horaire de GitHub (parfois en retard) lance la sauvegarde.
- **Le second compte Vercel** (`greg-2412`) : les deux `vercel.json` le neutralisent par `ignoreCommand` ; à
  débrancher pour de bon dans la console.
- **L'auteur des commits** : `MISE-EN-PROD.md` dit que Vercel refuse un commit dont l'auteur n'est pas membre de
  l'équipe quand le dépôt est privé. Non vérifiable dans le code.
- **Les secrets GitHub de mise en ligne de production** : les secrets `VERCEL_HOOK_TEST_WEB` et
  `VERCEL_HOOK_TEST_API` ne valent que pour le site de test ; rien d'équivalent n'existe encore pour `main`.

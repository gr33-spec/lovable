# Mobiiz : mise en production, le jour J

Réécrit le 28 novembre 2026 (audit de nuit, décisions de Greg).

Ce qui a été retiré de l'ancienne version, périmé :
- les PR #284 à #287 ;
- la facture de commission et les variables `FACTURE_EMETTEUR_*` (il n'y a pas de commission) ;
- les adresses `baticlair.fr` ;
- le « premier lot de test » de l'ancien groupé ;
- les migrations d'octobre (elles sont jouées par `prisma migrate deploy`).

L'ancien texte reste dans l'historique de git.

**Qui fait quoi.**
- **Greg** fait tout ce qui touche aux paiements, à son identité et à ses codes de double authentification :
  - se connecter aux consoles (Neon, Anthropic, Resend, Stripe, Cloudflare, GitHub) ;
  - créer les clés et les coller lui-même ;
  - accepter les contrats ;
  - payer.
- **Claude Code** fait le reste, sur son accord :
  - le code et les tests ;
  - la fusion ;
  - les variables NON secrètes de Vercel ;
  - les contrôles en ligne.
- **Une clé ne passe jamais par une discussion** : Greg la crée et la pose lui-même dans Vercel ou GitHub.

**Règles.**
- Rien n'est fait sans l'accord de Greg.
- Chaque étape attend que la précédente soit vérifiée.
- Tests verts avant et après chaque changement de code.
- Après chaque mise en ligne : `/version` du site ET de l'API.

**Déjà fait** :
- l'équipe Vercel gr33-spec est en Pro (27 novembre 2026) ;
- la sauvegarde nocturne tourne sur la base du site de test, test de restauration réussi le 28 novembre 2026 ;
- la double authentification GitHub est active ;
- Secret Protection est activée sur le dépôt.

## 0. Le jour J, dans l'ordre (19 étapes)

### La veille

**0 bis. La voix naturelle (Greg, 23 décembre 2026).** Poser `OPENAI_API_KEY` dans Vercel, projet baticlair-api, environnement Production (la même clé que le test, ou une clé à part), avec un plafond de dépense mensuel réglé aussi chez OpenAI. Sans clé, Mobiiz parle avec la voix du téléphone. Plafond de Mobiiz : `VOIX_PLAFOND_EUR` (10 € par défaut).

**0. Les commits déployés sont signés par le compte de Greg (Greg, 4 décembre 2026).** Avant de passer le dépôt en privé,
vérifier que chaque commit déployé sur Vercel a pour auteur le compte GitHub `gr33-spec`
(`git log --format='%h %an <%ae>' <commit de prod>` ; aucun « Codex » ni autre outil). Sinon Vercel bloque la mise en
ligne (« commit author is not a member of the team ») : refaire ces commits avec le bon auteur avant de passer en privé.
Note : la branche de test contient 12 commits signés « Codex » (2 et 3 décembre 2026, 7d3b86f et ses parents).

**1. Décisions prises et codées.**
- **Greg** confirme :
  - les prix : offre de lancement à 19,90 € HT par mois ou 199 € HT par an ; prix normal à 29,90 € HT par mois ou 299 € HT
    par an ;
  - le passage du lancement au prix normal : pour qui, à partir de quand, avec 30 jours de préavis (CGU) ;
  - Pro Max masqué ;
  - (fait, 8 décembre 2026) le modèle d'IA de lecture des devis : Sonnet 5.5, effort moyen, comme sur le test ; c'est
    la valeur par défaut du code (jamais Opus par défaut) : rien à poser ;
  - le budget IA par jour (`BUDGET_IA_JOUR`) et les métiers ouverts (`METIERS_OUVERTS_DEPART`) : tranchés par Greg le 8 décembre 2026, NE RIEN POSER (20 € par jour, et Couverture avec sa Zinguerie, sont les valeurs du code ; l'Étanchéité, jamais testée au banc, reste fermée (Greg, 9 décembre 2026) ; les autres métiers s'ouvrent dans Admin › Réglages › Métiers ouverts) ;
  - (fait, 7 décembre 2026) l'assistant IA du quantitatif est ALLUMÉ PAR DÉFAUT, en production comme sur le test :
    rien à poser ; un interrupteur d'urgence l'éteint dans Admin › Réglages (panne IA, coûts) ;
  - les achats groupés par sessions : le catalogue de départ validé (`docs/achats-groupes-sessions/catalogue-de-depart.md`),
    les familles activées dans Admin › Achats groupés (en pause par défaut), la durée de conservation de la ligne 26 du
    registre RGPD. La relecture de leurs textes par l'avocat vient après le lancement (section 3).
- **Claude Code** vérifie que la discussion « SaaS achat artisans » a fini, sur la branche de test, chaîne verte :
  - les nouveaux prix (moteur, écrans, FAQ, e-mail de rappel annuel, script Stripe avec de NOUVELLES clés de recherche) ;
  - le masquage de Pro Max ;
  - les CGU / CGV à jour ;
  - l'anonymat des achats groupés ;
  - le lien « Mentions légales » des sites.

**2. Le ménage du code** (`docs/audit-nuit/nettoyage-senior-2026-11-28.md`), une fois que les autres discussions ont fini.
- **Claude Code** le fait par petites étapes, tests verts avant et après chacune.
- Il supprime aussi les deux points « risqués », accord de Greg du 28 novembre 2026 : l'ancienne limite de chantiers
  (`billing`, `paywall`) et l'ancien mode démo (`acces-demo`).

**3. Clés de production NEUVES, séparées de celles du test.**
- **Greg** les crée, chacune dans sa console. Aucune clé du site de test ne va en production : elles ont toutes servi à
  des discussions.

| Clé | Où la créer | Où la poser (Production seulement) |
|---|---|---|
| Base de données | Neon : projet, branche `main`, « Connect » ; mot de passe du propriétaire neuf | `DATABASE_URL` (projet baticlair-api) |
| Clé API Neon | Neon › Account › API keys : la clé du test donne accès à toute l'organisation, la supprimer | nulle part dans l'app (outil d'administration seulement) |
| IA | Anthropic Console : une clé « production », avec un plafond de dépense mensuel | `BATICLAIR_ANTHROPIC_KEY` |
| E-mails | Resend : une clé limitée à l'envoi, sur le domaine de production | `RESEND_API_KEY` |
| Paiement | Stripe : clés **live** (compte activé) | `STRIPE_SECRET_KEY`, puis `STRIPE_WEBHOOK_SECRET` (étape 13) |
| Tâches planifiées | 32 octets aléatoires | `CRON_SECRET` |
| Réception des e-mails | Resend › Webhooks (étape 12) | `RESEND_WEBHOOK_SECRET` |
| Sessions et liens signés | 32 octets aléatoires | `AUTH_SECRET` |
| Chiffrement des fichiers | 32 octets aléatoires, **gardés aussi hors de Vercel** : une clé perdue rend les fichiers illisibles | `CHIFFREMENT_CLE` |
| Anti-robot | Cloudflare › Turnstile : un site `mobiiz.fr` | `TURNSTILE_SECRET_KEY` (API), `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (site) |
| SIRET | INSEE (API Sirene) | `INSEE_API_KEY` |

**3 bis. L'anti-robot (Cloudflare Turnstile), pas à pas.** Gratuit, sans carte bancaire. Il protège l'inscription, le
mot de passe oublié, les pages négoce et le formulaire de devis des sites d'artisans. Tant que les deux clés ne sont pas
posées, rien n'est demandé aux visiteurs.
- **Greg**, sur Cloudflare (environ 5 minutes) :
  1. Aller sur `dash.cloudflare.com` et se connecter, ou créer un compte gratuit (une adresse e-mail suffit ; pas besoin
     d'y mettre le domaine mobiiz.fr, qui reste chez Vercel).
  2. Dans le menu de gauche, ouvrir **Turnstile**, puis **Add widget** (Ajouter un widget).
  3. **Widget name** : `Mobiiz production`.
  4. **Hostnames** (domaines) : ajouter `mobiiz.fr`, puis `www.mobiiz.fr`. Rien d'autre (ni test.mobiiz.fr, ni une
     adresse vercel.app : la production a ses propres clés).
  5. **Widget Mode** : laisser **Managed** (le visiteur ne voit en général qu'une coche, rarement une question).
  6. À la question « pré-autorisation » (*pre-clearance*), répondre **No**.
  7. **Create**. Cloudflare montre alors deux clés : la **Site Key** (publique, commence souvent par `0x4…`) et la
     **Secret Key** (secrète : ne jamais l'envoyer par e-mail ni dans une discussion).
- **Greg**, dans Vercel (Settings › Environment Variables, environnement **Production** seulement) :
  - projet **baticlair-api** (l'API) : `TURNSTILE_SECRET_KEY` = la Secret Key ;
  - projet **baticlair** (le site) : `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = la Site Key.
- La clé du site est lue à la construction du site : les deux clés se posent avec les variables de l'étape 8, avant
  la construction de production (posées après, redéployer le site une fois).
- **Claude Code** vérifie ensuite, sur mobiiz.fr : la page d'inscription montre la coche Cloudflare, une inscription
  passe, et une inscription envoyée sans jeton est refusée.
- Retour arrière : retirer les deux variables et redéployer ; l'inscription remarche sans défi.

**4. Services de production.**
- **Greg** crée le stockage des photos : Vercel › Storage › Blob « mobiiz-photos », relié au projet baticlair-api en
  **Production**. Le stockage « mobiiz-photos-test » n'est relié qu'à la prévisualisation ; sans stockage, les photos des
  sites sont coupées en production.
- **Claude Code** pose `PHOTOS_BLOB_URL` sur le projet du site, en Production.
- **Greg** vérifie le domaine d'envoi `mobiiz.fr` dans Resend (SPF, DKIM).

### Le matin

**5. Sauvegarde juste avant.** **Greg** crée, dans Neon, une branche ou un instantané de `main`. **Claude Code**
vérifie qu'il existe avant de continuer.

**6. Fusion de la branche de test dans `main`.**
- **Claude Code**, avec l'accord de Greg :
  - fusionne la branche de test dans `main`, après une dernière chaîne complète verte ;
  - pousse ;
  - suit la construction de production des deux projets ;
  - vérifie que `prisma migrate deploy` a joué toutes les migrations sur Neon `main` (migrations additives seulement).
- Avant la fusion, vérifier que l'auteur des commits est bien gr33-spec (`git config author.email`) : sinon Vercel
  refuse la mise en ligne quand le dépôt est privé.

**7. Rattacher mobiiz.fr.**
- Aujourd'hui, mobiiz.fr n'est rattaché à aucun projet Vercel. **Claude Code** :
  - rattache `mobiiz.fr` au projet du site ;
  - redirige `www.mobiiz.fr` vers `mobiiz.fr` ;
  - donne son adresse de production à l'API (sous-domaine à choisir par Greg, par exemple `api.mobiiz.fr`) ;
  - pose `WEB_APP_URL=https://mobiiz.fr` et `API_URL`.
- **Greg** confirme le sous-domaine de l'API.

**8. Variables de production.**
- **Greg** pose les clés de l'étape 3.
- **Claude Code** pose les variables non secrètes, puis relit la liste complète (section 1).
- **Claude Code** vérifie l'ABSENCE en Production de :
  - `SIRETS_DE_TEST` : la configuration refuse désormais de démarrer s'il est posé, comme la démo ;
  - `ACCES_DEMO`, `DEMO_PUBLIQUE` et `CHANTIER_FICTIF` ;
  - `SIRET_VERIFICATION=forme` ;
  - les anciennes `STRIPE_PRICE_ID_*` et l'ancienne `ANTHROPIC_API_KEY`.

**9. Stripe live.**
- **Greg** active le compte Stripe live (identité, compte bancaire) et règle le portail client : résiliation, changement
  de carte, factures.
- **Claude Code** lance `apps/api/scripts/stripe-creer-prix.mjs --reel` avec les nouveaux prix, puis pose les variables
  `STRIPE_PRIX_*`.
  Offre de lancement (Greg, 28 novembre 2026) : produit « Pro », quatre prix HT en euros : 19,90 €/mois et 199 €/an
  (`STRIPE_PRIX_PRO_LANCEMENT`, `STRIPE_PRIX_PRO_LANCEMENT_ANNUEL`), 29,90 €/mois et 299 €/an (`STRIPE_PRIX_PRO`,
  `STRIPE_PRIX_PRO_ANNUEL`). Sans les deux prix de lancement, le paiement de Pro est refusé pendant l'offre (jamais le prix
  normal à la place). Le jour J : Admin › Réglages › « Offre de lancement » = en cours ; la fin de l'offre se fait par ce
  même interrupteur, rien à toucher chez Stripe. Pro Max reste masqué (`PRO_MAX` non posé).
- **Codes fondateurs à usage unique (Greg, 10 décembre 2026 ; le code commun FONDATEUR est supprimé).** Rien à créer à la
  main chez Stripe : le premier « Créer un code » de l'admin de production crée tout seul, dans le Stripe live, le coupon
  « 100 % pendant X mois » de sa durée (`MOBIIZ_FONDATEUR_1M`, `_3M`, `_6M`, `_12M`), puis le code promotionnel limité à
  UNE utilisation. Comment ça marche ensuite : l'artisan ouvre le lien `https://mobiiz.fr/code/MBZ-…`, s'inscrit ou se
  connecte, la fenêtre Pro s'ouvre avec le code, « Activer » mène au paiement Stripe avec le code déjà posé (sa carte est
  demandée, rien n'est prélevé) ; Stripe envoie une facture à 0 € chaque mois offert (aucune facture Mobiiz), puis prélève
  seul 19,90 € HT le jour où finissent les mois offerts, au prix de lancement (`STRIPE_PRIX_PRO_LANCEMENT`, garanti même
  si l'offre de lancement est coupée ensuite).
  Contrôles le jour J :
  - `STRIPE_PRIX_PRO_LANCEMENT` posé (sans lui, un code ne peut pas payer : « Le paiement n'est pas encore ouvert ») ;
  - le webhook live reçoit `checkout.session.completed` et `invoice.paid` (déjà dans la liste) : c'est lui qui marque le
    code « utilisé » ;
  - un premier code de 1 mois, créé puis désactivé dans l'admin : il apparaît chez Stripe (Produits › Coupons › Codes
    promotionnels) puis passe « inactif ». Ne jamais l'utiliser avec une vraie carte.
  - L'épreuve complète avec horloges de test (`STRIPE_SECRET_KEY=sk_test_… node apps/api/scripts/horloge-codes-fondateurs.mjs`)
    se rejoue sur le Stripe de TEST seulement ; le script refuse une clé live.

**10. Admin de production.**
- **Greg**, avec sa double authentification :
  - pose l'adresse d'alerte (Admin › Réglages, double validation ; aujourd'hui sa boîte Hotmail) ;
  - laisse Mission sur « coupé » : Missions est FERMÉE au lancement (Greg, 12 décembre 2026), seulement annoncée (tuile « Bientôt disponible » du ＋, fiche, « Préviens-moi à l'ouverture ») ; le compteur « Préviens-moi Missions » est dans Admin › Liste d'attente ;
  - vérifie les plafonds IA (5 € Pro, 20 € Pro Max) ;
  - vérifie que `GROUPE_ADMINS` (Production) ne contient que son adresse.

### La mise en ligne

**10 bis. Vérification verte avant la mise en ligne, et Google** (Greg, 19 décembre 2026).
- Sur le test, Vercel ne met en ligne la branche de test qu'une fois la vérification GitHub verte (job « Mise en ligne
  du site de test » de `.github/workflows/ci.yml`, liens `ci-verte-test` dans les secrets `VERCEL_HOOK_TEST_WEB` et
  `VERCEL_HOOK_TEST_API`). Pour la production, **Claude Code** fait pareil sur `main` avec l'accord de Greg : deux liens
  « deploy hook » de production (Vercel, projets baticlair et baticlair-api, branche `main`), rangés par **Greg** dans
  les secrets GitHub, `main: false` dans `git.deploymentEnabled` des deux `vercel.json`, et le même job sur `main`.
- « Continuer avec Google » en production : **Greg** crée un client Google de production (même pas-à-pas que le test,
  `docs/connexion-google-pas-a-pas.md`, avec https://mobiiz.fr et https://mobiiz.fr/v1/auth/callback/google) et pose
  `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans baticlair-api, Production.

**11. Textes légaux.** **Claude Code** publie :
- les CGU / CGV, la politique de confidentialité et les mentions légales candidates du 28 novembre (`docs/legal/`),
  avec le portable de Greg dans les mentions légales seulement ;
- en montant `VERSION_CGU` et `VERSION_CGU_MAJEURE` : chaque compte accepte la nouvelle version.

Pas d'avocat au lancement (décision de Greg du 28 novembre 2026, rappelée le 6 décembre) : les textes partent tels que
relus par Greg, l'avocat les relit après le lancement (section 3). Seules les conditions négoces candidates du
21 novembre (repères de prix) restent non publiées : rien de ces repères n'est montré avant cette relecture.

**12. E-mails entrants.**
- **Greg** crée, dans Resend, le webhook `email.received` vers `https://<API de production>/v1/webhooks/resend` et pose
  `RESEND_WEBHOOK_SECRET`.
- **Claude Code** pose `CONTACT_RENVOI_VERS`, `EMAIL_EXPEDITEUR=contact` et `EMAIL_DOMAINE=mobiiz.fr`. Il vérifie
  ensuite qu'un e-mail écrit à contact@mobiiz.fr arrive dans la boîte d'alerte.

**13. Webhook Stripe.** **Greg** crée, dans Stripe **live** (Développeurs › Webhooks), le point de terminaison
`https://<API de production>/v1/abonnement/stripe/webhook` et coche ces **six** événements, pas un de moins :
- `checkout.session.completed` : l'abonnement démarre après le paiement ;
- `invoice.paid` : chaque paiement confirmé (facture, et registre du parrainage) ;
- `invoice.payment_failed` : paiement refusé (alerte, abonnement en défaut) ;
- `customer.subscription.updated` : changement de formule, résiliation programmée ;
- `customer.subscription.deleted` : fin de l'abonnement ;
- `charge.refunded` : **obligatoire**, le registre des parrainages note les remboursements (sans lui, un filleul
  remboursé compterait encore comme payé).

**Avant d'ouvrir le paiement** (26 décembre 2026) : `STRIPE_TAX_RATE_ID` (TVA 20 %, `txr_…` du compte live) est posé, et un
paiement d'essai montre que l'adresse de facturation est demandée et que la facture porte la TVA.

Il pose ensuite `STRIPE_WEBHOOK_SECRET` (`whsec_…` du point de terminaison live). **Claude Code** vérifie qu'un
événement de test est reçu en 200 (un 403 = mauvais secret). Détail : `docs/groupe/STRIPE.md`, étape 8.

**14. Sauvegarde rebranchée sur la production.**
- **Greg** :
  - crée le rôle `sauvegarde` sur la branche Neon `main`, EN SQL, depuis l'éditeur SQL de Neon (la console et l'API
    Neon donneraient au rôle les droits d'administration) :
    `CREATE ROLE sauvegarde LOGIN PASSWORD '…' NOSUPERUSER NOCREATEDB NOCREATEROLE; GRANT pg_read_all_data TO sauvegarde; ALTER ROLE sauvegarde SET default_transaction_read_only = on;`
  - remplace le secret `SAUVEGARDE_DATABASE_URL` (GitHub › Settings › Environments › Sauvegarde) par l'adresse DIRECTE
    (sans pooler) de ce rôle.
- **Claude Code**, en même temps :
  - fait passer `MOBIIZ_API` de `https://api-test.mobiiz.fr` à l'API de production, dans
    `.github/workflows/sauvegarde-base.yml` ET `.github/workflows/veille-sauvegarde.yml` (la veille du matin, Greg,
    29 novembre 2026) ;
  - lance le workflow à la main et lit « Test de restauration » ;
  - vérifie le rapport dans Admin (`GET /v1/admin/sauvegarde`).
- Garder ou arrêter la sauvegarde du site de test : décision de Greg.
- **Sauvegarde à heure fixe** (Greg, 30 novembre 2026). Constat : GitHub retarde ses horaires (la nuit du 28, rien ;
  celle du 29, partie à 11 h 27 au lieu de 3 h 17). Au jour J, une tâche planifiée Vercel de PRODUCTION (elle part à
  l'heure) déclenche la sauvegarde ; l'horaire GitHub (`17 2 * * *`) reste en secours, et la veille du matin reste.
  - **Greg** crée sur GitHub un jeton « fine-grained » : dépôt `gr33-spec/lovable` seulement, droit « Actions : Read and
    write » et rien d'autre, durée 1 an (noter la date de fin dans son agenda ; un jeton expiré se voit par l'alerte de
    la veille). Il le pose dans Vercel, projet de l'API, environnement **Production** seulement, variable sensible
    `GITHUB_SAUVEGARDE_JETON`. Il ne l'écrit nulle part ailleurs.
  - **Claude Code** ajoute alors (code, tests, chaîne verte) : une route `GET /v1/internal/sauvegarde/declencher`
    (secret de la tâche, `CRON_SECRET`, comme les autres tâches) qui lance `sauvegarde-base.yml` sur `main` par l'API
    GitHub (`workflow_dispatch`) avec ce jeton, sauf si une exécution a déjà démarré depuis 2 h UTC (pas de double
    sauvegarde) ; une ligne dans `apps/api/vercel.json` : `{ "path": "/v1/internal/sauvegarde/declencher",
    "schedule": "17 2 * * *" }` ; puis vérifie la première nuit (exécution « workflow_dispatch » à 2 h 17 UTC,
    « Prévenir Mobiiz » vert).

**15. Contrôles en ligne.**
- **Claude Code** :
  - `/version` du site et de l'API = le commit fusionné ;
  - `GET /v1/health` dit `db: ok` ;
  - `/couvreurs-bretagne` répond 404 et aucun lien n'y mène ;
  - aucun Pro Max à l'écran (`/tarifs`, « Mon abonnement », FAQ) ;
  - aucune mention de Mission en dehors de la tuile « Bientôt disponible » du ＋ et de sa fiche (ni onglet, ni écran, ni offre Pro) ;
  - inscription avec l'anti-robot ;
  - un quantitatif de bout en bout (un vrai devis de Greg) ;
  - une demande de prix vers l'adresse de Greg.
- **Greg** paie un vrai abonnement avec sa carte, puis le résilie et le rembourse depuis Stripe.

**16. Publication des sites réservée à l'abonnement.**
- **Claude Code** pose `SITE_PUBLICATION_PAYANTE=on` et `SITE_PUBLICATION_PAYANTE_DEPUIS=<date du lancement,
  AAAA-MM-JJ>` (projet baticlair-api, Production).
- Effet :
  - publier demande un abonnement en cours ;
  - un site sans abonnement reste en ligne 30 jours ;
  - un e-mail et une alerte partent 7 jours avant le retrait ;
  - le site est ensuite retiré chaque nuit, sans rien effacer.
- À faire seulement une fois les CGU publiées (étape 11). Tests : `apps/api/test/site-brouillon-publie.test.ts`.

### L'ouverture aux moteurs (le jour même ou après)

**17. Référencement** (`docs/referencement/search-console-bing.md`).
- **Claude Code** :
  - vérifie que le pare-feu de Vercel (Firewall : ni « Attack Challenge Mode » ni règle « Bot Protection » ou
    « Challenge » sur `mobiiz.fr`) laisse passer les robots ;
  - vérifie `robots.txt` et `/` avec l'agent Googlebot et un agent ordinaire, plusieurs fois de suite : réponse 200 avec
    le vrai contenu, jamais la page « Vercel Security Checkpoint » ;
  - pose `INDEXATION_SITE=on` (Production seulement, jamais en Preview) ;
  - vérifie `robots.txt` (ligne `Sitemap:`), `sitemap.xml`, l'absence de `X-Robots-Tag` sur `/` et `/tarifs`, et sa
    présence sur `/connexion`.
- **Greg** :
  - pose la ligne TXT de Google dans Vercel › Domains › mobiiz.fr › DNS Records (sans toucher à `forward-email`) ;
  - valide la propriété « Domaine » dans Search Console ;
  - envoie le sitemap ;
  - importe le tout dans Bing Webmaster Tools ;
  - lance « Inspection de l'URL » sur `/` et `/tarifs`.
  - crée la fiche Google Business Profile de Mobiiz (pas à pas : `docs/referencement/lancement-greg.md`).
- `PAGES_ENTREPRISES_INDEXEES` reste éteint tant que Greg n'ouvre pas les sites des artisans aux moteurs. Pour les
  ouvrir : `PAGES_ENTREPRISES_INDEXEES=on` en Production sur LES DEUX projets (baticlair : balise `index` des pages
  `/e/…` ; baticlair-api : liste `GET /v1/public/sitemap-sites`). Chaque site publié entre alors seul dans
  `sitemap.xml` (relu toutes les heures) ; un site dépublié ou masqué en sort.
- Vérifié le 8 décembre 2026 (code et tests `apps/web/scripts/indexation.test.mjs`, `apps/api/test/referencement-sitemap.test.ts`) :
  - site de test et adresses Vercel : `noindex` sur toutes les pages (en-tête), `robots.txt` sans `Sitemap:`, sitemap vide,
    même si `INDEXATION_SITE` y était posé (l'hôte doit être `mobiiz.fr`) ;
  - production sur `mobiiz.fr` avec `INDEXATION_SITE=on` : ouvertes la landing, `/tarifs`, `/couvreurs-cotes-d-armor`,
    `/cgu`, `/confidentialite`, `/conditions-negoce` ; tout le reste `noindex` ; robots « recherche oui, entraînement non » ;
    adresse officielle `https://mobiiz.fr`.

### Dans la semaine

**18. Fermer les portes.**
- **Greg** :
  - accepte les contrats de sous-traitance (DPA) de Vercel, Neon, Resend, Anthropic (offre professionnelle, sans
    entraînement), Cloudflare et Stripe (`RGPD-SOUS-TRAITANTS.md`) ;
  - active la double authentification sur Vercel, Neon, Anthropic, Resend, Cloudflare (Stripe l'impose déjà) ;
  - supprime l'ancienne `ANTHROPIC_API_KEY` et les clés du site de test qui ne servent plus ;
  - passe le dépôt GitHub en privé, après avoir vérifié l'auteur des commits, puis relance les discussions ouvertes.
- **Claude Code** retire l'admin de test `delivered+admin-recette@resend.dev` de `GROUPE_ADMINS`, en prévisualisation.

**19. Après la première semaine.**
- **Claude Code**, sur accord de Greg :
  - passe DMARC de mobiiz.fr en `p=reject`, une fois les envois Resend vérifiés (accord du 22 novembre 2026) ;
  - vérifie qu'une alerte d'erreur serveur arrive bien.
- **Greg** fait tourner `CRON_SECRET` et `RESEND_WEBHOOK_SECRET` s'ils ont servi à des essais.

## 1. Variables de production (référence pour l'étape 8)

Projet **baticlair-api**, environnement Production. Les clés (étape 3) sont posées par Greg ; le reste par Claude Code.

| Variable | Valeur | Pourquoi |
|---|---|---|
| `GROUPE` | `on` | Allume les achats groupés |
| `GROUPE_DEPARTEMENTS` | `22` au lancement, puis élargir (`22,29,35,56`) | Départements ouverts |
| `GROUPE_ADMINS` | l'adresse de Greg seulement | L'admin |
| `BREVO_API_KEY` | clé Brevo (SMS transactionnels), posée par Greg | Le code SMS de chaque publication dans un groupé (18 décembre 2026). SANS elle, la production refuse d'envoyer un code : plus aucune publication possible. Avant : vérifier l'expéditeur « Mobiiz » chez Brevo et faire un essai sur le portable de Greg. Jamais `CODE_SMS_GROUPE` ni `SMS_CODE_TEST` en production (ignorés : la production exige toujours le code). |
| `ACHATS_GROUPES_V1` | plus lu (30 novembre 2026) | Le groupé par sessions est toujours allumé ; les anciens groupés sont supprimés (`docs/anciens-chemins-2026-11-29.md`). Rien à poser. |
| `METIERS_OUVERTS_DEPART` | ne pas poser : absent = Couverture et Zinguerie, Étanchéité fermée (Greg, 8 et 9 décembre 2026) | Valeur de départ ; ensuite Admin › Réglages › Métiers ouverts, sans redéploiement |
| `SIRET_VERIFICATION` | `insee` (ou absent) | Seule valeur admise en production |
| `LECTURES_IA_GRATUIT_TOTAL` | absent | Plus lu en ligne : 3 analyses offertes partout (26 décembre 2026) |
| `BUDGET_IA_JOUR` | ne pas poser : 20 € par défaut (Greg, 8 décembre 2026) | Alerte e-mail à 80 % puis au dépassement ; au-delà, l'IA coupée jusqu'à minuit (Paris), le code seul répond |
| `AI_EXTRACTION_MODEL`, `AI_EXTRACTION_EFFORT` | rien à poser : Sonnet 5.5, effort moyen, par défaut (Greg, 8 décembre 2026) | Lecture des devis |
| `ASSISTANT_IA` | absent (= allumé, décision de Greg du 7 décembre 2026) | L'assistant IA ; interrupteur d'urgence dans Admin › Réglages |
| `PAIEMENT` | `stripe` | Jamais `simule` en production (refusé au démarrage) |
| `STRIPE_PRIX_*` | rendus par le script Stripe (étape 9) | Prix des formules |
| `EMAIL_PROVIDER`, `EMAIL_DOMAINE`, `EMAIL_EXPEDITEUR`, `CONTACT_RENVOI_VERS` | Resend, `mobiiz.fr`, `contact` | Envoi et réception (`EMAILS.md`) |
| `WEB_APP_URL` | `https://mobiiz.fr` | Liens des e-mails, CORS |
| `SITE_PUBLICATION_PAYANTE`, `SITE_PUBLICATION_PAYANTE_DEPUIS` | `on`, date du lancement (étape 16) | Publication des sites réservée à l'abonnement |
| `ALERT_EMAIL` | repli seulement ; l'adresse se règle dans l'admin | Alertes |

Projet **baticlair** (le site), Production : `API_URL`, `PHOTOS_BLOB_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, puis
`INDEXATION_SITE=on` à l'étape 17.

**Ne jamais poser en production** :
- `SIRETS_DE_TEST`, `ACCES_DEMO`, `DEMO_PUBLIQUE` (refusés au démarrage) ;
- `SIRET_VERIFICATION=forme`, `PAIEMENT=simule` (refusés au démarrage) ;
- `CHANTIER_FICTIF=on` ;
- `EMAILS_AUTORISES` et `EMAIL_REDIRECTION` (prévisualisation) ;
- les anciennes `STRIPE_PRICE_ID_*`.

### Ce qui diffère aujourd'hui entre le site de test et la production (mis à jour le 8 décembre 2026)

Valeurs du site de test d'après les décisions notées dans `CLAUDE.md` ; « au lancement » = ce qui sera en production.

| Réglage | Site de test | Au lancement (production) |
|---|---|---|
| `ASSISTANT_IA` (assistant IA du quantitatif) | allumé | allumé (absent = allumé) ; interrupteur d'urgence dans l'admin |
| `SITE_PUBLICATION_PAYANTE` (+ `_DEPUIS`) | `on` depuis le 7 décembre 2026 (projet baticlair-api, Preview), `_DEPUIS` non posé | `on`, date du lancement (étape 16) |
| `LECTURES_IA_GRATUIT_TOTAL` (analyses offertes) | plus lu (3) | plus lu (3) |
| `BUDGET_IA_JOUR` | 10 € | 20 € (valeur du code, rien à poser) |
| `AI_EXTRACTION_MODEL`, `AI_EXTRACTION_EFFORT` (lecture des devis) | Sonnet 5.5, effort moyen | Sonnet 5.5, effort moyen : valeur par défaut du code depuis le 8 décembre 2026, rien à poser (les deux variables du test peuvent rester ou partir) |
| `METIERS_OUVERTS_DEPART` | rien (l'ancienne `METIERS_OUVERTS` n'est plus lue : à retirer de Vercel) | Couverture et Zinguerie (valeur du code, rien à poser) ; Étanchéité fermée ; les autres dans Admin › Réglages |
| `SIRETS_DE_TEST` | posé (SIRET partagé des comptes de test) | jamais (refusé au démarrage) |
| `PAIEMENT` et prix Stripe (`STRIPE_PRIX_*`) | Stripe en mode test, prix de test | `stripe`, prix de production (étape 9) |
| E-mails | détournés vers Greg (sauf e-mails de compte) | envoyés aux vrais destinataires |
| `INDEXATION_SITE` (moteurs de recherche) | absent : `noindex` partout | `on` sur mobiiz.fr à l'étape 17 |
| Turnstile (anti-robot) | sans clés : coupé | clés posées (étape 3 bis) |
| `CHIFFREMENT_CLE` (chiffrement des fichiers) | à vérifier dans Vercel | posée par Greg |
| `GROUPE_ADMINS` | comprend l'admin de test | l'adresse de Greg seulement |
| Missions (Admin › Réglages) | allumées par l'interrupteur de l'admin (7 décembre 2026) | coupées (« Bientôt ») tant que les CGU ne sont pas relues |
| Offre de lancement (Admin › Réglages) | allumée | allumée |
| `PRO_MAX` | coupé | coupé |
| `CHANTIER_FICTIF`, `ACCES_DEMO`, `DEMO_PUBLIQUE` | coupés | coupés (les deux derniers refusés au démarrage) |
| Tâches planifiées (rappels, purges, sessions groupées) | ne tournent pas (Vercel ne les lance qu'en production) | tournent |

## 2. Retour arrière

- **Code** : dans Vercel, « Promote » le déploiement de production précédent (le site et l'API, ensemble). Les migrations
  sont additives : l'ancien code tourne sur la nouvelle base.
- **Données** : la branche ou l'instantané Neon de l'étape 5, et la sauvegarde nocturne chiffrée. Jamais de
  restauration de toute la base sans Greg : procédure dans `docs/securite-sauvegardes-couts-2026-11-27.md`, partie 4.
- **Achats groupés** : `GROUPE=off` (redéploiement) les éteint sans rien effacer. `GROUPE_DEPARTEMENTS=` (vide) ferme les
  départements, sans éteindre l'admin.
- **Mission** : l'interrupteur de l'admin, sans redéploiement.

## 2 bis. L'adresse contact@mobiiz.fr (Greg, 9 décembre 2026)

**En clair : contact@mobiiz.fr reçoit déjà les e-mails aujourd'hui.** Vérifié le 9 décembre 2026 sans rien toucher aux DNS
(lecture publique des enregistrements) :

- Le MX de mobiiz.fr pointe vers `receive-euw1.forge.rmta.net` : c'est la **réception de Resend** (décision du 26 octobre
  2026). Les DNS de mobiiz.fr sont chez Vercel.
- Un e-mail écrit à contact@mobiiz.fr arrive chez Resend, qui prévient l'API (webhook `email.received`). L'API le passe au
  filtre anti-arnaque (SPF, DKIM, DMARC), puis le **renvoie à l'adresse d'alerte réglée dans Admin › Réglages** (ta boîte
  Hotmail). Les alertes (signalements, erreurs) partent elles aussi à cette adresse, avec une copie à contact@ (qui n'est
  pas renvoyée une seconde fois : pas de doublon).
- La ligne `forward-email=…` qu'on voit dans les DNS est un reste d'un ancien essai (Forward Email). Elle ne sert à rien et
  ne gêne pas : ne pas y toucher.
- **À faire au lancement** : aujourd'hui, le webhook de Resend pointe vers l'API du **site de test**. Le jour J, il doit
  pointer vers l'API de production (étape 12).

### Recevoir contact@mobiiz.fr dans ta boîte perso (décision de Greg, 9 décembre 2026 : pas de vraie boîte)

**Ta décision est déjà en place, gratuitement** : aucune boîte, tout ce qui arrive sur contact@mobiiz.fr est transféré
vers ta boîte perso (par Resend, voir plus haut). Pour changer de boîte : Admin › Réglages › « Adresse d'alerte ».

**ATTENTION au transfert de Cloudflare (Email Routing) : à ne PAS faire tel quel.** Un domaine n'a qu'un seul aiguillage
du courrier (l'enregistrement MX). Cloudflare exige qu'on retire celui de Resend pour mettre le sien. Ce jour-là, **toutes
les adresses Mobiiz des artisans (`…@mobiiz.fr`) arrêtent de recevoir** : les réponses des négoces ne seraient plus
rangées dans Messages, et le filtre anti-arnaque ne verrait plus rien. Cloudflare demande aussi de déplacer les DNS de
mobiiz.fr de Vercel vers Cloudflare. Le seul moyen de passer par Cloudflare un jour : mettre d'abord les adresses des
artisans sur un sous-domaine (par exemple `@r.mobiiz.fr`), ce qui demande du code et casse les adresses déjà données aux
négoces. **Recommandation : garder le transfert actuel.**

Pour mémoire seulement (si les adresses des artisans quittent un jour mobiiz.fr) : compte Cloudflare gratuit › « Add a
site » mobiiz.fr › changer les serveurs de noms chez le registraire › Email › Email Routing › « Get started » › adresse
`contact`, destination ta boîte perso › cliquer le lien de vérification reçu › Cloudflare pose lui-même ses MX et son SPF.

### Protéger le domaine mobiiz.fr (à faire par Greg avant le lancement)

Lu dans l'annuaire public le 9 décembre 2026 : mobiiz.fr est enregistré depuis le 24 octobre 2026 et **expire le
24 octobre 2027** ; le registraire est Key-Systems (un revendeur : le domaine a sans doute été acheté dans Vercel, qui
gère déjà ses DNS) ; ses DNS sont chez Vercel.

1. **Trouver où il a été acheté** : Vercel › Domains. Il y est : c'est là. Sinon, cherche la facture du 24 octobre 2026.
2. **Renouvellement automatique : allumé**, et une carte de paiement valable jusqu'après octobre 2027. Un domaine expiré =
   plus de site, plus d'e-mails, plus de sites d'artisans.
3. **Double authentification** sur le compte qui détient le domaine (Vercel : Account Settings › Authentication), avec une
   application (Google Authenticator…) plutôt que des SMS, et les **codes de secours** rangés hors du téléphone.
4. **Verrou de transfert** (« Transfer lock » ou « Registrar lock ») : allumé, s'il est proposé.
5. **Cloudflare** : si un compte existe ou est créé un jour, même chose (double authentification, codes de secours).
6. Une alerte dans ton agenda le 1er octobre 2027 : vérifier que le renouvellement est bien passé.

### Répondre « en tant que » contact@mobiiz.fr

**Depuis Gmail (ça marche)** : Gmail envoie par le serveur d'envoi de Resend, déjà autorisé pour mobiiz.fr (SPF, DKIM).

1. Dans Resend : API Keys › « Create API Key », nom « Gmail contact », permission **Sending access** seulement, domaine
   mobiiz.fr. Copie la clé (elle ne se montre qu'une fois). Ne la colle jamais dans une discussion.
2. Dans Gmail (ordinateur) : roue › « Voir tous les paramètres » › « Comptes et importation » › « Envoyer des e-mails en
   tant que » › « Ajouter une autre adresse e-mail ».
3. Nom : « Mobiiz ». Adresse : `contact@mobiiz.fr`. Décocher « Traiter comme un alias ». « Étape suivante ».
4. Serveur SMTP : `smtp.resend.com`, port `465`, nom d'utilisateur `resend`, mot de passe : la clé de l'étape 1,
   « Connexion sécurisée SSL ». « Ajouter un compte ».
5. Gmail envoie un code à contact@mobiiz.fr : il arrive dans ta boîte d'alerte (renvoi ci-dessus). Colle-le dans Gmail.
6. Pour répondre : dans un e-mail, choisis « De : Mobiiz <contact@mobiiz.fr> ». Tu peux aussi le mettre par défaut.

**Depuis Outlook.com / Hotmail (ne marche pas)** : la version gratuite d'Outlook ne sait pas envoyer depuis une adresse
d'un autre domaine par un serveur extérieur. Choix possibles : un Gmail gratuit seulement pour ça (recommandé), ou plus
tard une vraie boîte (Microsoft 365 ou Google Workspace, payants) ; dans ce cas, **d'abord** l'ajouter au SPF et au DKIM de
mobiiz.fr, sinon tes messages seront refusés (`p=reject`), et ne pas toucher au MX sans régler les adresses des artisans.

## 2 ter. Les e-mails au lancement (vérifié le 9 décembre 2026, aucun DNS changé)

### Comment marchent les adresses Mobiiz des artisans

Chaque artisan a une adresse à lui, tirée de son nom (`toitures-martin@mobiiz.fr`). Quand il demande des prix, l'e-mail
au négoce part avec une adresse de réponse étiquetée (`toitures-martin+r…@mobiiz.fr`). Le négoce clique « Répondre » :
son e-mail arrive chez Resend (le MX de mobiiz.fr), Resend prévient l'API de Mobiiz, qui vérifie l'expéditeur (SPF, DKIM,
DMARC), retrouve la demande grâce à l'étiquette et range la réponse dans **Messages**, dans le bon chantier (le PDF devient
le devis reçu). L'artisan est prévenu dans la cloche et par un e-mail. Personne n'a de vraie boîte : tout est dans Mobiiz.

### Ce qu'il faut le jour J pour que la réception marche

Le domaine est le même en test et en production (mobiiz.fr), et il est déjà prêt :

| Élément | État le 9 décembre 2026 | À faire le jour J |
|---|---|---|
| MX de mobiiz.fr → `receive-euw1.forge.rmta.net` (réception Resend) | en place | rien |
| DKIM `resend._domainkey`, sous-domaine d'envoi `send.mobiiz.fr`, DMARC `p=reject` | en place | rien |
| Webhook Resend `email.received` | vise l'API du **site de test** | le faire viser l'API de production, avec son secret (`RESEND_WEBHOOK_SECRET`) : étape 12 |
| Variables de l'API de production | à poser | `EMAIL_DOMAINE=mobiiz.fr`, `EMAIL_EXPEDITEUR=contact`, `CONTACT_RENVOI_VERS`, clé Resend : étape 12 |

**Une seule API reçoit le courrier.** Une fois le webhook passé à la production, le site de test ne reçoit plus les
réponses des négoces ni contact@ (c'est voulu : un même e-mail rangé deux fois, ou contact@ transféré deux fois, serait
pire). Ne pas laisser deux webhooks actifs.

Contrôle le jour J : écrire à contact@mobiiz.fr depuis une adresse perso, puis, avec un compte de test, envoyer une
demande à ta propre adresse et y répondre : la réponse doit apparaître dans Messages, rangée dans son chantier.

### Combien d'e-mails, et quelle formule Resend

Chez Resend, **un e-mail reçu compte comme un e-mail envoyé** (page des quotas de Resend, lue le 9 décembre 2026).
Estimation par artisan actif et par jour : une demande de prix tous les deux jours à 4 ou 5 négoces (≈ 2,5 envois), les
réponses des négoces reçues (≈ 1,5), les avis à l'artisan (≈ 1), relances, groupé, compte et alertes (≈ 1) : **environ
6 e-mails par artisan actif et par jour**, plus une dizaine par jour pour contact@ et les alertes. Hypothèse prudente, à
recaler sur les vrais chiffres après un mois.

| Artisans actifs | Par jour | Par mois (30 jours) |
|---|---|---|
| 20 | ≈ 130 | ≈ 3 900 |
| 50 | ≈ 310 | ≈ 9 300 |
| 100 | ≈ 610 | ≈ 18 300 |

Formules Resend (page de prix lue le 9 décembre 2026) : **Gratuit** 3 000 par mois et **100 par jour** (reçus compris) ;
**Pro 20 $ par mois** : 50 000 par mois, **sans limite par jour** ; Scale à partir de 90 $ (100 000 par mois). Au-delà du
quota payant, l'excédent coûte 0,90 $ les 1 000 (à allumer soi-même).

**Recommandation : passer en Pro (20 $ par mois) AVANT le lancement**, au plus tard la veille. Dès 20 artisans actifs, le
Gratuit déborde chaque jour (≈ 130 pour 100), et un jour de dépassement bloque les demandes de prix aux négoces et les
codes de l'admin. Pro suffit jusqu'à environ 250 artisans actifs (≈ 45 000 par mois) ; regarder la page « Usage » de Resend
chaque mois, et passer à la formule supérieure quand un mois dépasse 40 000.

## 3. Après le lancement : la relecture par l'avocat

Règle changée (Greg, 28 novembre 2026, rappelée le 6 décembre) : avant, la relecture par l'avocat était à faire avant la
production → pas d'avocat au lancement ; elle vient après, et ne bloque rien du jour J.

- Les CGU / CGV, la politique de confidentialité et les mentions légales publiées le jour J (`docs/legal/`).
- **Missions** (Greg, 12 décembre 2026) : fermée au lancement ; les CGU de Missions (simple mise en relation, `docs/groupe/relecture-juridique-missions-2026-11-13.md`) sont à relire AVANT d'allumer l'interrupteur. À l'ouverture, écrire aux inscrits « Préviens-moi Missions » (métier `missions` de la liste d'attente ; le bouton « Prévenir les inscrits » ne connaît que les métiers : l'e-mail d'ouverture de Missions reste à coder).
- Les conditions négoces des achats groupés par sessions (pas de volume garanti, tenue du prix malgré les désistements,
  offre montrée aux artisans qui ont invité le négoce : changement MAJEUR, réacceptation) et le passage des CGU « aucune
  commande ni paiement dans Mobiiz ».
- Les conditions négoces du 21 novembre (repères de prix) : rien n'est montré avant la relecture.
- La discrétion des infos société (pied des sites et des e-mails) et la mention d'hébergement des sites d'artisans.
- La liste des points dans `docs/legal/README.md`.

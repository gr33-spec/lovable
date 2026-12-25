import { z } from "zod";
import { NOM_APP, lireMetiersOuverts, lireTableNombres, lireZonesActives, type MetiersOuverts } from "@baticlair/domain";
import { parseActivationCodes, parsePlans, type Plan } from "./plans.js";

/**
 * Configuration validée au démarrage : l'application refuse de démarrer si
 * une variable obligatoire manque ou est invalide (docs/architecture.md).
 * Les messages d'erreur citent les NOMS de variables, jamais leurs valeurs.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    DATABASE_URL: z.string().min(1),
    /** Secret de signature des sessions (≥ 32 caractères). */
    AUTH_SECRET: z.string().min(32),
    /**
     * URL publique par laquelle les navigateurs joignent l'API. En ligne,
     * c'est l'adresse du site web, qui relaie /v1/* vers l'API (même
     * origine : cookies de session fiables, y compris sur Safari).
     */
    API_PUBLIC_URL: z.url().default("http://localhost:4000"),
    /** URL de l'application web (CORS, redirections après vérification). */
    /** L'adresse du web ; plusieurs, séparées par des virgules, quand une prévisualisation en a une autre (la première sert aux liens). */
    WEB_APP_URL: z
      .string()
      .default("http://localhost:3000")
      .transform((v) => v.split(",").map((x) => x.trim().replace(/\/$/, "")).filter(Boolean))
      .pipe(z.array(z.url()).min(1)),
    /**
     * Envoi des e-mails transactionnels (vérification, mot de passe oublié) :
     * - `resend`   : envoi réel via Resend (RESEND_API_KEY, EMAIL_FROM) ;
     * - `disabled` : aucun envoi, et l'application le dit (mise en ligne sans clé) ;
     * - `console`  : affichés dans les logs (développement uniquement) ;
     * - `capture`  : conservés en mémoire (tests uniquement).
     * Par défaut : `resend` si une clé est fournie, sinon `console` en
     * développement et `disabled` en ligne.
     */
    EMAIL_PROVIDER: z.enum(["resend", "disabled", "console", "capture"]).optional(),
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Expéditeur, ex. « Mobiiz <contact@mondomaine.fr> » (domaine vérifié chez Resend). */
    EMAIL_FROM: z.string().min(3).optional(),
    /**
     * LES E-MAILS RÉELS (Greg, 24 octobre 2026) : le domaine vérifié chez Resend (« mobiiz.fr ») et l'adresse d'envoi
     * (« contact », Greg, 26 octobre 2026 ; avant « bonjour ») ; l'expéditeur devient « Mobiiz <contact@mobiiz.fr> ».
     * EMAIL_FROM, s'il est donné, l'emporte.
     */
    EMAIL_DOMAINE: z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i).optional(),
    EMAIL_EXPEDITEUR: z.string().regex(/^[a-z0-9._-]+$/i).default("contact"),
    /**
     * LA BOÎTE DE CONTACT (Greg, 26 octobre 2026 : « MX sur mobiiz.fr directement, chez Resend ») : les adresses du
     * domaine renvoyées chez Greg (« contact,bonjour » : contact@mobiiz.fr, et l'ancienne bonjour@ pour les e-mails déjà
     * partis), et l'adresse qui les reçoit (par défaut, la première de GROUPE_ADMINS).
     */
    CONTACT_ADRESSES: z.string().default("contact,bonjour"),
    CONTACT_RENVOI_VERS: z.email().optional(),
    /**
     * L'adresse de « Répondre » de chaque e-mail (Greg, 25 octobre 2026 : les réponses arrivent dans sa boîte par le
     * renvoi de contact@mobiiz.fr). Par défaut, l'adresse de l'expéditeur. Un e-mail qui doit répondre ailleurs
     * (l'artisan qui commande, l'adresse d'un lot) garde la sienne.
     */
    EMAIL_REPONDRE_A: z.string().email().optional(),
    /**
     * La liste blanche de la PRÉVISUALISATION : adresses ou domaines (« @exemple.fr »), séparés par des virgules. Les
     * autres destinataires sont redirigés vers EMAIL_REDIRECTION (objet « [TEST → destinataire réel] … »). Obligatoire
     * pour envoyer de vrais e-mails depuis une prévisualisation ; ignorée en production.
     */
    EMAILS_AUTORISES: z.string().optional(),
    EMAIL_REDIRECTION: z.email().optional(),
    /**
     * Taille maximale d'un document déposé : 10 Mo par défaut (lot B, 16 novembre 2026 ; avant : 20 Mo).
     * Au-delà de 4 Mo, le navigateur l'envoie en morceaux (`UploadParts`) :
     * une requête vers une fonction Vercel ne dépasse pas 4,5 Mo.
     */
    DOCUMENT_MAX_BYTES: z.coerce.number().int().positive().max(50_000_000).default(10_000_000),
    DOCUMENT_MAX_PAGES: z.coerce.number().int().positive().max(600).default(20),
    /** Taux de conversion utilisé pour AFFICHER les coûts IA en euros (les coûts sont stockés en dollars). */
    AI_USD_TO_EUR: z.string().regex(/^\d+(\.\d+)?$/).default("0.92"),
    /** Budget IA mensuel par entreprise en usage normal (prévision interne, PD-027). */
    AI_MONTHLY_BUDGET_EUR: z.string().regex(/^\d+(\.\d+)?$/).default("10"),
    /**
     * Garde-fou par document (PD-046) : au-delà de ce coût ESTIMÉ avant lecture,
     * le document n'est pas un devis normal (catalogue, annexes) et n'est pas
     * envoyé à l'IA. Un très gros devis (500 lignes scannées) reste bien en dessous.
     */
    /**
     * Comptes VALIDATEURS du référentiel (e-mails, séparés par des virgules) : ils voient les
     * calculs des règles encore en brouillon, marqués « provisoire », pour les valider sur de
     * vrais devis. Jamais ✓, jamais envoyés au fournisseur. Vide : personne.
     */
    REFERENTIAL_VALIDATORS: z.string().optional(),
    AI_ANALYSIS_MAX_EUR: z.string().regex(/^\d+(\.\d+)?$/).default("3"),
    /**
     * Lecture des devis par l'IA :
     * - `anthropic` : appels réels (BATICLAIR_ANTHROPIC_KEY, sinon ANTHROPIC_API_KEY) ;
     * - `disabled`  : pas d'IA, et l'application le dit ;
     * - `fake`      : extraction simulée, déterministe (développement et tests uniquement).
     * Par défaut : `anthropic` si une clé est fournie, sinon `disabled`.
     */
    AI_PROVIDER: z.enum(["anthropic", "openai", "enregistre", "disabled", "fake"]).optional(),
    /** Le second fournisseur (squelette, revue du 26 octobre 2026) : sa clé, lue seulement avec AI_PROVIDER=openai. */
    OPENAI_API_KEY: z.string().min(1).optional(),
    /** Délai maximal d'une lecture IA (ms) : au-delà, la tentative est arrêtée et notée « timeout ». */
    AI_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(300_000).default(170_000),
    /** La clé de l'app (Vercel, décision du fondateur 2026-10-12), lue avant ANTHROPIC_API_KEY. */
    BATICLAIR_ANTHROPIC_KEY: z.string().min(1).optional(),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    /**
     * Modèle de LECTURE du devis (appel IA n° 1). Règle changée (Greg, 8 décembre 2026) : avant, Opus 5.5 effort haut par
     * défaut → Sonnet 5.5 effort moyen, au lancement comme sur le test, même sans réglage (jamais Opus par défaut).
     * Mesure du devis zinc : 34 s au lieu de 72, 0,13 $ au lieu de 0,33 $, même liste (docs/quantitatif-ia-mesures.md).
     */
    AI_EXTRACTION_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    /**
     * Appel IA n° 2, le quantitatif en un passage (décision du fondateur, 2026-10-06 : 2 appels IA max par devis) :
     * `on` par défaut, `off` pour ne garder que la lecture et le moteur.
     */
    AI_QUANTITATIF: z.enum(["on", "off"]).default("on"),
    /** Modèle de l'appel n° 2 (il lit un dossier en texte, pas le PDF) : Sonnet 5.5 (§41 : Sonnet pour le raisonnement métier). */
    AI_QUANTITATIF_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    /** Lot 7 (6 novembre 2026) : l'IA qui rattache les réponses libres que le code n'a pas comprises. ÉTEINTE par défaut :
     * Greg l'allume après avoir vu le coût estimé (docs/parcours-produit-lots.md, lot 7). */
    INTERPRETE_IA: z.enum(["on", "off"]).default("off"),
    AI_INTERPRETE_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    /** Le plafond TOTAL de l'interprète (Greg, 7 novembre 2026 : 1 $ ou 500 interprétations sur le test). */
    /**
     * L'assistant connecté à l'IA (Greg, 12 novembre 2026 : « Ici, je veux une IA connectée ») : la phrase dite ou écrite
     * dans l'assistant est découpée en articles par le modèle, qui pose les questions du comptoir ; le code revalide.
     * ÉTEINT par défaut : sans lui, le code seul lit la phrase. Plafond TOTAL (coût et nombre de messages) : au-delà, le
     * code seul répond, rien n'est jamais acheté.
     */
    // Allumé par défaut, en production comme sur le test (Greg, 7 décembre 2026) ; l'interrupteur d'urgence est dans l'admin.
    ASSISTANT_IA: z.enum(["on", "off"]).default("on"),
    AI_ASSISTANT_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    // La fiche chantier et la conversation (cerveau). Sonnet 5.5 (Greg, 23 décembre 2026 : réponses plus rapides à la voix) ;
    // avant, Opus 5.5 (29 novembre 2026).
    AI_COMPREHENSION_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    // Effort moyen par défaut (Greg, 8 décembre 2026), avec Sonnet 5.5 : avant, « high ».
    AI_EXTRACTION_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
    /**
     * La réflexion du modèle avant d'écrire la lecture d'un devis (Greg, 17 novembre 2026 : « 24 secondes, c'est trop long.
     * Mesure où part le temps »). Mesure : le temps est celui des mots écrits par le modèle, réflexion comprise.
     * `auto` (défaut) : le modèle décide. `minimale` : il écrit sa réponse sans réfléchir d'abord (modèles qui le permettent).
     * À ne changer qu'après le jeu de test : la qualité de la lecture passe avant la vitesse.
     */
    AI_EXTRACTION_REFLEXION: z.enum(["auto", "minimale"]).default("auto"),
    /**
     * `on` : la lecture d'un devis part avec le métier du compte EN MÊME TEMPS que le repérage des métiers (2 à 4 secondes
     * gagnées). Quand le repérage trouve un autre métier ou plusieurs lots, cette lecture est écartée et refaite : elle
     * coûte alors une lecture de plus. Éteint par défaut.
     */
    LECTURE_ET_REPERAGE_ENSEMBLE: z.enum(["on", "off"]).default("off"),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    MICROSOFT_CLIENT_ID: z.string().min(1).optional(),
    MICROSOFT_CLIENT_SECRET: z.string().min(1).optional(),
    /** Catalogue des formules en JSON (voir modules/billing/application/plans.ts) ; défaut dans le code. */
    BILLING_PLANS: z.string().min(2).optional(),
    /** Codes d'activation manuelle d'une formule, pour les tests : « CODE:solo,AUTRE:pro ». Vide = désactivé. */
    PLAN_ACTIVATION_CODES: z.string().optional(),
    /**
     * Le paywall (limite de chantiers des formules) : EN PAUSE par défaut (fondateur, 2026-10-11 : « fais en sorte que je
     * puisse utiliser pour l'instant, on mettra le paywall actif plus tard ») ; `on` le rallume.
     */
    PAYWALL: z.enum(["on", "off"]).default("off"),
    /**
     * L'ACCÈS DÉMO (Greg, 7 novembre 2026, option 1, test.mobiiz.fr seulement) : « Découvrir l'application » ouvre un
     * espace fictif sans inscription. Coupé par défaut ; `on` l'allume ; refusé en production.
     */
    ACCES_DEMO: z.enum(["on", "off"]).default("off"),
    /**
     * LES SIRET FICTIFS DES JEUX DE TEST (recette du 14 novembre 2026) : lus par le groupé (`groupe.service.ts`) pour que les
     * comptes de test partagent un SIRET. Audit du 28 novembre 2026 (accord de Greg) : refusés en production, comme la démo.
     */
    SIRETS_DE_TEST: z.string().optional(),
    // LA DÉMONSTRATION PUBLIQUE EST RETIRÉE (Greg, 11 novembre 2026) : un visiteur n'entre plus dans une fausse session. Le
    // point d'entrée public (`POST /v1/public/demo/session`) ne s'ouvre que si ce réglage ET `ACCES_DEMO` sont allumés ;
    // coupé par défaut, partout. Le code de la démonstration reste, pour les tests internes, le temps de l'inventaire.
    DEMO_PUBLIQUE: z.enum(["on", "off"]).default("off"),
    /**
     * MISSIONS ENTRE ENTREPRISES (Greg, 10 novembre 2026) : annonces, réponses, conversations, dossier professionnel et profil
     * public. Coupé par défaut : routes en 404 et onglet absent ; allumé seulement sur la prévisualisation (test.mobiiz.fr).
     */
    MISSIONS_V1: z.enum(["on", "off"]).default("off"),
    /**
     * LES PACKS MÉTIER (décision de Greg, 24 décembre 2026) : au lancement, Mobiiz reste en couverture ; les autres métiers
     * sont préparés et CACHÉS. `PACKS_METIERS=on` ne les montre qu'aux comptes de test (`COMPTES_TEST_METIERS`, e-mails
     * séparés par des virgules, e-mail vérifié exigé). Coupé par défaut : routes en 404, rien à l'écran. Réglable dans
     * l'admin sans redéploiement (`ReglagePacks`).
     */
    PACKS_METIERS: z.enum(["on", "off"]).default("off"),
    COMPTES_TEST_METIERS: z.string().optional(),
    /** Le modèle qui remplit la fiche des packs (il ne calcule rien : le plus économique suffit). */
    AI_PACKS_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    ALERTES_GROUPE: z.enum(["on", "off"]).default("on"),
    /**
     * MA PAGE MOBIIZ (Greg, 16 novembre 2026) : où vont les photos des pages publiques. `blob` : Vercel Blob (CDN,
     * `BLOB_READ_WRITE_TOKEN`) ; `local` : un dossier du serveur (développement et tests, servi par l'API) ; `off` : pas de
     * photos. Par défaut : `blob` si le jeton est posé, sinon `local` hors production et `off` en production. Jamais en base.
     */
    STOCKAGE_PHOTOS: z.enum(["blob", "local", "off"]).optional(),
    BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
    STOCKAGE_PHOTOS_DOSSIER: z.string().min(1).optional(),
    /**
     * DÉCISIONS MVP (Greg, 12 novembre 2026, dossier de corrections UX, points 10 et 11) : « Mémoire de Mobiiz » et
     * « Brancher ton logiciel de devis » sortent de l'interface. Rien n'est supprimé (code, routes, données) : `on` les
     * remet à l'écran. La remise à zéro de ce que Mobiiz a retenu reste toujours dans « Données et confidentialité ».
     */
    MEMOIRE_VISIBLE: z.enum(["on", "off"]).default("off"),
    CONNEXIONS_LOGICIEL: z.enum(["on", "off"]).default("off"),
    /**
     * Le « chantier fictif » d'un vrai compte (Greg, 15 novembre 2026, lot B : « les utilisateurs essaient gratuitement
     * sur de vrais parcours »). Coupé par défaut : l'entrée, le bouton et les renvois ne s'affichent plus. Le code et les
     * chantiers fictifs déjà créés restent ; « on » les remet à l'écran, sans redéploiement de code.
     */
    CHANTIER_FICTIF: z.enum(["on", "off"]).default("off"),
    /**
     * Les métiers ouverts (Greg, 15 novembre 2026, lot C) : « tous », ou des codes séparés par des virgules
     * (« couverture,peinture,zinguerie »). Sans réglage : Couverture et Peinture en production, tout ailleurs. Les
     * autres métiers restent visibles avec le badge « Bientôt ». Ouvrir un métier = changer cette seule variable.
     */
    METIERS_OUVERTS_DEPART: z.string().optional(),
    /**
     * L'ABONNEMENT ARTISAN (Greg, 24 octobre 2026 : 49 € HT par mois ou 348 € HT par an, essai, paywall sur déposer, voir les résultats,
     * commander, recommander) : `on` par défaut ; `off` ouvre tout (aucun paywall, aucune facture).
     */
    ABONNEMENT: z.enum(["on", "off"]).default("on"),
    /** Pro Max proposé (Greg, 28 novembre 2026 : masqué au lancement). Coupé par défaut ; « on » le rouvre sans code. */
    PRO_MAX: z.enum(["on", "off"]).default("off"),
    /**
     * Le paiement : `simule` (page « Paiement (simulation) », factures « TEST », aucun argent) ou `stripe` (Checkout,
     * portail, webhooks signés ; `docs/groupe/STRIPE.md`). Les deux envoient les mêmes événements.
     */
    PAIEMENT: z.enum(["simule", "stripe"]).default("simule"),
    STRIPE_SECRET_KEY: z.string().min(8).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().min(8).optional(),
    /**
     * Les prix créés chez Stripe (« price_… ») pour les formules du 15 novembre 2026 : PRO 29 € HT par mois, PRO MAX 49 € HT
     * par mois. Des noms NEUFS, exprès : les anciennes variables `STRIPE_PRICE_ID_ESSENTIEL` (19,90 €) et
     * `STRIPE_PRICE_ID_PRO` (39,90 €) ne sont plus lues, pour qu'un ancien prix ne soit jamais facturé à la place du nouveau.
     */
    STRIPE_PRIX_PRO: z.string().min(4).optional(),
    STRIPE_PRIX_PROMAX: z.string().min(4).optional(),
    /** Les prix ANNUELS (290 € et 490 € HT par an) : facultatifs. Tant qu'ils manquent, l'annuel n'est pas proposé au paiement Stripe. */
    STRIPE_PRIX_PRO_ANNUEL: z.string().min(4).optional(),
    STRIPE_PRIX_PROMAX_ANNUEL: z.string().min(4).optional(),
    /**
     * L'OFFRE DE LANCEMENT (Greg, 28 novembre 2026) : Pro à 19,90 € HT par mois et 199 € HT par an. `STRIPE_PRIX_PRO` et
     * `STRIPE_PRIX_PRO_ANNUEL` sont alors le PRIX NORMAL (29,90 € et 299 €). Pendant l'offre, sans ces deux prix, le paiement
     * de Pro est refusé avec une phrase : jamais le prix normal facturé à la place de l'offre.
     */
    STRIPE_PRIX_PRO_LANCEMENT: z.string().min(4).optional(),
    STRIPE_PRIX_PRO_LANCEMENT_ANNUEL: z.string().min(4).optional(),
    /** Anciennes variables (Essentiel 19,90 €, Pro 39,90 €) : acceptées pour ne pas casser un environnement, plus jamais lues. */
    STRIPE_PRICE_ID_ESSENTIEL: z.string().min(4).optional(),
    STRIPE_PRICE_ID_PRO: z.string().min(4).optional(),
    STRIPE_PRICE_ID_ESSENTIEL_ANNUEL: z.string().min(4).optional(),
    STRIPE_PRICE_ID_PRO_ANNUEL: z.string().min(4).optional(),
    /** Ancien prix mensuel (49 €, avant le 30 octobre 2026) : plus lu. */
    STRIPE_PRICE_ID_MENSUEL: z.string().min(4).optional(),
    /** Ancien prix annuel (348 €, avant le 30 octobre 2026) : plus lu. */
    STRIPE_PRICE_ID_ANNUEL: z.string().min(4).optional(),
    /** Ancien nom du prix mensuel (une seule formule à 29 €) : plus lu. */
    STRIPE_PRICE_ID: z.string().min(4).optional(),
    /** Le taux de TVA créé chez Stripe (« txr_… », 20 %, non inclus) appliqué à l'abonnement. */
    STRIPE_TAX_RATE_ID: z.string().min(4).optional(),
    /**
     * L'identifiant du point d'accès Neon de la base de PRODUCTION (« ep-… »), donné aux seules prévisualisations : une
     * prévisualisation dont la base le contient refuse de démarrer (et de migrer, `scripts/garde-base-preview.mjs`).
     */
    BASE_PRODUCTION_HOTE: z.string().min(4).optional(),
    /**
     * BatiClair Groupé (document du fondateur, 2026-10-19) : DÉSACTIVÉ par défaut, « rien en prod sans mon accord
     * explicite » ; `on` l'ouvre (écrans, regroupement, envois aux négoces).
     */
    GROUPE: z.enum(["on", "off"]).default("off"),
    /** Clé d'intégration de l'API Sirene de l'INSEE (vérification du SIRET avant le groupé). Vide : vérification indisponible. */
    INSEE_API_KEY: z.string().min(1).optional(),
    /**
     * Vérification du SIRET : `insee` (l'API Sirene, la seule admise en production) ou `forme` (un SIRET bien formé vaut
     * vérifié : prévisualisation seulement, décision du fondateur, 2026-10-20). Refusé en production Vercel.
     */
    SIRET_VERIFICATION: z.enum(["insee", "forme"]).default("insee"),
    /**
     * L'émetteur de la facture de commission du groupé (décision du fondateur, 2026-10-20) : en variables, jamais en dur.
     * Les cinq vont ensemble ; sans elles, la facture dit « émetteur non configuré » et Greg est prévenu par le journal.
     */
    FACTURE_EMETTEUR_NOM: z.string().min(1).optional(),
    FACTURE_EMETTEUR_FORME: z.string().min(1).optional(),
    FACTURE_EMETTEUR_SIRET: z.string().min(9).optional(),
    FACTURE_EMETTEUR_ADRESSE: z.string().min(5).optional(),
    FACTURE_EMETTEUR_TVA: z.string().min(4).optional(),
    /** La TVA sur la commission, en pour cent (assujettie : 20). */
    FACTURE_TVA_POURCENT: z.coerce.number().min(0).max(100).default(20),
    /**
     * La facturation automatique des négoces (Greg, 24 octobre 2026 : plus de commission de 2 %). Éteinte par défaut : aucune
     * facture n'est émise ni relancée, aucun accord ne porte de taux. Le code reste, prêt pour une commission future
     * (« avec un préavis de 60 jours et l'accord du négoce »).
     */
    FACTURATION_NEGOCE: z.enum(["on", "off"]).default("off"),
    /** Le domaine des adresses de réponse des lots (`lot-<n°>@<domaine>`, webhook Resend entrant). Vide : pas d'adresse de réponse. */
    REPONSES_DOMAINE: z.string().min(3).optional(),
    /** Le secret de signature du webhook Resend (Svix, « whsec_… »). Vide : webhook fermé. */
    RESEND_WEBHOOK_SECRET: z.string().min(8).optional(),
    /** Les e-mails qui voient l'admin du groupé (étape 9) ; vides : les validateurs du référentiel (Greg). */
    GROUPE_ADMINS: z.string().optional(),
    /** Les départements où le groupé est ouvert (« 22,29 »), ou « * » pour tous (défaut). Décision du 2026-10-20 : le 22 d'abord en prod. */
    GROUPE_DEPARTEMENTS: z.string().default("*"),
    /**
     * Recentrage (Greg, 25 octobre 2026) : les départements où les regroupements existent (« 22 » au départ ; « * » :
     * tous). Hors zone active, l'artisan a tout sauf les regroupements. `GROUPE_DEPARTEMENTS` (s'il n'est pas « * ») prime.
     */
    ZONES_ACTIVES: z.string().default("22"),
    /** Le montant HT estimé (euros) sous lequel une ligne ne se regroupe pas. */
    SEUIL_LIGNE_GROUPABLE: z.coerce.number().min(0).default(1000),
    /** Sous ce nombre de participants, seulement « Regroupement en cours ». */
    SEUIL_ANONYMAT: z.coerce.number().int().min(2).default(5),
    /** Volume minimum par famille à la clôture, en euros HT estimés (« couverture=5000,charpente=4000 ») ; vide : défauts du domaine. */
    SEUIL_VOLUME_MIN: z.string().optional(),
    /** Les prix repères HT par type et unité, pour estimer une ligne (« ardoise:pieces=1.2,zinc:m=18 ») ; vide : aucun. */
    PRIX_REPERES: z.string().optional(),
    /** Les familles dont les gros articles se regroupent (« couverture,charpente,second_oeuvre »). */
    FAMILLES_GROUPABLES: z.string().default("couverture,zinguerie,etancheite,charpente,second_oeuvre"),
    /** Gratuit : lectures de devis par mois. */
    LECTURES_GRATUITES_MOIS: z.coerce.number().int().min(0).default(2),
    /** Sous ce nombre d'artisans actifs dans une zone, le payant y est offert. */
    SEUIL_ZONE_ACTIVE: z.coerce.number().int().min(1).default(10),
    /**
     * L'ACHAT GROUPÉ AUTOMATIQUE (Greg, 27 octobre 2026) : le délai de réponse des négoces (clôture = besoin − livraison −
     * réponse), le maximum d'alertes par jour et par entreprise, la commission de lancement (0 possible) pour les N premiers
     * achats groupés, le budget IA par jour pour lire les devis PDF des négoces (euros).
     */
    DELAI_REPONSE_NEGOCE_JOURS: z.coerce.number().int().min(1).max(30).default(3),
    ALERTES_ACHATS_GROUPES_JOUR: z.coerce.number().int().min(0).max(20).default(2),
    COMMISSION_LANCEMENT: z.coerce.number().min(0).max(20).optional(),
    COMMISSION_LANCEMENT_PREMIERS: z.coerce.number().int().min(0).max(10_000).default(20),
    BUDGET_IA_JOUR: z.string().regex(/^\d+(\.\d+)?$/).default("20"),
    /** Achat groupé par métier (Greg, 27 octobre 2026, 2e message) : 0 par défaut ; à 0, rien n'est calculé ni dit. */
    COMMISSION_DEFAUT: z.coerce.number().min(0).max(20).default(0),
    /** « oui » : l'admin valide les offres avant publication (point 14). */
    VALIDATION_ADMIN_OFFRES: z.enum(["oui", "non"]).default("oui"),
    DELAI_VALIDATION_ADMIN_HEURES: z.coerce.number().int().min(0).max(168).default(24),
    DELAI_COMMANDE_JOURS: z.coerce.number().int().min(1).max(60).default(5),
    EXCLUSION_MOIS: z.coerce.number().int().min(0).max(24).default(3),
    /** Lot 4 (6 novembre 2026) : la reconfirmation avant clôture écarte une liste non reconfirmée ; « on » partout sauf les tests (où chaque test l'allume). */
    RECONFIRMATION_GROUPE: z.enum(["on", "off"]).optional(),
    /** Les analyses offertes en tout à un compte gratuit, scans de liste compris (3 depuis le 15 novembre 2026 ; avant : 1). */
    LECTURES_IA_GRATUIT_TOTAL: z.coerce.number().int().min(0).max(1000).default(3),
    /** Le seuil de la suggestion « mets-les en achat groupé » par famille (« couverture=300,charpente=100 »). */
    SEUIL_SUGGESTION: z.string().optional(),
    /** Le délai de livraison avant la date de besoin. */
    DELAI_LIVRAISON_JOURS: z.coerce.number().int().min(0).max(60).default(10),
    /** Codes NAF du commerce de matériaux acceptés à l'inscription d'un négoce (séparés par des virgules). */
    NAF_MATERIAUX: z.string().optional(),
    /** Vérification du SIRET des négoces par l'API Recherche d'entreprises : `on` en ligne, `fake` dans les tests. */
    RECHERCHE_ENTREPRISES: z.enum(["on", "off", "fake"]).optional(),
    /** La base négoces Sirene (bloc 3 du plan) : départements importés et codes NAF du négoce de matériaux. */
    SIRENE_DEPARTEMENTS: z.string().default("22,29,35,56"),
    SIRENE_NAF: z.string().default("46.73A,46.73B,47.52A,47.52B"),
    VERCEL_ENV: z.string().optional(),
    /**
     * Limitation de débit (connexion, inscription, dépôts de devis, lecture IA) : `on` partout,
     * `off` uniquement pour les tests automatisés qui enchaînent des centaines de requêtes.
     */
    RATE_LIMIT: z.enum(["on", "off"]).default("on"),
    /**
     * LES MOTS DE PASSE FUITÉS (Greg, 26 octobre 2026, feu vert sécurité) : à l'inscription et au changement de mot de
     * passe, les 5 premiers caractères de l'empreinte SHA-1 partent à Have I Been Pwned (k-anonymat : jamais le mot de
     * passe) ; un mot de passe déjà fuité est refusé. Par défaut : en ligne oui, en local et en test non (pas de réseau).
     */
    MOTS_DE_PASSE_FUITES: z.enum(["on", "off"]).optional(),
    /**
     * TURNSTILE (Cloudflare, gratuit ; Greg, 26 octobre 2026, feu vert sécurité) : la clé secrète. Posée, l'inscription,
     * le mot de passe oublié et les pages négoce (inscription, lien de connexion) demandent le jeton du défi
     * (`x-captcha-response`). Vide : rien n'est demandé (local, tests, tant que Greg n'a pas créé le site Turnstile).
     */
    TURNSTILE_SECRET_KEY: z.string().min(10).optional(),
    /** Délai de réponse d'une lecture de devis : au-delà, « lecture en cours » et elle continue en arrière-plan. */
    /** Alertes de production (B5) : webhook (Slack, Discord, ntfy…) et/ou e-mail. Vide : pas d'alerte. */
    ALERT_WEBHOOK_URL: z.url().optional(),
    ALERT_EMAIL: z.email().optional(),
    /** Secret des tâches planifiées Vercel (purge des comptes inactifs) : Vercel l'envoie en « Bearer ». */
    CRON_SECRET: z.string().min(16).optional(),
    /** Lot B : clé des fichiers chiffrés au repos (32 octets en base64). Vide : rien n'est chiffré. Posée par Greg seulement. */
    CHIFFREMENT_CLE: z.string().optional(),
    /** Lot B : place accordée à la base (Neon gratuit : 0,5 Go) ; au-delà de 70 %, une alerte part. 0 : pas d'alerte. */
    BASE_TAILLE_MAX_MO: z.coerce.number().int().min(0).default(512),
    READING_ANSWER_WITHIN_MS: z.coerce.number().int().positive().max(60_000).default(8000),
  })
  .superRefine((env, ctx) => {
    const isDeployed = env.NODE_ENV === "production" || env.NODE_ENV === "staging";
    if (isDeployed && (env.EMAIL_PROVIDER === "console" || env.EMAIL_PROVIDER === "capture")) {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_PROVIDER"],
        message: "« console » et « capture » sont réservés au développement et aux tests",
      });
    }
    if (isDeployed && env.RATE_LIMIT === "off") {
      ctx.addIssue({ code: "custom", path: ["RATE_LIMIT"], message: "la limitation de débit ne se coupe pas en ligne" });
    }
    if (isDeployed && env.AI_PROVIDER === "fake") {
      ctx.addIssue({ code: "custom", path: ["AI_PROVIDER"], message: "« fake » est réservé au développement et aux tests" });
    }
    if (env.AI_PROVIDER === "openai" && !env.OPENAI_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["OPENAI_API_KEY"], message: "obligatoire avec AI_PROVIDER=openai" });
    }
    if (isDeployed && env.AI_PROVIDER === "enregistre") {
      ctx.addIssue({ code: "custom", path: ["AI_PROVIDER"], message: "« enregistre » est réservé au développement et aux tests" });
    }
    if (env.AI_PROVIDER === "anthropic" && !env.BATICLAIR_ANTHROPIC_KEY && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["BATICLAIR_ANTHROPIC_KEY"], message: "obligatoire avec AI_PROVIDER=anthropic" });
    }
    if (env.EMAIL_PROVIDER === "resend" && !env.RESEND_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "obligatoire avec EMAIL_PROVIDER=resend" });
    }
    if ((env.EMAIL_PROVIDER === "resend" || (!env.EMAIL_PROVIDER && env.RESEND_API_KEY)) && !env.EMAIL_FROM && !env.EMAIL_DOMAINE) {
      ctx.addIssue({ code: "custom", path: ["EMAIL_DOMAINE"], message: "obligatoire pour envoyer des e-mails (ou EMAIL_FROM)" });
    }
    for (const provider of ["GOOGLE", "MICROSOFT"] as const) {
      if (Boolean(env[`${provider}_CLIENT_ID`]) !== Boolean(env[`${provider}_CLIENT_SECRET`])) {
        ctx.addIssue({
          code: "custom",
          path: [`${provider}_CLIENT_SECRET`],
          message: `${provider}_CLIENT_ID et ${provider}_CLIENT_SECRET vont ensemble`,
        });
      }
    }
  });

export interface OAuthClientConfig {
  clientId: string;
  clientSecret: string;
}

export interface AppConfig {
  env: "development" | "test" | "staging" | "production";
  port: number;
  logLevel: string;
  databaseUrl: string;
  authSecret: string;
  apiPublicUrl: string;
  webAppUrl: string;
  /** Toutes les origines web acceptées (CORS, origines de confiance de l'authentification). */
  webAppOrigins: string[];
  /**
   * En prévisualisation Vercel, les adresses de prévisualisation du web (`https://<…>-gr33-spec.vercel.app`) sont
   * acceptées d'office : le fondateur teste une branche depuis son téléphone sans poser l'adresse à la main.
   */
  previewOriginPattern: RegExp | null;
  emailProvider: "resend" | "disabled" | "console" | "capture";
  resend?: { apiKey: string; from: string; replyTo?: string };
  /** R7 : le domaine des adresses Mobiiz des artisans (`EMAIL_DOMAINE`) ; null sans domaine (local, tests sans e-mail). */
  emailDomaine: string | null;
  /** La liste blanche de la prévisualisation (null en production et en local). */
  emailGarde: { autorises: string[]; redirigerVers: string | null } | null;
  /** Les adresses de contact du domaine (« contact@mobiiz.fr ») renvoyées vers `vers` ; null sans domaine ni destinataire. */
  contact: { adresses: string[]; vers: string } | null;
  oauth: { google?: OAuthClientConfig; microsoft?: OAuthClientConfig };
  documents: { maxBytes: number; maxPages: number };
  aiCost: { usdToEur: string; monthlyBudgetEur: string; analysisMaxEur: string };
  /** E-mails (en minuscules) des validateurs du référentiel. */
  referentialValidators: string[];
  billing: { plans: Plan[]; activationCodes: Record<string, string>; enforced: boolean };
  /** L'accès démo « Découvrir l'application » (visiteur fictif, sans inscription). */
  accesDemo: boolean;
  /** Le point d'entrée PUBLIC de la démonstration (coupé par défaut ; il faut aussi `accesDemo`). */
  demoPublique: boolean;
  /** Le groupé par sessions : toujours allumé depuis le 30 novembre 2026 (les anciens groupés sont supprimés). */
  achatsGroupesV1: true;
  /**
   * Les alertes du groupé (Greg, 9 décembre 2026) : allumées partout. `ALERTES_GROUPE=off` les coupe (parcours automatiques
   * du site, dont le résultat ne doit pas dépendre de l'heure ; ils en posent une par leur route de test).
   */
  alertesGroupe: boolean;
  missionsV1: boolean;
  /** Les packs métier cachés : l'interrupteur par défaut et les comptes de test par défaut (`ReglagePacks` passe devant). */
  packsMetiers: { actif: boolean; comptesDeTest: string[]; modele: string };
  /** Ma page Mobiiz : le stockage des photos (jamais la base). */
  pagesEntreprises: { stockage: "blob" | "local" | "off"; blobToken: string | null; dossierLocal: string };
  /** Rubriques sorties de l'interface du MVP, réactivables (`MEMOIRE_VISIBLE`, `CONNEXIONS_LOGICIEL`). */
  memoireVisible: boolean;
  connexionsLogiciel: boolean;
  /** Le chantier fictif d'un vrai compte (`CHANTIER_FICTIF`), retiré de l'interface par défaut. */
  chantierFictif: boolean;
  /** Production Vercel (`VERCEL_ENV=production`) : ni recette interne ni données « (démo) » chez un artisan. */
  vercelProduction: boolean;
  /** Les métiers utilisables (`METIERS_OUVERTS_DEPART`, la couverture sans réglage) ; les autres se lisent « Bientôt ». */
  metiersOuverts: MetiersOuverts;
  /** L'abonnement artisan (`ABONNEMENT`, `PAIEMENT`). */
  abonnement: {
    actif: boolean;
    paiement: "simule" | "stripe";
    /** Pro Max proposé (`PRO_MAX=on`) ; masqué au lancement. */
    proMaxPropose: boolean;
    stripe: { secretKey: string; webhookSecret: string; prix: { pro: string; promax: string }; prixAnnuel?: { pro: string | null; promax: string | null } | null; prixLancement?: { mensuel: string | null; annuel: string | null } | null; taxRateId: string | null } | null;
  };
  /** BatiClair Groupé : désactivé par défaut (`GROUPE=on` l'ouvre). */
  groupe: {
    enabled: boolean;
    inseeApiKey: string | null;
    siretVerification: "insee" | "forme";
    facture: { emetteur: { nom: string; forme: string | null; siret: string; adresse: string; tvaIntracom: string } | null; tvaPourcent: number; active: boolean };
    reponsesDomaine: string | null;
    resendWebhookSecret: string | null;
    admins: string[];
    /** `null` = tous les départements ; sinon la liste des départements ouverts. */
    departements: string[] | null;
    /** Recentrage (25 octobre 2026) : seuils et réglages des regroupements, du gratuit et du payant. */
    recentrage: { seuilLigneHt: number; seuilAnonymat: number; seuilVolumeMin: Record<string, number> | null; prixReperes: Record<string, number>; familles: string[]; lecturesGratuites: number; seuilZoneActive: number };
    /** Le regroupement négocié par un humain (business model final, 25 octobre 2026). */
    negocie: { delaiReponseJours: number; alertesJour: number; commissionLancement: number | null; commissionLancementPremiers: number; budgetIaJourEur: number; validationAdmin: boolean; delaiValidationAdminHeures: number; delaiCommandeJours: number; exclusionMois: number; reconfirmation: boolean; lecturesIaGratuitTotal: number; seuilSuggestion: Record<string, number> | null; commissionDefaut: number; delaiLivraisonJours: number; naf: string[] | null; rechercheEntreprises: "on" | "off" | "fake" };
    sirene: { departements: string[]; naf: string[] };
  };
  rateLimit: { enabled: boolean };
  /** Refuser un mot de passe présent dans Have I Been Pwned. */
  motsDePasseFuites: boolean;
  /** La clé secrète Turnstile ; null : pas de défi. */
  turnstileSecret: string | null;
  alerts: { webhookUrl?: string; email?: string };
  cronSecret?: string;
  chiffrementCle?: string;
  baseTailleMaxMo: number;
  ai: {
    provider: "anthropic" | "openai" | "enregistre" | "disabled" | "fake";
    apiKey?: string;
    /** Le nom de la variable d'où vient la clé (jamais sa valeur), dit par la route de santé. */
    keySource: "BATICLAIR_ANTHROPIC_KEY" | "ANTHROPIC_API_KEY" | "OPENAI_API_KEY" | null;
    /** Délai maximal d'une lecture (ms). */
    timeoutMs: number;
    extractionModel: string;
    quantitatif: boolean;
    quantitatifModel: string;
    /** Lot 7 : l'interprétation IA des réponses libres (éteinte par défaut) et son modèle. */
    interprete: boolean;
    interpreteModel: string;
    /** L'assistant connecté à l'IA (éteint par défaut), son modèle et son plafond total. */
    assistant: boolean;
    assistantModel: string;
    /** La compréhension des phrases de l'artisan en modifications de la fiche chantier (allumée avec l'assistant). */
    comprehensionModel: string;
    effort: "low" | "medium" | "high" | "xhigh" | "max";
    /** `minimale` : la lecture s'écrit sans réflexion préalable du modèle (`AI_EXTRACTION_REFLEXION`). */
    reflexion: "auto" | "minimale";
    /** La lecture part en même temps que le repérage des métiers (`LECTURE_ET_REPERAGE_ENSEMBLE`). */
    lectureEtReperageEnsemble: boolean;
    /** Délai de réponse d'une lecture avant de passer en arrière-plan (ms). */
    answerWithinMs: number;
  };
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Configuration invalide :\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

/** Les adresses de prévisualisation Vercel du compte gr33-spec (jamais un autre compte). */
export const PREVIEW_ORIGIN = /^https:\/\/[a-z0-9-]+-gr33-spec\.vercel\.app$/;
/** La même règle, écrite pour les origines de confiance de l'authentification (jokers sur l'hôte). */
export const PREVIEW_ORIGIN_JOKER = "https://*-gr33-spec.vercel.app";

export function originesAcceptees(config: Pick<AppConfig, "webAppOrigins" | "previewOriginPattern">, origin: string | undefined): boolean | null {
  if (!origin) return null;
  return config.webAppOrigins.includes(origin) || (config.previewOriginPattern?.test(origin) ?? false);
}

export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`),
    );
  }
  const e = parsed.data;
  const apiKey = e.BATICLAIR_ANTHROPIC_KEY ?? e.ANTHROPIC_API_KEY;
  let plans: Plan[];
  try {
    plans = parsePlans(e.BILLING_PLANS);
  } catch (err) {
    throw new ConfigError([`BILLING_PLANS : ${err instanceof Error ? err.message : String(err)}`]);
  }
  const isDeployed = e.NODE_ENV === "production" || e.NODE_ENV === "staging";
  const problemes: string[] = [];
  // En production, Stripe sans ses prix est une erreur de démarrage. En prévisualisation (site de test), des prix encore
  // absents ne coupent pas le site : le paiement répond « pas encore ouvert » (15 novembre 2026, nouveaux prix à créer).
  if (e.PAIEMENT === "stripe" && !(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET)) {
    problemes.push("PAIEMENT : « stripe » demande STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET");
  } else if (e.PAIEMENT === "stripe" && e.VERCEL_ENV === "production" && !(e.STRIPE_PRIX_PRO && e.STRIPE_PRIX_PROMAX)) {
    problemes.push("PAIEMENT : « stripe » demande STRIPE_PRIX_PRO et STRIPE_PRIX_PROMAX (les prix des formules Pro et Pro Max)");
  }
  // La prévisualisation ne touche jamais la base de production (Greg, 24 octobre 2026).
  if (e.VERCEL_ENV === "preview" && e.BASE_PRODUCTION_HOTE && e.DATABASE_URL.includes(e.BASE_PRODUCTION_HOTE)) {
    problemes.push("DATABASE_URL : cette prévisualisation pointe sur la base de production (BASE_PRODUCTION_HOTE)");
  }
  // Un paiement simulé en production donnerait l'accès sans payer.
  if (e.PAIEMENT === "simule" && e.ABONNEMENT === "on" && e.VERCEL_ENV === "production") {
    problemes.push("PAIEMENT : « simule » est réservé à la prévisualisation ; en production, PAIEMENT=stripe (ou ABONNEMENT=off)");
  }
  if (e.DEMO_PUBLIQUE === "on" && e.VERCEL_ENV === "production") {
    problemes.push("DEMO_PUBLIQUE : la démonstration publique est retirée, jamais en production");
  }
  if (e.CHANTIER_FICTIF === "on" && e.VERCEL_ENV === "production") {
    problemes.push("CHANTIER_FICTIF : le chantier fictif et ses négoces « (démo) » sont réservés à la prévisualisation, jamais en production");
  }
  if (e.ACCES_DEMO === "on" && e.VERCEL_ENV === "production") {
    problemes.push("ACCES_DEMO : l'accès démo est réservé à la prévisualisation (test.mobiiz.fr), jamais en production");
  }
  if ((e.SIRETS_DE_TEST ?? "").trim() && e.VERCEL_ENV === "production") {
    problemes.push("SIRETS_DE_TEST : les SIRET fictifs des jeux de test sont réservés à la prévisualisation, jamais en production");
  }
  if (e.SIRET_VERIFICATION === "forme" && e.VERCEL_ENV === "production") {
    problemes.push("SIRET_VERIFICATION : « forme » est réservé à la prévisualisation, jamais en production");
  }
  const autorises = (e.EMAILS_AUTORISES ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const envoiReel = e.EMAIL_PROVIDER === "resend" || (!e.EMAIL_PROVIDER && !!e.RESEND_API_KEY);
  if (e.VERCEL_ENV === "preview" && envoiReel && autorises.length === 0) {
    problemes.push("EMAILS_AUTORISES : obligatoire pour envoyer de vrais e-mails depuis une prévisualisation (la liste blanche)");
  }
  const emailFrom = e.EMAIL_FROM ?? (e.EMAIL_DOMAINE ? `${NOM_APP} <${e.EMAIL_EXPEDITEUR}@${e.EMAIL_DOMAINE}>` : undefined);
  const emailReponse = e.EMAIL_REPONDRE_A ?? (e.EMAIL_DOMAINE ? `${e.EMAIL_EXPEDITEUR}@${e.EMAIL_DOMAINE}` : undefined);
  if (problemes.length) throw new ConfigError(problemes);
  const emailProvider = e.EMAIL_PROVIDER ?? (e.RESEND_API_KEY ? "resend" : isDeployed ? "disabled" : "console");
  const oauth = (id?: string, secret?: string) => (id && secret ? { clientId: id, clientSecret: secret } : undefined);
  const google = oauth(e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET);
  const microsoft = oauth(e.MICROSOFT_CLIENT_ID, e.MICROSOFT_CLIENT_SECRET);
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    databaseUrl: e.DATABASE_URL,
    authSecret: e.AUTH_SECRET,
    apiPublicUrl: e.API_PUBLIC_URL,
    webAppUrl: e.WEB_APP_URL[0]!,
    webAppOrigins: e.WEB_APP_URL,
    previewOriginPattern: e.VERCEL_ENV === "preview" ? PREVIEW_ORIGIN : null,
    emailProvider,
    ...(emailProvider === "resend" && e.RESEND_API_KEY && emailFrom
      ? { resend: { apiKey: e.RESEND_API_KEY, from: emailFrom, ...(emailReponse ? { replyTo: emailReponse } : {}) } }
      : {}),
    emailDomaine: e.EMAIL_DOMAINE?.toLowerCase() ?? null,
    emailGarde: e.VERCEL_ENV !== "production" && autorises.length > 0 ? { autorises, redirigerVers: e.EMAIL_REDIRECTION?.toLowerCase() ?? autorises.find((x) => !x.startsWith("@")) ?? null } : null,
    contact: contactDe(e),
    oauth: { ...(google ? { google } : {}), ...(microsoft ? { microsoft } : {}) },
    documents: { maxBytes: e.DOCUMENT_MAX_BYTES, maxPages: e.DOCUMENT_MAX_PAGES },
    aiCost: { usdToEur: e.AI_USD_TO_EUR, monthlyBudgetEur: e.AI_MONTHLY_BUDGET_EUR, analysisMaxEur: e.AI_ANALYSIS_MAX_EUR },
    referentialValidators: (e.REFERENTIAL_VALIDATORS ?? "")
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter((x) => x.length > 0),
    // RÈGLE CHANGÉE (Greg, 14 novembre 2026, recette B2 et B3) : l'ancienne limite de chantiers (essai 3, Solo 10, Pro 30)
    // ne s'applique plus jamais, même avec `PAYWALL=on` : elle bloquait un abonné Pro au 4e chantier et montrait d'anciens
    // prix. Les listes sont sans limite pour tous (page Tarifs) ; seules les formules Gratuit, Pro et Pro Max comptent.
    billing: { plans, activationCodes: parseActivationCodes(e.PLAN_ACTIVATION_CODES), enforced: false },
    accesDemo: e.ACCES_DEMO === "on",
    demoPublique: e.ACCES_DEMO === "on" && e.DEMO_PUBLIQUE === "on",
    achatsGroupesV1: true,
    alertesGroupe: e.ALERTES_GROUPE !== "off",
    missionsV1: e.MISSIONS_V1 === "on",
    packsMetiers: { actif: e.PACKS_METIERS === "on", comptesDeTest: (e.COMPTES_TEST_METIERS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean), modele: e.AI_PACKS_MODEL },
    pagesEntreprises: {
      stockage: e.STOCKAGE_PHOTOS ?? (e.BLOB_READ_WRITE_TOKEN ? "blob" : e.NODE_ENV === "production" ? "off" : "local"),
      blobToken: e.BLOB_READ_WRITE_TOKEN ?? null,
      dossierLocal: e.STOCKAGE_PHOTOS_DOSSIER ?? `${process.env.TMPDIR ?? "/tmp"}/mobiiz-pages`,
    },
    memoireVisible: e.MEMOIRE_VISIBLE === "on",
    connexionsLogiciel: e.CONNEXIONS_LOGICIEL === "on",
    chantierFictif: e.CHANTIER_FICTIF === "on",
    vercelProduction: e.VERCEL_ENV === "production",
    metiersOuverts: lireMetiersOuverts(e.METIERS_OUVERTS_DEPART),
    abonnement: {
      actif: e.ABONNEMENT === "on",
      paiement: e.PAIEMENT,
      proMaxPropose: e.PRO_MAX === "on",
      stripe:
        e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET && e.STRIPE_PRIX_PRO && e.STRIPE_PRIX_PROMAX
          ? { secretKey: e.STRIPE_SECRET_KEY, webhookSecret: e.STRIPE_WEBHOOK_SECRET, prix: { pro: e.STRIPE_PRIX_PRO, promax: e.STRIPE_PRIX_PROMAX }, prixAnnuel: { pro: e.STRIPE_PRIX_PRO_ANNUEL ?? null, promax: e.STRIPE_PRIX_PROMAX_ANNUEL ?? null }, prixLancement: { mensuel: e.STRIPE_PRIX_PRO_LANCEMENT ?? null, annuel: e.STRIPE_PRIX_PRO_LANCEMENT_ANNUEL ?? null }, taxRateId: e.STRIPE_TAX_RATE_ID ?? null }
          : null,
    },
    groupe: {
      enabled: e.GROUPE === "on",
      inseeApiKey: e.INSEE_API_KEY ?? null,
      siretVerification: e.SIRET_VERIFICATION,
      facture: {
        emetteur:
          e.FACTURE_EMETTEUR_NOM && e.FACTURE_EMETTEUR_SIRET && e.FACTURE_EMETTEUR_ADRESSE && e.FACTURE_EMETTEUR_TVA
            ? { nom: e.FACTURE_EMETTEUR_NOM, forme: e.FACTURE_EMETTEUR_FORME ?? null, siret: e.FACTURE_EMETTEUR_SIRET, adresse: e.FACTURE_EMETTEUR_ADRESSE, tvaIntracom: e.FACTURE_EMETTEUR_TVA }
            : null,
        tvaPourcent: e.FACTURE_TVA_POURCENT,
        active: e.FACTURATION_NEGOCE === "on",
      },
      reponsesDomaine: e.REPONSES_DOMAINE ?? null,
      resendWebhookSecret: e.RESEND_WEBHOOK_SECRET ?? null,
      // La liste blanche de l'admin : GROUPE_ADMINS seule, jamais élargie en douce (Greg, 26 octobre 2026).
      admins: (e.GROUPE_ADMINS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
      departements:
        e.GROUPE_DEPARTEMENTS.trim() !== "*"
          ? e.GROUPE_DEPARTEMENTS.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean)
          : e.ZONES_ACTIVES.trim() === "*"
            ? null
            : lireZonesActives(e.ZONES_ACTIVES),
      recentrage: {
        seuilLigneHt: e.SEUIL_LIGNE_GROUPABLE,
        seuilAnonymat: e.SEUIL_ANONYMAT,
        seuilVolumeMin: e.SEUIL_VOLUME_MIN ? lireTableNombres(e.SEUIL_VOLUME_MIN) : null,
        prixReperes: lireTableNombres(e.PRIX_REPERES),
        familles: e.FAMILLES_GROUPABLES.split(",").map((x) => x.trim()).filter(Boolean),
        lecturesGratuites: e.LECTURES_GRATUITES_MOIS,
        seuilZoneActive: e.SEUIL_ZONE_ACTIVE,
      },
      negocie: {
        commissionDefaut: e.COMMISSION_DEFAUT,
        delaiLivraisonJours: e.DELAI_LIVRAISON_JOURS,
        delaiReponseJours: e.DELAI_REPONSE_NEGOCE_JOURS,
        alertesJour: e.ALERTES_ACHATS_GROUPES_JOUR,
        commissionLancement: e.COMMISSION_LANCEMENT ?? null,
        commissionLancementPremiers: e.COMMISSION_LANCEMENT_PREMIERS,
        budgetIaJourEur: Number(e.BUDGET_IA_JOUR),
        validationAdmin: e.VALIDATION_ADMIN_OFFRES === "oui",
        delaiValidationAdminHeures: e.DELAI_VALIDATION_ADMIN_HEURES,
        delaiCommandeJours: e.DELAI_COMMANDE_JOURS,
        exclusionMois: e.EXCLUSION_MOIS,
        reconfirmation: e.RECONFIRMATION_GROUPE ? e.RECONFIRMATION_GROUPE === "on" : e.NODE_ENV !== "test",
        lecturesIaGratuitTotal: e.LECTURES_IA_GRATUIT_TOTAL,
        seuilSuggestion: e.SEUIL_SUGGESTION ? lireTableNombres(e.SEUIL_SUGGESTION) : null,
        naf: e.NAF_MATERIAUX ? e.NAF_MATERIAUX.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) : null,
        rechercheEntreprises: e.RECHERCHE_ENTREPRISES ?? (e.NODE_ENV === "test" ? "fake" : "on"),
      },
      sirene: { departements: e.SIRENE_DEPARTEMENTS.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean), naf: e.SIRENE_NAF.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) },
    },
    rateLimit: { enabled: e.RATE_LIMIT === "on" },
    motsDePasseFuites: (e.MOTS_DE_PASSE_FUITES ?? (isDeployed ? "on" : "off")) === "on",
    turnstileSecret: e.TURNSTILE_SECRET_KEY ?? null,
    ...(e.CRON_SECRET ? { cronSecret: e.CRON_SECRET } : {}),
    ...(e.CHIFFREMENT_CLE?.trim() ? { chiffrementCle: e.CHIFFREMENT_CLE } : {}),
    baseTailleMaxMo: e.BASE_TAILLE_MAX_MO,
    alerts: { ...(e.ALERT_WEBHOOK_URL ? { webhookUrl: e.ALERT_WEBHOOK_URL } : {}), ...(e.ALERT_EMAIL ? { email: e.ALERT_EMAIL } : {}) },
    ai: {
      provider: e.AI_PROVIDER ?? (apiKey ? "anthropic" : "disabled"),
      ...(e.AI_PROVIDER === "openai" ? { apiKey: e.OPENAI_API_KEY! } : apiKey ? { apiKey } : {}),
      keySource: e.AI_PROVIDER === "openai" ? "OPENAI_API_KEY" : e.BATICLAIR_ANTHROPIC_KEY ? "BATICLAIR_ANTHROPIC_KEY" : e.ANTHROPIC_API_KEY ? "ANTHROPIC_API_KEY" : null,
      timeoutMs: e.AI_TIMEOUT_MS,
      extractionModel: e.AI_EXTRACTION_MODEL,
      quantitatif: e.AI_QUANTITATIF === "on",
      quantitatifModel: e.AI_QUANTITATIF_MODEL,
      interprete: e.INTERPRETE_IA === "on",
      interpreteModel: e.AI_INTERPRETE_MODEL,
      assistant: e.ASSISTANT_IA === "on",
      assistantModel: e.AI_ASSISTANT_MODEL,
      comprehensionModel: e.AI_COMPREHENSION_MODEL,
      effort: e.AI_EXTRACTION_EFFORT,
      reflexion: e.AI_EXTRACTION_REFLEXION,
      lectureEtReperageEnsemble: e.LECTURE_ET_REPERAGE_ENSEMBLE === "on",
      answerWithinMs: e.READING_ANSWER_WITHIN_MS,
    },
  };
}

/** La boîte de contact : `contact@<EMAIL_DOMAINE>` (et les autres noms donnés) renvoyée chez l'admin. */
function contactDe(e: { EMAIL_DOMAINE?: string | undefined; CONTACT_ADRESSES: string; CONTACT_RENVOI_VERS?: string | undefined; GROUPE_ADMINS?: string | undefined }): { adresses: string[]; vers: string } | null {
  const vers = (e.CONTACT_RENVOI_VERS ?? (e.GROUPE_ADMINS ?? "").split(",")[0] ?? "").trim().toLowerCase();
  if (!e.EMAIL_DOMAINE || !vers) return null;
  const domaine = e.EMAIL_DOMAINE.toLowerCase();
  const adresses = e.CONTACT_ADRESSES.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).map((x) => `${x}@${domaine}`);
  // Jamais de boucle : l'adresse qui reçoit le renvoi n'est pas une adresse de contact.
  return adresses.includes(vers) ? null : { adresses, vers };
}

import { defineConfig, devices } from "@playwright/test";

// Aucun parcours n'appelle l'API Anthropic réelle (Greg, 25 octobre 2026) : les clés du shell ne passent jamais aux serveurs.
delete process.env.BATICLAIR_ANTHROPIC_KEY;
delete process.env.ANTHROPIC_API_KEY;

/**
 * Parcours de bout en bout, dans un vrai navigateur, contre la vraie API
 * et une vraie base PostgreSQL. Démarre l'API (port 4000) et le site
 * (port 3000) sauf s'ils tournent déjà.
 */
export const apiEnv = {
  NODE_ENV: "test",
  // La base des parcours garde son catalogue d'une passe à l'autre : elle se remet à l'amorce au démarrage (jamais en ligne).
  CATALOGUE_SYNCHRO_AUTO: "on",
  PORT: "4000",
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgresql://postgres@localhost:5432/baticlair_e2e",
  AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0000",
  API_PUBLIC_URL: "http://localhost:3000",
  WEB_APP_URL: "http://localhost:3000",
  // Les e-mails sont capturés et lus par les parcours (boîte aux lettres de test, `GET /v1/internal/test/emails`, secret CRON_SECRET).
  EMAIL_PROVIDER: process.env.E2E_EMAIL_PROVIDER ?? "capture",
  CRON_SECRET: "e2e-secret-de-la-tache",
  // Les alertes du groupé (9 décembre 2026) dépendent de l'heure (heures calmes) : coupées ici, pour que les parcours donnent
  // le même résultat à toute heure ; un parcours en pose une par sa route de test (`/v1/internal/test/alerte-groupe`).
  ALERTES_GROUPE: "off",
  // Le code SMS du groupé (18 décembre 2026) : coupé pour les parcours d'avant ; le parcours de la feuille l'allume par sa
  // route de test (`/v1/internal/test/code-sms`). Aucun SMS ne part jamais (pas de clé Brevo), code fixe 123456.
  CODE_SMS_GROUPE: "off",
  // BatiClair Groupé, étape 8 : le webhook Resend entrant et l'adresse de réponse des lots, la facture de commission.
  RESEND_WEBHOOK_SECRET: "whsec_ZTJlLXNlY3JldC1kdS13ZWJob29rLTAwMDA=",
  // R7 : les adresses Mobiiz des artisans (`toitures-martin@mobiiz.test`), reçues par le même webhook.
  EMAIL_DOMAINE: "mobiiz.test",
  REPONSES_DOMAINE: "reponses.example.com",
  FACTURE_EMETTEUR_NOM: "Société Émettrice",
  FACTURE_EMETTEUR_FORME: "SARL",
  FACTURE_EMETTEUR_SIRET: "000 000 000 00000",
  FACTURE_EMETTEUR_ADRESSE: "1 rue de l'Exemple, 22000 Ville",
  FACTURE_EMETTEUR_TVA: "FR00000000000",
  AI_PROVIDER: "fake",
  // Allumé par défaut depuis le 7 décembre 2026 : les parcours d'avant le gardent éteint (les parcours activés l'allument).
  ASSISTANT_IA: "off",
  PLAN_ACTIVATION_CODES: "E2E-SOLO-CODE:solo",
  // Le paywall est en pause en production (fondateur, 2026-10-11) ; les parcours gardent son écran prêt pour plus tard.
  PAYWALL: "on",
  // L'accès démo « Découvrir l'application » (Greg, 7 novembre 2026) : allumé ici comme sur test.mobiiz.fr.
  ACCES_DEMO: "on",
  // Le chantier fictif d'un vrai compte est retiré de l'interface (Greg, 15 novembre 2026) : coupé par défaut. Il reste
  // allumé ICI pour les parcours qui gardent son code sous test ; les parcours activés (`ag-v1`) vérifient son absence.
  CHANTIER_FICTIF: "on",
  // La démonstration publique est retirée (Greg, 11 novembre 2026) : la landing n'a plus de bouton. Le point d'entrée reste
  // ouvert ICI seulement, pour le parcours interne qui garde la session fictive sous test (`acces-demo.spec.ts`).
  DEMO_PUBLIQUE: "on",
  // Les parcours vérifient la limite de l'essai (3 chantiers), comme à l'ouverture ; en bêta, l'essai est sans limite.
  BILLING_PLANS: JSON.stringify([
    { key: "trial", label: "Essai gratuit", projectLimit: 3, period: "trial", priceEurMonth: null, offered: false },
    { key: "solo", label: "Solo", projectLimit: 10, period: "month", priceEurMonth: 39, offered: true },
    { key: "pro", label: "Pro", projectLimit: 30, period: "month", priceEurMonth: 79, offered: true },
  ]),
  LOG_LEVEL: "warn",
  // 26 parcours créent chacun un compte et une entreprise depuis la même adresse : la limite de débit (5 entreprises/h) les bloquerait ; elle a son propre test API.
  RATE_LIMIT: "off",
  // Un seul compte par SIRET vérifié (14 novembre 2026) : les parcours partagent un SIRET fictif ; la vraie règle a son test serveur.
  SIRETS_DE_TEST: "73282932000074",
  // BatiClair Groupé : allumé pour ses parcours ; une entreprise sans SIRET vérifié n'en voit rien (gratuit pour l'artisan).
  GROUPE: "on",
  // Étape 9 : l'admin du groupé (journal, lots, factures) pour ce seul compte des parcours.
  GROUPE_ADMINS: "admin-groupe@example.fr",
  // Business model final (25 octobre 2026) : un chasseur d'opportunités par appareil des parcours (téléphone, ordinateur).
  CHASSEURS: "chasseur-telephone@example.fr,chasseur-ordinateur@example.fr",
  // Recentrage (25 octobre 2026) : les regroupements ouverts dans toute la métropole sauf Paris (75), qui sert au parcours
  // « hors zone active » ; des prix repères de TEST (pas des prix réels) et le volume minimum de la couverture.
  ZONES_ACTIVES: Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, "0"))
    .filter((z) => z !== "75" && z !== "20")
    .join(","),
  PRIX_REPERES: "ardoise:pieces=1.2,liteau:m=0.5",
  SEUIL_VOLUME_MIN: "couverture=3000",
};

/**
 * Safari (audit du 18 décembre 2026, paquet 5) : les parcours principaux (étiquette `@safari` : inscription, quantitatif,
 * envoi aux négoces, groupé) rejoués sur le VRAI moteur de Safari (WebKit), au format iPhone. Seulement quand
 * `PW_SAFARI=on` (job « Parcours Safari » de la CI, qui installe WebKit) : les autres séries n'ont pas WebKit.
 */
export const safari =
  process.env.PW_SAFARI === "on"
    ? [
        {
          name: "safari",
          grep: /@safari/,
          use: {
            ...devices["iPhone 13"],
            launchOptions: {},
            // Sur un vrai iPhone, la feuille « Mobiiz sur ton écran d'accueil » s'ouvre une fois après la première action utile ;
            // elle a son propre parcours (`alertes-installation.spec.ts`) : ici, déjà proposée, pour ne pas couvrir l'écran.
            storageState: {
              cookies: [],
              origins: [{ origin: "http://localhost:3000", localStorage: [{ name: "ag-comment-ca-marche-vu", value: "e2e" }, { name: "mobiiz.installation", value: JSON.stringify({ feuilleProposee: true }) }] }],
            },
          },
        },
      ]
    : [];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    // « Comment ça marche » des achats groupés s'ouvre en plein écran à la première visite : déjà vu dans les parcours,
    // sauf ceux qui le regardent (ils vident la clé). Greg, 15 décembre 2026.
    storageState: { cookies: [], origins: [{ origin: "http://localhost:3000", localStorage: [{ name: "ag-comment-ca-marche-vu", value: "e2e" }] }] },
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } } : {}),
  },
  projects: [
    { name: "telephone", use: { ...devices["Pixel 7"] } },
    { name: "ordinateur", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    ...safari,
  ],
  webServer: [
    {
      // Dette n° 2 (21 octobre) : chaque série repart d'une base vide, sinon les lots des séries précédentes (même
      // département, même référence) faussent les parcours groupé.
      command: "pnpm --filter @baticlair/api exec prisma migrate deploy && pnpm --filter @baticlair/api exec node scripts/vider-base-e2e.mjs && pnpm --filter @baticlair/api exec tsx src/main.ts",
      url: "http://localhost:4000/v1/health",
      env: apiEnv,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "pnpm start",
      url: "http://localhost:3000/connexion",
      env: { API_URL: "http://localhost:4000" },
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});

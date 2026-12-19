import { defineConfig } from "vitest/config";

const databaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5432/baticlair_test";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/support/global-setup.ts"],
    // Aucun test n'appelle l'API Anthropic réelle (Greg, 25 octobre 2026) : clés retirées, appels refusés.
    setupFiles: ["test/support/sans-ia-reelle.ts", "test/support/horloge-decalee.ts"],
    // Les tests d'intégration partagent une base : exécution séquentielle.
    fileParallelism: false,
    // Les plus gros tests (verrous simultanés, devis de 324 lignes) passent 5 s sur une machine chargée : la limite, pas la règle.
    testTimeout: 20_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      AUTH_SECRET: "test-secret-test-secret-test-secret-000",
      EMAIL_PROVIDER: "capture",
      AI_PROVIDER: "fake",
      // L'assistant est allumé par défaut depuis le 7 décembre 2026 : les tests d'avant le gardent éteint ; ceux qui le veulent l'allument.
      ASSISTANT_IA: "off",
      LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? "silent",
      // Les tests enchaînent des centaines de requêtes depuis une même adresse ; rate-limit.test.ts rétablit la vraie limite.
      RATE_LIMIT: "off",
      // Un seul compte par SIRET vérifié (14 novembre 2026) : le SIRET fictif des jeux de test se partage ; siret-unique.test.ts vérifie la vraie règle.
      SIRETS_DE_TEST: "73282932000074",
      // Recentrage (25 octobre 2026) : les tests d'avant ouvrent les regroupements partout ; recentrage.test.ts règle le 22.
      ZONES_ACTIVES: "*",
      API_PUBLIC_URL: "http://localhost:4000",
      WEB_APP_URL: "http://localhost:3000",
      // Les tests métier créent librement des chantiers ; billing.test.ts vérifie les vraies limites.
      BILLING_PLANS: JSON.stringify([
        { key: "trial", label: "Essai gratuit", projectLimit: 1000, period: "trial", priceEurMonth: null, offered: false },
        { key: "solo", label: "Solo", projectLimit: 10, period: "month", priceEurMonth: 39, offered: true },
      ]),
    },
  },
});

import { defineConfig, devices } from "@playwright/test";
import base, { apiEnv, safari } from "./playwright.config";

/**
 * ACHATS GROUPÉS (Greg, 7 novembre 2026 ; seuls depuis le 30 novembre 2026, toujours allumés) : les parcours du circuit
 * et des écrans qui l'accompagnent. iPhone SE, Android, ordinateur.
 * MISSIONS_V1 allumé aussi (Greg, 10 novembre 2026) : c'est la configuration de test.mobiiz.fr, quatre onglets.
 */
const webServer = Array.isArray(base.webServer) ? base.webServer : [];
export default defineConfig({
  ...base,
  testDir: "./e2e-ag-v1",
  projects: [
    { name: "iphone-se", use: { ...devices["iPhone SE"], browserName: "chromium" } },
    { name: "android", use: { ...devices["Pixel 7"] } },
    { name: "ordinateur", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    ...safari,
  ],
  webServer: webServer.map((w, i) => (i === 0 ? { ...w, env: { ...apiEnv, MISSIONS_V1: "on", ASSISTANT_IA: "on", EMAIL_CONFIRME_ENVOI: "on", CHANTIER_FICTIF: "off" } } : w)),
});

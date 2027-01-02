import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config/config.js";

/**
 * PASSE AVANT LANCEMENT (1er janvier 2027) : Pro Max est masqué au lancement. Avant, la production refusait de démarrer sans le
 * prix Pro Max, et la formule Pro était coupée avec lui. Le prix Pro Max n'est exigé que si Pro Max est proposé.
 */
const STRIPE = { PAIEMENT: "stripe", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test_secret", STRIPE_PRIX_PRO: "price_1990", STRIPE_PRIX_PROMAX: undefined };
const problemes = (env: Record<string, string | undefined>): string => {
  try {
    loadConfig({ ...process.env, ...env });
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

describe("Stripe sans prix Pro Max", () => {
  it("Pro Max masqué : la formule Pro est branchée sans prix Pro Max", () => {
    const c = loadConfig({ ...process.env, ...STRIPE, PRO_MAX: "off" });
    expect(c.abonnement.stripe?.prix).toEqual({ pro: "price_1990", promax: null });
  });
  it("en production, Pro Max masqué : aucun refus de démarrage à cause du prix Pro Max", () => {
    expect(problemes({ ...STRIPE, PRO_MAX: "off", VERCEL_ENV: "production" })).not.toMatch(/STRIPE_PRIX_PROMAX/);
  });
  it("en production, Pro Max proposé sans son prix : refus clair", () => {
    expect(problemes({ ...STRIPE, PRO_MAX: "on", VERCEL_ENV: "production" })).toMatch(/STRIPE_PRIX_PROMAX/);
    expect(loadConfig({ ...process.env, ...STRIPE, PRO_MAX: "on" }).abonnement.stripe).toBeNull();
  });
  it("en production, sans prix Pro : refus clair", () => {
    expect(problemes({ ...STRIPE, STRIPE_PRIX_PRO: undefined, PRO_MAX: "off", VERCEL_ENV: "production" })).toMatch(/STRIPE_PRIX_PRO\b/);
  });

  it("en production, le secret des tâches planifiées est exigé (sans lui, aucune purge ne tourne)", () => {
    expect(problemes({ VERCEL_ENV: "production", CRON_SECRET: undefined })).toMatch(/CRON_SECRET/);
    expect(problemes({ VERCEL_ENV: "production", CRON_SECRET: "secret-des-taches-0000" })).not.toMatch(/CRON_SECRET/);
    expect(problemes({ VERCEL_ENV: "preview", CRON_SECRET: undefined })).not.toMatch(/CRON_SECRET/);
  });
});

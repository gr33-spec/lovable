import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config/config.js";

/**
 * LES SIRET DE TEST, JAMAIS EN PRODUCTION (audit de nuit du 28 novembre 2026, accord de Greg) : `SIRETS_DE_TEST` laisse
 * plusieurs comptes de test partager un SIRET vérifié. En production, il ouvrirait une brèche dans « un seul compte par
 * SIRET vérifié » : la configuration refuse de démarrer, comme pour `ACCES_DEMO` et `DEMO_PUBLIQUE`.
 */
describe("SIRETS_DE_TEST", () => {
  it("posé en production : la configuration refuse de démarrer, en le nommant", () => {
    expect(() => loadConfig({ ...process.env, SIRETS_DE_TEST: "12345678900011", VERCEL_ENV: "production" })).toThrow(/SIRETS_DE_TEST/);
  });

  it("vide en production : il ne gêne pas", () => {
    let message = "";
    try {
      loadConfig({ ...process.env, SIRETS_DE_TEST: "  ", VERCEL_ENV: "production" });
    } catch (e) {
      message = String(e);
    }
    expect(message).not.toMatch(/SIRETS_DE_TEST/);
  });

  it("en prévisualisation : accepté", () => {
    let message = "";
    try {
      loadConfig({ ...process.env, SIRETS_DE_TEST: "12345678900011", VERCEL_ENV: "preview" });
    } catch (e) {
      message = String(e);
    }
    expect(message).not.toMatch(/SIRETS_DE_TEST/);
  });
});

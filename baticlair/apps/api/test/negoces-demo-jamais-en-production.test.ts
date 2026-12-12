/**
 * UN NÉGOCE « (DÉMO) » N'EXISTE JAMAIS EN PRODUCTION (Greg, 12 décembre 2026) : les négoces fictifs du chantier fictif et
 * de l'accès démo ne servent qu'au site de test. En production, toute écriture d'un fournisseur « (démo) » (ou à une
 * adresse du domaine fictif) est refusée par le client de la base, quel que soit le chemin ; les réglages qui les créent
 * refusent de démarrer en production. Les tests créent leurs propres négoces de démo, sur leurs propres comptes de test.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService, refuserNegoceDemo } from "../src/platform/database/prisma.service.js";
import { loadConfig } from "../src/platform/config/config.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

const raison = (f: () => unknown): string | null => {
  try {
    f();
    return null;
  } catch (e) {
    return (e as { details?: { reason?: string } }).details?.reason ?? "autre";
  }
};

describe("négoces « (démo) » jamais en production", () => {
  it("refuse un nom « (démo) » ou une adresse fictive, seulement en production, seulement pour un fournisseur", () => {
    const demo = { data: { name: "Négoce Breizh (démo)", email: "x@exemple.fr", companyId: "c" } };
    expect(raison(() => refuserNegoceDemo("Supplier", "create", demo, true))).toBe("demo_hors_production");
    expect(raison(() => refuserNegoceDemo("Supplier", "create", { data: { name: "Point P", email: "negoce-1@demo.mobiiz.fr" } }, true))).toBe("demo_hors_production");
    expect(raison(() => refuserNegoceDemo("Supplier", "createMany", { data: [{ name: "A" }, { name: "B (Démo)" }] }, true))).toBe("demo_hors_production");
    expect(raison(() => refuserNegoceDemo("Supplier", "update", { where: { id: "1" }, data: { name: "Tuilerie (démo)" } }, true))).toBe("demo_hors_production");
    expect(raison(() => refuserNegoceDemo("Supplier", "upsert", { where: { id: "1" }, create: { name: "X (démo)" }, update: {} }, true))).toBe("demo_hors_production");
    // Un vrai négoce passe ; hors production, le site de test garde ses négoces fictifs ; un autre modèle n'est pas visé.
    expect(raison(() => refuserNegoceDemo("Supplier", "create", { data: { name: "Point P Lannion", email: "lannion@pointp.fr" } }, true))).toBeNull();
    expect(raison(() => refuserNegoceDemo("Supplier", "create", demo, false))).toBeNull();
    expect(raison(() => refuserNegoceDemo("Project", "create", { data: { name: "Chantier (démo)" } }, true))).toBeNull();
    expect(raison(() => refuserNegoceDemo("Supplier", "findMany", { where: { name: "x (démo)" } }, true))).toBeNull();
  });

  it("les réglages qui créent des négoces fictifs refusent de démarrer en production", () => {
    const base = { ...process.env, VERCEL_ENV: "production" };
    expect(() => loadConfig({ ...base, CHANTIER_FICTIF: "on" })).toThrow(/CHANTIER_FICTIF/);
    expect(() => loadConfig({ ...base, ACCES_DEMO: "on" })).toThrow(/ACCES_DEMO/);
  });

  describe("par la base", () => {
    let ctx: TestContext;
    beforeAll(async () => {
      ctx = await createTestApp();
    });
    afterAll(async () => {
      await ctx.app.close();
    });

    it("en production, le client de la base refuse d'écrire un négoce « (démo) », même en contournant les routes", async () => {
      await resetDatabase(ctx.prisma);
      const a = await signUpWithCompany(ctx.app, "demo-prod@exemple.test", "Couverture Test");
      const avant = process.env.VERCEL_ENV;
      process.env.VERCEL_ENV = "production";
      const prisma = new PrismaService(process.env.DATABASE_URL!);
      try {
        await expect(prisma.supplier.create({ data: { companyId: a.companyId, name: "Tuilerie de l'Ouest (démo)", email: "t@exemple.test" } })).rejects.toMatchObject({ details: { reason: "demo_hors_production" } });
        const vrai = await prisma.supplier.create({ data: { companyId: a.companyId, name: "Point P Lannion", email: "lannion@exemple.test" } });
        await expect(prisma.supplier.update({ where: { id: vrai.id }, data: { name: "Point P (démo)" } })).rejects.toMatchObject({ details: { reason: "demo_hors_production" } });
        expect(await prisma.supplier.count({ where: { companyId: a.companyId, name: { contains: "(démo)" } } })).toBe(0);
      } finally {
        process.env.VERCEL_ENV = avant;
        await prisma.$disconnect();
      }
    });
  });
});

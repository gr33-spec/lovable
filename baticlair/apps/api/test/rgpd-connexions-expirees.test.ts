import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { purgerSelonLeRegistre } from "../src/modules/privacy/index.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/** 2 janvier 2027 (RGPD) : l'IP d'une connexion expirée part la nuit même, le navigateur 12 mois après ; la date reste. */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

const JOUR = 86_400_000;

describe("connexions expirées", () => {
  it("IP effacée à l'expiration, navigateur à 12 mois, ligne gardée ; une connexion en cours ne bouge pas", async () => {
    await signUpWithCompany(ctx.app, "connexions@example.fr", "Toitures Martin");
    const user = await ctx.prisma.user.findFirstOrThrow({ where: { email: "connexions@example.fr" } });
    await ctx.prisma.session.deleteMany({ where: { userId: user.id } });
    const pose = (id: string, jours: number) =>
      ctx.prisma.session.create({ data: { id, token: `t-${id}`, userId: user.id, ipAddress: "203.0.113.7", userAgent: "iPhone", expiresAt: new Date(Date.now() + jours * JOUR) } });
    await pose("en-cours", 10);
    await pose("expiree", -1);
    await pose("vieille", -400);
    const bilan = await purgerSelonLeRegistre(ctx.prisma);
    expect(bilan.connexions).toBe(3);
    const lues = await ctx.prisma.session.findMany({ where: { userId: user.id }, orderBy: { id: "asc" }, select: { id: true, ipAddress: true, userAgent: true } });
    expect(lues).toEqual([
      { id: "en-cours", ipAddress: "203.0.113.7", userAgent: "iPhone" },
      { id: "expiree", ipAddress: null, userAgent: "iPhone" },
      { id: "vieille", ipAddress: null, userAgent: null },
    ]);
  });
});

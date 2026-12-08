import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LE PLAN DU SITE DES SITES D'ARTISANS (Greg, 8 décembre 2026) : chaque site public (visible, non masqué) y entre tout
 * seul ; dépublié ou masqué, il en sort ; tant que les sites ne sont pas ouverts aux moteurs, la liste est vide.
 */
describe("GET /v1/public/sitemap-sites", () => {
  let ctx: TestContext;
  const avant = process.env.PAGES_ENTREPRISES_INDEXEES;
  const liste = async () => (await request(ctx.app.getHttpServer()).get("/v1/public/sitemap-sites").expect(200)).body.sites as { adresse: string; modifieLe: string }[];

  beforeAll(async () => { ctx = await createTestApp(); });
  afterAll(async () => { process.env.PAGES_ENTREPRISES_INDEXEES = avant; await ctx.app.close(); });
  beforeEach(async () => { await resetDatabase(ctx.prisma); });

  it("vide tant que les sites ne sont pas ouverts aux moteurs ; ensuite, seulement les sites publics", async () => {
    const a = await signUpWithCompany(ctx.app, "a-sitemap@example.com", "Toits A");
    const b = await signUpWithCompany(ctx.app, "b-sitemap@example.com", "Toits B");
    const c = await signUpWithCompany(ctx.app, "c-sitemap@example.com", "Toits C");
    await ctx.prisma.pageEntreprise.create({ data: { companyId: a.companyId, adresse: "toits-a", visible: true, publieLe: new Date("2026-12-01T10:00:00Z") } });
    await ctx.prisma.pageEntreprise.create({ data: { companyId: b.companyId, adresse: "toits-b", visible: false } });
    await ctx.prisma.pageEntreprise.create({ data: { companyId: c.companyId, adresse: "toits-c", visible: true, masqueeLe: new Date() } });

    process.env.PAGES_ENTREPRISES_INDEXEES = "off";
    expect(await liste()).toEqual([]);

    process.env.PAGES_ENTREPRISES_INDEXEES = "on";
    expect(await liste()).toEqual([{ adresse: "toits-a", modifieLe: "2026-12-01T10:00:00.000Z" }]);

    // Dépublié : il sort du plan tout seul.
    await ctx.prisma.pageEntreprise.update({ where: { companyId: a.companyId }, data: { visible: false } });
    expect(await liste()).toEqual([]);
  });
});

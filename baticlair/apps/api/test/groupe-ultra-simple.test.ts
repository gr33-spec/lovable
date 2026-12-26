import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { purgerSelonLeRegistre } from "../src/modules/privacy/index.js";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN, couvreurAvecListe } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * ACHATS GROUPÉS, ULTRA SIMPLE (Greg, 7 décembre 2026) : « Proposer un article » (quelques mots gardés pour l'admin, avec
 * le département, jamais le nom ; 5 par jour ; 12 mois puis effacés), et le groupé qui n'empêche jamais la demande aux
 * négoces (une ligne déjà envoyée garde son occasion de groupé).
 */
let ctx: TestContext;
const VARS = ["SIRETS_DE_TEST", "GROUPE", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.SIRETS_DE_TEST = SIRET_ARTISAN;
  process.env.GROUPE_ADMINS = "greg@example.fr";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const LIGNES = [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix", quantite: "2400", unite: "pièces" }];

describe("achats groupés, ultra simple", { timeout: 120_000 }, () => {
  it("« Proposer un article » : gardé avec le département, lu par l'admin sans nom ; vide refusé ; 5 par jour ; 12 mois puis effacé", async () => {
    const a = await couvreurAvecListe(ctx, "artisan@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    const proposer = (texte: string, cle: string) => a.agent.post("/v1/ag/propositions").set("idempotency-key", cle).send({ texte });
    await proposer(" ", "k-vide-000001").expect(400);
    await proposer("Écran sous-toiture   HPV", "k-prop-000001").expect(201);
    const enBase = await ctx.prisma.agPropositionArticle.findFirstOrThrow({ where: { companyId: a.companyId } });
    expect(enBase).toMatchObject({ texte: "Écran sous-toiture HPV", departement: "22" });
    for (let i = 2; i <= 5; i++) await proposer(`Article ${i}`, `k-prop-00000${i}`).expect(201);
    const trop = await proposer("Article 6", "k-prop-000006").expect(429);
    expect(trop.body.error?.details?.phrase ?? JSON.stringify(trop.body)).toMatch(/5 articles aujourd'hui/);
    // L'admin les lit : les mots, le département, la date ; jamais l'entreprise.
    const g = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", LIGNES);
    await doubleAuthentification(ctx, g.agent, "greg@example.fr");
    await a.agent.get("/v1/admin/vue/articles").expect(403);
    const r = (await g.agent.get("/v1/admin/vue/articles").expect(200)).body as { propositions: { texte: string; departement: string | null; le: string }[] };
    expect(r.propositions).toHaveLength(5);
    expect(r.propositions.map((p) => p.texte)).toContain("Écran sous-toiture HPV");
    expect(r.propositions[0]).toMatchObject({ departement: "22" });
    expect(JSON.stringify(r.propositions)).not.toMatch(/Toitures A|Lannion|companyId|artisan@/);
    // 12 mois plus tard : effacées chaque nuit.
    const dans13Mois = new Date(Date.now() + 396 * 86_400_000);
    expect((await purgerSelonLeRegistre(ctx.prisma, dans13Mois)).propositionsArticle).toBe(5);
    expect(await ctx.prisma.agPropositionArticle.count()).toBe(0);
  });

  it("une proposition s'efface avec l'entreprise", async () => {
    const a = await couvreurAvecListe(ctx, "artisan@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    await a.agent.post("/v1/ag/propositions").set("idempotency-key", "k-prop-cascade1").send({ texte: "Liteaux 27x40" }).expect(201);
    await ctx.prisma.company.delete({ where: { id: a.companyId } });
    expect(await ctx.prisma.agPropositionArticle.count()).toBe(0);
  });
});

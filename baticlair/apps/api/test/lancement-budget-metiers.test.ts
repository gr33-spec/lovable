import { lireMetiersOuverts } from "@baticlair/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config/config.js";
import { VeilleBudgetIa } from "../src/platform/reglages/veille-budget-ia.js";
import { doubleAuthentification } from "./support/admin.js";
import { couvreurAvecListe } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * DÉCISIONS DU LANCEMENT (Greg, 8 décembre 2026) : 1) budget IA du jour à 20 € en production, alerte e-mail à 80 % puis au
 * dépassement, l'IA coupée jusqu'à minuit (Paris) au-delà ; 2) Couverture seule ouverte, les autres métiers s'ouvrent dans
 * l'admin, sans redéploiement. Aucun appel IA réel.
 */
let ctx: TestContext;
const VARS = ["GROUPE", "GROUPE_ADMINS", "METIERS_OUVERTS_DEPART"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  process.env.METIERS_OUVERTS_DEPART = "couverture";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

let entreprise = "";
const depense = (eur: number, quand = new Date()) =>
  ctx.prisma.aiExecution.create({ data: { companyId: entreprise, task: "takeoff_extraction", route: "text", provider: "anthropic", model: "test", promptId: "p", promptVersion: 1, costMicroUsd: BigInt(Math.round(eur * 1_000_000)), priceTableVersion: "test", status: "success", durationMs: 1, createdAt: quand } });

describe("budget IA du jour : 20 €, alerte à 80 % puis au dépassement", () => {
  it("20 € par défaut ; une alerte à 80 %, une au dépassement, une fois chacune ; au-delà, l'IA est refusée ; hier ne compte pas", async () => {
    expect(loadConfig({ ...process.env, BUDGET_IA_JOUR: undefined }).groupe.negocie.budgetIaJourEur).toBe(20);
    entreprise = (await couvreurAvecListe(ctx, "budget@example.fr", "Toitures Budget", "2 rue du Port, 22500 Paimpol", [{ libelle: "Ardoise", quantite: "10", unite: "pièces" }])).companyId;
    await ctx.prisma.aiExecution.deleteMany({});
    await ctx.prisma.parametreGroupe.deleteMany({ where: { cle: "budget_ia_alertes" } });
    const alertes: string[] = [];
    const veille = () => new VeilleBudgetIa(ctx.prisma, { alert: (_k, m) => void alertes.push(m) }, 20, 1);
    await depense(50, new Date(Date.now() - 2 * 86_400_000)); // avant-hier : ne compte pas
    await depense(10);
    expect(await veille().autorise()).toBe(true);
    expect(alertes).toEqual([]);
    await depense(6.5);
    expect(await veille().autorise()).toBe(true);
    expect(await veille().autorise()).toBe(true);
    expect(alertes).toEqual(["80 % du budget IA du jour : 16,50 € dépensés sur 20,00 €."]);
    await depense(4);
    expect(await veille().autorise()).toBe(false);
    expect(await veille().autorise()).toBe(false);
    expect(alertes).toHaveLength(2);
    expect(alertes[1]).toContain("Budget IA du jour atteint : 20,50 € dépensés sur 20,00 €. L'assistant répond sans l'IA jusqu'à minuit");
  });
});

describe("métiers ouverts : Couverture et Zinguerie, les autres s'ouvrent dans l'admin", { timeout: 120_000 }, () => {
  it("sans réglage, la production n'ouvre que la couverture et sa zinguerie (jamais l'étanchéité) ; l'admin ouvre la peinture d'un clic (au journal) ; la couverture reste ouverte ; un artisan ne peut pas", async () => {
    expect(lireMetiersOuverts(undefined)).toEqual(["couverture", "zinguerie"]);
    // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : avant, « tous » hors production ; maintenant la même chose partout.
    expect(lireMetiersOuverts("")).toEqual(["couverture", "zinguerie"]);
    const greg = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", [{ libelle: "Ardoise", quantite: "10", unite: "pièces" }]);
    const artisan = await couvreurAvecListe(ctx, "artisan@example.fr", "Toitures Martin", "8 rue du Port, 22500 Paimpol", [{ libelle: "Ardoise", quantite: "10", unite: "pièces" }]);
    const ouverts = async () => ((await artisan.agent.get("/v1/catalogue").expect(200)).body.metiers as { code: string; ouvert: boolean }[]).filter((m) => m.ouvert).map((m) => m.code).sort();
    expect(await ouverts()).toEqual(["couverture", "zinguerie"]);
    expect((await artisan.agent.get("/v1/catalogue?metier=peinture").expect(200)).body.metier).toBe("couverture");

    expect((await artisan.agent.post("/v1/admin/vue/reglages/metiers").send({ ouverts: ["peinture"] })).status).toBeGreaterThanOrEqual(401);
    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    expect((await greg.agent.get("/v1/admin/vue/reglages/metiers").expect(200)).body).toMatchObject({ ouverts: ["couverture", "zinguerie"], source: "defaut" });
    // La couverture et sa zinguerie ne se ferment jamais : elles sont remises d'office.
    expect((await greg.agent.post("/v1/admin/vue/reglages/metiers").send({ ouverts: ["peinture"] }).expect(200)).body).toEqual({ ouverts: ["couverture", "zinguerie", "peinture"], source: "admin" });
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "metiers_ouverts" } })).toBe(1);
    expect((await greg.agent.post("/v1/admin/vue/reglages/metiers").send({ ouverts: ["inconnu"] })).status).toBe(400);

    expect(await ouverts()).toEqual(["couverture", "peinture", "zinguerie"]);
    expect((await artisan.agent.get("/v1/catalogue?metier=peinture").expect(200)).body.metier).toBe("peinture");
    expect((await artisan.agent.get("/v1/health").expect(200)).body.features.metiersOuverts).toEqual(["couverture", "zinguerie", "peinture"]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config/config.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * ANCIEN SUPPRIMÉ (Greg, 24 et 26 décembre 2026) : l'ancien abonnement par nombre de chantiers (Essai gratuit, Solo à
 * 39 €, Pro à 79 €), ses codes d'activation, sa limite de chantiers et ses réglages. Les colonnes restent en base, plus
 * jamais lues. Le seul abonnement est celui de `/v1/abonnement` (Gratuit, Pro ; Stripe).
 */
const ANCIENS_REGLAGES = { PAYWALL: "on", BILLING_PLANS: "pas du JSON", PLAN_ACTIVATION_CODES: "ANCIEN-CODE:solo" };
const avant = Object.fromEntries(Object.keys(ANCIENS_REGLAGES).map((k) => [k, process.env[k]]));

let ctx: TestContext;
beforeAll(async () => {
  // Des réglages oubliés dans Vercel n'ont plus aucun effet : ni limite, ni erreur au démarrage.
  Object.assign(process.env, ANCIENS_REGLAGES);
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

function fichiers(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((d) => {
    const chemin = join(dossier, d.name);
    if (d.isDirectory()) return d.name === "generated" || d.name === "node_modules" ? [] : fichiers(chemin);
    return /\.tsx?$/.test(d.name) ? [chemin] : [];
  });
}

describe("l'ancien abonnement (Solo, Pro à 79 €, codes d'activation) n'existe plus", () => {
  it("ses routes répondent 404 à un artisan connecté ; l'abonnement actuel répond", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "routes@example.fr", "Toitures Martin");
    await agent.get("/v1/billing").expect(404);
    await agent.post("/v1/billing/request").send({ plan: "solo" }).expect(404);
    await agent.post("/v1/billing/activate").send({ code: "ANCIEN-CODE" }).expect(404);
    const actuel = (await agent.get("/v1/abonnement").expect(200)).body;
    expect(JSON.stringify(actuel)).not.toMatch(/solo|\b79\b/i);
  });

  it("aucune limite de chantiers, même avec les anciens réglages et une ancienne formule en base", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "limite@example.fr", "Couverture Leroy");
    await ctx.prisma.company.update({ where: { id: companyId }, data: { plan: "solo" } });
    // Solo s'arrêtait à 10 chantiers par mois.
    for (let i = 1; i <= 12; i++) await agent.post("/v1/projects").send({ name: `Chantier ${i}` }).expect(201);
    // Le même droit par la porte du quantitatif, qui appelait aussi l'ancienne limite.
    await agent.post("/v1/quantitatifs").send({ lignes: [{ libelle: "Ardoises naturelles 32x22", quantite: "20", unite: "m2" }] }).expect(201);
    expect(await ctx.prisma.project.count({ where: { companyId } })).toBe(13);
  });

  it("la configuration ne connaît plus ses réglages", () => {
    expect(loadConfig({ ...process.env })).not.toHaveProperty("billing");
  });

  it("plus aucune trace dans le code du serveur ni du site", () => {
    const racine = join(import.meta.dirname, "../..");
    const interdits = /v1\/billing|modules\/billing|BillingService|BILLING_PLANS|PLAN_ACTIVATION_CODES|\bPAYWALL\b|plan_limit_reached|invalid_activation_code|assertCanCreateProject|requestedPlan|planActivatedAt|["'`]solo["'`]/;
    const lus = [join(racine, "api/src"), join(racine, "web/src")].flatMap(fichiers);
    expect(lus.length).toBeGreaterThan(300);
    expect(lus.filter((f) => interdits.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});

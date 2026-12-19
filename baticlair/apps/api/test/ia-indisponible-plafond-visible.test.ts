import { phraseIaIndisponible } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalysisMeter } from "../src/modules/ai-usage/index.js";
import { CerveauService } from "../src/modules/interpretation/application/cerveau.service.js";
import { ComprehensionService } from "../src/modules/interpretation/application/comprehension.service.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * L'IA INDISPONIBLE ET LE PLAFOND VISIBLE (Greg, 13 décembre 2026, après un test réel fait sans IA sans le savoir) :
 * 1) hors production, un compte d'admin n'a pas de plafond du mois (seul le budget IA du jour reste) ;
 * 2) le plafond se voit : la part utilisée en pourcentage et la date du renouvellement ;
 * 3) jamais de dégradation silencieuse : une phrase libre ou une dictée que l'IA ne peut pas lire n'est jamais comprise par le
 *    code seul ; Mobiiz le dit avant de traiter, rien n'est touché ni créé.
 */
let ctx: TestContext;
const avant = process.env.GROUPE_ADMINS;
beforeAll(async () => {
  process.env.GROUPE_ADMINS = "chef@mobiiz.test";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.GROUPE_ADMINS;
  else process.env.GROUPE_ADMINS = avant;
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  vi.restoreAllMocks();
});

const JOUR = 86_400_000;
const abonner = (companyId: string) =>
  ctx.prisma.abonnement.create({ data: { companyId, statut: "actif", fournisseur: "simule", formule: "pro", periodeDebut: new Date(Date.now() - 10 * JOUR), periodeFin: new Date(Date.now() + 20 * JOUR) } });
const depense = (companyId: string, eur: number) =>
  ctx.prisma.aiExecution.create({ data: { companyId, task: "cerveau", route: "text", provider: "anthropic", model: "test", promptId: "p", promptVersion: 1, costMicroUsd: BigInt(Math.round((eur / 0.92) * 1_000_000)), priceTableVersion: "test", status: "success", durationMs: 1 } });
/** Le vrai modèle, joué : sans lui, les tests gardent leur double (qui n'est jamais pris pour l'IA attendue). */
const vraiModele = (service: CerveauService | ComprehensionService, cause: "compte" | "budget" | null) => {
  vi.spyOn(service, "reel", "get").mockReturnValue(true);
  vi.spyOn(service, "pourquoiPas").mockResolvedValue(cause);
};

describe("le plafond visible et les comptes de test", () => {
  it("la part utilisée se voit (62 %), puis le plafond refuse ; un compte d'admin hors production n'a pas de plafond", async () => {
    const a = await signUpWithCompany(ctx.app, "artisan@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(a.companyId);
    await depense(a.companyId, 6.2); // 62 % de 10 € (plafond Pro, Greg, 18 décembre 2026)
    const r = (await a.agent.get("/v1/analyses-du-mois").expect(200)).body.analyses;
    expect(r).toMatchObject({ pourcent: 62, atteint: false });
    expect(new Date(r.renouvellement).getTime()).toBeGreaterThan(Date.now());
    await depense(a.companyId, 4);
    expect((await a.agent.get("/v1/analyses-du-mois").expect(200)).body.analyses).toMatchObject({ pourcent: 100, atteint: true });
    expect(await ctx.app.get(AnalysisMeter).iaPermise(a.companyId, null)).toBe(false);

    const chef = await signUpWithCompany(ctx.app, "chef@mobiiz.test", "Toitures Chef", ["roofing"]);
    await abonner(chef.companyId);
    await depense(chef.companyId, 50);
    expect((await chef.agent.get("/v1/analyses-du-mois").expect(200)).body.analyses).toBeNull();
    expect(await ctx.app.get(AnalysisMeter).iaPermise(chef.companyId, null)).toBe(true);
  });
});

describe("jamais de dégradation silencieuse", () => {
  it("une phrase libre sans IA : la phrase de Greg, la liste intacte, rien de compris par le code", async () => {
    const a = await signUpWithCompany(ctx.app, "voix@toitures.fr", "Toitures V", ["roofing"]);
    const q = (await a.agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Sac de colle C2", quantite: "4", unite: "u" }] }).expect(201)).body;
    const avantLignes = JSON.stringify(q.lignes);
    vraiModele(ctx.app.get(CerveauService), "compte");
    const r = (await a.agent.post(`/v1/quantitatifs/${q.id}/dire?ecran=1`).send({ texte: "ajoute 55 m² d'ardoise 32x22 et je façonne" }).expect(200)).body;
    expect(r.message).toBe("Tu as utilisé toutes tes analyses IA du mois. Ta liste commencée est gardée : complète-la à la main.");
    expect(r.iaIndisponible).toBe("compte");
    expect(JSON.stringify(r.lignes)).toBe(avantLignes);
  });

  it("une dictée sans IA : dite avant tout traitement, rien n'est créé", async () => {
    const a = await signUpWithCompany(ctx.app, "dictee@toitures.fr", "Toitures D", ["roofing"]);
    vraiModele(ctx.app.get(ComprehensionService), "budget");
    const p = (await a.agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: "55 m² d'ardoise 32 22 à Paimpol" }).expect(200)).body;
    expect(p).toMatchObject({ versLeMoteur: false, cause: "budget", iaIndisponible: phraseIaIndisponible("budget") });

    vraiModele(ctx.app.get(CerveauService), "compte");
    const projets = await ctx.prisma.project.count({ where: { companyId: a.companyId } });
    const res = await a.agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "55 m² d'ardoise 32 22 à Paimpol" });
    expect(res.status).toBe(503);
    expect(res.body.error.details).toMatchObject({ reason: "ia_indisponible", phrase: phraseIaIndisponible("compte") });
    expect(await ctx.prisma.project.count({ where: { companyId: a.companyId } })).toBe(projets);
  });
});

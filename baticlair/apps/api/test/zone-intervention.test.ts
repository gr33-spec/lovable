/**
 * LA ZONE D'INTERVENTION EN CHOIX SIMPLES (Greg, 7 décembre 2026, test sur iPhone ; RÈGLE CHANGÉE : avant, un texte libre).
 * « Autour de ma ville » (la ville du profil prérempli, rayon 10 à 50 km, 30 par défaut) ou « Par départements » ; le site
 * dit la phrase ; l'ancien texte libre n'est plus accepté, et celui déjà écrit est repris à la lecture, jamais réécrit.
 */
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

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
const anon = () => request(ctx.app.getHttpServer());
const enLigne = async () => (await anon().get("/v1/public/pages/toits-martin").expect(200)).body.contenu;

describe("la zone d'intervention", () => {
  it("par défaut la ville du profil et 30 km ; « Autour de ma ville » puis « Par départements » ; publié, le site dit la phrase", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    await a.agent.patch("/v1/company/profile").send({ address: "3 rue des Ardoises, 22620 Ploubazlanec" }).expect(200);
    const p = (await a.agent.get("/v1/ma-page").expect(200)).body;
    expect(p.reglages).toMatchObject({ zoneChoisie: false, zoneIntervention: { mode: "ville", ville: "Ploubazlanec", rayonKm: 30 } });
    expect(p.contenu.zoneIntervention).toEqual({ phrase: "Intervient dans un rayon de 30 km autour de Ploubazlanec", court: "30 km autour de Ploubazlanec" });

    await a.agent.patch("/v1/ma-page").send({ zoneIntervention: { mode: "ville", ville: "Paimpol", codePostal: "22500", rayonKm: 20 } }).expect(200);
    await a.agent.post("/v1/ma-page/publication").expect(201);
    expect((await enLigne()).zoneIntervention.phrase).toBe("Intervient dans un rayon de 20 km autour de Paimpol");
    // Le grand titre suit la ville choisie.
    expect((await enLigne()).zone).toBe("Paimpol");

    const d = (await a.agent.patch("/v1/ma-page").send({ zoneIntervention: { mode: "departements", departements: ["22", "29"] } }).expect(200)).body;
    expect(d.reglages).toMatchObject({ zoneChoisie: true, zoneIntervention: { mode: "departements", departements: ["22", "29"] } });
    // Pas encore publié : le visiteur lit toujours l'ancienne zone.
    expect((await enLigne()).zoneIntervention.phrase).toBe("Intervient dans un rayon de 20 km autour de Paimpol");
    await a.agent.post("/v1/ma-page/publication").expect(201);
    expect((await enLigne()).zoneIntervention.phrase).toBe("Intervient en Côtes-d'Armor et Finistère");
  });

  it("refus clairs : un rayon hors des boutons, aucun département ; l'ancien texte libre n'est plus accepté", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    await a.agent.get("/v1/ma-page").expect(200);
    const r = await a.agent.patch("/v1/ma-page").send({ zoneIntervention: { mode: "ville", ville: "Paimpol", rayonKm: 15 } }).expect(400);
    expect(JSON.stringify(r.body)).toContain("Choisis un des rayons proposés.");
    await a.agent.patch("/v1/ma-page").send({ zoneIntervention: { mode: "departements", departements: [] } }).expect(400);
    await a.agent.patch("/v1/ma-page").send({ zoneIntervention: { mode: "departements", departements: ["99x"] } }).expect(400);
    await a.agent.patch("/v1/ma-page").send({ zone: "Lannion et alentours" }).expect(200);
    expect((await ctx.prisma.pageEntreprise.findUniqueOrThrow({ where: { companyId: a.companyId } })).zone).toBeNull();
  });

  it("REPRISE DE L'EXISTANT : un ancien texte de départements est converti, sinon la ville du profil avec 30 km ; rien n'est réécrit en base", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    await a.agent.patch("/v1/company/profile").send({ address: "3 rue des Ardoises, 22620 Ploubazlanec" }).expect(200);
    await a.agent.get("/v1/ma-page").expect(200);
    await ctx.prisma.pageEntreprise.update({ where: { companyId: a.companyId }, data: { zone: "Côtes d'Armor, Finistère" } });
    expect((await a.agent.get("/v1/ma-page").expect(200)).body.reglages.zoneIntervention).toEqual({ mode: "departements", departements: ["22", "29"] });
    await ctx.prisma.pageEntreprise.update({ where: { companyId: a.companyId }, data: { zone: "Trégor et Goëlo" } });
    const p = (await a.agent.get("/v1/ma-page").expect(200)).body;
    expect(p.reglages.zoneIntervention).toEqual({ mode: "ville", ville: "Ploubazlanec", codePostal: null, rayonKm: 30 });
    expect((await ctx.prisma.pageEntreprise.findUniqueOrThrow({ where: { companyId: a.companyId } })).zone).toBe("Trégor et Goëlo");
  });
});

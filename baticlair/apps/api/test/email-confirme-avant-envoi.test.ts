import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * L'E-MAIL CONFIRMÉ AVANT LE PREMIER ENVOI (Greg, 26 décembre 2026) : tout se prépare sans rien confirmer ; à l'envoi, la
 * demande attend, un lien part, et dès qu'il est ouvert elle part toute seule, une seule fois.
 */
let ctx: TestContext;
const avant = process.env.EMAIL_CONFIRME_ENVOI;
beforeAll(async () => {
  process.env.EMAIL_CONFIRME_ENVOI = "on";
  ctx = await createTestApp();
});
afterAll(async () => {
  process.env.EMAIL_CONFIRME_ENVOI = avant;
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const EMAIL = "jean@toitures.test";
const NEGOCES = ["devis@breizh.test", "prix@tregor.test"];
async function demandePrete() {
  const a = await couvreurAvecListe(ctx, EMAIL, "Toitures Jean", "4 quai Morand, 22500 Paimpol", [{ libelle: "Écran sous-toiture HPV", quantite: "2", unite: "rouleaux" }]);
  // Le compte de test est confirmé d'office : ici, il ne l'est pas encore.
  await ctx.prisma.user.update({ where: { email: EMAIL }, data: { emailVerified: false } });
  const q = await ctx.prisma.takeoff.findFirstOrThrow({ where: { projectId: a.projectId }, orderBy: { createdAt: "desc" } });
  await a.agent.post(`/v1/takeoffs/${q.id}/validate`).expect(200);
  const ids: string[] = [];
  for (const email of NEGOCES) ids.push((await a.agent.post("/v1/suppliers").send({ name: email, email, specialites: [] }).expect(201)).body.id);
  const d = (await a.agent.post(`/v1/projects/${a.projectId}/price-requests`).send({ supplierIds: ids }).expect(201)).body as { recipients: { id: string }[] };
  ctx.emails.sent.length = 0;
  return { ...a, recipients: d.recipients.map((r) => r.id) };
}
const envoyer = (agent: Agent, id: string) => agent.post(`/v1/price-request-recipients/${id}/send`);
const liens = () => mailsVers(ctx, EMAIL).filter((m) => m.subject === "Confirme ton adresse e-mail");
const auxNegoces = () => NEGOCES.map((n) => mailsVers(ctx, n).length);
async function ouvrirLeLien(agent: Agent) {
  const url = new URL(/https?:\/\/\S+/.exec(liens().at(-1)!.text)![0]);
  await agent.get(`${url.pathname}${url.search}`);
}

describe("e-mail pas encore confirmé", () => {
  it("rien ne part, la demande entière attend, un seul lien ; une fois confirmé, elle part toute seule, une seule fois", async () => {
    const a = await demandePrete();
    for (const id of a.recipients) {
      const r = await envoyer(a.agent, id);
      expect(r.status, JSON.stringify(r.body)).toBe(403);
      expect(r.body.error.details).toMatchObject({ reason: "email_a_confirmer" });
    }
    expect(auxNegoces()).toEqual([0, 0]);
    expect(liens()).toHaveLength(1);
    expect((await a.agent.get("/v1/envois-en-attente").expect(200)).body).toMatchObject({ confirme: false, enAttente: 2, projectId: a.projectId });
    // Le filet de l'écran ne contourne pas la règle.
    expect((await a.agent.post("/v1/envois-en-attente/partir")).status).toBe(403);
    // « Renvoyer le lien ».
    await a.agent.post("/v1/envois-en-attente/lien").expect(200);
    expect(liens()).toHaveLength(2);
    expect(auxNegoces()).toEqual([0, 0]);

    await ouvrirLeLien(a.agent);
    expect(auxNegoces()).toEqual([1, 1]);
    expect((await a.agent.get("/v1/envois-en-attente").expect(200)).body).toMatchObject({ confirme: true, enAttente: 0, rates: 0 });
    // Rouvrir le lien, le filet de l'écran, un second appui : jamais deux fois.
    await ouvrirLeLien(a.agent);
    await Promise.all([a.agent.post("/v1/envois-en-attente/partir"), a.agent.post("/v1/envois-en-attente/partir"), envoyer(a.agent, a.recipients[0]!)]);
    expect(auxNegoces()).toEqual([1, 1]);
  });

  it("la confirmation et l'écran en même temps : un seul e-mail par négoce", async () => {
    const a = await demandePrete();
    await envoyer(a.agent, a.recipients[0]!);
    await ctx.prisma.user.update({ where: { email: EMAIL }, data: { emailVerified: true } });
    await Promise.all([1, 2, 3].map(() => a.agent.post("/v1/envois-en-attente/partir").expect(200)));
    expect(auxNegoces()).toEqual([1, 1]);
  });

  it("une demande oubliée plus de 7 jours ne part plus toute seule", async () => {
    const a = await demandePrete();
    await envoyer(a.agent, a.recipients[0]!);
    await ctx.prisma.priceRequestRecipient.updateMany({ data: { attendEmailLe: new Date(Date.now() - 8 * 86_400_000) } });
    await ouvrirLeLien(a.agent);
    expect(auxNegoces()).toEqual([0, 0]);
    await envoyer(a.agent, a.recipients[0]!).expect(200);
    expect(auxNegoces()).toEqual([1, 0]);
  });

  it("une autre entreprise ne met rien en attente et ne voit rien", async () => {
    const a = await demandePrete();
    const b = await signUpWithCompany(ctx.app, "b@autre.test", "Autre");
    expect((await envoyer(b.agent, a.recipients[0]!)).status).toBeGreaterThanOrEqual(400);
    expect(await ctx.prisma.priceRequestRecipient.count({ where: { attendEmailLe: { not: null } } })).toBe(0);
    await envoyer(a.agent, a.recipients[0]!);
    expect((await b.agent.get("/v1/envois-en-attente").expect(200)).body).toMatchObject({ enAttente: 0, projectId: null });
  });
});

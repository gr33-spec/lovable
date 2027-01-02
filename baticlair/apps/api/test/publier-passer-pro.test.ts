/**
 * PUBLIER = PASSER EN PRO (Greg, 7 décembre 2026, test sur iPhone) : sans payer, l'artisan construit tout son site ; seul
 * « Publier » est réservé au Pro. Le paiement lancé depuis « Publier » ramène à « Mon site » et, dès que l'abonnement est
 * actif, le brouillon est publié tout seul, tel quel. Un paiement abandonné ou refusé ne touche pas au brouillon et ne
 * publie jamais plus tard en douce. Paiement SIMULÉ : aucun appel à Stripe.
 */
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const avant = process.env.SITE_PUBLICATION_PAYANTE;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.SITE_PUBLICATION_PAYANTE;
  else process.env.SITE_PUBLICATION_PAYANTE = avant;
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  process.env.SITE_PUBLICATION_PAYANTE = "on";
});

const anon = () => request(ctx.app.getHttpServer());
type Agent = Awaited<ReturnType<typeof signUpWithCompany>>["agent"];
async function payerDepuisMonSite(agent: Agent) {
  // L'artisan est dans « Mon site » (la page existe) quand il touche « Publier ».
  await agent.get("/v1/ma-page").expect(200);
  const { url } = (await agent.post("/v1/abonnement/payer").send({ formule: "pro", periodicite: "mensuel", retour: "mon-site" }).expect(200)).body;
  return new URL(url).searchParams.get("session")!;
}

describe("Publier = passer en Pro", () => {
  it("sans Pro : tout se construit, « Publier » est refusé ; payé depuis « Publier » : le site se publie tout seul, exactement le brouillon", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    // Rien n'est bridé pendant la construction.
    const brouillon = (await a.agent.patch("/v1/ma-page").send({ accroche: "Couvreur à Paimpol depuis 2004", couleurBoutons: "#1971C2", modele: "heritage" }).expect(200)).body;
    expect(brouillon.publication).toMatchObject({ autorisee: false, enAttentePaiement: false });
    const refus = await a.agent.post("/v1/ma-page/publication").expect(403);
    expect(refus.body.error.details).toMatchObject({ reason: "publication_reservee" });
    await anon().get("/v1/public/pages/toits-martin").expect(404);

    const s = await payerDepuisMonSite(a.agent);
    expect((await a.agent.get(`/v1/abonnement/simulation/${s}`).expect(200)).body.retour).toBe("mon-site");
    expect((await a.agent.get("/v1/ma-page").expect(200)).body.publication.enAttentePaiement).toBe(true);
    // Toujours rien en ligne tant que le paiement n'est pas passé.
    await anon().get("/v1/public/pages/toits-martin").expect(404);

    await a.agent.post(`/v1/abonnement/simulation/${s}`).send({ issue: "payer" }).expect(200);
    const apres = (await a.agent.get("/v1/ma-page").expect(200)).body;
    expect(apres.reglages.visible).toBe(true);
    expect(apres.publication).toMatchObject({ autorisee: true, enAttentePaiement: false, changementsAPublier: false });
    const enLigne = (await anon().get("/v1/public/pages/toits-martin").expect(200)).body.contenu;
    expect(enLigne).toMatchObject({ accroche: "Couvreur à Paimpol depuis 2004", couleurBoutons: "#1971C2", modele: "heritage" });
    // « Ton site est en ligne » (Greg, 9 décembre 2026) : aussi quand la première publication suit le paiement, une seule fois.
    expect(ctx.emails.sent.filter((m) => m.subject === "Ton site est en ligne")).toHaveLength(1);
  });

  it("paiement refusé ou abandonné : le brouillon reste, rien n'est publié, et un paiement fait plus tard ailleurs ne publie pas en douce", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    await a.agent.patch("/v1/ma-page").send({ accroche: "Mon brouillon" }).expect(200);
    const s = await payerDepuisMonSite(a.agent);
    await a.agent.post(`/v1/abonnement/simulation/${s}`).send({ issue: "echec" }).expect(200);
    await anon().get("/v1/public/pages/toits-martin").expect(404);
    // L'écran efface la marque au retour (« Le paiement n'est pas passé »).
    const oublie = (await a.agent.delete("/v1/ma-page/publication/apres-paiement").expect(200)).body;
    expect(oublie.publication.enAttentePaiement).toBe(false);
    expect(oublie.reglages.accroche).toBe("Mon brouillon");
    // Plus tard, abonné depuis l'écran de l'abonnement : le site reste privé tant qu'il ne touche pas « Publier ».
    const t = (await a.agent.post("/v1/abonnement/payer").send({ formule: "pro" }).expect(200)).body.url as string;
    await a.agent.post(`/v1/abonnement/simulation/${new URL(t).searchParams.get("session")}`).send({ issue: "payer" }).expect(200);
    await anon().get("/v1/public/pages/toits-martin").expect(404);
    // Déjà Pro : « Publier » met en ligne directement.
    await a.agent.post("/v1/ma-page/publication").expect(201);
    expect((await anon().get("/v1/public/pages/toits-martin").expect(200)).body.contenu.accroche).toBe("Mon brouillon");
  });

  it("une marque de plus de 24 heures ne publie pas, et deux artisans restent isolés", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    const b = await signUpWithCompany(ctx.app, "b@exemple.fr", "Peinture Le Goff", ["painting"]);
    await payerDepuisMonSite(a.agent);
    await ctx.prisma.pageEntreprise.update({ where: { companyId: a.companyId }, data: { publierApresPaiement: new Date(Date.now() - 25 * 3600_000) } });
    // B paie depuis « Publier » : seule SA page se publie.
    const s = await payerDepuisMonSite(b.agent);
    await b.agent.post(`/v1/abonnement/simulation/${s}`).send({ issue: "payer" }).expect(200);
    await anon().get("/v1/public/pages/peinture-le-goff").expect(200);
    await anon().get("/v1/public/pages/toits-martin").expect(404);
    // A paie enfin (marque trop ancienne) : pas de publication en douce.
    const s2 = (await a.agent.post("/v1/abonnement/payer").send({ formule: "pro" }).expect(200)).body.url as string;
    await a.agent.post(`/v1/abonnement/simulation/${new URL(s2).searchParams.get("session")}`).send({ issue: "payer" }).expect(200);
    await anon().get("/v1/public/pages/toits-martin").expect(404);
  });
});

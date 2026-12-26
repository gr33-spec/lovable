import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signerCommeStripe } from "../src/modules/abonnement/index.js";
import { mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { horlogeAu } from "./support/horloge-decalee.js";

// Les périodes des factures sont écrites en dur (fin novembre 2026) : l'horloge du test est fixée.
horlogeAu("2026-11-05T09:00:00.000Z");

/**
 * RECETTE « ABONNEMENT » DU 25 DÉCEMBRE 2026, côté serveur (aucun appel à Stripe : des événements signés avec un secret de
 * test). D2 : un Checkout qui ne se rattache à rien répond 200, jamais 500. D3 : l'événement d'un autre abonnement ne touche
 * pas celui de l'entreprise, un événement en retard ne rouvre pas un abonnement résilié. D5 : jamais un second abonnement
 * pendant un paiement refusé ou un renouvellement. D7 : un seul e-mail « Ton abonnement est actif ».
 */
let ctx: TestContext;
const CLES = ["PAIEMENT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRIX_PRO", "STRIPE_PRIX_PROMAX"] as const;
const avant = Object.fromEntries(CLES.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  Object.assign(process.env, { PAIEMENT: "stripe", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test_recette", STRIPE_PRIX_PRO: "price_2900", STRIPE_PRIX_PROMAX: "price_4900" });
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

let n = 0;
const envoyer = (type: string, object: Record<string, unknown>, id = `evt_r_${++n}`) => {
  const corps = JSON.stringify({ id, type, data: { object } });
  return request(ctx.app.getHttpServer()).post("/v1/abonnement/stripe/webhook").set("content-type", "application/json").set("stripe-signature", signerCommeStripe("whsec_test_recette", corps)).send(corps);
};
const abonnement = (companyId: string) => ctx.prisma.abonnement.findUnique({ where: { companyId } });
const FACTURE = { billing_reason: "subscription_create", subtotal: 1990, total: 2388, lines: { data: [{ period: { start: 1793000000, end: 1795600000 } }] } };

/** Un abonnement Stripe actif : le Checkout, puis sa première facture. */
async function abonner(companyId: string, client: string, abo: string) {
  await envoyer("checkout.session.completed", { client_reference_id: companyId, customer: client, subscription: abo }).expect(200);
  await envoyer("invoice.paid", { id: `in_${abo}`, customer: client, subscription: abo, ...FACTURE }).expect(200);
}

describe("D2 : un Checkout qui ne se rattache à rien", () => {
  it("entreprise inconnue (identifiant bien formé ou non) : 200, ignoré, journalisé, rien de créé ; rejoué : toujours 200", async () => {
    const inconnue = { client_reference_id: "018f3a5e-0000-7000-8000-000000000000", customer: "cus_x", subscription: "sub_x" };
    expect((await envoyer("checkout.session.completed", inconnue, "evt_inconnue").expect(200)).body).toEqual({ traite: false });
    await envoyer("checkout.session.completed", inconnue, "evt_inconnue").expect(200);
    expect((await envoyer("checkout.session.completed", { client_reference_id: "pas-un-identifiant", customer: "cus_y" }).expect(200)).body).toEqual({ traite: false });
    expect(await ctx.prisma.abonnement.count()).toBe(0);
    const journal = await ctx.prisma.evenementAbonnement.findMany({ where: { type: "webhook_ignore" } });
    expect(journal.map((j) => (j.donnees as { raison: string }).raison)).toEqual(["entreprise inconnue", "entreprise inconnue"]);
  });

  it("client Stripe déjà rattaché à une autre entreprise : 200, ignoré, l'abonnement de l'autre intact", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const B = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    expect((await envoyer("checkout.session.completed", { client_reference_id: B.companyId, customer: "cus_a", subscription: "sub_b" }).expect(200)).body).toEqual({ traite: false });
    expect((await envoyer("checkout.session.completed", { client_reference_id: B.companyId, customer: "cus_b", subscription: "sub_a" }).expect(200)).body).toEqual({ traite: false });
    expect(await abonnement(B.companyId)).toBeNull();
    expect(await abonnement(A.companyId)).toMatchObject({ statut: "actif", stripeCustomerId: "cus_a", stripeSubscriptionId: "sub_a" });
  });
});

describe("D3 : l'abonnement de l'événement est comparé à celui enregistré", () => {
  it("la fin, l'échec ou la mise à jour d'un AUTRE abonnement du même client ne touchent pas le vrai", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    await envoyer("customer.subscription.deleted", { id: "sub_autre", customer: "cus_a" }).expect(200);
    await envoyer("customer.subscription.updated", { id: "sub_autre", customer: "cus_a", status: "past_due" }).expect(200);
    await envoyer("customer.subscription.updated", { id: "sub_autre", customer: "cus_a", status: "active", cancel_at_period_end: true }).expect(200);
    await envoyer("invoice.payment_failed", { customer: "cus_a", subscription: "sub_autre" }).expect(200);
    expect(await abonnement(A.companyId)).toMatchObject({ statut: "actif", stripeSubscriptionId: "sub_a", resiliationDemandeeLe: null, echecLe: null });
    expect((await A.agent.get("/v1/abonnement").expect(200)).body).toMatchObject({ acces: "abonne", bandeau: null });
    // Ni « paiement refusé », ni « résiliation enregistrée » : seulement l'inscription et l'abonnement actif.
    expect(mailsVers(ctx, "a@toitures.fr").map((m) => m.subject)).toEqual(["Confirme ton adresse e-mail", "Ton abonnement Mobiiz est actif"]);
  });

  it("le bon abonnement se résilie ; un « updated active » ou un échec arrivés après ne le rouvrent pas ; un nouveau Checkout, si", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    await envoyer("customer.subscription.deleted", { id: "sub_a", customer: "cus_a" }).expect(200);
    expect((await abonnement(A.companyId))!.statut).toBe("resilie");
    await envoyer("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "active", current_period_end: 1798200000 }).expect(200);
    await envoyer("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "past_due" }).expect(200);
    await envoyer("invoice.payment_failed", { customer: "cus_a", subscription: "sub_a" }).expect(200);
    expect(await abonnement(A.companyId)).toMatchObject({ statut: "resilie", echecLe: null, stripeSubscriptionId: "sub_a" });
    // Se réabonner : un nouveau Checkout rouvre, avec son nouvel abonnement.
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a2" }).expect(200);
    expect(await abonnement(A.companyId)).toMatchObject({ statut: "actif", stripeSubscriptionId: "sub_a2", resilieLe: null });
  });

  it("une vraie mise à jour du bon abonnement passe toujours (résiliation programmée, puis reprise)", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    await envoyer("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "active", cancel_at_period_end: true }).expect(200);
    expect((await abonnement(A.companyId))!.resiliationDemandeeLe).not.toBeNull();
    await envoyer("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "active", cancel_at_period_end: false, current_period_end: 1795600000 }).expect(200);
    expect(await abonnement(A.companyId)).toMatchObject({ statut: "actif", resiliationDemandeeLe: null });
  });
});

describe("premier paiement refusé (Greg, 26 décembre 2026) : le Pro ne s'ouvre qu'après un paiement réussi", () => {
  it("échec, mise à jour « active » et passage non encaissé n'ouvrent rien ; la facture payée ouvre", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const acces = async () => (await A.agent.get("/v1/abonnement").expect(200)).body as { acces: string };
    const facture = { customer: "cus_a", subscription: "sub_a", subscription_details: { metadata: { companyId: A.companyId } } };
    await envoyer("invoice.payment_failed", facture).expect(200);
    expect(await acces()).toMatchObject({ acces: "gratuit", premierPaiementRefuse: { bouton: "Réessayer le paiement" } });
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a", payment_status: "unpaid" }).expect(200);
    await envoyer("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "active", cancel_at_period_end: false, current_period_end: 1795600000 }).expect(200);
    expect(await acces()).toMatchObject({ acces: "gratuit" });
    // Il peut réessayer tout de suite, sans « Mets à jour ta carte ».
    const essai = await A.agent.post("/v1/abonnement/payer").send({ formule: "pro", periodicite: "mensuel" });
    expect(essai.body.error?.details?.reason).not.toBe("carte_a_mettre_a_jour");
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a", payment_status: "paid" }).expect(200);
    expect(await acces()).toMatchObject({ acces: "abonne" });
  });
});

describe("D5 : jamais un second abonnement pendant un paiement refusé ou un renouvellement", () => {
  it("paiement refusé d'un abonnement Stripe : « payer » est refusé avec une phrase, et renvoie à la carte", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    await envoyer("invoice.payment_failed", { customer: "cus_a", subscription: "sub_a" }).expect(200);
    expect((await A.agent.get("/v1/abonnement").expect(200)).body).toMatchObject({ acces: "grace", statut: "echec" });
    const refus = await A.agent.post("/v1/abonnement/payer").send({ formule: "pro", periodicite: "mensuel" });
    expect(refus.status).toBe(400);
    expect(refus.body.error.details).toMatchObject({ reason: "carte_a_mettre_a_jour", phrase: "Ton dernier paiement n'est pas passé. Mets à jour ta carte : ton abonnement reprend, sans en payer un second." });
  });

  it("renouvellement en cours (période finie, abonnement Stripe vivant) : refusé aussi", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    await ctx.prisma.abonnement.update({ where: { companyId: A.companyId }, data: { periodeFin: new Date("2026-11-04T09:00:00.000Z") } });
    const refus = await A.agent.post("/v1/abonnement/payer").send({ formule: "pro", periodicite: "mensuel" });
    expect(refus.status).toBe(400);
    expect(refus.body.error.details).toMatchObject({ reason: "renouvellement_en_cours" });
  });
});

describe("D7 : un seul e-mail « Ton abonnement est actif » par abonnement", () => {
  const actifs = () => mailsVers(ctx, "a@toitures.fr").filter((m) => m.subject === "Ton abonnement Mobiiz est actif");

  it("le Checkout puis sa facture, et un Checkout doublé sous un autre identifiant : un e-mail", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await abonner(A.companyId, "cus_a", "sub_a");
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a" }).expect(200);
    await envoyer("invoice.paid", { id: "in_sub_a", customer: "cus_a", subscription: "sub_a", ...FACTURE }).expect(200);
    expect(actifs()).toHaveLength(1);
    expect(await ctx.prisma.factureAbonnement.count()).toBe(1);
  });

  it("dans le désordre (la facture avant le Checkout) : un e-mail aussi ; un réabonnement après résiliation en envoie un nouveau", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a" }).expect(200);
    await ctx.prisma.abonnement.update({ where: { companyId: A.companyId }, data: { statut: "aucun", periodeFin: null } });
    ctx.emails.sent.length = 0;
    await envoyer("invoice.paid", { id: "in_1", customer: "cus_a", subscription: "sub_a", ...FACTURE }).expect(200);
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a" }).expect(200);
    expect(actifs()).toHaveLength(1);
    await envoyer("customer.subscription.deleted", { id: "sub_a", customer: "cus_a" }).expect(200);
    await envoyer("checkout.session.completed", { client_reference_id: A.companyId, customer: "cus_a", subscription: "sub_a2" }).expect(200);
    expect(actifs()).toHaveLength(2);
  });
});

describe("n° de TVA", () => {
  it("une valeur fausse est refusée avec une phrase", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const refus = await A.agent.put("/v1/abonnement/tva").send({ tvaIntra: "12 ?" });
    expect(refus.status).toBe(400);
    expect(refus.body.error.details).toMatchObject({ reason: "tva_invalide", phrase: "Ce n° de TVA n'est pas reconnu. Écris-le comme sur tes factures, par exemple FR12345678901." });
  });
});

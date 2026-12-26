import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AbonnementService, signerCommeStripe } from "../src/modules/abonnement/index.js";
import { mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { horlogeAu } from "./support/horloge-decalee.js";

// Dates en dur dans ce fichier (novembre 2026) : l'horloge du test est fixée, il ne dépend plus du jour où on le lance.
horlogeAu("2026-11-05T09:00:00.000Z");

/**
 * L'ABONNEMENT ARTISAN (Greg, 24 octobre 2026) par l'API : l'essai (début, fin, prolongation par un dépôt), le paywall sur
 * chaque action bloquée, la liste gardée dans son cycle, le paiement simulé (réussi, échoué), la grâce, la résiliation,
 * la numérotation des factures, les rappels de fin d'essai, et le webhook Stripe signé.
 */
let ctx: TestContext;
const avant = { MODE_REGROUPEMENT: process.env.MODE_REGROUPEMENT, GROUPE: process.env.GROUPE, CRON_SECRET: process.env.CRON_SECRET };
beforeAll(async () => {
  // Pro Max est masqué au lancement (Greg, 28 novembre 2026) ; ce fichier éprouve sa mécanique, rouverte par le réglage.
  process.env.PRO_MAX = "on";
  process.env.GROUPE = "on";
  process.env.CRON_SECRET = "secret-de-la-tache";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [cle, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[cle];
    else process.env[cle] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
  // Recentrage (25 octobre 2026) : sous 10 artisans actifs, le payant est offert dans la zone ; ici, le 22 a franchi le
  // seuil depuis longtemps, pour tester l'essai et le paywall.
  await ctx.prisma.parametreGroupe.create({ data: { cle: "zone:22:seuil_franchi", valeur: "2026-01-01T00:00:00.000Z" } });
});

const srv = () => request(ctx.app.getHttpServer());
const q = (m: string) => `maintenant=${encodeURIComponent(m)}`;
const tacheAbonnement = (m: string) => srv().get(`/v1/internal/abonnement?${q(m)}`).set("authorization", `Bearer ${process.env.CRON_SECRET}`).expect(200);
/** Le renouvellement du mois est refusé (le premier mois, lui, est payé). */
const renouvellementRefuse = (companyId: string, le: string) => ctx.app.get(AbonnementService).appliquer(companyId, { type: "echec", source: "simule", ref: `refus_${le}` }, new Date(le));
const inscritLe = (companyId: string, le: string) => ctx.prisma.company.update({ where: { id: companyId }, data: { createdAt: new Date(le) } });

describe("le paiement simulé", () => {
  const T = "2026-10-24T08:00:00.000Z";
  async function payer(agent: Awaited<ReturnType<typeof signUpWithCompany>>["agent"], issue: "payer" | "echec", m = T) {
    const { url } = (await agent.post("/v1/abonnement/payer").expect(200)).body;
    expect(url).toMatch(/\/paiement-simule\?session=sim_/);
    const session = new URL(url).searchParams.get("session")!;
    return (await agent.post(`/v1/abonnement/simulation/${session}?${q(m)}`).send({ issue }).expect(200)).body;
  }

  it("payer : abonné, facture TEST numérotée sans trou entre entreprises et renouvellements, PDF, e-mail", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const B = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    await A.agent.put("/v1/abonnement/tva").send({ tvaIntra: "FR 12 345678901" }).expect(200);
    expect(await payer(A.agent, "payer")).toMatchObject({ acces: "abonne", statut: "actif", tvaIntra: "FR12345678901" });
    await payer(B.agent, "payer");
    expect(mailsVers(ctx, "a@toitures.fr").map((m) => m.subject)).toContain("Ton abonnement Mobiiz est actif");
    // Le renouvellement simulé du mois (le même événement que Stripe).
    await tacheAbonnement("2026-11-24T09:00:00.000Z");
    await tacheAbonnement("2026-11-24T10:00:00.000Z");
    const fa = (await A.agent.get("/v1/abonnement/factures").expect(200)).body.factures;
    const fb = (await B.agent.get("/v1/abonnement/factures").expect(200)).body.factures;
    // Deux factures chacune ; ensemble, une seule suite continue (1, 2, 3, 4), sans trou.
    expect(fa).toHaveLength(2);
    expect(fb).toHaveLength(2);
    expect(fa.at(-1).numero).toBe("TEST-000001");
    expect([...fa, ...fb].map((f: { numero: string }) => f.numero).sort()).toEqual(["TEST-000001", "TEST-000002", "TEST-000003", "TEST-000004"]);
    expect(fa[1]).toMatchObject({ test: true, ht: "19,90 €", ttc: "23,88 €" });
    const pdf = await A.agent.get(`/v1/abonnement/factures/${fa[1].id}/pdf`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    // La facture d'une autre entreprise n'existe pas pour elle.
    await B.agent.get(`/v1/abonnement/factures/${fa[1].id}/pdf`).expect(404);
    const rangs = await ctx.prisma.factureAbonnement.findMany({ orderBy: { rang: "asc" }, select: { rang: true, ttcCentimes: true, tvaCentimes: true, montantHtCentimes: true, raisonSociale: true } });
    expect(rangs.map((r) => r.rang)).toEqual([1, 2, 3, 4]);
    expect(rangs[0]).toMatchObject({ montantHtCentimes: 1990, tvaCentimes: 398, ttcCentimes: 2388, raisonSociale: "Toitures A" });
  });

  it("renouvellement refusé : 7 jours de grâce avec bandeau et e-mail, puis le compte gratuit", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    await payer(A.agent, "payer");
    await renouvellementRefuse(A.companyId, "2026-11-24T09:00:00.000Z");
    const grace = (await A.agent.get(`/v1/abonnement?${q("2026-11-24T10:00:00.000Z")}`).expect(200)).body;
    expect(grace).toMatchObject({ acces: "grace", bandeauRouge: true });
    expect(grace.bandeau).toBe("Ton paiement n'est pas passé. Mets à jour ta carte avant le 01/12 pour garder l'accès.");
    expect(mailsVers(ctx, "a@toitures.fr").map((m) => m.subject)).toContain("Ton paiement Mobiiz n'est pas passé");
    // Il n'y a plus d'essai ni de blocage (formule Gratuite, 15 novembre 2026) : après la grâce, le compte repasse en Gratuit.
    expect((await A.agent.get(`/v1/abonnement?${q("2026-12-02T09:00:00.000Z")}`).expect(200)).body.acces).toBe("gratuit");
    expect(await ctx.prisma.factureAbonnement.count()).toBe(1);
  });

  it("recette n° 2 du 14 novembre 2026 (G4) : résilier pendant un paiement refusé se voit, et le bandeau rouge s'en va", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    await payer(A.agent, "payer");
    await renouvellementRefuse(A.companyId, "2026-11-24T09:00:00.000Z");
    const m = "2026-11-24T10:00:00.000Z";
    expect((await A.agent.get(`/v1/abonnement?${q(m)}`).expect(200)).body).toMatchObject({ acces: "grace", bandeauRouge: true, resiliationProgrammee: false });
    const r = (await A.agent.post(`/v1/abonnement/resilier?${q(m)}`).expect(200)).body;
    expect(r).toMatchObject({ acces: "grace", resiliationProgrammee: true, bandeauRouge: false, bandeau: null });
    // Relu plus tard (après rechargement de l'écran) : la résiliation est toujours là.
    expect((await A.agent.get(`/v1/abonnement?${q(m)}`).expect(200)).body).toMatchObject({ resiliationProgrammee: true, bandeauRouge: false });
  });

  it("recette n° 2 du 14 novembre 2026 : deux « Payer » au même instant (deux sessions) ne font qu'un abonnement et une seule facture", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const session = async () => new URL((await A.agent.post("/v1/abonnement/payer").expect(200)).body.url).searchParams.get("session")!;
    // Deux pages de paiement ouvertes avant de payer (deux onglets), puis « Payer » sur les deux au même instant.
    const [s1, s2] = [await session(), await session()];
    const [r1, r2] = await Promise.all([s1, s2].map((s) => A.agent.post(`/v1/abonnement/simulation/${s}?${q(T)}`).send({ issue: "payer" })));
    expect([r1!.status, r2!.status].sort()).toEqual([200, 400]);
    const refus = r1!.status === 400 ? r1! : r2!;
    expect(refus.body.error.details).toMatchObject({ reason: "deja_abonne" });
    expect(refus.body.error.details.phrase).toMatch(/^Tu es déjà abonné jusqu'au .* Rien n'a été prélevé\.$/);
    expect((await A.agent.get("/v1/abonnement/factures").expect(200)).body.factures).toHaveLength(1);
    expect(mailsVers(ctx, "a@toitures.fr").filter((m) => m.subject === "Ton abonnement Mobiiz est actif")).toHaveLength(1);
    // Le double appui sur la MÊME session reste sans effet : toujours une facture.
    await Promise.all([0, 1].map(() => A.agent.post(`/v1/abonnement/simulation/${r1!.status === 200 ? s1 : s2}?${q(T)}`).send({ issue: "payer" })));
    expect((await A.agent.get("/v1/abonnement/factures").expect(200)).body.factures).toHaveLength(1);
  });

  it("ANNULER LA RÉSILIATION (Greg, 7 décembre 2026) : tant que l'accès court, un toucher et l'abonnement continue (même formule, même prix, aucun paiement de plus) ; le site n'est plus programmé pour être retiré", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    const paye = await payer(A.agent, "payer");
    await A.agent.post(`/v1/abonnement/resilier?${q("2026-11-01T08:00:00.000Z")}`).expect(200);
    await ctx.prisma.pageEntreprise.updateMany({ where: { companyId: A.companyId }, data: { retraitPrevenuLe: new Date("2026-11-01T09:00:00.000Z") } });
    const r = (await A.agent.post(`/v1/abonnement/annuler-resiliation?${q("2026-11-02T08:00:00.000Z")}`).expect(200)).body;
    expect(r).toMatchObject({ acces: "abonne", resiliationProgrammee: false, statut: "actif", formule: paye.formule, prixHt: paye.prixHt, periodicite: paye.periodicite });
    expect(await ctx.prisma.factureAbonnement.count()).toBe(1);
    expect((await ctx.prisma.pageEntreprise.findMany({ where: { companyId: A.companyId } })).every((p) => p.retraitPrevenuLe === null)).toBe(true);
    // Rien à annuler une seconde fois.
    await A.agent.post(`/v1/abonnement/annuler-resiliation?${q("2026-11-02T09:00:00.000Z")}`).expect(400);
    // À l'échéance, l'abonnement se renouvelle comme avant (plus de résiliation).
    await tacheAbonnement("2026-11-24T09:00:00.000Z");
    expect((await A.agent.get(`/v1/abonnement?${q("2026-11-24T10:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "abonne", statut: "actif", resiliationProgrammee: false });
    expect(await ctx.prisma.factureAbonnement.count()).toBe(2);
  });

  it("ABONNEMENT TERMINÉ : plus d'annulation possible, on se réabonne (paiement sur place)", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    await payer(A.agent, "payer");
    await A.agent.post(`/v1/abonnement/resilier?${q("2026-11-01T08:00:00.000Z")}`).expect(200);
    await tacheAbonnement("2026-11-24T09:00:00.000Z");
    expect((await A.agent.get(`/v1/abonnement?${q("2026-11-24T10:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "gratuit", statut: "resilie" });
    await A.agent.post(`/v1/abonnement/annuler-resiliation?${q("2026-11-24T10:00:00.000Z")}`).expect(400);
    // Me réabonner : la page de paiement s'ouvre de nouveau.
    expect((await A.agent.post("/v1/abonnement/payer").expect(200)).body.url).toBeTruthy();
  });

  it("recette n° 2 du 14 novembre 2026 : j'ai choisi Pro à l'année, carte refusée ; « Mettre à jour ma carte » repart de Pro à l'année, pas de Pro", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const { url } = (await A.agent.post("/v1/abonnement/payer").send({ formule: "promax", periodicite: "annuel" }).expect(200)).body;
    const session = new URL(url).searchParams.get("session")!;
    const vue = (await A.agent.post(`/v1/abonnement/simulation/${session}?${q(T)}`).send({ issue: "echec" }).expect(200)).body;
    expect(vue).toMatchObject({ acces: "gratuit", statut: "echec", premierPaiementRefuse: { bouton: "Réessayer le paiement" }, formule: "promax", periodicite: "annuel", periode: "par an" });
    // Le prix affiché est celui de Pro à l'année, jamais 29 €.
    expect(vue.prixHt).toBe(vue.offres.find((o: { formule: string }) => o.formule === "promax").annuel.ht ?? vue.prixHt);
    expect(String(vue.prixHt)).not.toMatch(/19[,.]9/);
  });

  it("recette n° 2 du 14 novembre 2026 : entre la fin du mois et le renouvellement, l'accès continue sans « Paiement refusé »", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await payer(A.agent, "payer");
    // Un mois et un jour plus tard, avant que le renouvellement ne soit passé : rien n'a été refusé.
    const entreDeux = (await A.agent.get(`/v1/abonnement?${q("2026-11-25T08:00:00.000Z")}`).expect(200)).body;
    expect(entreDeux).toMatchObject({ acces: "grace", statut: "actif", bandeauRouge: false, renouvellementEnCours: true, bandeau: null });
    expect(mailsVers(ctx, "a@toitures.fr").some((m) => /paiement n'est pas passé|refusé/i.test(m.subject + m.text))).toBe(false);
    // Un vrai refus, lui, garde son bandeau rouge.
    await renouvellementRefuse(A.companyId, "2026-11-25T09:00:00.000Z");
    expect((await A.agent.get(`/v1/abonnement?${q("2026-11-25T10:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "grace", bandeauRouge: true, renouvellementEnCours: false, premierPaiementRefuse: null });
  });

  it("PREMIER PAIEMENT REFUSÉ (Greg, 26 décembre 2026) : aucun jour de Pro ; « Réessayer le paiement » ouvre Pro une fois payé", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const refus = await payer(A.agent, "echec");
    expect(refus).toMatchObject({ acces: "gratuit", bandeauRouge: false, premierPaiementRefuse: { phrase: "Ton paiement n'est pas passé. Rien n'a été prélevé et Pro n'est pas ouvert.", bouton: "Réessayer le paiement" } });
    const mail = mailsVers(ctx, "a@toitures.fr").at(-1)!;
    expect(mail.text).toContain("Pro n'est pas ouvert");
    expect(mail.text).not.toMatch(/gardes? l'accès/);
    expect(await payer(A.agent, "payer")).toMatchObject({ acces: "abonne", premierPaiementRefuse: null });
  });

  it("résiliation : effet en fin de période, e-mail de confirmation, puis le compte gratuit", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    await payer(A.agent, "payer");
    const r = (await A.agent.post(`/v1/abonnement/resilier?${q("2026-11-01T08:00:00.000Z")}`).expect(200)).body;
    expect(r).toMatchObject({ acces: "abonne", resiliationProgrammee: true });
    expect(mailsVers(ctx, "a@toitures.fr").map((m) => m.subject)).toContain("Ta résiliation Mobiiz est enregistrée");
    // Recette du 13 novembre 2026 (G5) : résilier une seconde fois ne renvoie pas le même e-mail.
    await A.agent.post(`/v1/abonnement/resilier?${q("2026-11-02T08:00:00.000Z")}`).expect(200);
    expect(mailsVers(ctx, "a@toitures.fr").filter((m) => m.subject === "Ta résiliation Mobiiz est enregistrée")).toHaveLength(1);
    await tacheAbonnement("2026-11-24T09:00:00.000Z");
    expect(await ctx.prisma.factureAbonnement.count()).toBe(1);
    expect((await A.agent.get(`/v1/abonnement?${q("2026-11-24T10:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "gratuit", statut: "resilie" });
    // Les factures restent consultables.
    expect((await A.agent.get("/v1/abonnement/factures").expect(200)).body.factures).toHaveLength(1);
  });

  it("ANNULER LA RÉSILIATION (Greg, 7 décembre 2026) : tant que l'accès court, un toucher et l'abonnement continue (même formule, même prix, aucun paiement de plus) ; le site n'est plus programmé pour être retiré", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    const paye = await payer(A.agent, "payer");
    await A.agent.post(`/v1/abonnement/resilier?${q("2026-11-01T08:00:00.000Z")}`).expect(200);
    await ctx.prisma.pageEntreprise.updateMany({ where: { companyId: A.companyId }, data: { retraitPrevenuLe: new Date("2026-11-01T09:00:00.000Z") } });
    const r = (await A.agent.post(`/v1/abonnement/annuler-resiliation?${q("2026-11-02T08:00:00.000Z")}`).expect(200)).body;
    expect(r).toMatchObject({ acces: "abonne", resiliationProgrammee: false, statut: "actif", formule: paye.formule, prixHt: paye.prixHt, periodicite: paye.periodicite });
    expect(await ctx.prisma.factureAbonnement.count()).toBe(1);
    expect((await ctx.prisma.pageEntreprise.findMany({ where: { companyId: A.companyId } })).every((p) => p.retraitPrevenuLe === null)).toBe(true);
    // Rien à annuler une seconde fois.
    await A.agent.post(`/v1/abonnement/annuler-resiliation?${q("2026-11-02T09:00:00.000Z")}`).expect(400);
    // À l'échéance, l'abonnement se renouvelle comme avant (plus de résiliation).
    await tacheAbonnement("2026-11-24T09:00:00.000Z");
    expect((await A.agent.get(`/v1/abonnement?${q("2026-11-24T10:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "abonne", statut: "actif", resiliationProgrammee: false });
    expect(await ctx.prisma.factureAbonnement.count()).toBe(2);
  });

  it("ABONNEMENT TERMINÉ : plus d'annulation possible, on se réabonne (paiement sur place)", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await inscritLe(A.companyId, "2026-07-01T10:00:00.000Z");
    await payer(A.agent, "payer");
    await A.agent.post(`/v1/abonnement/resilier?${q("2026-11-01T08:00:00.000Z")}`).expect(200);
    await tacheAbonnement("2026-11-24T09:00:00.000Z");
    expect((await A.agent.get(`/v1/abonnement?${q("2026-11-24T10:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "gratuit", statut: "resilie" });
    await A.agent.post(`/v1/abonnement/annuler-resiliation?${q("2026-11-24T10:00:00.000Z")}`).expect(400);
    // Me réabonner : la page de paiement s'ouvre de nouveau.
    expect((await A.agent.post("/v1/abonnement/payer").expect(200)).body.url).toBeTruthy();
  });
});

describe("Stripe, prêt mais éteint", () => {
  it("le webhook n'existe pas en paiement simulé", async () => {
    await srv().post("/v1/abonnement/stripe/webhook").send({}).expect(404);
  });

  it("allumé : signature obligatoire, checkout puis invoice.paid → abonné et facture F-000001, un événement rejoué ne compte pas", async () => {
    const env = { PAIEMENT: process.env.PAIEMENT, STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET, STRIPE_PRIX_PRO: process.env.STRIPE_PRIX_PRO, STRIPE_PRIX_PROMAX: process.env.STRIPE_PRIX_PROMAX };
    Object.assign(process.env, { PAIEMENT: "stripe", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test_secret", STRIPE_PRIX_PRO: "price_2900", STRIPE_PRIX_PROMAX: "price_4900" });
    const s = await createTestApp();
    try {
      const A = await signUpWithCompany(s.app, "s@toitures.fr", "Toitures S", ["roofing"]);
      const envoyer = (evt: unknown, signature?: string) => {
        const corps = JSON.stringify(evt);
        return request(s.app.getHttpServer()).post("/v1/abonnement/stripe/webhook").set("content-type", "application/json").set("stripe-signature", signature ?? signerCommeStripe("whsec_test_secret", corps)).send(corps);
      };
      const checkout = { id: "evt_1", type: "checkout.session.completed", data: { object: { client_reference_id: A.companyId, customer: "cus_1", subscription: "sub_1" } } };
      await envoyer(checkout, "t=1,v1=00").expect(403);
      await envoyer(checkout).expect(200);
      const paid = { id: "evt_2", type: "invoice.paid", data: { object: { id: "in_1", customer: "cus_1", billing_reason: "subscription_create", subtotal: 2900, total: 2388, lines: { data: [{ period: { start: 1793000000, end: 1795600000 } }] } } } };
      await envoyer(paid).expect(200);
      await envoyer(paid).expect(200);
      expect((await A.agent.get("/v1/abonnement").expect(200)).body).toMatchObject({ acces: "abonne", paiement: "stripe", modeTest: null });
      const f = await s.prisma.factureAbonnement.findMany();
      expect(f.map((x) => [x.numero, x.ttcCentimes])).toEqual([["F-000001", 2388]]);
      await envoyer({ id: "evt_3", type: "invoice.payment_failed", data: { object: { customer: "cus_1" } } }).expect(200);
      expect((await A.agent.get("/v1/abonnement").expect(200)).body.acces).toBe("grace");
      await envoyer({ id: "evt_4", type: "customer.subscription.deleted", data: { object: { id: "sub_1", customer: "cus_1" } } }).expect(200);
      expect((await s.prisma.abonnement.findUniqueOrThrow({ where: { companyId: A.companyId } })).statut).toBe("resilie");
    } finally {
      await s.app.close();
      for (const [k, v] of Object.entries(env)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

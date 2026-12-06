import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AbonnementService, signerCommeStripe } from "../src/modules/abonnement/index.js";
import { RegistreParrainage } from "../src/platform/reglages/registre-parrainage.js";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LE PARRAINAGE, LA STRUCTURE (Greg, 29 novembre 2026) : code dès l'inscription ; registre rempli par les paiements Stripe
 * confirmés (premier paiement, mensuel ou annuel, paiements suivants) et par les remboursements ; page admin « Parrainage »
 * (fermé par défaut, versions, règles figées au jour du paiement) ; programme fermé = rien d'affiché à un artisan.
 * Stripe EN TEST seulement : de faux événements signés avec un secret de test, aucun appel à Stripe.
 */
const VARS = ["PAIEMENT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRIX_PRO", "STRIPE_PRIX_PROMAX", "STRIPE_PRIX_PRO_ANNUEL", "GROUPE", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
let ctx: TestContext;

beforeAll(async () => {
  Object.assign(process.env, {
    PAIEMENT: "stripe",
    STRIPE_SECRET_KEY: "sk_test_parrainage",
    STRIPE_WEBHOOK_SECRET: "whsec_test_parrainage",
    STRIPE_PRIX_PRO: "price_pro_mois",
    STRIPE_PRIX_PROMAX: "price_promax_mois",
    STRIPE_PRIX_PRO_ANNUEL: "price_pro_an",
    GROUPE: "on",
    GROUPE_ADMINS: "greg@example.fr",
  });
  ctx = await createTestApp();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const envoyer = (evt: unknown) => {
  const corps = JSON.stringify(evt);
  return request(ctx.app.getHttpServer()).post("/v1/abonnement/stripe/webhook").set("content-type", "application/json").set("stripe-signature", signerCommeStripe("whsec_test_parrainage", corps)).send(corps);
};
let n = 0;
const facturePayee = (cus: string, inv: string, prix: string, raison: string, ht: number) => ({
  id: `evt_${++n}`,
  type: "invoice.paid",
  data: { object: { id: inv, customer: cus, billing_reason: raison, subtotal: ht, total: Math.round(ht * 1.2), lines: { data: [{ amount: ht, price: { id: prix }, period: { start: 1795000000, end: 1797600000 } }] } } },
});
const checkout = (companyId: string, cus: string) => ({ id: `evt_${++n}`, type: "checkout.session.completed", data: { object: { client_reference_id: companyId, customer: cus, subscription: `sub_${cus}` } } });
const rembourse = (cus: string, ch: string, inv: string | null, rendu: number) => ({ id: `evt_${++n}`, type: "charge.refunded", data: { object: { id: ch, customer: cus, invoice: inv, amount_refunded: rendu } } });

/** Un parrain, et un filleul inscrit par son lien. */
async function parrainEtFilleul() {
  const parrain = await signUpWithCompany(ctx.app, "parrain@toitures.fr", "Toitures Parrain", ["roofing"]);
  const code = (await ctx.prisma.invitationArtisan.findUniqueOrThrow({ where: { companyId: parrain.companyId } })).code;
  const filleul = await signUpWithCompany(ctx.app, "filleul@toitures.fr", "Toitures Filleul", ["roofing"]);
  expect((await filleul.agent.post("/v1/communaute/invitation").send({ code }).expect(201)).body).toEqual({ suivi: true });
  return { parrain, filleul, code };
}

describe("parrainage : la structure", { timeout: 120_000 }, () => {
  it("chaque entreprise a son code dès l'inscription, le même que celui de son lien", async () => {
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const ligne = await ctx.prisma.invitationArtisan.findUnique({ where: { companyId: a.companyId } });
    expect(ligne?.code).toMatch(/^[23456789abcdefghijkmnpqrstuvwxyz]{10}$/);
    const lien = (await a.agent.get("/v1/communaute").expect(200)).body.invitation;
    expect(lien.code).toBe(ligne?.code);
  });

  it("registre : premier paiement, mensuel puis annuel, paiements suivants, rejoué une seule fois ; rien sans parrain", async () => {
    const { filleul } = await parrainEtFilleul();
    const seul = await signUpWithCompany(ctx.app, "seul@toitures.fr", "Toitures Seul", ["roofing"]);
    await envoyer(checkout(filleul.companyId, "cus_f")).expect(200);
    await envoyer(checkout(seul.companyId, "cus_s")).expect(200);
    const premier = facturePayee("cus_f", "in_f1", "price_pro_mois", "subscription_create", 1990);
    await envoyer(premier).expect(200);
    await envoyer(premier).expect(200); // Stripe rejoue : une seule ligne.
    await envoyer(facturePayee("cus_s", "in_s1", "price_pro_mois", "subscription_create", 1990)).expect(200);
    await envoyer(facturePayee("cus_f", "in_f2", "price_pro_mois", "subscription_cycle", 1990)).expect(200);
    await envoyer(facturePayee("cus_f", "in_f3", "price_pro_an", "subscription_cycle", 19900)).expect(200);

    const lignes = await ctx.prisma.parrainagePaiement.findMany({ orderBy: { rang: "asc" } });
    expect(lignes.map((l) => [l.nature, l.rang, l.periodicite, l.montantHtCentimes, l.refExterne, l.programmeOuvert, l.reglageVersion])).toEqual([
      ["paiement", 1, "mensuel", 1990, "in_f1", false, null],
      ["paiement", 2, "mensuel", 1990, "in_f2", false, null],
      ["paiement", 3, "annuel", 19900, "in_f3", false, null],
    ]);
    // Les factures, elles, sont toutes là (le registre est à côté, jamais à leur place).
    expect(await ctx.prisma.factureAbonnement.count()).toBe(4);
  });

  it("un remboursement est enregistré : une ligne par paiement rendu, mise à jour au second remboursement partiel", async () => {
    const { filleul } = await parrainEtFilleul();
    await envoyer(checkout(filleul.companyId, "cus_f")).expect(200);
    await envoyer(facturePayee("cus_f", "in_f1", "price_pro_an", "subscription_create", 19900)).expect(200);
    await envoyer(rembourse("cus_f", "ch_1", "in_f1", 5000)).expect(200);
    await envoyer(rembourse("cus_f", "ch_1", "in_f1", 23880)).expect(200);
    await envoyer(rembourse("cus_inconnu", "ch_2", null, 100)).expect(200);
    const r = await ctx.prisma.parrainagePaiement.findMany({ where: { nature: "remboursement" } });
    expect(r.map((l) => [l.montantTtcCentimes, l.refFacture, l.rang])).toEqual([[23880, "in_f1", null]]);
    // L'abonnement n'est pas touché par l'enregistrement.
    expect((await ctx.prisma.abonnement.findUniqueOrThrow({ where: { companyId: filleul.companyId } })).statut).toBe("actif");
  });

  it("une panne du registre ne touche jamais la facture ni l'abonnement : elle est signalée", async () => {
    const { filleul } = await parrainEtFilleul();
    const alertes: string[] = [];
    const casse = Object.assign(Object.create(RegistreParrainage.prototype) as RegistreParrainage, {
      noterPaiement: () => Promise.reject(new Error("base du registre en panne")),
      noterRemboursement: () => Promise.reject(new Error("base du registre en panne")),
    });
    const abo = ctx.app.get(AbonnementService);
    abo.brancherParrainage(casse, (m) => alertes.push(m));
    try {
      await envoyer(checkout(filleul.companyId, "cus_f")).expect(200);
      await envoyer(facturePayee("cus_f", "in_f1", "price_pro_mois", "subscription_create", 1990)).expect(200);
      await envoyer(rembourse("cus_f", "ch_1", "in_f1", 2388)).expect(200);
      expect(await ctx.prisma.factureAbonnement.count({ where: { companyId: filleul.companyId } })).toBe(1);
      expect((await ctx.prisma.abonnement.findUniqueOrThrow({ where: { companyId: filleul.companyId } })).statut).toBe("actif");
      expect(alertes).toHaveLength(2);
    } finally {
      abo.brancherParrainage(ctx.app.get(RegistreParrainage), () => undefined);
    }
  });

  it("admin « Parrainage » : fermé par défaut ; 30 % à vie refusé ; chaque réglage est une version ; un paiement garde la version de son jour", async () => {
    const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
    const { parrain, filleul } = await parrainEtFilleul();
    // Un artisan ne lit ni ne change le réglage.
    expect((await parrain.agent.get("/v1/admin/vue/reglages/parrainage")).status).toBeGreaterThanOrEqual(401);
    expect((await parrain.agent.post("/v1/admin/vue/reglages/parrainage").send({})).status).toBeGreaterThanOrEqual(401);

    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    const vide = (await greg.agent.get("/v1/admin/vue/reglages/parrainage").expect(200)).body;
    expect(vide).toMatchObject({ version: null, reglage: { ouvert: false }, chiffres: { filleuls: 1, filleulsPayants: 0 } });

    const base = vide.reglage;
    const aVie = await greg.agent.post("/v1/admin/vue/reglages/parrainage").send({ ...base, recompense: { type: "pourcentage", valeur: 30, duree: "a_vie", abonnements: "les_deux" } }).expect(400);
    expect(JSON.stringify(aVie.body)).toMatch(/jamais à vie/);

    // Version 1 : 20 % pendant 12 mois, programme toujours fermé.
    const v1 = (await greg.agent.post("/v1/admin/vue/reglages/parrainage").send({ ...base, recompense: { type: "pourcentage", valeur: 20, duree: "12_mois", abonnements: "les_deux" } }).expect(200)).body;
    expect(v1).toMatchObject({ version: 1, reglage: { ouvert: false, recompense: { type: "pourcentage", valeur: 20 } } });
    await envoyer(checkout(filleul.companyId, "cus_f")).expect(200);
    await envoyer(facturePayee("cus_f", "in_f1", "price_pro_mois", "subscription_create", 1990)).expect(200);

    // Version 2 : deux mois offerts, programme ouvert. Le paiement d'avant garde la version 1.
    const v2 = (await greg.agent.post("/v1/admin/vue/reglages/parrainage").send({ ...base, ouvert: true, recompense: { type: "mois_offerts", valeur: 2, duree: "une_fois", abonnements: "les_deux" } }).expect(200)).body;
    expect(v2).toMatchObject({ version: 2, reglage: { ouvert: true } });
    expect(v2.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    await envoyer(facturePayee("cus_f", "in_f2", "price_pro_mois", "subscription_cycle", 1990)).expect(200);
    const lignes = await ctx.prisma.parrainagePaiement.findMany({ orderBy: { rang: "asc" } });
    expect(lignes.map((l) => [l.refExterne, l.reglageVersion, l.programmeOuvert])).toEqual([
      ["in_f1", 1, false],
      ["in_f2", 2, true],
    ]);
    const vue = (await greg.agent.get("/v1/admin/vue/reglages/parrainage").expect(200)).body;
    expect(vue.chiffres).toEqual({ filleuls: 1, filleulsPayants: 1 });
    expect(vue.registre[0]).toMatchObject({ parrain: "Toitures Parrain", filleul: "Toitures Filleul", rang: 2 });
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "parrainage_ouvert" } })).toBe(1);
  });

  it("programme fermé : rien ne s'affiche à un artisan (ni récompense, ni montant, ni registre)", async () => {
    const { parrain, filleul } = await parrainEtFilleul();
    await envoyer(checkout(filleul.companyId, "cus_f")).expect(200);
    await envoyer(facturePayee("cus_f", "in_f1", "price_pro_mois", "subscription_create", 1990)).expect(200);
    expect(await ctx.prisma.parrainagePaiement.count()).toBe(1);
    for (const agent of [parrain.agent, filleul.agent]) {
      const accueil = JSON.stringify((await agent.get("/v1/communaute").expect(200)).body);
      expect(accueil).not.toMatch(/r[ée]compense|parrain|gagne|commission|mois offert|€/i);
    }
  });
});

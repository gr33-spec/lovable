import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signerCommeStripe } from "../src/modules/abonnement/index.js";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026 ; remplace le code commun FONDATEUR). Un code par couvreur,
 * créé dans l'admin (1, 3, 6 ou 12 mois ; 3 d'office), utilisable UNE fois, par UN compte : X mois de Pro offerts, puis
 * 19,90 € HT par mois garanti. Ici le paiement simulé (le même chemin que Stripe), puis les webhooks Stripe signés avec un
 * secret de test (aucun appel à Stripe). Le vrai Stripe de test (horloge, carte 4242) : `scripts/horloge-codes-fondateurs.mjs`.
 */
const VARS = ["GROUPE", "GROUPE_ADMINS", "CRON_SECRET", "PAIEMENT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRIX_PRO", "STRIPE_PRIX_PROMAX", "STRIPE_PRIX_PRO_LANCEMENT"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
let ctx: TestContext;
const T = "2026-12-10T08:00:00.000Z";
const q = (m: string) => `maintenant=${encodeURIComponent(m)}`;
const srv = () => request(ctx.app.getHttpServer());

async function demarrer(env: Record<string, string>) {
  for (const k of VARS) delete process.env[k];
  Object.assign(process.env, { GROUPE: "on", GROUPE_ADMINS: "greg@example.fr", CRON_SECRET: "secret-de-la-tache" }, env);
  ctx = await createTestApp();
}
afterAll(async () => {
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function admin() {
  const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
  await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
  return greg;
}
type Agent = Awaited<ReturnType<typeof signUpWithCompany>>["agent"];
const creer = async (g: Agent, corps: object = {}) => (await g.post("/v1/admin/vue/codes-fondateurs").send(corps).expect(200)).body as { code: { id: string; code: string; mois: number; message: string; lien: string }; message: string };
const verifier = (a: Agent, code: string) => a.post("/v1/abonnement/code").send({ code });
const liste = async (g: Agent) => (await g.get("/v1/admin/vue/codes-fondateurs").expect(200)).body.codes as { code: string; etat: string; compte: { nom: string } | null; offertJusquau: string | null; pourQui: string | null }[];

describe("codes fondateurs, paiement simulé", { timeout: 120_000 }, () => {
  beforeAll(() => demarrer({}));
  afterAll(() => ctx.app.close());
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.emails.sent.length = 0;
    await ctx.prisma.parametreGroupe.create({ data: { cle: "zone:22:seuil_franchi", valeur: "2026-01-01T00:00:00.000Z" } });
  });

  async function payerAvecCode(a: Agent, code: string, m = T) {
    const { url } = (await a.post("/v1/abonnement/payer").send({ code }).expect(200)).body;
    const session = new URL(url).searchParams.get("session")!;
    return (await a.post(`/v1/abonnement/simulation/${session}?${q(m)}`).send({ issue: "payer" }).expect(200)).body;
  }

  it("l'admin crée un code de 3 mois (d'office) : court, lisible, à usage unique, avec le message prêt ; un artisan l'utilise, les mois offerts courent, puis 19,90 € HT", async () => {
    const g = await admin();
    // Réservé à l'admin.
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await a.agent.post("/v1/admin/vue/codes-fondateurs").send({}).expect(403);
    const r = await creer(g.agent, { pourQui: "Yann, couvreur à Paimpol" });
    expect(r.code.code).toMatch(/^MBZ-[2-9A-HJKMNP-Z]{6}$/);
    expect(r.code.mois).toBe(3);
    expect(r.message).toBe(`Salut ! Comme promis, voici ton code pour Mobiiz : ${r.code.code}. Il t'offre 3 mois de Mobiiz Pro, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif. Il suffit de cliquer ici : ${r.code.lien}. Merci de faire partie des premiers ! Greg`);
    expect(r.code.lien).toMatch(new RegExp(`/code/${r.code.code}$`));
    expect((await liste(g.agent))[0]).toMatchObject({ code: r.code.code, etat: "libre", pourQui: "Yann, couvreur à Paimpol" });
    expect(await ctx.prisma.journalAdmin.findFirst({ where: { action: "code_fondateur_cree" } })).toMatchObject({ email: "greg@example.fr" });

    // L'artisan : le code tapé en minuscules, sans tiret, est reconnu ; la phrase dit la durée.
    const lu = (await verifier(a.agent, r.code.code.toLowerCase().replace("-", "")).expect(200)).body;
    expect(lu).toEqual({ code: r.code.code, mois: 3, phrase: "3 mois offerts, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif" });
    const vue = await payerAvecCode(a.agent, r.code.code);
    expect(vue).toMatchObject({ acces: "abonne", statut: "actif", tarif: "lancement", offert: { jusquau: "2027-03-10T08:00:00.000Z", phrase: "Offert jusqu'au 10/03/2027, puis 19,90 € HT/mois" } });
    // Rien n'est encaissé pendant les mois offerts : aucune facture.
    expect(await ctx.prisma.factureAbonnement.count({ where: { companyId: a.companyId } })).toBe(0);
    expect((await ctx.prisma.abonnement.findUniqueOrThrow({ where: { companyId: a.companyId } })).codePromo).toBe(r.code.code);
    expect((await liste(g.agent))[0]).toMatchObject({ etat: "utilise", compte: { nom: "Toitures A" }, offertJusquau: "2027-03-10T08:00:00.000Z" });

    // Fin des mois offerts : le premier prélèvement, au prix de lancement (19,90 € HT), à la bonne date.
    await srv().get(`/v1/internal/abonnement?${q("2027-03-10T09:00:00.000Z")}`).set("authorization", "Bearer secret-de-la-tache").expect(200);
    const f = await ctx.prisma.factureAbonnement.findMany({ where: { companyId: a.companyId } });
    expect(f.map((x) => x.montantHtCentimes)).toEqual([1990]);
    const apres = (await a.agent.get(`/v1/abonnement?${q("2027-03-11T08:00:00.000Z")}`).expect(200)).body;
    expect(apres).toMatchObject({ acces: "abonne", prixHt: "19,90 €", offert: null });

    // Un code déjà utilisé est refusé, avec la phrase de Greg ; même pour le compte qui l'a utilisé.
    const b = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    expect((await verifier(b.agent, r.code.code).expect(400)).body.error.details.phrase).toBe("Ce code a déjà été utilisé. Contacte Greg si besoin.");
    await b.agent.post("/v1/abonnement/payer").send({ code: r.code.code }).expect(400);
    // Désactiver un code utilisé : refusé.
    await g.agent.post(`/v1/admin/vue/codes-fondateurs/${r.code.id}/desactiver`).expect(400);
  });

  it("un code de 12 mois : offert jusqu'au même jour, un an plus tard", async () => {
    const g = await admin();
    const r = await creer(g.agent, { mois: 12 });
    expect(r.message).toContain("Il t'offre 12 mois de Mobiiz Pro");
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    expect((await verifier(a.agent, r.code.code).expect(200)).body.phrase).toBe("12 mois offerts, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif");
    expect(await payerAvecCode(a.agent, r.code.code)).toMatchObject({ offert: { jusquau: "2027-12-10T08:00:00.000Z" } });
    // Onze mois plus tard, toujours rien de prélevé ; le premier prélèvement le 10 décembre 2027.
    await srv().get(`/v1/internal/abonnement?${q("2027-11-30T08:00:00.000Z")}`).set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect(await ctx.prisma.factureAbonnement.count({ where: { companyId: a.companyId } })).toBe(0);
    await srv().get(`/v1/internal/abonnement?${q("2027-12-10T09:00:00.000Z")}`).set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect((await ctx.prisma.factureAbonnement.findMany({ where: { companyId: a.companyId } })).map((x) => x.montantHtCentimes)).toEqual([1990]);
    // Une autre durée que 1, 3, 6 ou 12 : refusée.
    await g.agent.post("/v1/admin/vue/codes-fondateurs").send({ mois: 24 }).expect(400);
  });

  it("un code désactivé est refusé ; un code saisi par un compte est à lui seul ; un compte déjà abonné ne s'en sert pas", async () => {
    const g = await admin();
    const d = await creer(g.agent);
    expect((await g.agent.post(`/v1/admin/vue/codes-fondateurs/${d.code.id}/desactiver`).expect(200)).body).toMatchObject({ etat: "desactive" });
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    expect((await verifier(a.agent, d.code.code).expect(400)).body.error.details.phrase).toBe("Ce code a déjà été utilisé. Contacte Greg si besoin.");

    const r = await creer(g.agent);
    await verifier(a.agent, r.code.code).expect(200);
    // Saisi par A (paiement pas encore fait) : B ne peut pas le prendre ; A peut le ressaisir.
    const b = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    await verifier(b.agent, r.code.code).expect(400);
    await verifier(a.agent, r.code.code).expect(200);
    expect((await liste(g.agent)).find((c) => c.code === r.code.code)).toMatchObject({ etat: "reserve", compte: { nom: "Toitures A" } });

    // Déjà abonné : le code n'est ni pris ni réservé.
    await ctx.prisma.abonnement.create({ data: { companyId: b.companyId, statut: "actif", fournisseur: "simule", formule: "pro", periodeFin: new Date("2030-01-01") } });
    const libre = await creer(g.agent);
    expect((await verifier(b.agent, libre.code.code).expect(400)).body.error.details.phrase).toMatch(/déjà abonné/);
    expect((await liste(g.agent)).find((c) => c.code === libre.code.code)?.etat).toBe("libre");
  });

  it("anti-devinette : 10 essais ratés par compte et par 24 heures, puis plus rien, même un bon code ; jamais d'indice", async () => {
    const g = await admin();
    const bon = await creer(g.agent);
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    for (let i = 0; i < 10; i++) {
      const r = await verifier(a.agent, `MBZ-ZZZZZ${"23456789AB"[i]}`).expect(400);
      expect(r.body.error.details.phrase).toBe("Ce code n'existe pas. Vérifie-le, ou contacte Greg.");
    }
    expect((await verifier(a.agent, bon.code.code).expect(400)).body.error.details.phrase).toBe("Trop d'essais de code. Réessaie demain, ou contacte Greg.");
    // Un texte qui ne peut pas être un code (« FONDATEUR ») : refusé sans chercher, compté comme un essai.
    const b = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    expect((await verifier(b.agent, "FONDATEUR").expect(400)).body.error.details.reason).toBe("code_inconnu");
  });
});

describe("codes fondateurs, webhooks Stripe (secret de test, aucun appel à Stripe)", { timeout: 120_000 }, () => {
  beforeAll(() => demarrer({ PAIEMENT: "stripe", STRIPE_SECRET_KEY: "sk_test_codes", STRIPE_WEBHOOK_SECRET: "whsec_test_codes", STRIPE_PRIX_PRO: "price_pro_normal", STRIPE_PRIX_PROMAX: "price_promax", STRIPE_PRIX_PRO_LANCEMENT: "price_pro_lancement" }));
  afterAll(() => ctx.app.close());
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    await ctx.prisma.parametreGroupe.create({ data: { cle: "zone:22:seuil_franchi", valeur: "2026-01-01T00:00:00.000Z" } });
  });
  let n = 0;
  const envoyer = (evt: unknown) => {
    const corps = JSON.stringify(evt);
    return srv().post("/v1/abonnement/stripe/webhook").set("content-type", "application/json").set("stripe-signature", signerCommeStripe("whsec_test_codes", corps)).send(corps).expect(200);
  };
  const facture = (inv: string, raison: string, ht: number, ttc: number, debut: number, fin: number) => ({ id: `evt_${++n}`, type: "invoice.paid", data: { object: { id: inv, customer: "cus_a", billing_reason: raison, subtotal: ht, total: ttc, lines: { data: [{ amount: ht, price: { id: "price_pro_lancement" }, period: { start: debut, end: fin } }] } } } });

  it("Checkout terminé avec le code : utilisé pour de bon ; les mois offerts (factures à 0 €) ne font aucune facture Mobiiz ; le premier vrai prélèvement, si", async () => {
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const c = await ctx.prisma.codeFondateur.create({ data: { code: "MBZ-7K4QW2", mois: 3, stripePromoId: "promo_test_1", reserveParCompanyId: a.companyId, reserveLe: new Date(T) } });
    const debut = Date.parse(T) / 1000;
    await envoyer({ id: `evt_${++n}`, type: "checkout.session.completed", data: { object: { client_reference_id: a.companyId, customer: "cus_a", subscription: "sub_a", created: debut, metadata: { companyId: a.companyId, formule: "pro", periodicite: "mensuel", tarif: "lancement", codeFondateur: "MBZ-7K4QW2" } } } });
    const lu = await ctx.prisma.codeFondateur.findUniqueOrThrow({ where: { id: c.id } });
    expect(lu).toMatchObject({ utiliseParCompanyId: a.companyId, offertJusquau: new Date("2027-03-10T08:00:00.000Z") });
    // Trois mois offerts : trois factures Stripe à 0 €, aucune facture Mobiiz, aucun prélèvement.
    for (const [i, raison] of ["subscription_create", "subscription_cycle", "subscription_cycle"].entries()) await envoyer(facture(`in_${i}`, raison, 1990, 0, debut + i * 2_600_000, debut + (i + 1) * 2_600_000));
    expect(await ctx.prisma.factureAbonnement.count()).toBe(0);
    expect((await a.agent.get(`/v1/abonnement?${q("2027-01-15T08:00:00.000Z")}`).expect(200)).body).toMatchObject({ acces: "abonne", offert: { phrase: "Offert jusqu'au 10/03/2027, puis 19,90 € HT/mois" } });
    // Le 10 mars 2027 : 19,90 € HT (23,88 € TTC), une facture Mobiiz.
    await envoyer(facture("in_3", "subscription_cycle", 1990, 2388, Date.parse("2027-03-10T08:00:00Z") / 1000, Date.parse("2027-04-10T08:00:00Z") / 1000));
    const f = await ctx.prisma.factureAbonnement.findMany();
    expect(f.map((x) => [x.montantHtCentimes, x.ttcCentimes])).toEqual([[1990, 2388]]);
  });

  it("payer avec un code inconnu ou pris par un autre compte : refusé avant d'aller chez Stripe", async () => {
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const b = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    await ctx.prisma.codeFondateur.create({ data: { code: "MBZ-7K4QW3", mois: 3, stripePromoId: "promo_test_2", reserveParCompanyId: a.companyId, reserveLe: new Date(T) } });
    expect((await b.agent.post("/v1/abonnement/payer").send({ code: "MBZ-7K4QW3" }).expect(400)).body.error.details.phrase).toBe("Ce code a déjà été utilisé. Contacte Greg si besoin.");
    expect((await b.agent.post("/v1/abonnement/payer").send({ code: "MBZ-2222AB" }).expect(400)).body.error.details.reason).toBe("code_inconnu");
    // Ancien supprimé : `avecCode` (la case « code promotionnel » de Stripe) n'est plus accepté.
    await a.agent.post("/v1/abonnement/payer").send({ avecCode: true }).expect(400);
  });
});

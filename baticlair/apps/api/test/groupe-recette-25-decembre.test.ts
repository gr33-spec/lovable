/**
 * ACHATS GROUPÉS, RECETTE DU 25 DÉCEMBRE 2026 (testeur « artisan en achat groupé »). Côté serveur :
 * - la quantité : un entier d'au moins 1 pour ce qui se compte, refusée avec SA phrase à l'aperçu, à la publication et à la
 *   modification sur place (« 0,0001 », « 12,5 ardoises », un nombre démesuré) ;
 * - assez d'artisans mais AUCUN négoce : jamais « en consultation » chez personne ; le besoin passe au groupé suivant et
 *   l'alerte dit la vérité ;
 * - l'alerte « Session close » mène au besoin ACTIF, jamais à un besoin retiré ;
 * - le négoce lit « demande de prix regroupée » et la quantité en clair (« 10 053 ardoises »).
 */
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN, troisiemeArtisan } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const VARS = ["SIRETS_DE_TEST", "GROUPE", "ZONES_ACTIVES", "CRON_SECRET", "EMAIL_DOMAINE", "ACHATS_GROUPES_V1", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.SIRETS_DE_TEST = SIRET_ARTISAN;
  process.env.ZONES_ACTIVES = "22";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  process.env.ACHATS_GROUPES_V1 = "on";
  process.env.GROUPE_ADMINS = "greg@mobiiz.test";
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

const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ADRESSE = "12 rue du Port, 22300 Lannion";
let compteur = 0;
const cle = () => `cle-recette-${Date.now()}-${compteur++}`;

async function entreprise(email: string, nom: string) {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: nom, address: ADRESSE, siret: SIRET_ARTISAN, phone: null, email: null }).expect(200);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date(Date.now() - 60_000) } });
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  await agent.post("/v1/ag/habilitation").send({ role: "dirigeant" }).expect(200);
  return { agent, companyId, email };
}
async function admin() {
  const agent = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
  await doubleAuthentification(ctx, agent, "greg@mobiiz.test");
  return agent;
}
/** « Ardoise » (32 × 22, au mille) et « Bois » (liteaux 27 × 40, au mètre), actives dans le 22. */
async function catalogue(g: Agent) {
  const ardoise = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201);
  await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true }).expect(200);
  const bois = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Bois de couverture", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  await g.post(`/v1/admin/ag/sessions/familles/${bois.id}/references`).send({ type: "liteau", attributs: { format: "27x40" }, uniteComparaison: "m" }).expect(201);
  await g.patch(`/v1/admin/ag/sessions/familles/${bois.id}`).send({ actif: true }).expect(200);
}
const ARDOISE = (b: Record<string, unknown> = {}) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite: 4800, unite: "piece", reception: "livraison", lieu: ADRESSE, dateBesoin: jour(30), ...b });
const LITEAU = (b: Record<string, unknown> = {}) => ({ type: "liteau", attributs: { format: "27x40" }, quantite: 120, unite: "m", reception: "livraison", lieu: ADRESSE, dateBesoin: jour(30), ...b });
const confirmer = (agent: Agent, besoins: Record<string, unknown>[]) => agent.post("/v1/ag/besoins").send({ besoins, confirmation: true, cleIdempotence: cle() });
const modifier = (agent: Agent, id: string, quantite: number) => agent.post(`/v1/ag/besoins/${id}/quantite`).set("idempotency-key", `k-recette-${cle()}`).send({ quantite });

describe("la quantité d'un groupé", () => {
  it("« 0,0001 », « 12,5 ardoises » et un nombre démesuré sont refusés avec leur phrase : aperçu, publication, modification", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const cas: [number, string, string][] = [
      [0.0001, "nulle", "Il faut au moins 1 ardoise."],
      [0, "nulle", "Il faut au moins 1 ardoise."],
      [12.5, "entier", "Écris un nombre entier d'ardoises, sans virgule."],
      [1e9, "trop_grande", "Quantité trop grande : vérifie le nombre."],
    ];
    for (const [quantite, motif, message] of cas) {
      for (const r of [await a.agent.post("/v1/ag/validation/apercu").send({ besoins: [ARDOISE({ quantite })] }), await confirmer(a.agent, [ARDOISE({ quantite })])]) {
        expect(r.status, `${quantite}`).toBe(400);
        expect(r.body.error.details).toMatchObject({ reason: "quantite_refusee", motif, message });
      }
    }
    expect(await ctx.prisma.besoinGroupeV1.count()).toBe(0);
    // Ce qui se mesure accepte 2 décimales, pas plus.
    const liteau = await confirmer(a.agent, [LITEAU({ quantite: 0.0001 })]);
    expect(liteau.status).toBe(400);
    expect(liteau.body.error.details).toMatchObject({ reason: "quantite_refusee", motif: "decimales" });
    const bl = (await confirmer(a.agent, [LITEAU({ quantite: 120.5 })]).expect(201)).body.besoins[0];
    await modifier(a.agent, bl.id, 80.25).expect(200);
    expect((await modifier(a.agent, bl.id, 80.255)).body.error.details).toMatchObject({ reason: "quantite_refusee", motif: "decimales" });
    // La modification sur place d'un article qui se compte.
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    for (const [quantite, motif, message] of cas) {
      const r = await modifier(a.agent, ba.id, quantite);
      expect(r.status, `${quantite}`).toBe(400);
      expect(r.body.error.details).toMatchObject({ reason: "quantite_refusee", motif, message });
    }
    await modifier(a.agent, ba.id, 5000).expect(200);
    expect(Number((await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: ba.id } })).quantite)).toBe(5000);
  });
});

describe("assez d'artisans, aucun négoce à consulter", () => {
  it("la session ne part chez personne : le besoin passe au groupé suivant, et l'alerte dit la vérité", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    await confirmer(b.agent, [ARDOISE({ quantite: 2000 })]).expect(201);
    await troisiemeArtisan(ctx.prisma, ba.id);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte", famille: { nom: "Ardoise" } } });
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("reportee");
    expect(await ctx.prisma.agConsultation.count()).toBe(0);
    expect(await ctx.prisma.agSession.count({ where: { statut: "consultation" } })).toBe(0);
    const alerte = await ctx.prisma.alerteCourte.findFirstOrThrow({ where: { companyId: a.companyId, cle: `ags-report:${session.id}` } });
    expect(alerte.titre).toBe("Aucun négoce à consulter");
    expect(alerte.detail).toMatch(/^Aucun négoce à consulter cette fois : invite tes négoces, ta part passe à l'envoi du /);
    expect(alerte.href).toBe(`/achats-groupes/besoins/${ba.id}`);
    expect(ctx.emails.lastTo("a@toitures.fr")?.text).toContain("Aucun négoce à consulter cette fois : invite tes négoces");
    expect(ctx.emails.lastTo("a@toitures.fr")?.text).not.toContain("Pas assez d'artisans");
    // Le besoin est dans la session suivante, ouverte ; l'écran sait pourquoi.
    const vue = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    expect(vue.session.statut).toBe("ouverte");
    expect(vue.session.reporteDe).toMatchObject({ id: session.id, motif: "sans_negoce" });
    expect(JSON.stringify(vue)).not.toContain("Devis attendus");
  });

  it("pas assez d'artisans : le motif reste « pas assez »", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte", famille: { nom: "Ardoise" } } });
    await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200);
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.reporteDe).toMatchObject({ motif: "pas_assez" });
    expect((await ctx.prisma.alerteCourte.findFirstOrThrow({ where: { companyId: a.companyId, cle: `ags-report:${session.id}` } })).titre).toBe("Pas assez de couvreurs cette fois");
  });
});

describe("la session part chez les négoces", () => {
  it("l'alerte « Session close » mène au besoin ACTIF, jamais à un besoin retiré ; le négoce lit une demande de prix et la quantité en clair", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    // A publie, retire, puis publie de nouveau : le premier besoin (le plus ancien) est retiré.
    const retire = (await confirmer(a.agent, [ARDOISE({ quantite: 1000 })]).expect(201)).body.besoins[0];
    await a.agent.post(`/v1/ag/besoins/${retire.id}/retrait`).set("idempotency-key", `k-retrait-${cle()}`).send({ motif: "annule" }).expect(200);
    const actif = (await confirmer(a.agent, [ARDOISE({ quantite: 8053 })]).expect(201)).body.besoins[0];
    expect(actif.id).not.toBe(retire.id);
    await confirmer(b.agent, [ARDOISE({ quantite: 2000 })]).expect(201);
    const s1 = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
    await a.agent.put(`/v1/ag/besoins/${actif.id}/invitations`).send({ supplierIds: [s1.id] }).expect(200);
    await troisiemeArtisan(ctx.prisma, actif.id);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte", famille: { nom: "Ardoise" } } });
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("consultation");
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026) : « Session close : les négoces chiffrent » (cloche) devient le moment
    // « Envoyé » : une alerte du groupé, qui mène à l'onglet Groupés (la carte du groupé), jamais à un besoin retiré.
    expect(await ctx.prisma.alerteCourte.count({ where: { companyId: a.companyId, cle: `ags-close:${session.id}` } })).toBe(0);
    const alerte = await ctx.prisma.alerteGroupe.findFirstOrThrow({ where: { companyId: a.companyId, type: "depart", sessionId: session.id } });
    expect(alerte).toMatchObject({ titre: "C'est envoyé aux négoces", href: "/achats-groupes" });
    // L'e-mail du négoce : une demande de prix (rien n'est commandé), 8 053 + 2 000 = 10 053 ardoises.
    const mail = ctx.emails.lastTo("devis@breizh-negoce.test")!;
    expect(mail.text).toContain("demande de prix regroupée");
    expect(mail.text).not.toContain("Voici une commande regroupée");
    expect(mail.text).toContain("10 053 ardoises");
    expect(mail.text).not.toMatch(/10,053/);
    const jeton = /\/negoce\/session\/([A-Za-z0-9_-]+)/.exec(mail.text)![1]!;
    const page = (await request(ctx.app.getHttpServer()).get(`/v1/negoce-session/${jeton}`).expect(200)).body;
    expect(page.references[0]).toMatchObject({ quantite: 10.053, enClair: "10 053 ardoises" });
  });
});

describe("le lieu d'un chantier s'écrit toujours de la même façon (rejeu du 25 décembre 2026)", () => {
  it("un code postal seul est complété quand il n'a qu'une commune ; avec plusieurs, il reprend l'écriture déjà donnée, sinon reste tel quel", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@lieu.test", "Toitures A");
    // Le chantier de Brest : le Finistère ouvert au groupé (Greg, 26 décembre 2026 : département par département).
    await ctx.prisma.ouvertureGroupeDepartement.create({ data: { code: "29", ouvert: true } });
    // ZONE AUTOMATIQUE (Greg, 27 décembre 2026) : un chantier du 29 rejoint le groupé du 29 ; ses familles y sont actives.
    await ctx.prisma.agFamille.updateMany({ data: { departements: ["22", "29"] } });
    // Une seule commune pour 29200 dans l'annuaire : « Brest (29200) », à l'aperçu comme à la publication.
    const apercu = await a.agent.post("/v1/ag/validation/apercu").send({ besoins: [ARDOISE({ lieu: "29200" })] }).expect(200);
    expect(apercu.body.lignes[0].lieu).toBe("Brest (29200)");
    const b1 = (await confirmer(a.agent, [ARDOISE({ lieu: "29200" })]).expect(201)).body.besoins[0];
    expect(b1.lieu).toBe("Brest (29200)");
    // Deux communes pour 22500 (Paimpol, Kerfot), rien de connu : on ne devine pas.
    const b2 = (await confirmer(a.agent, [LITEAU({ lieu: "22500" })]).expect(201)).body.besoins[0];
    expect(b2.lieu).toBe("22500");
    // L'artisan a déjà écrit « Kerfot (22500) » : le code seul d'un autre chantier est le même lieu.
    const b = await entreprise("b@lieu.test", "Toitures B");
    await confirmer(b.agent, [ARDOISE({ lieu: "Kerfot (22500)" })]).expect(201);
    const b3 = (await confirmer(b.agent, [LITEAU({ lieu: "22500" })]).expect(201)).body.besoins[0];
    expect(b3.lieu).toBe("Kerfot (22500)");
  });
});

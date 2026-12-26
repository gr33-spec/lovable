/**
 * LE GROUPÉ S'OUVRE DÉPARTEMENT PAR DÉPARTEMENT (Greg, 26 décembre 2026) :
 * - au lancement, seules les Côtes-d'Armor (22) ; le département d'un artisan est celui de l'adresse de son entreprise ;
 * - un artisan du 56 lit « bientôt », s'inscrit en un toucher, et son quantitatif marche comme partout ; aucune demande
 *   groupée ne part d'un département fermé, ni pour un chantier situé dans un département fermé ;
 * - à 10 couvreurs (réglable), un département fermé prévient Greg une fois ; il ne s'ouvre jamais tout seul ;
 * - « Ouvrir » prévient les artisans en attente (cloche et e-mail), une fois ; « Fermer » refuse les nouvelles demandes ;
 *   chaque geste est au journal de l'admin.
 */
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Alerter } from "../src/platform/alerts/alerter.js";
import { ALERTER } from "../src/platform/tokens.js";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const alertes: { kind: string; message: string }[] = [];
const alerter: Alerter = { enabled: true, alert: (kind, message) => void alertes.push({ kind, message }) };
const VARS = ["SIRETS_DE_TEST", "GROUPE", "CRON_SECRET", "EMAIL_DOMAINE", "ACHATS_GROUPES_V1", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.SIRETS_DE_TEST = SIRET_ARTISAN;
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  process.env.ACHATS_GROUPES_V1 = "on";
  process.env.GROUPE_ADMINS = "greg@mobiiz.test";
  ctx = await createTestApp((b) => b.overrideProvider(ALERTER).useValue(alerter));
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
  alertes.length = 0;
  // Le catalogue de lancement, actif dans le 22 ET dans le 56 : seule l'ouverture du département décide.
  const ardoise = await ctx.prisma.agFamille.create({ data: { metier: "roofing", nom: "Ardoise", departements: ["22", "56"], actif: true, ordre: 1 } });
  await ctx.prisma.agReference.create({ data: { familleId: ardoise.id, libelle: "Ardoise naturelle 32 × 22 · Espagne · 1er choix", type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille", ordre: 1 } });
});

const LANNION = "12 rue du Port, 22300 Lannion";
const VANNES = "4 place des Lices, 56000 Vannes";
let n = 0;
const cle = () => `cle-ouverture-${Date.now()}-${n++}`;
const jour = (j: number) => new Date(Date.now() + j * 86_400_000).toISOString().slice(0, 10);
const besoin = (lieu: string) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite: 4800, unite: "piece", parUnite: null, conversionConfirmee: false, reception: "livraison", lieu, dateBesoin: jour(40) });
const confirmer = (agent: Agent, lieu: string) => agent.post("/v1/ag/besoins").send({ besoins: [besoin(lieu)], confirmation: true, cleIdempotence: cle() });

async function artisan(email: string, adresse: string) {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, `Toitures ${email[0]!.toUpperCase()}`, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: `Toitures ${email}`, address: adresse, siret: SIRET_ARTISAN, phone: null, email: null }).expect(200);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date(Date.now() - 60_000) } });
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  await agent.post("/v1/ag/habilitation").send({ role: "dirigeant" }).expect(200);
  return { agent, companyId };
}

/** Une liste tapée à la main, validée : le quantitatif marche partout, ouvert ou non. */
async function liste(agent: Agent, adresse: string) {
  const q = (await agent.post("/v1/quantitatifs").send({ lignes: [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix", quantite: "900", unite: "pièces" }] }).expect(201)).body as { id: string; projetId: string };
  await agent.patch(`/v1/projects/${q.projetId}`).send({ address: adresse }).expect(200);
  let courant = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
  for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
    const question = courant.questions[0];
    courant = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  await agent.post(`/v1/quantitatifs/${q.id}/validation`).expect(200);
  return q.projetId;
}

async function admin() {
  const agent = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
  await doubleAuthentification(ctx, agent, "greg@mobiiz.test");
  return agent;
}

describe("le groupé, département par département", () => {
  it("un artisan du 22 : le groupé est ouvert, il publie son besoin comme avant", async () => {
    const a = await artisan("a@toitures.fr", LANNION);
    const etat = (await a.agent.get("/v1/ag/etat").expect(200)).body;
    expect(etat.zone).toEqual({ code: "22", nom: "Côtes-d'Armor" });
    expect(etat.ouverture).toMatchObject({ departement: "22", ouvert: true, ouverts: [{ code: "22", nom: "Côtes-d'Armor" }] });
    expect(etat.ouverture.phrase).toBeUndefined();
    expect((await a.agent.get("/v1/ag/achats").expect(200)).body.sessions.length).toBeGreaterThan(0);
    const projectId = await liste(a.agent, LANNION);
    const ligne = (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body.lignes.find((l: { designation: string }) => /32x22/i.test(l.designation));
    expect(ligne.opportunite).toMatch(/^(rejoindre|proposer)$/);
    expect((await confirmer(a.agent, LANNION)).status).toBe(201);
  });

  it("un artisan du 56 : « bientôt », « Me prévenir à l'ouverture » en un toucher, le quantitatif normal, aucune demande groupée", async () => {
    const b = await artisan("b@toitures.fr", VANNES);
    const etat = (await b.agent.get("/v1/ag/etat").expect(200)).body;
    expect(etat.zone).toEqual({ code: "56", nom: "Morbihan" });
    expect(etat.ouverture).toMatchObject({
      departement: "56",
      ouvert: false,
      attente: false,
      phrase: { titre: "Les achats groupés arrivent bientôt dans ton département.", texte: "On ouvre département par département, dès qu'on est assez de couvreurs.", pourLInstant: "Pour l'instant : Côtes-d'Armor." },
    });
    // Rien ne laisse croire à un groupé actif dans le 56, même avec une famille active pour lui.
    expect((await b.agent.get("/v1/ag/achats").expect(200)).body).toMatchObject({ achats: [], sessions: [] });
    // Le quantitatif marche ; la ligne d'ardoise dit seulement « bientôt », rien à rejoindre.
    const projectId = await liste(b.agent, VANNES);
    const vue = (await b.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body;
    expect(vue.bientot).toBe(true);
    expect(vue.lignes).toHaveLength(1);
    expect(vue.lignes[0]).toMatchObject({ opportunite: "bientot", selectionnable: false });
    // Le serveur refuse, même appelé directement : depuis le 56, et pour un chantier du 56 depuis le 22.
    const refus = await confirmer(b.agent, VANNES);
    expect(refus.status).toBe(403);
    expect(refus.body.error.details.reason).toBe("groupe_ferme");
    const a = await artisan("a@toitures.fr", LANNION);
    expect((await confirmer(a.agent, VANNES)).body.error.details.reason).toBe("groupe_ferme");
    // « Me prévenir à l'ouverture » : une ligne, deux touchers n'en font qu'une.
    expect((await b.agent.post("/v1/ag/ouverture/attente").expect(200)).body).toMatchObject({ ouvert: false, attente: true });
    await b.agent.post("/v1/ag/ouverture/attente").expect(200);
    expect(await ctx.prisma.attenteGroupe.count()).toBe(1);
    // Un artisan d'un département ouvert n'est jamais mis en attente.
    await a.agent.post("/v1/ag/ouverture/attente").expect(200);
    expect(await ctx.prisma.attenteGroupe.count()).toBe(1);
  });

  it("le seuil : 10 couvreurs dans un département fermé préviennent Greg, une fois ; rien ne s'ouvre ; seuil réglable", async () => {
    const g = await admin();
    const entreprises = await Promise.all(Array.from({ length: 4 }, (_, i) => ctx.prisma.company.create({ data: { name: `Couvreur ${i}`, trades: ["roofing"], address: `${i} rue Haute, 29200 Brest` } })));
    expect(entreprises).toHaveLength(4);
    let liste = (await g.get("/v1/admin/ag/departements").expect(200)).body;
    expect(liste.seuil).toBe(10);
    expect(liste.departements.find((d: { code: string }) => d.code === "29")).toMatchObject({ couvreurs: 4, ouvert: false, seuilAtteint: false });
    expect(liste.departements[0]).toMatchObject({ code: "22", ouvert: true });
    expect(alertes).toEqual([]);
    // Greg règle le seuil à 4 : l'alerte part, une seule fois (admin et adresse des alertes).
    liste = (await g.put("/v1/admin/ag/departements/seuil").send({ seuil: 4 }).expect(200)).body;
    expect(liste.departements.find((d: { code: string }) => d.code === "29")).toMatchObject({ couvreurs: 4, ouvert: false, seuilAtteint: true });
    expect(liste.departements.find((d: { code: string }) => d.code === "29").alerteSeuilLe).toBeTruthy();
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toMatchObject({ kind: "groupe_ouverture" });
    expect(alertes[0]!.message).toContain("4 couvreurs sont inscrits dans le 29 (Finistère), seuil 4 atteint");
    expect(alertes[0]!.message).not.toMatch(/Couvreur \d/);
    await g.get("/v1/admin/ag/departements").expect(200);
    // La tâche du soir relit aussi les seuils : toujours une seule alerte.
    const tache = await request(ctx.app.getHttpServer()).get("/v1/internal/achats-groupes-v1/rappels").set("authorization", "Bearer secret-de-la-tache");
    expect(tache.status).toBe(200);
    expect(alertes).toHaveLength(1);
    // Jamais une ouverture automatique.
    expect((await g.get("/v1/admin/ag/departements").expect(200)).body.departements.find((d: { code: string }) => d.code === "29").ouvert).toBe(false);
    // Hors bornes : refusé.
    expect((await g.put("/v1/admin/ag/departements/seuil").send({ seuil: 1 })).status).toBe(400);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "ag_seuil_ouverture", cible: "4" } })).toBe(1);
  });

  it("l'ouverture d'un département : les artisans en attente sont prévenus (cloche et e-mail), une fois ; au journal", async () => {
    const b = await artisan("b@toitures.fr", VANNES);
    const c = await artisan("c@toitures.fr", "2 rue du Port, 56100 Lorient");
    await b.agent.post("/v1/ag/ouverture/attente").expect(200);
    await c.agent.post("/v1/ag/ouverture/attente").expect(200);
    const g = await admin();
    expect((await g.get("/v1/admin/ag/departements").expect(200)).body.departements.find((d: { code: string }) => d.code === "56")).toMatchObject({ couvreurs: 2, attente: 2, ouvert: false });
    ctx.emails.sent.length = 0;
    const r = (await g.post("/v1/admin/ag/departements/56").send({ ouvert: true }).expect(200)).body;
    expect(r).toEqual({ code: "56", ouvert: true, prevenus: 2 });
    for (const email of ["b@toitures.fr", "c@toitures.fr"]) expect(ctx.emails.lastTo(email)?.subject).toBe("Les achats groupés sont ouverts : Morbihan");
    expect(ctx.emails.lastTo("b@toitures.fr")?.text).toMatch(/Ne plus recevoir ces e-mails : \S+/);
    expect(ctx.emails.lastTo("b@toitures.fr")?.text).not.toMatch(/Plus on est/);
    expect(await ctx.prisma.alerteCourte.count({ where: { companyId: b.companyId, titre: "Les achats groupés sont ouverts dans ton département" } })).toBe(1);
    // Un double clic ne prévient pas deux fois.
    ctx.emails.sent.length = 0;
    expect((await g.post("/v1/admin/ag/departements/56").send({ ouvert: true }).expect(200)).body.prevenus).toBe(0);
    expect(ctx.emails.sent).toHaveLength(0);
    // Ouvert : l'artisan du 56 publie.
    expect((await b.agent.get("/v1/ag/etat").expect(200)).body.ouverture).toMatchObject({ ouvert: true, attente: false });
    expect((await confirmer(b.agent, VANNES)).status).toBe(201);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "ag_departement_ouvert", cible: "56" } })).toBe(2);
    // L'admin seulement.
    expect((await b.agent.post("/v1/admin/ag/departements/56").send({ ouvert: false })).status).toBe(403);
    expect((await b.agent.get("/v1/admin/ag/departements")).status).toBe(403);
  });

  it("la fermeture : plus aucune nouvelle demande groupée ; le besoin déjà publié reste ; au journal", async () => {
    const a = await artisan("a@toitures.fr", LANNION);
    expect((await confirmer(a.agent, LANNION)).status).toBe(201);
    const g = await admin();
    expect((await g.post("/v1/admin/ag/departements/22").send({ ouvert: false }).expect(200)).body).toMatchObject({ code: "22", ouvert: false });
    const etat = (await a.agent.get("/v1/ag/etat").expect(200)).body;
    expect(etat.ouverture).toMatchObject({ ouvert: false, ouverts: [] });
    expect(etat.ouverture.phrase.pourLInstant).toBe("Pour l'instant, aucun département n'est ouvert.");
    expect((await confirmer(a.agent, "3 rue Haute, 22500 Paimpol")).body.error.details.reason).toBe("groupe_ferme");
    // Fermer ne retire rien : son besoin reste, et reste visible.
    expect(await ctx.prisma.besoinGroupeV1.count({ where: { companyId: a.companyId, statut: { not: "retire" } } })).toBe(1);
    expect((await a.agent.get("/v1/ag/achats").expect(200)).body.achats).toHaveLength(1);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "ag_departement_ferme", cible: "22" } })).toBe(1);
    // Un département inconnu : refusé.
    expect((await g.post("/v1/admin/ag/departements/99").send({ ouvert: true })).status).toBe(400);
  });
});

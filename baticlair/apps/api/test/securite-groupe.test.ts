/**
 * ACHATS GROUPÉS : SÉCURITÉ (Greg, 18 décembre 2026). Le code SMS de chaque publication (10 minutes, 5 essais, renvoi après
 * 60 secondes, jamais de vrai SMS ici), le changement d'un numéro validé, les e-mails jetables, les quantités inhabituelles
 * (jamais un refus : une case, et Greg prévenu), la première participation, le nom Sirene, et l'admin qui retire ou bloque.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GroupeService } from "../src/modules/groupe/application/groupe.service.js";
import type { Alerter } from "../src/platform/alerts/alerter.js";
import { ALERTER } from "../src/platform/tokens.js";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const alertes: { kind: string; message: string }[] = [];
const alerter: Alerter = { enabled: true, alert: (kind, message) => void alertes.push({ kind, message }) };
const VARS = ["GROUPE", "ZONES_ACTIVES", "CRON_SECRET", "EMAIL_DOMAINE", "GROUPE_ADMINS", "CODE_SMS_GROUPE", "SIRETS_DE_TEST"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.ZONES_ACTIVES = "22";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  process.env.GROUPE_ADMINS = "greg@mobiiz.test";
  process.env.SIRETS_DE_TEST = SIRET_ARTISAN;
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
  alertes.length = 0;
  process.env.CODE_SMS_GROUPE = "on";
});

const ADRESSE = "12 rue du Port, 22300 Lannion";
let n = 0;
const cle = () => `cle-secu-${Date.now()}-${n++}`;
const jour = (j: number) => new Date(Date.now() + j * 86_400_000).toISOString().slice(0, 10);
const ARDOISE = (quantite: number, b: Record<string, unknown> = {}) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite, unite: "piece", reception: "livraison", lieu: ADRESSE, dateBesoin: jour(30), ...b });

async function entreprise(email: string, nom: string, telephone = "06 12 34 56 78") {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: nom, address: ADRESSE, siret: SIRET_ARTISAN, phone: telephone, email: null }).expect(200);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date(Date.now() - 60_000) } });
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  await agent.post("/v1/ag/habilitation").send({ role: "dirigeant" }).expect(200);
  return { agent, companyId };
}

async function catalogue() {
  const g = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
  await doubleAuthentification(ctx, g, "greg@mobiiz.test");
  const f = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements: ["22"], rythmeJours: 15, minimumArtisans: 2 }).expect(201)).body;
  await g.post(`/v1/admin/ag/sessions/familles/${f.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201);
  await g.patch(`/v1/admin/ag/sessions/familles/${f.id}`).send({ actif: true }).expect(200);
  return g;
}

const publier = (a: Agent, besoins: unknown[], codeSms?: string) => a.post("/v1/ag/besoins").send({ besoins, confirmation: true, cleIdempotence: cle(), ...(codeSms ? { codeSms } : {}) });
const reculerLeCode = (companyId: string) => ctx.prisma.codeSms.updateMany({ where: { companyId }, data: { envoyeLe: new Date(Date.now() - 61_000) } });

describe("le code SMS de chaque publication", () => {
  it("sans code, refusé ; le code fixe du site de test (aucun SMS) ; renvoi après 60 s ; 5 essais ; une seule fois", async () => {
    await catalogue();
    const a = await entreprise("a@toitures.fr", "Toitures A");
    expect((await publier(a.agent, [ARDOISE(2500)])).body.error.details.reason).toBe("code_sms_requis");
    const envoi = (await a.agent.post("/v1/ag/validation/code-sms").expect(200)).body;
    expect(envoi).toMatchObject({ telephone: "06 •• •• •• 78", renvoiDansSecondes: 60, valideMinutes: 10, codeDeTest: "123456" });
    const trop = await a.agent.post("/v1/ag/validation/code-sms");
    expect(trop.status).toBe(429);
    expect(trop.body.error.details.reason).toBe("renvoi_trop_tot");
    for (let i = 4; i >= 0; i--) {
      const r = await publier(a.agent, [ARDOISE(2500)], "000000");
      expect(r.body.error.details).toMatchObject({ reason: "code_sms_faux", restants: i });
    }
    expect((await publier(a.agent, [ARDOISE(2500)], "123456")).body.error.details.reason).toBe("code_sms_bloque");
    await reculerLeCode(a.companyId);
    await a.agent.post("/v1/ag/validation/code-sms").expect(200);
    await publier(a.agent, [ARDOISE(2500)], "123456").expect(201);
    expect(await ctx.prisma.company.findUniqueOrThrow({ where: { id: a.companyId }, select: { telephoneVerifie: true } })).toEqual({ telephoneVerifie: "+33612345678" });
    // Le même code ne sert qu'une fois.
    expect((await publier(a.agent, [ARDOISE(100, { lieu: "Paimpol (22500)" })], "123456")).body.error.details.reason).toBe("code_sms_expire");
    // Première participation : Greg est prévenu, une seule fois.
    expect(alertes.filter((x) => x.message.startsWith("Première participation"))).toHaveLength(1);
    expect(alertes.find((x) => x.message.startsWith("Première participation"))!.message).toContain("Toitures A");
  });

  it("un numéro validé ne change que par un code reçu sur le nouveau", async () => {
    await catalogue();
    const a = await entreprise("a@toitures.fr", "Toitures A");
    await a.agent.post("/v1/ag/validation/code-sms").expect(200);
    await publier(a.agent, [ARDOISE(2500)], "123456").expect(201);
    const change = await a.agent.patch("/v1/company/profile").send({ name: "Toitures A", address: ADRESSE, siret: SIRET_ARTISAN, phone: "07 11 22 33 44", email: null });
    expect(change.body.error.details.reason).toBe("telephone_a_valider");
    await a.agent.post("/v1/ag/telephone/code").send({ telephone: "07 11 22 33 44" }).expect(200);
    expect((await a.agent.post("/v1/ag/telephone").send({ code: "123456" }).expect(200)).body).toMatchObject({ verifie: true });
    expect(await ctx.prisma.company.findUniqueOrThrow({ where: { id: a.companyId }, select: { phone: true, telephoneVerifie: true } })).toEqual({ phone: "0711223344", telephoneVerifie: "+33711223344" });
    // Le profil enregistre ensuite le même numéro sans rien redemander.
    await a.agent.patch("/v1/company/profile").send({ name: "Toitures A", address: ADRESSE, siret: SIRET_ARTISAN, phone: "07 11 22 33 44", email: null }).expect(200);
  });
});

describe("e-mail jetable, quantités inhabituelles", () => {
  it("une adresse jetable n'entre pas dans un groupé", async () => {
    await catalogue();
    const a = await entreprise("jean@yopmail.com", "Toitures J");
    const etat = (await a.agent.get("/v1/ag/etat").expect(200)).body.verification;
    expect(etat).toMatchObject({ emailVerifie: true, emailJetable: true, complete: false });
    const r = await publier(a.agent, [ARDOISE(2500)], "123456");
    expect(r.status).toBe(403);
    expect(r.body.error.details.message).toContain("adresse jetable");
  });

  it("jamais un refus : la case, puis l'entrée normale et l'alerte ; la feuille dit l'équivalent", async () => {
    await catalogue();
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const apercu = (await a.agent.post("/v1/ag/validation/apercu").send({ besoins: [ARDOISE(2500), ARDOISE(150000, { lieu: "Paimpol (22500)" })] }).expect(200)).body;
    expect(apercu.sms).toEqual({ actif: true, telephone: "06 •• •• •• 78" });
    expect(apercu.lignes.map((l: { equivalent: string; inhabituelle: boolean }) => [l.equivalent, l.inhabituelle])).toEqual([["≈ 53 à 70 m² de toiture", false], [expect.stringMatching(/^≈ 3\s200 à 4\s190 m² de toiture$/), true]]);
    await a.agent.post("/v1/ag/validation/code-sms").expect(200);
    const r = await publier(a.agent, [ARDOISE(150000)], "123456");
    expect(r.status).toBe(409);
    expect(r.body.error.details).toMatchObject({ reason: "quantite_inhabituelle", lignes: [0] });
    // Le code n'est pas consommé par ce refus.
    await publier(a.agent, [ARDOISE(150000, { quantiteInhabituelleConfirmee: true })], "123456").expect(201);
    expect(await ctx.prisma.besoinGroupeV1.count({ where: { companyId: a.companyId, quantiteInhabituelleLe: { not: null } } })).toBe(1);
    const alerte = alertes.find((x) => x.message.startsWith("Quantité inhabituelle confirmée"))!;
    expect(alerte).toMatchObject({ kind: "groupe_surveillance" });
    expect(alerte.message).toContain("Toitures A");
    expect(alerte.message).toContain("06 12 34 56 78");
    expect(alerte.message).toMatch(/150\s000 ardoises/);
  });

  it("la modification d'une quantité suit la même règle", async () => {
    await catalogue();
    const a = await entreprise("a@toitures.fr", "Toitures A");
    await a.agent.post("/v1/ag/validation/code-sms").expect(200);
    const b = (await publier(a.agent, [ARDOISE(2500)], "123456").expect(201)).body.besoins[0];
    const r = await a.agent.post(`/v1/ag/besoins/${b.id}/quantite`).send({ quantite: 200000 });
    expect(r.status).toBe(409);
    await a.agent.post(`/v1/ag/besoins/${b.id}/quantite`).send({ quantite: 200000, quantiteInhabituelleConfirmee: true }).expect(200);
    expect(alertes.some((x) => /200\s000 ardoises/.test(x.message))).toBe(true);
  });
});

describe("l'admin surveille, retire, bloque", () => {
  it("participants visibles de l'admin ; une participation retirée ne compte plus ; un compte bloqué sort des groupés", async () => {
    const g = await catalogue();
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B", "07 00 00 00 01");
    process.env.CODE_SMS_GROUPE = "off";
    const ba = (await publier(a.agent, [ARDOISE(2500)]).expect(201)).body.besoins[0];
    await publier(b.agent, [ARDOISE(150000, { quantiteInhabituelleConfirmee: true })]).expect(201);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte" } });
    const vue = (await g.get(`/v1/admin/ag/sessions/${session.id}`).expect(200)).body;
    expect(vue.participants.map((p: { entreprise: string; inhabituelle: boolean }) => [p.entreprise, p.inhabituelle]).sort()).toEqual([["Couvreur B", true], ["Toitures A", false]]);
    expect((await g.get("/v1/admin/vue/accueil").expect(200)).body.problemes).toContainEqual(expect.objectContaining({ type: "quantite_inhabituelle", nombre: 1 }));
    // Retirer : motif obligatoire, au journal.
    expect((await g.post(`/v1/admin/ag/sessions/besoins/${ba.id}/retrait`).send({ motif: "" })).status).toBe(400);
    await g.post(`/v1/admin/ag/sessions/besoins/${ba.id}/retrait`).send({ motif: "SIRET d'un tiers" }).expect(200);
    expect(await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: ba.id }, select: { statut: true } })).toEqual({ statut: "retire" });
    // Bloquer : plus de connexion, ses participations ouvertes sortent.
    const r = (await g.post(`/v1/admin/ag/sessions/entreprises/${b.companyId}/blocage`).send({ motif: "Quantités fantaisistes" }).expect(200)).body;
    expect(r).toEqual({ bloque: true, participationsRetirees: 1 });
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: b.companyId }, select: { suspenduLe: true } })).suspenduLe).not.toBeNull();
    // Plus personne : la clôture ne consulte aucun négoce (le minimum n'est pas atteint).
    await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200);
    expect(await ctx.prisma.agConsultation.count()).toBe(0);
    const journal = await ctx.prisma.journalAdmin.findMany({ where: { action: { in: ["ags_participation_retiree", "ags_compte_bloque"] } }, select: { action: true, cible: true } });
    expect(journal.map((j) => j.cible)).toEqual(expect.arrayContaining([expect.stringContaining("SIRET d'un tiers"), expect.stringContaining("Quantités fantaisistes")]));
  });
});

describe("le SIRET : actif, du bâtiment, et le même nom qu'à l'INSEE", () => {
  it("un autre nom est refusé, Greg est prévenu ; une abréviation passe", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "c@toitures.fr", "Toitures C", ["roofing"]);
    void agent;
    const tenant = { companyId, userId: (await ctx.prisma.user.findUniqueOrThrow({ where: { email: "c@toitures.fr" } })).id, role: "owner" } as never;
    const prevenu: string[] = [];
    const service = (noms: string[]) => {
      const g = new GroupeService(ctx.prisma, { verifier: async () => ({ statut: "actif", naf: "43.91A", noms }) });
      g.brancherAlerte((m) => prevenu.push(m));
      return g;
    };
    await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, name: "Couverture Martin" } });
    expect(await service(["BOULANGERIE DURAND"]).verifierSiret(tenant)).toMatchObject({ verifie: false, statut: "nom_different" });
    expect(prevenu[0]).toContain("nom différent");
    expect(await service(["SARL COUVERTURE MARTIN"]).verifierSiret(tenant)).toMatchObject({ verifie: true });
  });
});

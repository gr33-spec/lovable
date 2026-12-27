/**
 * ACHATS GROUPÉS, VERSION FINALE (Greg, 27 décembre 2026 : « J'ajoute mon ardoise ou mon bois, on s'occupe du reste, je
 * reçois mes prix. »). Les quatre parcours, côté serveur :
 * - trois artisans du 22 : la question de fin, « Aussi en groupé » en UN appel, la carte « Groupé Côtes-d'Armor », « Ma
 *   part » et « Le groupe » (un total arrondi à partir de 3, jamais un nom), puis « Envoyé » ;
 * - deux artisans : « Il manque 1 couvreur », puis la part gardée pour le prochain envoi ;
 * - un artisan du 56 : « Groupé bientôt dans le Morbihan », « Me prévenir », rien n'entre pour un chantier du 56 ;
 * - un artisan du 22 avec un chantier ailleurs : la zone est le département du CHANTIER (RÈGLE CHANGÉE : avant, celui de
 *   l'entreprise) ;
 * - le code SMS : validé une fois, il vaut 30 jours pour le même numéro (RÈGLE CHANGÉE : avant, à chaque ajout) ;
 * - jamais « session » ni « clôture » dans ce que lit l'artisan.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN } from "./support/cycle.js";
import request from "supertest";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const VARS = ["SIRETS_DE_TEST", "GROUPE", "ZONES_ACTIVES", "CRON_SECRET", "EMAIL_DOMAINE", "ACHATS_GROUPES_V1", "GROUPE_ADMINS", "CODE_SMS_GROUPE"] as const;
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
  process.env.CODE_SMS_GROUPE = "off";
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const LANNION = "12 rue du Port, 22300 Lannion";
let compteur = 0;
const cle = () => `cle-finale-${Date.now()}-${compteur++}`;

async function entreprise(email: string, nom: string, adresse = LANNION, phone: string | null = null) {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: nom, address: adresse, siret: SIRET_ARTISAN, phone, email: null }).expect(200);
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
/** « Ardoise » (32 × 22) et « Bois » (liteaux 27 × 40), actives dans les départements donnés. */
async function catalogue(g: Agent, departements = ["22"]) {
  const ardoise = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements, rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201);
  await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true }).expect(200);
  const bois = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Bois", departements, rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  await g.post(`/v1/admin/ag/sessions/familles/${bois.id}/references`).send({ type: "liteau", attributs: { format: "27x40" }, uniteComparaison: "m" }).expect(201);
  await g.patch(`/v1/admin/ag/sessions/familles/${bois.id}`).send({ actif: true }).expect(200);
}
const ARDOISE = (b: Record<string, unknown> = {}) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite: 4800, unite: "piece", reception: "livraison", lieu: "Lannion (22300)", dateBesoin: jour(30), ...b });
const confirmer = (agent: Agent, besoins: Record<string, unknown>[], codeSms?: string) => agent.post("/v1/ag/besoins").send({ besoins, confirmation: true, cleIdempotence: cle(), ...(codeSms ? { codeSms } : {}) });
/** Une liste d'une ligne d'ardoise du catalogue ; rend le chantier et la clé de la ligne. */
async function liste(agent: Agent, quantite = "2400") {
  const projectId = (await agent.post("/v1/quantitatifs").send({ lignes: [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite, unite: "pièces" }, { libelle: "Crochets inox 100 mm", quantite: "3", unite: "boîtes" }] }).expect(201)).body.projetId as string;
  const lignes = (await agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body.lignes as { key: string; opportunite: string | null; auGroupe: unknown }[];
  return { projectId, lignes, key: lignes[0]!.key };
}
const groupe = async (agent: Agent) => (await agent.get("/v1/ag/groupe").expect(200)).body;

describe("trois artisans du 22", () => {
  it("la question de fin, un toucher pour ajouter et retirer, la carte, ma part, le groupe (total à partir de 3, jamais un nom), puis « Envoyé »", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures Armor");
    const b = await entreprise("b@couvreur.fr", "Couverture Bréhat");
    const c = await entreprise("c@couvreur.fr", "Charpente Trégor");
    // Sans part : la carte de MON département dit déjà la date ; la ligne des zones, discrète.
    const vide = await groupe(a.agent);
    expect(vide.cartes).toHaveLength(1);
    expect(vide.cartes[0]).toMatchObject({ titre: "Groupé Côtes-d'Armor", etape: "inscrit", participants: 0, phraseParticipants: "Sois le premier couvreur", maPart: [], groupe: [] });
    expect(vide.cartes[0].rebours).toMatch(/^(aujourd'hui|demain|dans \d+ jours)$/);
    expect(vide.ligneZones).toBe("Ouvert : Côtes-d'Armor · Bientôt : Finistère, Morbihan, Ille-et-Vilaine");

    // LA QUESTION DE FIN : seulement la ligne du catalogue (l'ardoise), jamais les crochets.
    const { projectId, lignes, key } = await liste(a.agent);
    expect(lignes).toHaveLength(1);
    const q = (await a.agent.get(`/v1/ag/projects/${projectId}/question`).expect(200)).body;
    expect(q.question).toMatch(/^Tu veux mettre ton ardoise en groupé \? Prochain envoi le \d+ \p{L}+\.$/u);
    expect(q.cles).toEqual([key]);

    // « AUSSI EN GROUPÉ » : UN appel, sans feuille ni code (le compte est vérifié).
    const oui = (await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() }).expect(200)).body;
    expect(oui).toMatchObject({ groupe: true, phrase: expect.stringMatching(/^Ajouté au groupé du \d+ \p{L}+\.$/u) });
    expect(ctx.emails.lastTo("a@toitures.fr")?.subject).toMatch(/^Ajouté au groupé du /);
    // Déjà dedans : la question ne se repose pas, un second « oui » ne double rien.
    expect((await a.agent.get(`/v1/ag/projects/${projectId}/question`).expect(200)).body.question).toBeNull();
    await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() }).expect(200);
    expect(await ctx.prisma.besoinGroupeV1.count({ where: { companyId: a.companyId, statut: "confirme" } })).toBe(1);

    let vue = await groupe(a.agent);
    expect(vue.cartes).toHaveLength(1);
    expect(vue.cartes[0]).toMatchObject({ etape: "inscrit", participants: 1, phraseParticipants: "1 couvreur participe", manque: "Il manque 2 couvreurs" });
    expect(vue.cartes[0].maPart).toEqual([expect.objectContaining({ nom: "Ardoise 32 × 22", quantite: 2400, lisible: expect.stringMatching(/^2\s?400 ardoises$/u), modifiable: true, retirable: true, etape: "inscrit" })]);
    // Sous 3 artisans : le produit est là, jamais un total.
    expect(vue.cartes[0].groupe).toEqual([{ nom: "Ardoise 32 × 22", total: null }]);

    // UN toucher pour retirer, un autre pour remettre.
    const non = (await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: false, cleIdempotence: cle() }).expect(200)).body;
    expect(non).toEqual({ groupe: false, phrase: "Retiré du groupé." });
    expect((await groupe(a.agent)).cartes[0].maPart).toEqual([]);
    await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() }).expect(200);

    // B et C ajoutent en direct : 3 couvreurs, plus rien ne manque, le total du groupe arrondi.
    await confirmer(b.agent, [ARDOISE({ quantite: 4800 })]).expect(201);
    await confirmer(c.agent, [ARDOISE({ quantite: 5150 })]).expect(201);
    vue = await groupe(a.agent);
    expect(vue.cartes[0]).toMatchObject({ participants: 3, phraseParticipants: "3 couvreurs participent", manque: null });
    expect(vue.cartes[0].groupe).toEqual([{ nom: "Ardoise 32 × 22", total: expect.stringMatching(/^environ 12\s?000 ardoises$/u) }]);
    const texte = JSON.stringify(vue);
    // Anonymes : jamais un nom, jamais la quantité d'un autre ; et les mots de l'artisan.
    for (const interdit of ["Bréhat", "Trégor", "4800", "5150", "4 800", "5 150"]) expect(texte).not.toContain(interdit);
    expect(texte).not.toMatch(/session|cl[oô]tur/i);

    // Aucune alerte « Groupé ouvert », « Un couvreur vient de s'ajouter » ni « Le groupé part » : trois moments seulement.
    expect(await ctx.prisma.alerteGroupe.count()).toBe(0);

    // L'ENVOI : A a invité son négoce ; le groupé part, chacun lit « Envoyé ».
    const s1 = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
    await a.agent.put(`/v1/ag/besoins/${vue.cartes[0].maPart[0].id}/invitations`).send({ supplierIds: [s1.id] }).expect(200);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte", famille: { nom: "Ardoise" } } });
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("consultation");
    vue = await groupe(a.agent);
    const envoyee = vue.cartes.find((x: { etape: string }) => x.etape === "envoye");
    expect(envoyee).toMatchObject({ titre: "Groupé Côtes-d'Armor", participants: 3, manque: null });
    expect(envoyee.maPart[0]).toMatchObject({ etape: "envoye", modifiable: false });
    const alertes = await ctx.prisma.alerteGroupe.findMany({ orderBy: { createdAt: "asc" } });
    expect(alertes.map((x) => x.type)).toEqual(["depart", "depart", "depart"]);
    expect(alertes[0]).toMatchObject({ titre: "C'est envoyé aux négoces", texte: "Groupé ardoise : 3 couvreurs. Tes prix arrivent sous quelques jours.", href: "/achats-groupes" });
  });
});

describe("deux artisans seulement", () => {
  it("« Il manque 1 couvreur » ; à la date, la part est gardée pour le prochain envoi (motif « pas assez »)", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures Armor");
    const b = await entreprise("b@couvreur.fr", "Couverture Bréhat");
    await confirmer(a.agent, [ARDOISE()]).expect(201);
    await confirmer(b.agent, [ARDOISE()]).expect(201);
    let vue = await groupe(a.agent);
    expect(vue.cartes[0]).toMatchObject({ participants: 2, manque: "Il manque 1 couvreur" });
    expect(vue.cartes[0].groupe[0].total).toBeNull();
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte", famille: { nom: "Ardoise" } } });
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("reportee");
    vue = await groupe(a.agent);
    expect(vue.cartes).toHaveLength(1);
    expect(vue.cartes[0]).toMatchObject({ etape: "inscrit", manque: "Il manque 1 couvreur" });
    expect(vue.cartes[0].maPart[0]).toMatchObject({ reporte: "pas_assez", etape: "inscrit" });
    expect(new Date(vue.cartes[0].envoiLe).getTime()).toBeGreaterThan(session.clotureLe.getTime());
    expect(ctx.emails.lastTo("a@toitures.fr")?.subject).toMatch(/^Groupé : ta part passe à l'envoi du /);
    expect(await ctx.prisma.alerteGroupe.count()).toBe(0);
  });
});

describe("un artisan du 56", () => {
  it("« Groupé bientôt dans le Morbihan », « Me prévenir à l'ouverture » ; rien n'entre pour un chantier du 56 ; un chantier du 22 rejoint le groupé du 22", async () => {
    const g = await admin();
    await catalogue(g);
    const v = await entreprise("v@vannes.fr", "Toits de Vannes", "3 rue du Port, 56000 Vannes");
    let vue = await groupe(v.agent);
    expect(vue.cartes).toEqual([]);
    expect(vue.monDepartement).toMatchObject({ code: "56", nom: "Morbihan", ouvert: false, attente: false, bientot: "Groupé bientôt dans le Morbihan" });
    await v.agent.post("/v1/ag/ouverture/attente").send({}).expect(200);
    expect((await groupe(v.agent)).monDepartement.attente).toBe(true);
    // Un chantier du 56 : refusé, la ligne du quantitatif dit « bientôt », la question de fin ne se pose pas.
    const refus = await confirmer(v.agent, [ARDOISE({ lieu: "Vannes (56000)" })]);
    expect(refus.status).toBe(403);
    expect(refus.body.error.details).toMatchObject({ reason: "groupe_ferme", departement: "56" });
    const { projectId, lignes, key } = await liste(v.agent);
    expect(lignes[0]).toMatchObject({ opportunite: "bientot" });
    expect((await v.agent.get(`/v1/ag/projects/${projectId}/question`).expect(200)).body.question).toBeNull();
    expect((await v.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() })).status).toBe(403);
    expect(await ctx.prisma.besoinGroupeV1.count()).toBe(0);
    // Son chantier de Lannion, lui, rejoint le groupé des Côtes-d'Armor : la zone est celle du chantier.
    await confirmer(v.agent, [ARDOISE({ lieu: "Lannion (22300)" })]).expect(201);
    vue = await groupe(v.agent);
    expect(vue.cartes.map((x: { titre: string }) => x.titre)).toEqual(["Groupé Côtes-d'Armor"]);
  });
});

describe("un artisan du 22 avec un chantier dans un autre département", () => {
  it("département fermé : refus et « Me prévenir » pour CE département ; ouvert : la ligne rejoint le groupé du département du chantier", async () => {
    const g = await admin();
    await catalogue(g, ["22", "29"]);
    const a = await entreprise("a@toitures.fr", "Toitures Armor");
    // Brest, Finistère fermé.
    const refus = await confirmer(a.agent, [ARDOISE({ lieu: "Brest (29200)" })]);
    expect(refus.status).toBe(403);
    expect(refus.body.error.details).toMatchObject({ reason: "groupe_ferme", departement: "29" });
    await a.agent.post("/v1/ag/ouverture/attente").send({ departement: "29" }).expect(200);
    expect(await ctx.prisma.attenteGroupe.findMany({ select: { departement: true } })).toEqual([{ departement: "29" }]);
    // Le chantier de Brest dans sa liste : « bientôt », et la phrase nomme le département.
    const { projectId, key } = await liste(a.agent);
    await ctx.prisma.project.update({ where: { id: projectId }, data: { name: "Chantier Brest (29200)" } });
    const fermee = (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body;
    expect(fermee).toMatchObject({ bientot: true, bientotDans: "Groupé bientôt dans le Finistère", zone: { code: "29" } });
    // L'admin ouvre le Finistère : la même ligne part, en un toucher, dans le groupé du Finistère.
    await ctx.prisma.ouvertureGroupeDepartement.create({ data: { code: "29", ouvert: true } });
    const ouverte = (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body;
    expect(ouverte.lignes[0].opportunite).toMatch(/^(rejoindre|proposer)$/);
    await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() }).expect(200);
    const besoin = await ctx.prisma.besoinGroupeV1.findFirstOrThrow({ where: { companyId: a.companyId }, include: { achat: true } });
    expect(besoin.lieu).toBe("Brest (29200)");
    expect(besoin.achat.departement).toBe("29");
    // Un autre chantier, à Lannion : deux cartes, une par département, sans rien choisir.
    await confirmer(a.agent, [ARDOISE({ lieu: "Lannion (22300)" })]).expect(201);
    const vue = await groupe(a.agent);
    expect(vue.cartes.map((x: { titre: string }) => x.titre).sort()).toEqual(["Groupé Côtes-d'Armor", "Groupé Finistère"]);
    for (const c of vue.cartes) expect(c.maPart).toHaveLength(1);
  });
});

describe("le code SMS vaut 30 jours par appareil (RÈGLE CHANGÉE : avant, un code à chaque ajout)", () => {
  it("demandé la première fois ; plus redemandé pendant 30 jours sur cet appareil ; redemandé sur un autre appareil ; redemandé après, ou si le numéro change", async () => {
    process.env.CODE_SMS_GROUPE = "on";
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures Armor", LANNION, "06 12 34 56 78");
    const apercu = async () => (await a.agent.post("/v1/ag/validation/apercu").send({ besoins: [ARDOISE()] }).expect(200)).body.sms;
    expect((await apercu()).actif).toBe(true);
    const sans = await confirmer(a.agent, [ARDOISE()]);
    expect(sans.status).toBe(400);
    expect(sans.body.error.details.reason).toBe("code_sms_requis");
    // « Aussi en groupé » dit la même raison : l'écran ouvre alors « Vérifie et valide ».
    const { projectId, key } = await liste(a.agent);
    const bascule = await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() });
    expect(bascule.body.error.details.reason).toBe("code_sms_requis");
    const code = (await a.agent.post("/v1/ag/validation/code-sms").expect(200)).body.codeDeTest as string;
    await confirmer(a.agent, [ARDOISE()], code).expect(201);
    // Validé : un toucher suffit, sans code.
    expect((await apercu()).actif).toBe(false);
    await a.agent.put(`/v1/ag/projects/${projectId}/lignes/${encodeURIComponent(key)}/groupe`).send({ groupe: true, cleIdempotence: cle() }).expect(200);
    // PAR APPAREIL (décision de Greg, 27 décembre 2026) : le même compte, connecté sur un AUTRE appareil (une autre
    // connexion), doit valider son code là aussi ; le premier appareil reste dispensé.
    const autre = request.agent(ctx.app.getHttpServer());
    expect((await autre.post("/v1/auth/sign-in/email").set("origin", "http://localhost:3000").send({ email: "a@toitures.fr", password: "motdepasse-solide" })).status).toBe(200);
    expect((await autre.post("/v1/ag/validation/apercu").send({ besoins: [ARDOISE()] }).expect(200)).body.sms.actif).toBe(true);
    expect((await autre.post("/v1/ag/besoins").send({ besoins: [ARDOISE({ lieu: "Paimpol (22500)" })], confirmation: true, cleIdempotence: cle() })).body.error.details.reason).toBe("code_sms_requis");
    expect((await apercu()).actif).toBe(false);
    // Jamais l'identifiant de la connexion en clair : une empreinte.
    const valide = await ctx.prisma.codeSms.findFirstOrThrow({ where: { companyId: a.companyId, valideLe: { not: null } } });
    expect(valide.appareil).toMatch(/^[0-9a-f]{64}$/);
    // 31 jours plus tard : le code est redemandé.
    await ctx.prisma.codeSms.updateMany({ where: { companyId: a.companyId }, data: { valideLe: new Date(Date.now() - 31 * 86_400_000) } });
    expect((await apercu()).actif).toBe(true);
    expect((await confirmer(a.agent, [ARDOISE({ lieu: "Paimpol (22500)" })])).body.error.details.reason).toBe("code_sms_requis");
    // Validé hier, mais le numéro de l'entreprise a changé : redemandé aussi.
    await ctx.prisma.codeSms.updateMany({ where: { companyId: a.companyId }, data: { valideLe: new Date(Date.now() - 86_400_000) } });
    expect((await apercu()).actif).toBe(false);
    await ctx.prisma.company.update({ where: { id: a.companyId }, data: { phone: "0711223344" } });
    expect((await apercu()).actif).toBe(true);
  });
});

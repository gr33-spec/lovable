/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026 : « La V5.2 est validée »). Les tests obligatoires côté serveur :
 * une ligne jamais à la fois en demande individuelle et en achat groupé ; aucun volume indicatif ou non reconfirmé
 * transmis ; deux achats identiques ne divisent jamais les volumes ; produit, date ou réception différents = besoin séparé ;
 * une entreprise ne voit ni ne modifie les données privées d'une autre ; ni adresse exacte ni quantité individuelle ;
 * classement par lot d'une liste tapée ; famille non autorisée gardée ; conversion à confirmer ; modifier ne retire pas ;
 * un retrait met à jour volumes et historique ; « À faire » même si l'e-mail échoue ; opérations répétées sans doublon.
 */
import { comparaisonsPossibles, PRODUITS_V1 } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const VARS = ["GROUPE", "ZONES_ACTIVES", "CRON_SECRET", "EMAIL_DOMAINE", "MODE_REGROUPEMENT", "ACHATS_GROUPES_V1", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
const restaurer = () => {
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
};
beforeAll(async () => {
  delete process.env.MODE_REGROUPEMENT;
  process.env.GROUPE = "on";
  process.env.ZONES_ACTIVES = "22";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  process.env.ACHATS_GROUPES_V1 = "on";
  process.env.GROUPE_ADMINS = "greg@mobiiz.test";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  restaurer();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.clear();
  await catalogueActif();
});

/**
 * RÈGLE CHANGÉE (Greg, 29 novembre 2026) : seul le catalogue ACTIF de l'admin se groupe ; plus jamais d'achat libre. Les
 * tests partent donc d'un catalogue actif dans les Côtes-d'Armor : une référence ouverte (« toutes valeurs ») par produit.
 */
async function catalogueActif() {
  const f = await ctx.prisma.agFamille.create({ data: { metier: "roofing", nom: "Tout (tests)", departements: ["22"], actif: true } });
  await ctx.prisma.agReference.createMany({ data: PRODUITS_V1.filter((p) => comparaisonsPossibles(p.type).length).map((p, i) => ({ familleId: f.id, libelle: p.libelle, type: p.type, attributs: {}, uniteComparaison: comparaisonsPossibles(p.type)[0]!.code, ordre: i })) });
}

const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ADRESSE = "12 rue du Port, 22300 Lannion";
const ARDOISE = { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" } };
let compteur = 0;
const cle = () => `cle-test-${Date.now()}-${compteur++}`;

/** Une entreprise vérifiée (INSEE, e-mail, « Je déclare être »), dans les Côtes-d'Armor. */
async function entreprise(email: string, nom = "Toitures", options: { declarer?: boolean } = {}) {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: nom, address: ADRESSE, siret: SIRET_ARTISAN, phone: null, email: null }).expect(200);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date(Date.now() - 60_000) } });
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  if (options.declarer !== false) await agent.post("/v1/ag/habilitation").send({ role: "dirigeant" }).expect(200);
  return { agent, companyId, email };
}

const besoin = (b: Partial<Record<string, unknown>> = {}) => ({ ...ARDOISE, quantite: 4800, unite: "piece", parUnite: null, conversionConfirmee: false, reception: "livraison", lieu: ADRESSE, dateBesoin: jour(40), ...b });
const confirmer = (agent: Agent, besoins: Record<string, unknown>[], cleIdempotence = cle()) => agent.post("/v1/ag/besoins").send({ besoins, confirmation: true, cleIdempotence });

/** Une liste tapée à la main, validée, dans un chantier de l'entreprise. */
async function liste(agent: Agent, lignes: { libelle: string; quantite: string; unite: string }[]) {
  const q = (await agent.post("/v1/quantitatifs").send({ lignes }).expect(201)).body as { id: string; projetId: string };
  await agent.patch(`/v1/projects/${q.projetId}`).send({ address: ADRESSE }).expect(200);
  let courant = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
  for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
    const question = courant.questions[0];
    courant = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  await agent.post(`/v1/quantitatifs/${q.id}/validation`).expect(200);
  const vue = (await agent.get(`/v1/ag/projects/${q.projetId}/lignes`).expect(200)).body as { lignes: { key: string; designation: string; lot: string; mention: string; texte: string; selectionnable: boolean }[] };
  return { projectId: q.projetId, lignes: vue.lignes };
}

async function admin() {
  const agent = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
  await doubleAuthentification(ctx, agent, "greg@mobiiz.test");
  return agent;
}

describe("entrée directe par produit", () => {
  it("vérification de l'entreprise d'abord : sans « Je déclare être », rien n'est créé", async () => {
    const a = await entreprise("a@toitures.fr", "Toitures A", { declarer: false });
    const r = await confirmer(a.agent, [besoin()]);
    expect(r.status).toBe(403);
    expect(r.body.error.details).toMatchObject({ reason: "verification_requise" });
    expect(await ctx.prisma.besoinGroupeV1.count()).toBe(0);
    const etat = (await a.agent.get("/v1/ag/etat").expect(200)).body;
    expect(etat.verification).toMatchObject({ siretVerifie: true, emailVerifie: true, habilitation: null, complete: false });
    expect(etat.zone).toEqual({ code: "22", nom: "Côtes-d'Armor" });
    expect(etat.raisons.map((r: { libelle: string }) => r.libelle)).not.toContain("Ma zone est différente");
  });

  it("caractéristique manquante : refus qui dit quoi préciser ; une unité autre que celle du produit : refus", async () => {
    const a = await entreprise("a@toitures.fr");
    // RÈGLE CHANGÉE (Greg, 15 novembre 2026, lot D) : l'épaisseur d'une ardoise est recommandée, elle ne bloque plus ; sans
    // elle, le produit est « à préciser », jamais avec une valeur inventée. Une caractéristique obligatoire bloque toujours.
    const sansEpaisseur = await a.agent.post("/v1/ag/compatibilite").send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, reception: "livraison", dateBesoin: jour(40) });
    expect(sansEpaisseur.status).toBe(200);
    expect(sansEpaisseur.body.produit.nom).toBe("Ardoise naturelle 32 × 22 · Espagne · 1er choix · épaisseur à préciser");
    const manque = await a.agent.post("/v1/ag/compatibilite").send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne" }, reception: "livraison", dateBesoin: jour(40) });
    expect(manque.status).toBe(400);
    expect(manque.body.error.details.message).toBe("À préciser : choix manquant. Précise-les pour rejoindre un achat groupé.");
    // Sessions (29 novembre 2026) : plus de date choisie, donc plus de « Date proche » ni de refus pour une date.
    expect((await a.agent.post("/v1/ag/compatibilite").send({ ...ARDOISE, reception: "livraison", dateBesoin: jour(5) }).expect(200)).body).toMatchObject({ ouverture: { possible: true }, urgent: null });
    // Ancien supprimé (30 novembre 2026) : plus de « conversion à confirmer » ; une autre unité que l'ardoise est refusée.
    const conv = await confirmer(a.agent, [besoin({ quantite: 10, unite: "palette", parUnite: 480, conversionConfirmee: true })]);
    expect(conv.status).toBe(400);
    expect(conv.body.error.details).toMatchObject({ reason: "unite", message: "La quantité de « Ardoise naturelle 32 × 22 · Espagne · 1er choix · 5 mm » doit être en ardoises." });
    expect(await ctx.prisma.besoinGroupeV1.count()).toBe(0);
  });

  it("aucun achat compatible : on l'ouvre ; l'ardoise se compte en ardoises (4 800 ardoises)", async () => {
    const a = await entreprise("a@toitures.fr");
    const c = (await a.agent.post("/v1/ag/compatibilite").send({ ...ARDOISE, reception: "livraison", dateBesoin: jour(40) }).expect(200)).body;
    expect(c.compatible).toBeNull();
    expect(c.produit.nom).toBe("Ardoise naturelle 32 × 22 · Espagne · 1er choix · 5 mm");
    expect(c.ouverture.possible).toBe(true);
    const r = (await confirmer(a.agent, [besoin()]).expect(201)).body;
    expect(r.besoins[0]).toMatchObject({ statut: { libelle: "Session ouverte" }, quantite: { valeur: 4800, lisible: expect.stringMatching(/^4\s?800 ardoises$/u) } });
    const h = await ctx.prisma.historiqueBesoinGroupeV1.findMany();
    expect(h.map((x) => x.type)).toEqual(["session"]);
  });

  it("ANCIEN SUPPRIMÉ (Greg, 30 novembre 2026 : « palettes de 480 » est faux) : une ardoise en palettes est refusée ; aucun conditionnement n'est proposé", async () => {
    const a = await entreprise("palette@toitures.fr");
    const refus = await confirmer(a.agent, [besoin({ quantite: 10, unite: "palette", parUnite: 480, conversionConfirmee: true })]);
    expect(refus.status).toBe(400);
    expect(JSON.stringify(refus.body)).toMatch(/unite/);
    expect(await ctx.prisma.besoinGroupeV1.count()).toBe(0);
    const c = (await a.agent.post("/v1/ag/compatibilite").send({ ...ARDOISE, reception: "livraison", dateBesoin: jour(40) }).expect(200)).body;
    expect(JSON.stringify(c)).not.toMatch(/palette|480/);
    expect(JSON.stringify((await a.agent.get("/v1/ag/etat").expect(200)).body)).not.toMatch(/palettes? de 480|"parDefaut":480/);
  });

  it("opérations répétées : la même confirmation renvoyée ne crée rien de plus", async () => {
    const a = await entreprise("a@toitures.fr");
    const k = cle();
    const r1 = (await confirmer(a.agent, [besoin(), besoin({ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", parUnite: null, conversionConfirmee: false })], k).expect(201)).body;
    const r2 = (await confirmer(a.agent, [besoin(), besoin({ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", parUnite: null, conversionConfirmee: false })], k).expect(201)).body;
    expect(r2.besoins.map((x: { id: string }) => x.id)).toEqual(r1.besoins.map((x: { id: string }) => x.id));
    expect(await ctx.prisma.besoinGroupeV1.count()).toBe(2);
    // RÈGLE CHANGÉE (Greg, 13 novembre 2026) : la zinguerie est un lot à part ; le filtre « Couverture » ne rend plus la
    // gouttière, le filtre « Zinguerie » ne rend qu'elle.
    const ouverts = async (lot: string) => ((await a.agent.get(`/v1/ag/achats?lot=${lot}`).expect(200)).body.achats as { lot: string }[]).map((x) => x.lot).sort();
    expect(await ouverts("couverture")).toEqual(["couverture"]);
    expect(await ouverts("zinguerie")).toEqual(["zinguerie"]);
    expect(await ouverts("isolation")).toEqual([]);
    // Même clé d'action HTTP (double appui) : la réponse est rejouée.
    const id = r1.besoins[0].id;
    const [m1, m2] = await Promise.all([1, 2].map(() => a.agent.post(`/v1/ag/besoins/${id}/quantite`).set("idempotency-key", "k-modif-123456").send({ quantite: 12 })));
    expect([m1!.status, m2!.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect((await ctx.prisma.historiqueBesoinGroupeV1.findMany({ where: { besoinId: id, type: "quantite_modifiee" } })).length).toBe(1);
  });
});

describe("isolation entre entreprises", () => {
  it("une entreprise ne voit ni ne modifie le besoin d'une autre ; jamais d'adresse exacte ni de quantité individuelle", async () => {
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@toitures.fr", "Toitures B");
    const ra = (await confirmer(a.agent, [besoin({ quantite: 7, contraintes: "Camion 19 t maximum" })]).expect(201)).body.besoins[0];
    for (const [verbe, url, corps] of [
      ["get", `/v1/ag/besoins/${ra.id}`, null],
      ["post", `/v1/ag/besoins/${ra.id}/quantite`, { quantite: 1 }],
      ["post", `/v1/ag/besoins/${ra.id}/date`, { dateBesoin: jour(41) }],
      ["post", `/v1/ag/besoins/${ra.id}/retrait`, { motif: "annule" }],
      ["post", `/v1/ag/besoins/${ra.id}/reconfirmation`, {}],
    ] as const) {
      const r = verbe === "get" ? await b.agent.get(url) : await b.agent.post(url).send(corps!);
      expect(r.status, url).toBe(404);
    }
    expect((await b.agent.get("/v1/ag/besoins").expect(200)).body.enCours).toEqual([]);
    expect(Number((await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: ra.id } })).quantiteSaisie)).toBe(7);
    // Ce que B voit de l'achat : produit, zone, période. ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : le
    // 16 novembre, le nom se voyait sauf case « rester anonyme ») : JAMAIS le nom d'une autre entreprise, ni sa quantité ;
    // sous 3 entreprises, « En cours de regroupement » ; aucune adresse, aucun e-mail, aucune contrainte.
    const vu = (await b.agent.get("/v1/ag/achats").expect(200)).body;
    const texte = JSON.stringify(vu) + JSON.stringify((await b.agent.post("/v1/ag/compatibilite").send({ ...ARDOISE, reception: "livraison", dateBesoin: jour(40) })).body);
    expect(texte).not.toMatch(/Lannion|12 rue du Port|Camion|"A"|a@toitures|companyId|"lieu"|3 360|7 palettes|Toitures|"noms"|anonyme/);
    expect(vu.achats[0].volumes.principale).toBe("En cours de regroupement");
    expect(vu.achats[0].resume).toEqual({ entreprises: 1, volume: null, regroupement: true, derniereEvolution: expect.any(String), verifiees: true });
    // La case « rester anonyme » n'existe plus : sa route non plus.
    expect((await a.agent.post(`/v1/ag/besoins/${ra.id}/anonymat`).send({ anonyme: false })).status).toBe(404);
    expect(JSON.stringify((await a.agent.get(`/v1/ag/besoins/${ra.id}`).expect(200)).body)).not.toMatch(/anonyme/);
    // Le lot d'une ligne ne se corrige que dans ses chantiers.
    const { projectId } = await liste(a.agent, [{ libelle: "Liteaux sapin 27x40", quantite: "300", unite: "m" }]);
    expect((await b.agent.get(`/v1/ag/projects/${projectId}/lignes`)).status).toBe(404);
    expect((await b.agent.put(`/v1/ag/projects/${projectId}/lignes/x/lot`).send({ lot: "bois" })).status).toBe(404);
  });

  it("plusieurs entreprises : le total seulement (en ardoises), jamais un nom ni la quantité de chacune (anonymes par défaut, 28 novembre 2026) ; les autres participants sont prévenus dans la cloche", async () => {
    const agents = [];
    for (const i of [1, 2, 3, 4, 5]) agents.push(await entreprise(`e${i}@toitures.fr`, `Toitures E${i}`));
    const premier = (await confirmer(agents[0]!.agent, [besoin()]).expect(201)).body.besoins[0];
    await confirmer(agents[1]!.agent, [besoin({ quantite: 1920, achatId: premier.achat.id })]).expect(201);
    // À deux entreprises : toujours « En cours de regroupement », et « depuis ta publication » ne dit aucune quantité.
    const aDeux = (await agents[0]!.agent.get(`/v1/ag/besoins/${premier.id}`).expect(200)).body;
    expect(aDeux.achat.volumes.principale).toBe("En cours de regroupement");
    expect(aDeux.depuisPublication).toEqual({ entreprises: 1, quantite: null });
    for (const e of agents.slice(2)) await confirmer(e.agent, [besoin({ quantite: 1920, achatId: premier.achat.id })]).expect(201);
    const vu = (await agents[1]!.agent.get("/v1/ag/achats").expect(200)).body.achats[0];
    // Sessions : jamais « À reconfirmer » (pas de reconfirmation).
    expect(vu.volumes).toMatchObject({ principale: expect.stringMatching(/^12\s?480 ardoises de besoins confirmés par 5 entreprises$/u), sous: null });
    expect(JSON.stringify(vu)).not.toMatch(/"quantite"|companyId|"lieu"|Toitures|"noms"/);
    expect(vu.resume).toMatchObject({ entreprises: 5, volume: expect.stringMatching(/^12\s?480 ardoises$/u), regroupement: false });
    // Lot H : « +… depuis ta publication » pour le créateur, et une alerte courte, réelle, sans nom, une seule par tranche.
    const mien = (await agents[0]!.agent.get(`/v1/ag/besoins/${premier.id}`).expect(200)).body;
    expect(mien.depuisPublication).toEqual({ entreprises: 4, quantite: expect.stringMatching(/^\+7\s?680 ardoises$/u) });
    const alertes = await ctx.prisma.alerteCourte.findMany({ where: { companyId: agents[0]!.companyId, cle: { startsWith: "ag-rejoint:" } } });
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toMatchObject({ titre: "Une entreprise vient de rejoindre ton besoin", href: `/achats-groupes/besoins/${premier.id}`, categorie: "groupe" });
    expect(alertes[0]!.detail).not.toMatch(/Toitures E/);
    // Recette du 18 novembre 2026 (bloquant) : écrite à 2 entreprises, l'alerte ne dit aucun volume (sinon le créateur
    // déduirait la quantité de l'autre).
    expect(alertes[0]!.detail).toMatch(/ · 2 entreprises · en cours de regroupement$/);
    // Lot G : le message de Mobiiz est aussi dans la boîte unique ; le lire là le marque lu dans la cloche (un seul état).
    const boite = (await agents[0]!.agent.get("/v1/boite").expect(200)).body.items as { cle: string; sorte: string; titre: string; sujet: string; nonLu: boolean; href: string }[];
    const message = boite.find((i) => i.sorte === "mobiiz")!;
    expect(message).toMatchObject({ titre: "Mobiiz", sujet: "Une entreprise vient de rejoindre ton besoin", nonLu: true, href: `/achats-groupes/besoins/${premier.id}` });
    expect((await agents[0]!.agent.get("/v1/alertes").expect(200)).body.nonLues).toBe(1);
    await agents[0]!.agent.post("/v1/boite/lu").send({ cle: message.cle }).expect(200);
    expect((await agents[0]!.agent.get("/v1/alertes").expect(200)).body.nonLues).toBe(0);
    // Isolation : une autre entreprise ne peut ni voir ni marquer ce message.
    expect((await agents[1]!.agent.post("/v1/boite/lu").send({ cle: message.cle })).status).toBe(404);
    expect(JSON.stringify((await agents[1]!.agent.get("/v1/boite").expect(200)).body)).not.toContain(message.cle);
    // Celui qui rejoint n'est pas prévenu de sa propre arrivée.
    expect(await ctx.prisma.alerteCourte.count({ where: { companyId: agents[4]!.companyId, cle: { startsWith: "ag-rejoint:" } } })).toBe(0);
  });
});

describe("depuis un quantitatif : une ligne, un seul circuit", () => {
  it("une ligne d'achat groupé ne part pas en demande individuelle ; une ligne envoyée rejoint un achat groupé seulement après un « oui »", async () => {
    const a = await entreprise("a@toitures.fr");
    const { projectId, lignes } = await liste(a.agent, [
      { libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "4800", unite: "pièces" },
      { libelle: "Gouttière zinc dév. 33", quantite: "40", unite: "m" },
    ]);
    const ardoise = lignes.find((l) => /Ardoise/.test(l.designation))!;
    const gouttiere = lignes.find((l) => /Gouttière/.test(l.designation))!;
    // L'ardoise rejoint un achat groupé.
    await confirmer(a.agent, [besoin({ projectId, articleKey: ardoise.key })]).expect(201);
    const s = (await a.agent.post("/v1/suppliers").send({ name: "Kerbrat", email: "devis@kerbrat.example" }).expect(201)).body;
    const seule = await a.agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [s.id], articles: [ardoise.key] });
    expect(seule.status).toBe(409);
    expect(seule.body.error.details).toMatchObject({ reason: "dans_un_achat_groupe" });
    expect(seule.body.error.details.message).toMatch(/ne part pas en même temps en demande individuelle/);
    expect((await a.agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [s.id] })).status).toBe(409);
    expect(await ctx.prisma.priceRequest.count()).toBe(0);
    // La gouttière part en demande individuelle (envoyée). RÈGLE CHANGÉE (Greg, 16 novembre 2026) : elle reste cochable
    // en achat groupé, après un « oui » à la question ; sans ce « oui », le serveur refuse et pose la question.
    const demande = (await a.agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [s.id], articles: [gouttiere.key] }).expect(201)).body;
    await a.agent.post(`/v1/price-request-recipients/${demande.recipients[0].id}/send`).expect(200);
    const vue = (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body.lignes as { key: string; texte: string; selectionnable: boolean }[];
    expect(vue.find((l) => l.key === gouttiere.key)).toMatchObject({ texte: "Déjà envoyé à tes négoces", selectionnable: true, confirmation: "Déjà envoyé à tes négoces. Tu veux quand même le mettre en achat groupé ?" });
    expect(vue.find((l) => l.key === ardoise.key)).toMatchObject({ texte: "Déjà dans un achat groupé", selectionnable: false });
    const refus = await confirmer(a.agent, [besoin({ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", parUnite: null, projectId, articleKey: gouttiere.key })]);
    expect(refus.status).toBe(409);
    expect(refus.body.error.details).toMatchObject({ reason: "circuit_demande_individuelle", aConfirmer: true, message: "Déjà envoyé à tes négoces. Tu veux quand même le mettre en achat groupé ?" });
    expect(await ctx.prisma.besoinGroupeV1.count({ where: { articleKey: gouttiere.key } })).toBe(0);
    // Avec le « oui » : le besoin groupé est créé, et la ligne RESTE dans sa demande individuelle (rien n'y est touché).
    const oui = await confirmer(a.agent, [{ ...besoin({ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", parUnite: null, projectId, articleKey: gouttiere.key }), dejaEnvoyeConfirme: true }]);
    expect(oui.status).toBe(201);
    expect(await ctx.prisma.besoinGroupeV1.count({ where: { articleKey: gouttiere.key, statut: { not: "retire" } } })).toBe(1);
    const apres = await ctx.prisma.priceRequestRecipient.findUniqueOrThrow({ where: { id: demande.recipients[0].id } });
    expect(apres.sentAt).not.toBeNull();
    expect((await a.agent.get(`/v1/projects/${projectId}/price-requests`).expect(200)).body.requests ?? []).toBeDefined();
    // Elle ne rejoint pas un second achat groupé pour autant.
    const second = await confirmer(a.agent, [{ ...besoin({ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", parUnite: null, projectId, articleKey: gouttiere.key, dateBesoin: jour(80) }), dejaEnvoyeConfirme: true }]);
    expect(second.status).toBe(409);
    // Une ligne ne rejoint qu'un seul achat groupé, même en double clic.
    const [d1, d2] = await Promise.all([confirmer(a.agent, [besoin({ dateBesoin: jour(80), projectId, articleKey: ardoise.key })]), confirmer(a.agent, [besoin({ dateBesoin: jour(80), projectId, articleKey: ardoise.key })])]);
    expect([d1.status, d2.status]).toEqual([409, 409]);
    expect(await ctx.prisma.besoinGroupeV1.count({ where: { articleKey: ardoise.key, statut: { not: "retire" } } })).toBe(1);
  });

  it("une demande d'une ligne retirée de l'achat groupé redevient possible", async () => {
    const a = await entreprise("a@toitures.fr");
    const { projectId, lignes } = await liste(a.agent, [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "4800", unite: "pièces" }]);
    const b = (await confirmer(a.agent, [besoin({ projectId, articleKey: lignes[0]!.key })]).expect(201)).body.besoins[0];
    await a.agent.post(`/v1/ag/besoins/${b.id}/retrait`).send({ motif: "autrement" }).expect(200);
    const s = (await a.agent.post("/v1/suppliers").send({ name: "Kerbrat", email: "devis@kerbrat.example" }).expect(201)).body;
    await a.agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [s.id], articles: [lignes[0]!.key] }).expect(201);
  });
});

describe("double engagement simultané : demande individuelle contre achat groupé (verrou commun en base)", () => {
  /**
   * Greg, 7 novembre 2026 : « La création d'un achat groupé et l'envoi d'une demande individuelle pour la même ligne
   * doivent partager une protection atomique côté base de données… Ajoute un test réellement concurrent qui lance les
   * deux opérations simultanément et vérifie qu'une seule réussit, dans les deux ordres possibles. » L'e-mail est
   * ralenti (300 ms) pour ouvrir la fenêtre où l'envoi est en cours : sans verrou commun, les deux réussissaient.
   */
  async function preparer(n: number) {
    const a = await entreprise(`course${n}@toitures.fr`, `Toitures Course ${n}`);
    const { projectId, lignes } = await liste(a.agent, [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "4800", unite: "pièces" }]);
    const key = lignes[0]!.key;
    const s = (await a.agent.post("/v1/suppliers").send({ name: "Kerbrat", email: `devis${n}@kerbrat.example` }).expect(201)).body;
    const demande = (await a.agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [s.id], articles: [key] }).expect(201)).body;
    return { a, projectId, key, recipientId: demande.recipients[0].id as string };
  }
  const envoyer = (x: Awaited<ReturnType<typeof preparer>>) => x.a.agent.post(`/v1/price-request-recipients/${x.recipientId}/send`);
  const rejoindre = (x: Awaited<ReturnType<typeof preparer>>) => confirmer(x.a.agent, [besoin({ projectId: x.projectId, articleKey: x.key })]);

  for (const ordre of ["envoi d'abord", "achat groupé d'abord"] as const)
    it(`une seule des deux opérations réussit (${ordre}, 3 fois)`, async () => {
      const envoi = ctx.emails.send.bind(ctx.emails);
      ctx.emails.send = async (m) => {
        await new Promise((r) => setTimeout(r, 300));
        return envoi(m);
      };
      try {
        for (let i = 0; i < 3; i++) {
          const x = await preparer(i + (ordre === "envoi d'abord" ? 0 : 10));
          const [r1, r2] = ordre === "envoi d'abord" ? await Promise.all([envoyer(x), rejoindre(x)]) : await Promise.all([rejoindre(x), envoyer(x)]).then(([g, e]) => [e, g] as const);
          // r1 : l'envoi, r2 : l'achat groupé.
          const reussis = [r1.status === 200, r2.status === 201].filter(Boolean).length;
          expect(reussis, `envoi ${r1.status}, achat groupé ${r2.status}`).toBe(1);
          expect([r1.status, r2.status]).toContain(409);
          const envoye = (await ctx.prisma.priceRequestRecipient.findUniqueOrThrow({ where: { id: x.recipientId } })).sentAt !== null;
          const tenue = (await ctx.prisma.besoinGroupeV1.count({ where: { projectId: x.projectId, articleKey: x.key, statut: { not: "retire" } } })) > 0;
          expect(envoye && tenue).toBe(false);
          expect(envoye || tenue).toBe(true);
        }
      } finally {
        ctx.emails.send = envoi;
      }
    });
});

/**
 * L'ANCIEN GROUPÉ N'EST PLUS ACCESSIBLE (Greg, 29 novembre 2026, capture iPhone : « Coche les articles… » proposait des
 * tuiles HP10 et une gouttière dév. 25 « À préciser », « c'est l'ancien groupé, contraire aux décisions »). Seul le catalogue
 * ACTIF de l'admin se groupe ; rien n'est écrit en dur.
 */
describe("catalogue seulement : l'ancien groupé libre n'existe plus", () => {
  /** Le catalogue de lancement (migration `catalogue_de_lancement`), actif cette fois. */
  async function catalogueDeLancement() {
    await ctx.prisma.agFamille.deleteMany();
    const ardoise = await ctx.prisma.agFamille.create({ data: { metier: "roofing", nom: "Ardoise", departements: ["22"], actif: true, ordre: 1 } });
    const bois = await ctx.prisma.agFamille.create({ data: { metier: "roofing", nom: "Bois de couverture", departements: ["22"], actif: true, ordre: 2 } });
    await ctx.prisma.agReference.createMany({
      data: [
        { familleId: ardoise.id, libelle: "Ardoise naturelle 32 × 22 · Espagne · 1er choix", type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille", ordre: 1 },
        { familleId: ardoise.id, libelle: "Ardoise naturelle 30 × 20 · Espagne · 1er choix", type: "ardoise", attributs: { format: "30x20", origine: "espagne", qualite: "1" }, uniteComparaison: "mille", ordre: 2 },
        { familleId: bois.id, libelle: "Voliges 18 × 200", type: "volige", attributs: { format: "18x200" }, uniteComparaison: "m2", ordre: 1 },
      ],
    });
  }

  it("sans famille active dans le département : rien ne se groupe, et l'écran le dit au lieu d'une liste à cocher", async () => {
    await ctx.prisma.agFamille.deleteMany();
    const a = await entreprise("a@toitures.fr");
    const compat = await a.agent.post("/v1/ag/compatibilite").send({ ...ARDOISE, reception: "livraison", dateBesoin: jour(40) });
    expect(compat.status).toBe(400);
    expect(compat.body.error.details.reason).toBe("non_ouvert");
    expect((await confirmer(a.agent, [besoin()])).status).toBe(400);
    expect(await ctx.prisma.achatGroupeV1.count()).toBe(0);
    const { lignes } = await liste(a.agent, [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix", quantite: "900", unite: "pièces" }]);
    expect(lignes).toEqual([]);
  });

  it("la liste ne propose QUE le catalogue actif ; un article incomplet est « À préciser » avec les seules références possibles", async () => {
    await catalogueDeLancement();
    const a = await entreprise("a@toitures.fr");
    const { projectId } = await liste(a.agent, [
      { libelle: "Ardoise naturelle 32x22 Espagne 1er choix", quantite: "900", unite: "pièces" },
      { libelle: "Ardoise naturelle 35x25 Espagne 1er choix", quantite: "900", unite: "pièces" },
      { libelle: "Tuiles HP10", quantite: "1254", unite: "pièces" },
      { libelle: "Gouttière zinc dév. 25", quantite: "30", unite: "m" },
      { libelle: "Voliges 18x200", quantite: "60", unite: "m²" },
    ]);
    const vue = (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body as { familles: string[]; lignes: { designation: string; mention: string; selectionnable: boolean; references: { libelle: string }[] }[] };
    expect(vue.familles).toEqual(["Ardoise", "Bois de couverture"]);
    const noms = vue.lignes.map((l) => l.designation).join(" | ");
    expect(noms).not.toMatch(/tuile|gouttière|35x25/i);
    expect(vue.lignes.find((l) => /32x22/i.test(l.designation))).toMatchObject({ selectionnable: true });
    expect(vue.lignes.find((l) => /volige/i.test(l.designation))).toMatchObject({ selectionnable: true });
    // Un produit hors catalogue est refusé par le serveur, même appelé directement.
    const tuile = await a.agent.post("/v1/ag/compatibilite").send({ type: "tuile", attributs: { marque: "terreal", modele: "romane", teinte: "rouge" }, reception: "livraison", dateBesoin: jour(40) });
    expect(tuile.status).toBe(400);
    expect(tuile.body.error.details.reason).toBe("non_ouvert");
  });

  it("l’admin ouvre puis met en pause la zinguerie et l’isolation ; le même quantitatif suit le catalogue et les besoins restent", async () => {
    await catalogueDeLancement();
    const g = await admin();
    const a = await entreprise("a@toitures.fr");
    const b = await entreprise("b@toitures.fr");
    const { projectId } = await liste(a.agent, [
      { libelle: "Gouttière zinc dév. 25", quantite: "30", unite: "m" },
      { libelle: "Isolant laine de roche 140 mm", quantite: "42", unite: "m²" },
    ]);
    const lignes = async () => (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body.lignes;
    expect(await lignes()).toEqual([]);
    const famille = async (nom: string, metier: string, type: string, attributs: Record<string, string>, uniteComparaison: string) => {
      const { id } = (await g.post("/v1/admin/ag/sessions/familles").send({ metier, nom, departements: ["22"], rythmeJours: 15, minimumArtisans: 2 }).expect(201)).body;
      await g.post(`/v1/admin/ag/sessions/familles/${id}/references`).send({ type, attributs, uniteComparaison }).expect(201);
      await g.patch(`/v1/admin/ag/sessions/familles/${id}`).send({ actif: true }).expect(200);
      return id;
    };
    const zinc = { type: "gouttiere", attributs: { matiere: "zinc", developpe: "25" }, quantite: 30, unite: "m" };
    const id = await famille("Gouttières", "roofing", zinc.type, zinc.attributs, "m");
    await famille("Isolation", "drywall", "isolant", { matiere: "laine-de-roche", epaisseur: "140" }, "m2");
    expect(await lignes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ produit: expect.objectContaining({ type: "gouttiere" }), quantite: expect.objectContaining({ valeur: 32, unite: "m" }), opportunite: "proposer" }),
      expect.objectContaining({ produit: expect.objectContaining({ type: "isolant" }), quantiteListe: 42, opportunite: "proposer" }),
    ]));
    const r = await confirmer(b.agent, [besoin(zinc)]).expect(201);
    const besoinId = r.body.besoins[0].id;
    expect(await lignes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ produit: expect.objectContaining({ type: "gouttiere" }), opportunite: "rejoindre" }),
    ]));
    await g.patch(`/v1/admin/ag/sessions/familles/${id}`).send({ actif: false }).expect(200);
    expect((await lignes()).map((l: { produit: { type: string } }) => l.produit.type)).not.toContain("gouttiere");
    await b.agent.get(`/v1/ag/besoins/${besoinId}`).expect(200);
    await a.agent.get(`/v1/ag/besoins/${besoinId}`).expect(404);
  });

  it("une ardoise sans qualité est « À préciser » : pas cochable, et seules les références de son format sont proposées", async () => {
    await catalogueDeLancement();
    const a = await entreprise("a@toitures.fr");
    // Le besoin lu sans origine ni choix : la ligne vient de la liste, sa référence se choisit par « Préciser ».
    const { projectId } = await liste(a.agent, [{ libelle: "Ardoise naturelle 30x20", quantite: "900", unite: "pièces" }]);
    const vue = (await a.agent.get(`/v1/ag/projects/${projectId}/lignes`).expect(200)).body as { lignes: { designation: string; mention: string; selectionnable: boolean; references: { libelle: string }[] }[] };
    const l = vue.lignes.find((x) => /30x20/i.test(x.designation));
    expect(l).toMatchObject({ mention: "a_preciser", selectionnable: false });
    expect(l!.references.map((r) => r.libelle)).toEqual(["Ardoise naturelle 30 × 20 · Espagne · 1er choix"]);
  });

  it("l'ancien cycle (préparer, clôturer, offre saisie, reconfirmer, date, « Commander à ce prix ») n'existe plus : 404", async () => {
    await catalogueDeLancement();
    const a = await entreprise("a@toitures.fr");
    const b = (await confirmer(a.agent, [besoin()]).expect(201)).body.besoins[0];
    const g = await admin();
    for (const route of ["preparation", "cloture", "renegociation", "annulation"]) expect((await g.post(`/v1/admin/ag/achats/${b.achat.id}/${route}`).send({})).status, route).toBe(404);
    expect((await g.put(`/v1/admin/ag/achats/${b.achat.id}/offre`).send({})).status).toBe(404);
    for (const route of ["reconfirmation", "date", "offre/commande", "offre/refus"]) expect((await a.agent.post(`/v1/ag/besoins/${b.id}/${route}`).send({})).status, route).toBe(404);
  });

  it("un ancien achat libre resté en base n'est plus proposé à personne", async () => {
    await catalogueDeLancement();
    const a = await entreprise("a@toitures.fr");
    await ctx.prisma.achatGroupeV1.create({ data: { type: "tuile", cle: "v1:tuile|marque=terreal|modele=romane|teinte=rouge", nom: "Tuile Terreal Romane · Rouge", lot: "couverture", departement: "22", reception: "livraison", dateBesoin: new Date(Date.now() + 40 * 86_400_000), ouvertJusquau: new Date(Date.now() + 22 * 86_400_000) } });
    expect((await a.agent.get("/v1/ag/achats").expect(200)).body.achats).toEqual([]);
  });
});

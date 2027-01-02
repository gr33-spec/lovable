/**
 * ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026). Côté serveur, de bout en bout :
 * - le catalogue se règle dans l'admin (familles, références tirées des produits connus, activation), sans code ;
 * - un seul groupement par référence, département et session ; un produit hors catalogue reste dans le quantitatif ;
 * - le minimum : 3 artisans DIFFÉRENTS par famille ; sinon report à la session suivante, avec un message clair ;
 * - un négoce invité par plusieurs artisans ne reçoit qu'UNE consultation (le lien artisan → négoce est gardé) ;
 * - le formulaire du négoce : SIRET, prix, PDF obligatoire, case de conformité ; une donnée manquante n'est jamais un 0 ;
 * - la comparaison par le code, la validation de Mobiiz, puis l'offre personnelle de chaque artisan (jamais la quantité
 *   d'un autre), l'offre du négoce qu'il a invité en comparaison, l'e-mail « Mobiiz a obtenu une offre » ;
 * - « J'ai commandé ✓ » facultatif, compté dans l'admin ; la relance à mi-délai une seule fois.
 */
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { purgerSelonLeRegistre } from "../src/modules/privacy/application/purges.js";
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
/**
 * DÉSINSCRIPTION DES ALERTES DE L'ARTISAN (recette « public », 25 décembre 2026). Avant : « C'est ajouté au groupé », « pas
 * d'offre complète » et « ton besoin passe à la session… » partaient sans lien de désinscription (seulement « Gérer tes
 * e-mails »). Chaque e-mail de ce genre envoyé par un test de ce fichier porte son lien en un clic.
 */
const ALERTES_ARTISAN = /^Ajouté au groupé|^Groupé : (pas d'offre complète|ta part passe)/;
const alertesVues = new Set<string>();
afterEach(() => {
  for (const m of ctx.emails.sent.filter((e) => ALERTES_ARTISAN.test(e.subject))) {
    alertesVues.add(ALERTES_ARTISAN.exec(m.subject)![0]);
    expect(m.text, m.subject).toMatch(/Ne plus recevoir ces e-mails : \S+\/emails\/stop\/\S+/);
  }
});
afterAll(() => {
  expect([...alertesVues].sort(), "les trois alertes ont été envoyées par ce fichier").toEqual(["Ajouté au groupé", "Groupé : pas d'offre complète", "Groupé : ta part passe"]);
});

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ADRESSE = "12 rue du Port, 22300 Lannion";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
let compteur = 0;
const cle = () => `cle-sessions-${Date.now()}-${compteur++}`;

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

/** Le catalogue de l'essai : « Ardoise » (32 × 22 Espagne 1er choix, au mille) et « Bois » (liteaux 27 × 40, au mètre). */
async function catalogue(g: Agent) {
  const ardoise = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  // Sans référence, la famille ne s'active pas.
  expect((await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true })).status).toBe(400);
  // Une valeur que Mobiiz ne connaît pas, ou une unité incompatible : refusées avec la raison.
  const faux = await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "99x99" }, uniteComparaison: "mille" });
  expect(faux.status).toBe(400);
  expect(faux.body.error.details.message).toContain("n'est pas un choix connu");
  expect((await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22" }, uniteComparaison: "m" })).status).toBe(400);
  const ref = (await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201)).body;
  expect(ref.libelle).toBe("Ardoise naturelle · 32 × 22 · Espagne · 1er choix");
  expect((await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" })).status).toBe(409);
  await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true }).expect(200);
  const bois = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Bois de couverture", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  await g.post(`/v1/admin/ag/sessions/familles/${bois.id}/references`).send({ type: "liteau", attributs: { format: "27x40" }, uniteComparaison: "m" }).expect(201);
  await g.patch(`/v1/admin/ag/sessions/familles/${bois.id}`).send({ actif: true }).expect(200);
  return { ardoise, bois, ref };
}

const ARDOISE = (b: Record<string, unknown> = {}) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite: 4800, unite: "piece", reception: "livraison", lieu: ADRESSE, dateBesoin: jour(30), ...b });
const confirmer = (agent: Agent, besoins: Record<string, unknown>[]) => agent.post("/v1/ag/besoins").send({ besoins, confirmation: true, cleIdempotence: cle() });
const lienDe = (to: string) => {
  const m = /\/negoce\/session\/([A-Za-z0-9_-]+)/.exec(ctx.emails.lastTo(to)?.text ?? "");
  if (!m) throw new Error(`Pas de lien pour ${to}`);
  return m[1]!;
};
const offre = (refs: { referenceId: string }[], prix: number[], o: Record<string, unknown> = {}) => ({
  siret: "12345678900011",
  lignes: refs.map((r, i) => ({ referenceId: r.referenceId, prixUnitaireHt: prix[i] ?? null, conditionnement: "palette de 480", disponibilite: "stock", delaiJours: null })),
  livraison: { fraisParLivraisonHt: 50, francoAPartirDeHt: null, retraitPossible: true, conditions: "Livraison sous 5 jours ouvrés" },
  validiteJusquau: jour(45),
  totalHt: null,
  applicableIndividuellement: false,
  confirmeConforme: true,
  ...o,
});
const deposer = (jeton: string, corps: unknown, pdf: Buffer | null = PDF) => {
  const r = request(ctx.app.getHttpServer()).post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(corps));
  return pdf ? r.attach("pdf", pdf, "devis.pdf") : r;
};

describe("le catalogue réglé dans l'admin, sans code", () => {
  it("familles, références tirées des produits connus, aperçu de l'artisan ; un produit hors catalogue reste dans le quantitatif", async () => {
    const g = await admin();
    await catalogue(g);
    const cat = (await g.get("/v1/admin/ag/sessions/catalogue").expect(200)).body;
    expect(cat.familles.map((f: { nom: string; actif: boolean }) => [f.nom, f.actif])).toEqual([["Ardoise", true], ["Bois de couverture", true]]);
    expect(cat.familles[0].apercu).toMatchObject({ nom: "Ardoise", rythme: "Tous les 15 jours", minimum: 3, references: [{ libelle: "Ardoise naturelle · 32 × 22 · Espagne · 1er choix", unite: "au mille" }] });
    expect(cat.reglages).toEqual({ delaiNegocesJoursOuvres: 3, maxNegoces: 8, seuilInhabituelM2: 3000, pauseFetes: { active: true, du: "12-24", au: "01-01" } });
    expect(cat.produits.find((p: { type: string }) => p.type === "volige")).toBeTruthy();
    const a = await entreprise("a@toitures.fr", "Toitures A");
    // Une tuile : pas au catalogue des sessions du 22 (même si les achats groupés la connaissent).
    const tuile = await a.agent.post("/v1/ag/compatibilite").send({ type: "tuile", attributs: { marque: "terreal", modele: "romane", teinte: "rouge" }, reception: "livraison", dateBesoin: jour(30) });
    expect(tuile.status).toBe(400);
    expect(tuile.body.error.details.reason).toBe("non_ouvert");
    const ard = (await a.agent.post("/v1/ag/compatibilite").send({ ...ARDOISE(), reception: "livraison" }).expect(200)).body;
    expect(ard.session).toMatchObject({ famille: "Ardoise", reference: "Ardoise naturelle · 32 × 22 · Espagne · 1er choix" });
    expect(ard.compatible).toBeNull();
    // L'accueil des achats groupés dit les sessions du département.
    const ouverts = (await a.agent.get("/v1/ag/achats").expect(200)).body;
    expect(ouverts.sessions.map((s: { nom: string }) => s.nom)).toEqual(["Ardoise", "Bois de couverture"]);
  });
});

describe("une session : un seul groupement par référence, le minimum par famille, le report", () => {
  it("deux artisans, deux épaisseurs : UN groupement ; seul, la session est reportée avec un message clair", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    expect(ba.session).toMatchObject({ famille: "Ardoise", statut: "ouverte", libelle: "Inscrit", peutInviter: true });
    expect(ba.statut.libelle).toBe("Inscrit");
    expect(ba.achat.nom).toBe("Ardoise naturelle · 32 × 22 · Espagne · 1er choix");
    const session = await ctx.prisma.agSession.findFirstOrThrow();
    // Seul dans la famille : la clôture reporte (3 artisans différents sont nécessaires).
    const r = (await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body;
    expect(r.etat).toBe("reportee");
    const apres = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    expect(apres.session.statut).toBe("ouverte");
    expect(new Date(apres.session.clotureLe).getTime()).toBe(session.clotureLe.getTime() + 15 * 86_400_000);
    expect(ctx.emails.lastTo("a@toitures.fr")?.text).toContain("Pas assez d'artisans cette fois");
    expect(await ctx.prisma.agSession.count({ where: { statut: "reportee" } })).toBe(1);
    // Un deuxième artisan rejoint la session suivante, avec une autre épaisseur : le même groupement.
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const bb = (await confirmer(b.agent, [ARDOISE({ attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "4.5" }, quantite: 2000 })]).expect(201)).body.besoins[0];
    expect(bb.achat.id).toBe(apres.achat.id);
    expect(await ctx.prisma.achatGroupeV1.count({ where: { sessionId: { not: null }, statut: { not: "annule" } } })).toBe(1);
    // Un artisan ne voit jamais le besoin d'un autre.
    expect((await b.agent.get(`/v1/ag/besoins/${ba.id}`)).status).toBe(404);
  });

  it("la fiche compte les artisans de toute la FAMILLE (Greg, 5 décembre 2026) : deux formats, deux artisans ; un nombre, jamais un nom", async () => {
    const g = await admin();
    await catalogue(g);
    const famille = await ctx.prisma.agFamille.findFirstOrThrow({ where: { nom: "Ardoise" } });
    await g.post(`/v1/admin/ag/sessions/familles/${famille.id}/references`).send({ type: "ardoise", attributs: { format: "30x20", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    expect(ba.session).toMatchObject({ artisans: 1, minimum: 3 });
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    await confirmer(b.agent, [ARDOISE({ attributs: { format: "30x20", origine: "espagne", qualite: "1" }, quantite: 1000 })]).expect(201);
    const vue = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    // Deux regroupements (un par format), une seule famille : 2 artisans sur 3 nécessaires.
    expect(vue.session).toMatchObject({ artisans: 2, minimum: 3 });
    expect(vue.achat.resume.entreprises).toBe(1);
    expect(JSON.stringify(vue)).not.toContain("Couvreur B");
    // Un même artisan sur deux chantiers compte une fois.
    await confirmer(a.agent, [ARDOISE({ quantite: 1200 })]).expect(201);
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.artisans).toBe(2);
  });
});

describe("la consultation des négoces, la comparaison, la transmission", () => {
  it("de bout en bout : une seule consultation par négoce, le formulaire et le PDF, la meilleure offre complète, l'offre de chaque artisan", async () => {
    const g = await admin();
    const { ref } = await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const ba = (await confirmer(a.agent, [ARDOISE({ lieu: "Lannion (22300)" })]).expect(201)).body.besoins[0];
    // LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : plus de « retrait » à la publication ; B est livré à son code postal.
    expect((await confirmer(b.agent, [ARDOISE({ quantite: 2000, reception: "retrait" })])).status).toBe(400);
    expect((await confirmer(b.agent, [ARDOISE({ quantite: 2000, lieu: "Lannion" })])).status).toBe(400);
    const bb = (await confirmer(b.agent, [ARDOISE({ quantite: 2000 })]).expect(201)).body.besoins[0];
    // Les deux invitent le même négoce (chacun depuis son carnet) ; A invite aussi un second.
    const sa1 = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
    const sa2 = (await a.agent.post("/v1/suppliers").send({ name: "Matériaux du Trégor", email: "prix@tregor.test", specialites: [] }).expect(201)).body;
    const sb1 = (await b.agent.post("/v1/suppliers").send({ name: "Breizh Négoce", email: "DEVIS@breizh-negoce.test", specialites: [] }).expect(201)).body;
    await a.agent.put(`/v1/ag/besoins/${ba.id}/invitations`).send({ supplierIds: [sa1.id, sa2.id] }).expect(200);
    await b.agent.put(`/v1/ag/besoins/${bb.id}/invitations`).send({ supplierIds: [sb1.id] }).expect(200);
    // Un fournisseur d'un autre artisan ne s'invite pas.
    expect((await b.agent.put(`/v1/ag/besoins/${bb.id}/invitations`).send({ supplierIds: [sa2.id] })).status).toBe(404);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte" } });
    await troisiemeArtisan(ctx.prisma, ba.id);
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("consultation");
    // Session close : la quantité est partie aux négoces, elle ne se modifie plus (le retrait reste possible).
    const modif = await a.agent.post(`/v1/ag/besoins/${ba.id}/quantite`).set("idempotency-key", `k-session-${cle()}`).send({ quantite: 12 });
    expect(modif.status).toBe(409);
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.actions).toMatchObject({ modifier: false, retirer: true });
    // Deux artisans ont invité Breizh : une seule consultation, un seul e-mail.
    const consultations = await ctx.prisma.agConsultation.findMany({ orderBy: { invitePar: "desc" } });
    expect(consultations.map((c) => [c.email, c.invitePar])).toEqual([["devis@breizh-negoce.test", 2], ["prix@tregor.test", 1]]);
    expect(ctx.emails.sent.filter((e) => e.to.toLowerCase() === "devis@breizh-negoce.test")).toHaveLength(1);
    const j1 = lienDe("devis@breizh-negoce.test");
    const j2 = lienDe("prix@tregor.test");
    // « Relancer les négoces maintenant » (admin, site de test) : une fois, aux seuls silencieux, avec le même lien.
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/relance`).expect(200)).body.relances).toBe(2);
    expect(lienDe("prix@tregor.test")).toBe(j2);
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/relance`)).status).toBe(409);
    expect(ctx.emails.lastTo("prix@tregor.test")?.text).toContain("Mobiiz ne garantit aucun volume de commandes.");
    const page = (await request(ctx.app.getHttpServer()).get(`/v1/negoce-session/${j1}`).expect(200)).body;
    // 4 800 + 2 000 ardoises = 6,8 mille ; deux livraisons au même code postal ; aucune adresse, aucun nom d'artisan.
    expect(page).toMatchObject({ ouverte: true, famille: "Ardoise", references: [{ referenceId: ref.id, quantite: 6.8, unite: "au mille" }], livraisons: { nombre: 2, retraits: 1, communes: ["Lannion"], codesPostaux: [{ codePostal: "22300", commune: "Lannion", chantiers: 2 }] } });
    expect(page.informations).toContain("Si l'artisan vient chercher sa commande au dépôt, la livraison est retirée de sa facture.");
    expect(ctx.emails.lastTo("prix@tregor.test")?.text).toContain("Si l'artisan vient chercher sa commande au dépôt, la livraison est retirée de sa facture.");
    expect(JSON.stringify(page)).not.toMatch(/Toitures A|Couvreur B|rue du Port/);
    expect((await request(ctx.app.getHttpServer()).get("/v1/negoce-session/jeton-faux-de-trente-caracteres-xx")).status).toBe(404);
    // Sans PDF : refus ; un faux PDF : refus ; sans la case de conformité : refus.
    expect((await deposer(j1, offre([{ referenceId: ref.id }], [900]), null)).status).toBe(400);
    expect((await deposer(j1, offre([{ referenceId: ref.id }], [900]), Buffer.from("pas un pdf"))).status).toBe(400);
    expect((await deposer(j1, offre([{ referenceId: ref.id }], [900], { confirmeConforme: false }))).status).toBe(400);
    // Breizh : complet. Trégor : plus cher mais complet.
    // Breizh chiffre la livraison par code postal et dit la ville de son dépôt.
    await deposer(j1, offre([{ referenceId: ref.id }], [900], { totalHt: 6120, livraison: { fraisParCodePostal: { "22300": 50 }, villeDepot: "Guingamp", conditions: "Livraison sous 5 jours ouvrés" } })).expect(200);
    await deposer(j2, offre([{ referenceId: ref.id }], [950], { siret: "98765432100019", totalHt: 6460, applicableIndividuellement: true })).expect(200);
    // L'admin : fin du délai (essai), la comparaison par le code.
    const vue = (await g.post(`/v1/admin/ag/sessions/${session.id}/fin-du-delai`).expect(200)).body;
    expect(vue.statut).toBe("analyse");
    const breizh = vue.offres.find((o: { negoce: string }) => o.negoce === "Négoce Breizh");
    const tregor = vue.offres.find((o: { negoce: string }) => o.negoce === "Matériaux du Trégor");
    // Coût global = 900 × 6,8 + 50 × 2 livraisons = 6 220 € HT.
    expect(breizh.analyse).toMatchObject({ complete: true, fiable: true, coutGlobalHt: 6220 });
    expect(vue.proposee).toBe(breizh.id);
    expect(tregor.rang).toBe(2);
    // Mobiiz valide : chaque artisan reçoit SON offre.
    await g.post(`/v1/admin/ag/sessions/${session.id}/validation`).send({ offreId: breizh.id }).expect(200);
    const va = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    expect(va.session.statut).toBe("transmise");
    expect(va.session.offre).toMatchObject({ negoce: { nom: "Négoce Breizh", email: "devis@breizh-negoce.test", ville: "Guingamp" }, referenceMobiiz: expect.stringMatching(/^MZ-22-S\d+-[0-9A-F]{4}$/), validiteJusquau: jour(45) });
    // A : 4,8 mille × 900 = 4 320 € + 50 € de livraison ; jamais la quantité de B.
    expect(va.session.offre.offre).toMatchObject({ lignes: [{ quantite: 4.8, prixUnitaireHt: 900, totalHt: 4320 }], livraisonHt: 50, totalHt: 4370 });
    // A avait invité Trégor : son offre, en comparaison (le tarif s'applique aussi seul, dit le négoce).
    expect(va.session.offre.comparatives).toMatchObject([{ nom: "Matériaux du Trégor", applicableIndividuellement: true, offre: { totalHt: 4610 } }]);
    const vb = (await b.agent.get(`/v1/ag/besoins/${bb.id}`).expect(200)).body;
    // L'AVIS « NON RETENU » (Greg, 26 décembre 2026) : à Trégor seulement, sans prix, ni autre négoce, ni participant, ni slogan.
    const avisNon = ctx.emails.sent.filter((m) => m.text.includes("Votre offre n'a pas été retenue pour cette demande."));
    expect(avisNon).toHaveLength(1);
    expect(avisNon[0]!.to).toBe(tregor.email ?? avisNon[0]!.to);
    expect(avisNon[0]!.to).not.toBe("devis@breizh-negoce.test");
    expect(avisNon[0]!.text).not.toMatch(/€|Breizh|Toitures|moins on paie/);
    // B est livré : 1 800 € + 50 € ; il n'avait invité que Breizh, le gagnant : pas de doublon.
    expect(vb.session.offre.offre).toMatchObject({ lignes: [{ quantite: 2, totalHt: 1800 }], livraisonHt: 50, totalHt: 1850 });
    expect(vb.session.offre.comparatives).toEqual([]);
    expect(vb.session).toMatchObject({ peutChoisirDepot: true, retraitDepot: null });
    // « Je viens chercher au dépôt » : la livraison sort de l'offre de B, Breizh est prévenu de retirer la ligne.
    await b.agent.post(`/v1/ag/besoins/${bb.id}/depot`).send({ depot: true }).expect(200);
    const vbDepot = (await b.agent.get(`/v1/ag/besoins/${bb.id}`).expect(200)).body.session;
    expect(vbDepot.offre.offre).toMatchObject({ livraisonHt: 0, livraisons: [], reception: "retrait", totalHt: 1800 });
    expect(vbDepot.retraitDepot).toBeTruthy();
    expect(ctx.emails.lastTo("devis@breizh-negoce.test")).toMatchObject({ subject: expect.stringMatching(/^Retrait au dépôt · MZ-22-/) });
    expect(ctx.emails.lastTo("devis@breizh-negoce.test")?.text).toContain("Merci de retirer la ligne de livraison (code postal 22300) de sa facture.");
    // Possible jusqu'à la commande, dans les deux sens ; l'offre de A ne bouge pas.
    await b.agent.post(`/v1/ag/besoins/${bb.id}/depot`).send({ depot: false }).expect(200);
    expect((await b.agent.get(`/v1/ag/besoins/${bb.id}`).expect(200)).body.session.offre.offre).toMatchObject({ livraisonHt: 50, totalHt: 1850 });
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.offre.offre).toMatchObject({ livraisonHt: 50, totalHt: 4370 });
    expect((await a.agent.post(`/v1/ag/besoins/${bb.id}/depot`).send({ depot: true })).status).toBe(404);
    // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : l'offre est l'alerte A5 « Ton offre est arrivée » (téléphone, appli, puis
    // l'e-mail du matin « Ton groupé du jour ») ; plus d'e-mail de message à part au moment de la validation.
    expect(ctx.emails.sent.some((e) => e.to === "a@toitures.fr" && /nouveau message du groupé/.test(e.subject))).toBe(false);
    expect(await ctx.prisma.alerteGroupe.findFirst({ where: { companyId: a.companyId, type: "offre" } })).toMatchObject({ titre: "Tes prix sont arrivés", texte: "Groupé ardoise : regarde tes prix et décide.", href: `/achats-groupes/besoins/${ba.id}` });
    // Une seule transmission.
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/validation`).send({ offreId: breizh.id })).status).toBe(409);
    // « COMMANDER » (Greg, 27 décembre 2026 ; RÈGLE CHANGÉE : avant, « J'ai commandé ✓ » n'envoyait rien au négoce) : le même
    // parcours que la commande d'un devis. Une date passée est refusée ; le bon de commande part au négoce retenu, en PDF,
    // avec le mot de Greg ; la commande n'est notée qu'une fois le mail parti ; une seule commande.
    const dans10j = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    expect((await a.agent.post(`/v1/ag/besoins/${ba.id}/commande-declaree`)).status).toBe(404);
    expect((await a.agent.post(`/v1/ag/besoins/${ba.id}/commander`).send({ chez: "groupe", livraisonSouhaitee: "2020-01-01" })).body.error.details.reason).toBe("date_passee");
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.commandeDeclaree).toBeNull();
    // Le mail ne part pas : rien n'est noté, l'artisan le lit, il peut réessayer (2 janvier 2027).
    ctx.emails.failNext = 1;
    expect((await a.agent.post(`/v1/ag/besoins/${ba.id}/commander`).send({ chez: "groupe", livraisonSouhaitee: dans10j })).status).toBe(502);
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.commandeDeclaree).toBeNull();
    const avantCommande = ctx.emails.sent.length;
    const commande = await a.agent.post(`/v1/ag/besoins/${ba.id}/commander`).send({ chez: "groupe", livraisonSouhaitee: dans10j }).expect(200);
    const bon = ctx.emails.sent.slice(avantCommande).find((e) => /^Bon de commande de /.test(e.subject))!;
    expect(bon).toBeTruthy();
    expect(commande.body.message).toBe(`Commande envoyée à ${commande.body.chez}.`);
    expect(bon.text).toMatch(/C'est OK pour moi, livraison souhaitée le \d{1,2} \S+ \d{4}, on s'appelle pour caler les détails\./);
    expect(bon.text).toMatch(/Total : 4 370,00 € HT\./);
    expect(bon.text).not.toMatch(/plus on est|prix des gros/i);
    expect(bon.attachments?.[0]).toMatchObject({ contentType: "application/pdf" });
    expect(bon.attachments![0]!.filename).toMatch(/^bon-de-commande-[0-9A-F]{8}\.pdf$/);
    // Il est dans « Envoyés », et son PDF se rouvre (2 janvier 2027 ; avant, seul le bon d'un devis y était).
    const envoyes = (await a.agent.get("/v1/messagerie/envoyes").expect(200)).body.items as { id: string; sorte: string; libelle: string }[];
    const note = envoyes.filter((e) => e.sorte === "commande");
    expect(note).toHaveLength(1);
    expect(note[0]!.libelle).toBe("Bon de commande");
    const relu = (await a.agent.get(`/v1/messagerie/envoyes/${note[0]!.id}`).expect(200)).body as { texte: string; fichiers: { id: string; type: string }[] };
    expect(relu.texte).not.toMatch(/Ne plus recevoir/);
    expect(relu.fichiers).toHaveLength(1);
    await a.agent.get(`/v1/messagerie/envoyes/${note[0]!.id}/fichiers/${relu.fichiers[0]!.id}`).expect(200);
    // Le bon part au négoce retenu, à personne d'autre (jamais à un autre artisan).
    expect(ctx.emails.sent.slice(avantCommande).filter((e) => /^Bon de commande de /.test(e.subject))).toHaveLength(1);
    expect((await a.agent.post(`/v1/ag/besoins/${ba.id}/commander`).send({ chez: "groupe", livraisonSouhaitee: dans10j })).body.error.details.reason).toBe("deja_commande");
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.commandeDeclaree).toBeTruthy();
    expect((await g.get("/v1/admin/ag/sessions").expect(200)).body.statistiques).toMatchObject({ transmises: 1, commandesDeclarees: 1 });
    // CONSERVATION (Greg, 29 novembre 2026, ligne 26 du registre) : 12 mois après la fin de la session, les offres des
    // négoces, leurs PDF et la copie de l'offre de chaque artisan sont supprimés ; avant, rien ne bouge.
    const dans = (mois: number) => new Date(Date.now() + mois * 30.5 * 86_400_000);
    expect((await purgerSelonLeRegistre(ctx.prisma, dans(11))).offresSessions).toBe(0);
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.offre).not.toBeNull();
    expect((await purgerSelonLeRegistre(ctx.prisma, dans(13))).offresSessions).toBe(2);
    expect(await ctx.prisma.agOffre.count()).toBe(0);
    expect(await ctx.prisma.agConsultation.count()).toBe(0);
    expect((await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: ba.id } })).offreSession).toBeNull();
    expect(await ctx.prisma.agSession.count({ where: { id: session.id } })).toBe(1);
    // L'artisan rouvre son besoin : rien ne casse, l'offre n'est simplement plus là.
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session.offre).toBeNull();
    expect((await g.get(`/v1/admin/ag/sessions/${session.id}`).expect(200)).body.offres).toEqual([]);
  });

  it("deux chantiers, un article (Greg, 5 décembre 2026) : UNE ligne, un total, une offre, une livraison par lieu ; le négoce voit les communes", async () => {
    const g = await admin();
    const { ref } = await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const ba = (await confirmer(a.agent, [ARDOISE({ quantite: 2500, lieu: "Lannion (22300)" })]).expect(201)).body.besoins[0];
    // Le second chantier de A n'est pas « un couvreur qui s'ajoute » : aucune alerte de plus, pour personne.
    await confirmer(b.agent, [ARDOISE({ quantite: 2000, lieu: "Plouha (22580)" })]).expect(201);
    const alertes = async () => ctx.prisma.alerteGroupe.count();
    const avantAlertes = await alertes();
    const ba2 = (await confirmer(a.agent, [ARDOISE({ quantite: 1200, lieu: "Paimpol (22500)" })]).expect(201)).body.besoins[0];
    expect(await alertes()).toBe(avantAlertes);
    // Côté artisan : UNE ligne, le total, le détail par chantier (lui seul le voit), quel que soit le lien suivi.
    const mes = (await a.agent.get("/v1/ag/besoins").expect(200)).body;
    expect(mes.enCours).toHaveLength(1);
    expect(mes.enCours[0]).toMatchObject({ id: ba.id, quantite: { valeur: 3700 } });
    expect(mes.enCours[0].chantiers.map((c: { lieu: string; quantite: number }) => [c.lieu, c.quantite])).toEqual([["Lannion (22300)", 2500], ["Paimpol (22500)", 1200]]);
    expect((await a.agent.get(`/v1/ag/besoins/${ba2.id}`).expect(200)).body).toMatchObject({ id: ba.id, quantite: { valeur: 3700 } });
    // La quantité dite est le TOTAL : 4 000 → le premier chantier passe à 2 800, l'autre garde 1 200 ; jamais sous les autres.
    await a.agent.post(`/v1/ag/besoins/${ba.id}/quantite`).set("idempotency-key", `k-total-${cle()}`).send({ quantite: 4000 }).expect(200);
    expect(Number((await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: ba.id } })).quantite)).toBe(2800);
    const trop = await a.agent.post(`/v1/ag/besoins/${ba.id}/quantite`).set("idempotency-key", `k-total-${cle()}`).send({ quantite: 1000 });
    expect(trop.status).toBe(400);
    expect(trop.body.error.details.message).toContain("Tes autres chantiers en comptent déjà 1 200 ardoises");
    // Le négoce : rien ne change, les quantités par commune restent visibles (deux livraisons, un retrait).
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte" } });
    await troisiemeArtisan(ctx.prisma, ba.id);
    const s1 = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
    await a.agent.put(`/v1/ag/besoins/${ba.id}/invitations`).send({ supplierIds: [s1.id] }).expect(200);
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("consultation");
    const j = lienDe("devis@breizh-negoce.test");
    const page = (await request(ctx.app.getHttpServer()).get(`/v1/negoce-session/${j}`).expect(200)).body;
    // Chaque artisan a son code postal : le négoce chiffre une livraison par code postal.
    expect(page).toMatchObject({ references: [{ referenceId: ref.id, quantite: 6 }], livraisons: { nombre: 3, retraits: 1, communes: ["Lannion", "Paimpol", "Plouha"], codesPostaux: [{ codePostal: "22300" }, { codePostal: "22500" }, { codePostal: "22580" }] } });
    await deposer(j, offre([{ referenceId: ref.id }], [900], { totalHt: 5400 })).expect(200);
    const vue = (await g.post(`/v1/admin/ag/sessions/${session.id}/fin-du-delai`).expect(200)).body;
    expect(vue.offres[0].analyse, JSON.stringify(vue.offres[0].analyse)).toMatchObject({ complete: true });
    const avantMails = ctx.emails.sent.filter((e) => e.to === "a@toitures.fr").length;
    const valide = await g.post(`/v1/admin/ag/sessions/${session.id}/validation`).send({ offreId: vue.offres[0].id });
    expect(valide.status, JSON.stringify(valide.body)).toBe(200);
    // UNE offre (une alerte, pas d'e-mail sur le moment) : une ligne de 4 mille au même prix unitaire, une livraison par lieu.
    expect(ctx.emails.sent.filter((e) => e.to === "a@toitures.fr").length).toBe(avantMails);
    expect(await ctx.prisma.alerteGroupe.count({ where: { companyId: a.companyId, type: "offre" } })).toBe(1);
    const va = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    expect(va.session.offre.offre).toMatchObject({
      lignes: [{ quantite: 4, prixUnitaireHt: 900, totalHt: 3600 }],
      livraisons: [{ lieu: "Lannion (22300)", fraisHt: 50 }, { lieu: "Paimpol (22500)", fraisHt: 50 }],
      livraisonHt: 100,
      totalHt: 3700,
    });
    expect(va.session.offre.offre.lignes).toHaveLength(1);
    // « Commander » vaut pour la ligne entière (les deux chantiers, un seul bon de commande) ; « Retirer » aussi.
    await a.agent.post(`/v1/ag/besoins/${ba.id}/commander`).send({ chez: "groupe", livraisonSouhaitee: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10) }).expect(200);
    expect((await ctx.prisma.besoinGroupeV1.findMany({ where: { companyId: a.companyId } })).map((x) => x.offreDecision)).toEqual(["commandee", "commandee"]);
    await a.agent.post(`/v1/ag/besoins/${ba.id}/retrait`).set("idempotency-key", `k-retrait-${cle()}`).send({ motif: "annule" }).expect(200);
    expect((await ctx.prisma.besoinGroupeV1.findMany({ where: { companyId: a.companyId } })).map((x) => x.statut)).toEqual(["retire", "retire"]);
    expect((await a.agent.get("/v1/ag/besoins").expect(200)).body.termines).toHaveLength(1);
  });

  it("« Retirer ce chantier » (Greg, 5 décembre 2026) : un seul chantier sort, le total baisse d'autant ; le dernier se retire par « Retirer »", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const ba = (await confirmer(a.agent, [ARDOISE({ quantite: 2500, lieu: "Lannion (22300)" })]).expect(201)).body.besoins[0];
    await confirmer(a.agent, [ARDOISE({ quantite: 1200, lieu: "Paimpol (22500)" })]).expect(201);
    await confirmer(a.agent, [ARDOISE({ quantite: 300, lieu: "Tréguier (22220)" })]).expect(201);
    const ligne = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    expect(ligne.quantite.valeur).toBe(4000);
    // Chaque chantier a son identifiant (celui que « Retirer ce chantier » envoie).
    const [, ba2, ba3] = ligne.chantiers.map((c: { besoinId: string }) => ({ id: c.besoinId }));
    // Paimpol sort : 2 800, deux chantiers ; la ligne reste en cours, une seule.
    const v = (await a.agent.post(`/v1/ag/besoins/${ba2.id}/retrait-chantier`).set("idempotency-key", `k-rc-${cle()}`).expect(200)).body;
    expect(v).toMatchObject({ id: ba.id, etat: "confirme", quantite: { valeur: 2800 } });
    expect(v.chantiers.map((c: { lieu: string }) => c.lieu)).toEqual(["Lannion (22300)", "Tréguier (22220)"]);
    expect((await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: ba2.id } })).statut).toBe("retire");
    // Le PREMIER chantier peut sortir aussi : la ligne suit le chantier qui reste, même par l'ancien lien.
    const v2 = (await a.agent.post(`/v1/ag/besoins/${ba.id}/retrait-chantier`).set("idempotency-key", `k-rc-${cle()}`).expect(200)).body;
    expect(v2).toMatchObject({ id: ba3.id, quantite: { valeur: 300 } });
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body).toMatchObject({ id: ba3.id, quantite: { valeur: 300 } });
    const mes = (await a.agent.get("/v1/ag/besoins").expect(200)).body;
    expect(mes.enCours).toHaveLength(1);
    expect(mes.termines).toHaveLength(0);
    // Le dernier chantier ne se retire pas par ce bouton : « Retirer » retire le besoin.
    const dernier = await a.agent.post(`/v1/ag/besoins/${ba3.id}/retrait-chantier`).set("idempotency-key", `k-rc-${cle()}`);
    expect(dernier.status).toBe(409);
    expect(JSON.stringify(dernier.body)).toContain("utilise « Retirer »");
    // L'historique garde la trace de chaque chantier retiré.
    expect(await ctx.prisma.historiqueBesoinGroupeV1.count({ where: { besoinId: { in: [ba.id, ba2.id] }, type: "retire" } })).toBe(2);
  });

  it("une offre incomplète n'est jamais retenue ; aucune offre complète : « Aucune offre complète cette fois », puis la session suivante d'un toucher", async () => {
    const g = await admin();
    const { ref } = await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    const bb = (await confirmer(b.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    const s1 = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
    await a.agent.put(`/v1/ag/besoins/${ba.id}/invitations`).send({ supplierIds: [s1.id] }).expect(200);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte" } });
    await troisiemeArtisan(ctx.prisma, ba.id);
    await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200);
    // Des frais de livraison non dits ne valent jamais 0 : l'offre est incomplète.
    await deposer(lienDe("devis@breizh-negoce.test"), offre([{ referenceId: ref.id }], [900], { totalHt: 8640, livraison: { fraisParLivraisonHt: null, francoAPartirDeHt: null, retraitPossible: true, conditions: "" } })).expect(200);
    const vue = (await g.post(`/v1/admin/ag/sessions/${session.id}/fin-du-delai`).expect(200)).body;
    expect(vue.offres[0].analyse).toMatchObject({ complete: false, coutGlobalHt: null, manques: ["Frais de livraison manquants : 22300"] });
    expect(vue.proposee).toBeNull();
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/validation`).send({ offreId: vue.offres[0].id })).status).toBe(409);
    await g.post(`/v1/admin/ag/sessions/${session.id}/validation`).send({ offreId: null }).expect(200);
    const vb = (await b.agent.get(`/v1/ag/besoins/${bb.id}`).expect(200)).body;
    expect(vb.session).toMatchObject({ statut: "sans_offre", phrase: expect.stringContaining("Aucune offre complète cette fois"), peutPasserSuivante: true });
    await b.agent.post(`/v1/ag/besoins/${bb.id}/session-suivante`).expect(200);
    expect((await b.agent.get(`/v1/ag/besoins/${bb.id}`).expect(200)).body.session.statut).toBe("ouverte");
  });

  it("la relance à mi-délai part une fois, aux négoces silencieux seulement ; deux réponses du même établissement sont signalées", async () => {
    const g = await admin();
    const { ref } = await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const ba = (await confirmer(a.agent, [ARDOISE()]).expect(201)).body.besoins[0];
    await confirmer(b.agent, [ARDOISE()]).expect(201);
    const s1 = (await a.agent.post("/v1/suppliers").send({ name: "Agence Lannion", email: "lannion@breizh.test", specialites: [] }).expect(201)).body;
    const s2 = (await a.agent.post("/v1/suppliers").send({ name: "Agence Paimpol", email: "paimpol@breizh.test", specialites: [] }).expect(201)).body;
    const s3 = (await a.agent.post("/v1/suppliers").send({ name: "Négoce muet", email: "muet@negoce.test", specialites: [] }).expect(201)).body;
    await a.agent.put(`/v1/ag/besoins/${ba.id}/invitations`).send({ supplierIds: [s1.id, s2.id, s3.id] }).expect(200);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte" } });
    await troisiemeArtisan(ctx.prisma, ba.id);
    await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200);
    // Deux commerciaux du même établissement (même SIREN).
    await deposer(lienDe("lannion@breizh.test"), offre([{ referenceId: ref.id }], [900], { siret: "11122233300011" })).expect(200);
    await deposer(lienDe("paimpol@breizh.test"), offre([{ referenceId: ref.id }], [880], { siret: "11122233300029" })).expect(200);
    const avantRelance = ctx.emails.sent.length;
    await ctx.prisma.agSession.update({ where: { id: session.id }, data: { relanceLe: new Date(Date.now() - 1000) } });
    const cron = () => request(ctx.app.getHttpServer()).get("/v1/internal/achats-groupes-v1/rappels").set("authorization", "Bearer secret-de-la-tache");
    expect((await cron().expect(200)).body.sessions).toMatchObject({ relances: 1 });
    expect((await cron().expect(200)).body.sessions).toMatchObject({ relances: 0 });
    const relances = ctx.emails.sent.slice(avantRelance).filter((e) => e.subject.startsWith("Rappel"));
    expect(relances.map((e) => e.to)).toEqual(["muet@negoce.test"]);
    // Le lien de la relance est le même que celui d'origine.
    expect(lienDe("muet@negoce.test")).toBe(/\/negoce\/session\/([A-Za-z0-9_-]+)/.exec(ctx.emails.sent.find((e) => e.to === "muet@negoce.test")!.text)![1]);
    // SUIVI (Greg, 15 décembre 2026) : l'artisan voit l'état de CHACUN de ses négoces, et la cloche le prévient.
    const suivi = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session;
    expect(suivi).toMatchObject({ negocesConsultes: 3, offresRecues: 2, delaiJoursOuvres: 3 });
    expect(suivi.mesNegoces.map((n: { nom: string; etat: string; aRelancer: boolean }) => [n.nom, n.etat, n.aRelancer]).sort()).toEqual([
      ["Agence Lannion", "offre", false],
      ["Agence Paimpol", "offre", false],
      ["Négoce muet", "attente", true],
    ]);
    const cloche = async (companyId: string) => (await ctx.prisma.alerteCourte.findMany({ where: { companyId }, select: { titre: true, detail: true } })).map((x) => x.titre);
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026) : trois moments seulement (ajouté, envoyé, prix reçus) ; plus de cloche
    // « Première offre reçue » ni « Un négoce n'a pas encore répondu » (le suivi le dit, sur la fiche).
    expect(await cloche(a.companyId)).not.toEqual(expect.arrayContaining(["Première offre reçue"]));
    expect(await cloche(a.companyId)).not.toContain("Un négoce n'a pas encore répondu");
    // B n'a invité personne : il n'est pas prévenu des négoces de A (jamais un nom d'un autre artisan).
    expect(await cloche(b.companyId)).not.toContain("Un négoce n'a pas encore répondu");
    // Fin du délai : un seul message, le négoce muet « n'a pas répondu à temps ».
    await ctx.prisma.agSession.update({ where: { id: session.id }, data: { reponsesAvant: new Date(Date.now() - 1000) } });
    await cron().expect(200);
    await cron().expect(200);
    // Plus de cloche « Fin du délai de réponse » (27 décembre 2026) : le suivi de la fiche le dit, sans notification.
    expect(await ctx.prisma.alerteCourte.count({ where: { companyId: a.companyId, titre: "Fin du délai de réponse" } })).toBe(0);
    const fin = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session;
    expect(fin.mesNegoces.find((n: { nom: string }) => n.nom === "Négoce muet")).toMatchObject({ horsDelai: true, aRelancer: false });
    const vue = (await g.get(`/v1/admin/ag/sessions/${session.id}`).expect(200)).body;
    expect(vue.doublons).toHaveLength(1);
    expect(vue.doublons[0]).toHaveLength(2);
    const lannion = vue.offres.find((o: { negoce: string }) => o.negoce === "Agence Lannion");
    await g.post(`/v1/admin/ag/sessions/offres/${lannion.id}/ecart`).send({ raison: "Doublon : même établissement" }).expect(200);
    expect((await g.get(`/v1/admin/ag/sessions/${session.id}`).expect(200)).body.doublons).toEqual([]);
    // Le PDF de l'offre se lit dans l'admin.
    const pdf = await g.get(`/v1/admin/ag/sessions/offres/${lannion.id}/pdf`).expect(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
  });

  it("une famille en pause n'ouvre pas de nouvelle session ; les routes de l'admin sont réservées à l'admin", async () => {
    const g = await admin();
    const { ardoise } = await catalogue(g);
    await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: false }).expect(200);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    // Plus de famille Ardoise active : l'ardoise n'est plus au catalogue des sessions du 22 (le Bois l'est toujours).
    expect((await confirmer(a.agent, [ARDOISE()])).status).toBe(400);
    expect((await a.agent.get("/v1/admin/ag/sessions/catalogue")).status).toBe(403);
    expect((await a.agent.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Essai", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 })).status).toBe(403);
  });
});

it("publie une seule de deux familles concurrentes et conserve la participation quand le catalogue change", async () => {
  const g = await admin();
  const chemin = "/v1/admin/ag/sessions/familles";
  const attributs = { format: "32x22", origine: "espagne", qualite: "1" };
  const preparer = async (nom: string, uniteComparaison: string) => {
    const { id } = (await g.post(chemin).send({ metier: "roofing", nom, departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
    await g.post(`${chemin}/${id}/references`).send({ type: "ardoise", attributs, uniteComparaison }).expect(201);
    return id as string;
  };
  const premiere = await preparer("Ardoise au mille", "mille");
  const seconde = await preparer("Ardoise à la pièce", "piece");
  const activations = await Promise.all([premiere, seconde].map((id) => g.patch(`${chemin}/${id}`).send({ actif: true })));
  expect(activations.map((r) => r.status).sort()).toEqual([200, 409]);
  const [active, refusee] = activations[0]!.status === 200 ? [premiere, seconde] : [seconde, premiere];
  expect(activations.find((r) => r.status === 409)?.body.error.details.reason).toBe("catalogue_chevauchement");

  const a = await entreprise("a@toitures.fr", "Toitures A");
  const b = await entreprise("b@toitures.fr", "Toitures B");
  const demande = await confirmer(a.agent, [ARDOISE()]).expect(201);
  const id = demande.body.besoins[0].id;
  const avant = await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id }, include: { achat: true } });
  const ancienneCloture = new Date(avant.achat.ouvertJusquau.getTime() - 86_400_000).toISOString();
  await confirmer(b.agent, [ARDOISE({ achatId: avant.achatId, clotureAttendue: ancienneCloture })]).expect(409);
  expect(await ctx.prisma.besoinGroupeV1.count()).toBe(1);
  await g.patch(`${chemin}/${refusee}`).send({ departements: ["29"], actif: true }).expect(200);
  await g.patch(`${chemin}/${refusee}`).send({ departements: ["29", "22"] }).expect(409);
  await g.patch(`${chemin}/${active}`).send({ actif: false, rythmeJours: 7 }).expect(200);
  await g.patch(`${chemin}/${refusee}`).send({ departements: ["22", "29"] }).expect(200);
  const stale = await confirmer(b.agent, [ARDOISE({ achatId: avant.achatId })]).expect(409);
  expect(stale.body.error.details.reason).toBe("regroupement_modifie");
  const apres = await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id }, include: { achat: true } });
  expect(apres.achatId).toBe(avant.achatId);
  expect(apres.achat.ouvertJusquau).toEqual(avant.achat.ouvertJusquau);
  expect(await ctx.prisma.achatGroupeV1.count()).toBe(1);
});

it("ouvre le regroupement annoncé par le pilotage, sans créer de participant", async () => {
  const g = await admin();
  const { ardoise, ref } = await catalogue(g);
  const a = await entreprise("a@toitures.fr", "Toitures A");
  const route = "/v1/admin/ag/sessions/regroupements";
  const ouvrir = () => g.post(route).send({ referenceId: ref.id, departement: "22" });
  expect((await a.agent.get("/v1/ag/achats").expect(200)).body.achats).toEqual([]);
  await a.agent.post(route).send({ referenceId: ref.id, departement: "22" }).expect(403);
  await g.post(route).send({ referenceId: ref.id, departement: "29" }).expect(409);
  await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ misEnAvant: true }).expect(200);
  const premier = (await ouvrir().expect(200)).body;
  expect((await ouvrir().expect(200)).body).toEqual(premier);
  expect(await ctx.prisma.besoinGroupeV1.count()).toBe(0);
  const visibles = (await a.agent.get("/v1/ag/achats").expect(200)).body;
  expect(visibles.sessions[0]).toMatchObject({ id: ardoise.id, misEnAvant: true });
  expect(visibles.achats[0]).toMatchObject({ id: premier.id, ouvertJusquau: premier.clotureLe });
  await confirmer(a.agent, [ARDOISE({ achatId: premier.id, clotureAttendue: premier.clotureLe })]).expect(201);
  expect(await ctx.prisma.besoinGroupeV1.count({ where: { achatId: premier.id } })).toBe(1);
});

it("une modification en attente de la clôture relit la quantité désormais figée", async () => {
  const g = await admin();
  await catalogue(g);
  const a = await entreprise("a@toitures.fr", "Toitures A");
  const b = await entreprise("b@toitures.fr", "Toitures B");
  const demande = await confirmer(a.agent, [ARDOISE()]).expect(201);
  await confirmer(b.agent, [ARDOISE()]).expect(201);
  const id = demande.body.besoins[0].id;
  // Un négoce à consulter : sans lui, la session ne part chez personne et le besoin est reporté (25 décembre 2026).
  const negoce = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
  await a.agent.put(`/v1/ag/besoins/${id}/invitations`).send({ supplierIds: [negoce.id] }).expect(200);
  const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { departement: "22" } });
  await troisiemeArtisan(ctx.prisma, id);
  const attente = async (minimum: number) => {
    await vi.waitFor(async () => {
      const [row] = await ctx.prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
      `;
      expect(row?.total).toBeGreaterThanOrEqual(minimum);
    }, { timeout: 5000 });
  };
  const { close, edition } = await ctx.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-session:${session.familleId}:${session.departement}`}))`;
    const close = g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).then((r) => r);
    await attente(1);
    const edition = a.agent.post(`/v1/ag/besoins/${id}/quantite`).send({ quantite: 5100 }).then((r) => r);
    await attente(2);
    return { close, edition };
  }, { timeout: 15000 });
  expect((await close).body.etat).toBe("consultation");
  const refus = await edition;
  expect(refus.status).toBe(409);
  expect(refus.body.error.details.reason).toBe("session_close");
  expect(Number((await ctx.prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id } })).quantite)).toBe(4800);
});

describe("le calendrier en ligne (Greg, 19 décembre 2026)", () => {
  it("une session ouverte dans la pause des fêtes passe au premier jour ouvré après ; l'été, 18 h à Paris ; l'artisan voit la vraie date", async () => {
    const g = await admin();
    const { ardoise } = await catalogue(g);
    const fetes = await ctx.prisma.agSession.create({ data: { familleId: ardoise.id, departement: "22", clotureLe: new Date("2027-12-28T17:00:00Z"), minimumArtisans: 3 } });
    const ete = await ctx.prisma.agSession.create({ data: { familleId: ardoise.id, departement: "29", clotureLe: new Date("2027-07-15T17:00:00Z"), minimumArtisans: 3 } });
    await g.get("/v1/admin/ag/sessions").expect(200);
    // 28 déc. 2027 dans la pause → lundi 3 janvier 2028 (1er et 2 : férié et dimanche), 18 h à Paris.
    expect((await ctx.prisma.agSession.findUniqueOrThrow({ where: { id: fetes.id } })).clotureLe.toISOString()).toBe("2028-01-03T17:00:00.000Z");
    // L'été : 18 h à Paris, soit 16 h UTC (avant : 17 h UTC, 19 h à Paris).
    expect((await ctx.prisma.agSession.findUniqueOrThrow({ where: { id: ete.id } })).clotureLe.toISOString()).toBe("2027-07-15T16:00:00.000Z");
    // La pause se règle dans l'admin.
    const r = (await g.put("/v1/admin/ag/sessions/reglages").send({ delaiNegocesJoursOuvres: 3, maxNegoces: 8, pauseFetes: { active: true, du: "12-20", au: "01-03" } }).expect(200)).body;
    expect(r.pauseFetes ?? (await g.get("/v1/admin/ag/sessions/catalogue").expect(200)).body.reglages.pauseFetes).toEqual({ active: true, du: "12-20", au: "01-03" });
  });
});

describe("3 artisans distincts, un négoce n'en est jamais un, les réponses partielles (Greg, 26 décembre 2026)", () => {
  const publier = async (e: { agent: Agent }, b: Record<string, unknown> = {}) => (await confirmer(e.agent, [ARDOISE(b)]).expect(201)).body.besoins[0];
  const negoce = async (e: { agent: Agent }, besoinId: string, name: string, email: string) => {
    const s = (await e.agent.post("/v1/suppliers").send({ name, email, specialites: [] }).expect(201)).body;
    return e.agent.put(`/v1/ag/besoins/${besoinId}/invitations`).send({ supplierIds: [s.id] });
  };
  const session = () => ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte", famille: { nom: "Ardoise" } } });

  it("trois comptes de la même entreprise ne font qu'un artisan : la session n'est pas groupée ; avec trois vrais artisans, elle part", async () => {
    const g = await admin();
    await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur.fr", "Couvreur B");
    const c = await entreprise("c@toits-bis.fr", "Toitures A bis");
    // A et C : deux établissements de la même entreprise (même SIREN).
    await ctx.prisma.company.update({ where: { id: a.companyId }, data: { siret: "11122233300011" } });
    await ctx.prisma.company.update({ where: { id: c.companyId }, data: { siret: "11122233300029" } });
    const ba = await publier(a);
    await publier(b);
    await publier(c);
    await negoce(a, ba.id, "Négoce Breizh", "devis@breizh-negoce.test").then((r) => expect(r.status).toBe(200));
    expect((await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session).toMatchObject({ artisans: 2, minimum: 3 });
    expect((await g.post(`/v1/admin/ag/sessions/${(await session()).id}/cloture`).expect(200)).body.etat).toBe("reportee");
    expect(await ctx.prisma.agConsultation.count()).toBe(0);
    // Chacun peut envoyer sa part seule : l'e-mail le dit.
    expect(ctx.emails.lastTo("a@toitures.fr")?.text).toMatch(/envoyer ta part/);
    const d = await entreprise("d@troisieme.fr", "Couvreur D");
    await publier(d);
    expect((await g.post(`/v1/admin/ag/sessions/${(await session()).id}/cloture`).expect(200)).body.etat).toBe("consultation");
  });

  it("un négoce qui est un artisan du groupe n'est jamais consulté, sans dire qui participe ; son offre au SIRET d'un artisan est écartée", async () => {
    const g = await admin();
    const { ref } = await catalogue(g);
    const a = await entreprise("a@toitures.fr", "Toitures A");
    const b = await entreprise("b@couvreur-breizh.fr", "Couvreur B");
    const c = await entreprise("c@toits.fr", "Couvreur C");
    await ctx.prisma.company.update({ where: { id: b.companyId }, data: { siret: "11122233300011" } });
    const ba = await publier(a);
    const bb = await publier(b);
    const bc = await publier(c);
    // Son propre domaine : refusé tout de suite, avec la phrase.
    const soi = await negoce(b, bb.id, "Moi", "devis@couvreur-breizh.fr");
    expect(soi.status).toBe(400);
    expect(JSON.stringify(soi.body)).toContain("un négoce invité ne peut pas être un artisan du groupé");
    // A invite l'adresse de B sans le savoir : accepté sans un mot (l'anonymat), puis écarté à la clôture.
    expect((await negoce(a, ba.id, "Dépôt B", "commande@couvreur-breizh.fr")).status).toBe(200);
    expect((await negoce(c, bc.id, "Négoce Breizh", "devis@breizh-negoce.test")).status).toBe(200);
    const s = await session();
    await g.post(`/v1/admin/ag/sessions/${s.id}/cloture`).expect(200);
    expect((await ctx.prisma.agConsultation.findMany()).map((x) => x.email)).toEqual(["devis@breizh-negoce.test"]);
    expect(ctx.emails.sent.some((m) => m.to === "commande@couvreur-breizh.fr")).toBe(false);
    const vue = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body;
    expect(vue.session.mesNegoces).toMatchObject([{ nom: "Dépôt B", etat: "non_consulte" }]);
    expect(JSON.stringify(vue)).not.toContain("Couvreur B");
    // L'offre arrive au SIRET de B : gardée, mais écartée ; seul l'admin lit pourquoi.
    await deposer(lienDe("devis@breizh-negoce.test"), offre([{ referenceId: ref.id }], [900], { siret: "11122233300011" })).expect(200);
    const admin1 = (await g.post(`/v1/admin/ag/sessions/${s.id}/fin-du-delai`).expect(200)).body;
    expect(admin1.proposee).toBeNull();
  });

  it("aucune offre complète : l'artisan voit la réponse de SON négoce, marquée partielle ; les autres ne la voient pas", async () => {
    const g = await admin();
    const { ref } = await catalogue(g);
    const [a, b, c] = [await entreprise("a@toitures.fr", "Toitures A"), await entreprise("b@couvreur.fr", "Couvreur B"), await entreprise("c@toits.fr", "Couvreur C")];
    const ba = await publier(a);
    const bb = await publier(b);
    await publier(c);
    await negoce(a, ba.id, "Négoce Breizh", "devis@breizh-negoce.test");
    const s = await session();
    await g.post(`/v1/admin/ag/sessions/${s.id}/cloture`).expect(200);
    await deposer(lienDe("devis@breizh-negoce.test"), offre([{ referenceId: ref.id }], [900], { livraison: { fraisParLivraisonHt: null, francoAPartirDeHt: null, retraitPossible: true, conditions: "" } })).expect(200);
    await g.post(`/v1/admin/ag/sessions/${s.id}/fin-du-delai`).expect(200);
    await g.post(`/v1/admin/ag/sessions/${s.id}/validation`).send({ offreId: null }).expect(200);
    const va = (await a.agent.get(`/v1/ag/besoins/${ba.id}`).expect(200)).body.session;
    expect(va.statut).toBe("sans_offre");
    expect(va.reponsesNegoces).toMatchObject([{ nom: "Négoce Breizh", partielle: true, manques: ["Livraison à voir avec lui"], offre: { lignes: [{ quantite: 4.8, prixUnitaireHt: 900 }] } }]);
    // Greg, 27 décembre 2026 (« avertir sans imposer ») : une réponse partielle se commande quand même. Avant : refusée.
    const dans10 = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await a.agent.post(`/v1/ag/besoins/${ba.id}/commander`).send({ chez: "Négoce Breizh", livraisonSouhaitee: dans10 }).expect(200);
    expect(ctx.emails.sent.filter((e) => e.to === "devis@breizh-negoce.test" && /^Bon de commande de /.test(e.subject))).toHaveLength(1);
    const vb = (await b.agent.get(`/v1/ag/besoins/${bb.id}`).expect(200)).body;
    expect(vb.session.reponsesNegoces).toEqual([]);
    expect(JSON.stringify(vb)).not.toContain("Négoce Breizh");
  });
});

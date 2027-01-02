/**
 * RECETTE « NÉGOCE » DU 25 DÉCEMBRE 2026 : les défauts trouvés par le testeur négoce, chacun avec sa preuve.
 * 1) une « version corrigée » (autre fichier) envoyée dans la minute n'est plus jetée ; le même fichier, lui, ne part qu'une fois ;
 * 2) le lien du premier e-mail reste valable après une relance et après une commande ; la page dit l'état de la demande ;
 * 4) chaque e-mail à un négoce porte son vrai lien « Ne plus recevoir ces e-mails », jamais `/compte` (réglages de l'artisan) ;
 * 5) groupé : le devis PDF part en morceaux, la taille se dit clairement ;
 * 6) groupé : accusé de réception « Offre bien reçue », et l'offre se relit après le délai.
 */
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { miseEnPage } from "../src/platform/email/mise-en-page.js";
import { doubleAuthentification } from "./support/admin.js";
import { ARDOISE, LITEAU, SIRET_ARTISAN, couvreurAvecListe, mailsVers, troisiemeArtisan } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const VARS = ["SIRETS_DE_TEST", "GROUPE", "ZONES_ACTIVES", "CRON_SECRET", "EMAIL_DOMAINE", "ACHATS_GROUPES_V1", "GROUPE_ADMINS", "MODE_REGROUPEMENT"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.SIRETS_DE_TEST = SIRET_ARTISAN;
  process.env.ZONES_ACTIVES = "22";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  process.env.ACHATS_GROUPES_V1 = "on";
  process.env.GROUPE_ADMINS = "greg@mobiiz.test";
  process.env.MODE_REGROUPEMENT = "mois";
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

const SITE = "https://test.mobiiz.fr";
const publique = () => request(ctx.app.getHttpServer());
const pdf = (mot: string) => Buffer.from(`%PDF-1.4\n% ${mot}\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n`);
const lien = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)?.[1] ?? null;
/** Le pied tel qu'il part : le lien du pied et l'en-tête de désinscription. */
const pied = (m: (typeof ctx.emails.sent)[number]) => {
  const p = miseEnPage(m, SITE);
  return { texte: p.text, html: p.html ?? "", entete: p.headers["List-Unsubscribe"] ?? "" };
};
const sansCompteArtisan = (m: (typeof ctx.emails.sent)[number]) => {
  const p = pied(m);
  expect(p.entete, m.subject).toMatch(/\/negoce\/(opposition|desabonner)\//);
  expect(p.texte, m.subject).toMatch(/Ne plus recevoir ces e-mails : \S+\/negoce\/(opposition|desabonner)\//);
  expect(`${p.texte}${p.html}${p.entete}`, m.subject).not.toContain(`${SITE}/compte`);
  expect(`${p.texte}${p.html}`, m.subject).not.toMatch(/Gérer (tes|vos) e-mails/);
};

async function demandeEnvoyee() {
  const a = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", [
    { libelle: ARDOISE, quantite: "1000", unite: "pièces" },
    { libelle: LITEAU, quantite: "100", unite: "m" },
  ]);
  const envoi = (
    await a.agent
      .post(`/v1/projects/${a.projectId}/demandes-perso`)
      .send({ but: "chiffrer", accord: true, articles: a.articles, negoces: [{ nom: "Négoce B", email: "b@negoce.fr" }, { nom: "Négoce C", email: "c@negoce.fr" }] })
      .expect(201)
  ).body;
  return { a, demandeId: envoi.id as string, destinataires: envoi.destinataires as { id: string; nom: string }[] };
}
/** La relance à mi-délai, jouée par la tâche (date de besoin à 4 jours, tâche au 3e jour). */
async function relancer(demandeId: string) {
  const r = await ctx.prisma.priceRequestRecipient.findFirstOrThrow({ where: { priceRequestId: demandeId, supplier: { email: "b@negoce.fr" } } });
  await ctx.prisma.priceRequest.update({ where: { id: demandeId }, data: { dueDate: new Date(r.sentAt!.getTime() + 4 * 86_400_000) } });
  const mi = new Date(r.sentAt!.getTime() + 3 * 86_400_000);
  return { r, mi, tache: (await publique().get(`/v1/internal/demandes-perso?maintenant=${encodeURIComponent(mi.toISOString())}`).set("authorization", "Bearer secret-de-la-tache").expect(200)).body as { relances: number } };
}

describe("la demande simple, côté négoce", () => {
  it("1. une version corrigée (autre fichier) envoyée dans la minute arrive chez l'artisan ; le même fichier renvoyé ne part qu'une fois", async () => {
    const { a } = await demandeEnvoyee();
    const jeton = lien(mailsVers(ctx, "b@negoce.fr")[0]!.text)!;
    const deposer = (contenu: Buffer, nom: string) => publique().post(`/v1/public/chiffrer/${jeton}/devis`).attach("devis", contenu, { filename: nom, contentType: "application/pdf" }).expect(200);
    expect((await deposer(pdf("premier"), "Devis 118.pdf")).body).toMatchObject({ fait: true, deja: false });
    // Le double clic : le MÊME fichier, tout de suite. Rien de plus n'est rangé.
    expect((await deposer(pdf("premier"), "Devis 118.pdf")).body).toEqual({ fait: true, deja: true });
    // La version corrigée : un AUTRE fichier, moins de 60 secondes après. Avant : jetée, l'écran disait « Devis envoyé ».
    expect((await deposer(pdf("corrigé"), "Devis 118 corrigé.pdf")).body).toMatchObject({ fait: true, deja: false });
    const recus = await ctx.prisma.emailRecuArtisan.findMany({ where: { companyId: a.companyId }, include: { fichiers: true }, orderBy: { createdAt: "asc" } });
    expect(recus.flatMap((r) => r.fichiers.map((f) => f.nom)).sort()).toEqual(["Devis 118 corrigé.pdf", "Devis 118.pdf"]);
    // Deux accusés (un par fichier réellement arrivé), pas trois.
    expect(mailsVers(ctx, "b@negoce.fr").filter((m) => m.subject.startsWith("Devis bien reçu"))).toHaveLength(2);
    // Rejeu du 25 décembre 2026 : la page redit au négoce le fichier envoyé (le dernier) et sa date.
    expect((await publique().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body.devis).toMatchObject({ depose: true, nom: "Devis 118 corrigé.pdf", le: expect.any(String) });
    // Et le même fichier corrigé rejoué par le réseau : toujours une seule fois.
    expect((await deposer(pdf("corrigé"), "Devis 118 corrigé.pdf")).body).toEqual({ fait: true, deja: true });
    expect(await ctx.prisma.emailRecuArtisan.count({ where: { companyId: a.companyId } })).toBe(2);
  });

  it("2. le lien du premier e-mail reste valable après une relance, puis après la commande ; la page dit l'état ; rien n'est gardé en clair", async () => {
    const { a, demandeId, destinataires } = await demandeEnvoyee();
    const premierB = lien(mailsVers(ctx, "b@negoce.fr")[0]!.text)!;
    const premierC = lien(mailsVers(ctx, "c@negoce.fr")[0]!.text)!;
    // La relance à mi-délai : un nouveau lien part ; l'ancien ouvre toujours la même demande.
    const { r, tache } = await relancer(demandeId);
    expect(tache.relances).toBe(2);
    const relanceB = lien(mailsVers(ctx, "b@negoce.fr").at(-1)!.text)!;
    expect(relanceB).not.toBe(premierB);
    // 7 bis : la relance joint le PDF de la demande, comme le premier e-mail, et l'artisan voit la date de la relance.
    const mailRelance = mailsVers(ctx, "b@negoce.fr").at(-1)!;
    expect(mailRelance.attachments?.length).toBe(1);
    expect(mailRelance.attachments![0]!.contentType).toBe("application/pdf");
    expect(Buffer.from(mailRelance.attachments![0]!.contentBase64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    const vue = (await a.agent.get(`/v1/demandes-perso/${demandeId}`).expect(200)).body as { destinataires: { nom: string; statut: string; relanceLe: string | null }[] };
    for (const x of vue.destinataires) expect(x, x.nom).toMatchObject({ statut: "relance", relanceLe: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
    expect((await publique().get(`/v1/public/chiffrer/${premierB}`).expect(200)).body).toMatchObject({ negoce: "Négoce B", etat: "a_chiffrer", attribuee: false });
    expect((await publique().get(`/v1/public/chiffrer/${relanceB}`).expect(200)).body).toMatchObject({ negoce: "Négoce B" });
    // B dépose son devis par l'ANCIEN lien (transféré au collègue qui chiffre), l'artisan commande chez lui.
    await publique().post(`/v1/public/chiffrer/${premierB}/devis`).attach("devis", pdf("devis B"), { filename: "Devis B.pdf", contentType: "application/pdf" }).expect(200);
    await a.agent.post(`/v1/demandes-perso/${demandeId}/commander`).send({ recipientId: destinataires.find((x) => x.nom === "Négoce B")!.id }).expect(200);
    const bon = mailsVers(ctx, "b@negoce.fr").at(-1)!;
    expect(bon.subject).toMatch(/^Bon de commande/);
    // Le négoce retenu : son ancien lien, celui de la relance et celui du bon montrent tous SA commande.
    for (const j of [premierB, relanceB, lien(bon.text)!]) {
      const page = (await publique().get(`/v1/public/chiffrer/${j}`).expect(200)).body;
      expect(page).toMatchObject({ negoce: "Négoce B", etat: "commande", attribuee: false, commande: { suivi: "recue" } });
    }
    // Il confirme par l'ancien lien.
    await publique().post(`/v1/public/chiffrer/${premierB}/confirmer`).expect(200);
    // L'autre négoce : sa page dit que la demande est close, jamais chez qui ni à quel prix.
    const autre = (await publique().get(`/v1/public/chiffrer/${premierC}`).expect(200)).body;
    expect(autre).toMatchObject({ negoce: "Négoce C", attribuee: true, commande: null });
    expect(JSON.stringify(autre)).not.toContain("Négoce B");
    // La sécurité : seules des empreintes sont en base ; un faux lien reste introuvable.
    const enBase = await ctx.prisma.priceRequestRecipient.findUniqueOrThrow({ where: { id: r.id } });
    expect(enBase.anciensJetonsHash.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(enBase)).not.toContain(premierB);
    expect(JSON.stringify(enBase)).not.toContain(relanceB);
    for (const h of [enBase.tokenHash!, ...enBase.anciensJetonsHash]) expect(h).toMatch(/^[0-9a-f]{64}$/);
    await publique().get(`/v1/public/chiffrer/${premierB.slice(0, -4)}AAAA`).expect(404);
    // Le lien d'un négoce n'ouvre jamais la page d'un autre.
    expect((await publique().get(`/v1/public/chiffrer/${premierC}`).expect(200)).body.negoce).toBe("Négoce C");
  });

  it("REVENIR SUR UN REFUS (Greg, 26 décembre 2026) : possible tant que la demande n'est pas close ; l'offre non retenue reçoit un avis neutre", async () => {
    const { a, demandeId, destinataires } = await demandeEnvoyee();
    const jB = lien(mailsVers(ctx, "b@negoce.fr")[0]!.text)!;
    const jC = lien(mailsVers(ctx, "c@negoce.fr")[0]!.text)!;
    await publique().post(`/v1/public/chiffrer/${jC}/refuser`).send({ motif: "Rupture" }).expect(200);
    expect((await publique().get(`/v1/public/chiffrer/${jC}`).expect(200)).body.refusMotif).toBe("Rupture");
    await publique().post(`/v1/public/chiffrer/${jC}/reprendre`).expect(200);
    expect((await publique().get(`/v1/public/chiffrer/${jC}`).expect(200)).body.refusMotif ?? null).toBeNull();
    const depot = (j: string, nom: string) => publique().post(`/v1/public/chiffrer/${j}/devis`).attach("devis", pdf(nom), { filename: `${nom}.pdf`, contentType: "application/pdf" });
    await depot(jB, "devis B").expect(200);
    await depot(jC, "devis C").expect(200);
    ctx.emails.sent.length = 0;
    await a.agent.post(`/v1/demandes-perso/${demandeId}/commander`).send({ recipientId: destinataires.find((x) => x.nom === "Négoce B")!.id }).expect(200);
    const avis = mailsVers(ctx, "c@negoce.fr");
    expect(avis).toHaveLength(1);
    expect(avis[0]!.text).toContain("Votre offre n'a pas été retenue pour cette demande.");
    expect(avis[0]!.text).not.toMatch(/€|Négoce B|b@negoce|moins on paie/);
    // Demande close : ni reprise, ni nouveau devis.
    expect((await publique().post(`/v1/public/chiffrer/${jC}/reprendre`)).status).toBe(409);
    expect((await depot(jC, "devis C2")).body.error.details).toMatchObject({ reason: "demande_close" });
  });

  it("4. relance, « Devis bien reçu », réponse à une question, bon de commande, « prévenir les autres » : le vrai lien du négoce, jamais /compte", async () => {
    const { a, demandeId, destinataires } = await demandeEnvoyee();
    const jB = lien(mailsVers(ctx, "b@negoce.fr")[0]!.text)!;
    const jC = lien(mailsVers(ctx, "c@negoce.fr")[0]!.text)!;
    // La question de C et la réponse de l'artisan.
    await publique().post(`/v1/public/chiffrer/${jC}/precision`).send({ question: "Les liteaux : classe 2 ou classe 4 ?" }).expect(200);
    const c = destinataires.find((x) => x.nom === "Négoce C")!;
    await a.agent.post(`/v1/price-request-recipients/${c.id}/precision`).send({ reponse: "Classe 4." }).expect(200);
    // La relance (les deux se taisent encore).
    await relancer(demandeId);
    // Le devis de B, la commande, « prévenir les autres ».
    await publique().post(`/v1/public/chiffrer/${jB}/devis`).attach("devis", pdf("devis B"), { filename: "Devis B.pdf", contentType: "application/pdf" }).expect(200);
    await a.agent.post(`/v1/demandes-perso/${demandeId}/commander`).send({ recipientId: destinataires.find((x) => x.nom === "Négoce B")!.id }).expect(200);
    await a.agent.post(`/v1/demandes-perso/${demandeId}/prevenir-autres`).send({ prevenir: true });
    // « Votre offre n'a pas été retenue » (26 décembre 2026) ne va qu'à qui a fait une offre : C n'a rien chiffré.
    expect(ctx.emails.sent.filter((m) => m.text.includes("Votre offre n'a pas été retenue"))).toHaveLength(0);
    expect(mailsVers(ctx, "c@negoce.fr").at(-1)!.text).toContain("ma demande de prix est close");
    const versNegoces = ctx.emails.sent.filter((m) => /@negoce\.fr$/.test(m.to));
    const sujets = versNegoces.map((m) => m.subject).join(" | ");
    expect(sujets).toMatch(/Devis bien reçu/);
    expect(sujets).toMatch(/Réponse à votre question/);
    expect(sujets).toMatch(/Bon de commande/);
    expect(versNegoces.length, sujets).toBeGreaterThanOrEqual(7);
    for (const m of versNegoces) sansCompteArtisan(m);
    // Le bon de commande part toujours (transactionnel) et garde sa pièce jointe.
    const bon = versNegoces.find((m) => m.subject.startsWith("Bon de commande"))!;
    expect(bon.mustDeliver).toBe(true);
    expect(bon.attachments).toHaveLength(1);
    // Un e-mail à un négoce sans aucun lien écrit ne retombe jamais sur les réglages de l'artisan.
    const nu = pied({ to: "x@negoce.fr", subject: "Essai", text: "Bonjour,\n\nVotre offre.", negoce: true });
    expect(`${nu.texte}${nu.html}${nu.entete}`).not.toContain(`${SITE}/compte`);
    expect(nu.texte).toContain("Gérer vos e-mails");
  });
});

/* ------------------------------------------------------------------------------------------------ le groupé */

const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ADRESSE = "12 rue du Port, 22300 Lannion";
let compteur = 0;
const cle = () => `cle-recette-negoce-${Date.now()}-${compteur++}`;

async function entreprise(email: string, nom: string) {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: nom, address: ADRESSE, siret: SIRET_ARTISAN, phone: null, email: null }).expect(200);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date(Date.now() - 60_000) } });
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  await agent.post("/v1/ag/habilitation").send({ role: "dirigeant" }).expect(200);
  return { agent, companyId };
}
const besoin = (quantite: number) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite, unite: "piece", reception: "livraison", lieu: ADRESSE, dateBesoin: jour(30) });
const confirmer = (agent: Agent, quantite: number) => agent.post("/v1/ag/besoins").send({ besoins: [besoin(quantite)], confirmation: true, cleIdempotence: cle() }).expect(201);

/** Une session en consultation, un négoce invité sans compte : son lien, la référence, l'admin. */
async function consultation() {
  const g = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
  await doubleAuthentification(ctx, g, "greg@mobiiz.test");
  const famille = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
  const ref = (await g.post(`/v1/admin/ag/sessions/familles/${famille.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201)).body;
  await g.patch(`/v1/admin/ag/sessions/familles/${famille.id}`).send({ actif: true }).expect(200);
  const a = await entreprise("a@toitures.fr", "Toitures A");
  const b = await entreprise("b@couvreur.fr", "Couvreur B");
  const ba = (await confirmer(a.agent, 4800)).body.besoins[0];
  await confirmer(b.agent, 2000);
  await troisiemeArtisan(ctx.prisma, ba.id);
  const s = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
  await a.agent.put(`/v1/ag/besoins/${ba.id}/invitations`).send({ supplierIds: [s.id] }).expect(200);
  const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { statut: "ouverte" } });
  await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200);
  const m = /\/negoce\/session\/([A-Za-z0-9_-]+)/.exec(ctx.emails.lastTo("devis@breizh-negoce.test")!.text)!;
  return { g, session, ref: ref as { id: string }, jeton: m[1]! };
}
const offre = (referenceId: string, prix: number) => ({
  siret: "12345678900011",
  lignes: [{ referenceId, prixUnitaireHt: prix, conditionnement: "palette", disponibilite: "stock", delaiJours: null }],
  livraison: { fraisParCodePostal: { "22300": 50 }, villeDepot: "Guingamp", francoAPartirDeHt: null, retraitPossible: true, conditions: "Sous 5 jours" },
  validiteJusquau: jour(45),
  totalHt: null,
  applicableIndividuellement: false,
  confirmeConforme: true,
});

describe("la demande groupée, côté négoce", () => {
  it("4. consultation et relance d'un négoce invité SANS compte : le lien d'opposition, jamais /compte ; une adresse opposée n'a plus de compte", async () => {
    const { g, session } = await consultation();
    await g.post(`/v1/admin/ag/sessions/${session.id}/relance`).expect(200);
    const mails = mailsVers(ctx, "devis@breizh-negoce.test");
    expect(mails.map((m) => m.subject.startsWith("Rappel"))).toEqual([false, true]);
    for (const m of mails) sansCompteArtisan(m);
    // Le compte nu qui porte le lien : jamais inscrit, aucun e-mail d'invitation.
    expect(await ctx.prisma.compteNegoce.findUnique({ where: { email: "devis@breizh-negoce.test" } })).toMatchObject({ enseigne: "Négoce Breizh", inscritLe: null, invitationLe: null });
  });

  it("5. le devis PDF part en morceaux (7 Mo), recollé à l'octet près ; la taille et le format se disent clairement, jamais une erreur 500", async () => {
    const { ref, jeton } = await consultation();
    const gros = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(7 * 1024 * 1024, 0x41), Buffer.from("\n%%EOF\n")]);
    const MORCEAU = 3 * 1024 * 1024;
    const envoi = "envoi-recette-0001";
    const morceaux = Math.ceil(gros.length / MORCEAU);
    for (let rang = 0; rang < morceaux; rang++)
      await publique().post(`/v1/negoce-session/${jeton}/morceau`).field("envoi", envoi).field("rang", String(rang)).attach("morceau", gros.subarray(rang * MORCEAU, (rang + 1) * MORCEAU), "morceau").expect(200);
    // Il manque un morceau : message clair, rien d'enregistré.
    const incomplet = await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 900))).field("envoi", envoi).field("morceaux", String(morceaux + 1)).field("nom", "Devis Breizh n°12.pdf");
    expect(incomplet.status).toBe(400);
    expect(incomplet.body.error.details).toMatchObject({ reason: "envoi_incomplet" });
    const page = (await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 900))).field("envoi", envoi).field("morceaux", String(morceaux)).field("nom", "Devis Breizh n°12.pdf").expect(200)).body;
    expect(page.offre).toMatchObject({ pdfNom: "Devis Breizh n°12.pdf", deposeLe: expect.any(String) });
    const enBase = await ctx.prisma.agOffre.findFirstOrThrow();
    expect(Buffer.from(enBase.pdf).equals(gros)).toBe(true);
    expect(await ctx.prisma.agOffreMorceau.count()).toBe(0);
    // Trop lourd (11 Mo en morceaux) : « Fichier trop lourd : 10 Mo maximum », jamais « Erreur 500 » ni un refus muet.
    const trop = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(11 * 1024 * 1024, 0x42)]);
    const n = Math.ceil(trop.length / MORCEAU);
    for (let rang = 0; rang < n; rang++)
      await publique().post(`/v1/negoce-session/${jeton}/morceau`).field("envoi", "envoi-recette-0002").field("rang", String(rang)).attach("morceau", trop.subarray(rang * MORCEAU, (rang + 1) * MORCEAU), "morceau").expect(200);
    const refus = await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 900))).field("envoi", "envoi-recette-0002").field("morceaux", String(n)).field("nom", "gros.pdf");
    expect(refus.status).toBe(400);
    expect(refus.body.error.details).toMatchObject({ reason: "pdf_trop_lourd", message: expect.stringContaining("10 Mo maximum") });
    // Un rang hors limite : le même message.
    const horsLimite = await publique().post(`/v1/negoce-session/${jeton}/morceau`).field("envoi", "envoi-recette-0003").field("rang", "4").attach("morceau", Buffer.alloc(10), "morceau");
    expect(horsLimite.status).toBe(400);
    expect(horsLimite.body.error.details).toMatchObject({ reason: "pdf_trop_lourd" });
    // Un fichier qui n'est pas un PDF : le format, pas la taille.
    const faux = await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 900))).attach("pdf", Buffer.from("pas un pdf"), "devis.pdf");
    expect(faux.status).toBe(400);
    expect(faux.body.error.details).toMatchObject({ reason: "pdf_invalide", message: expect.stringContaining("PDF") });
    // L'offre déjà enregistrée n'a pas bougé.
    expect(Buffer.from((await ctx.prisma.agOffre.findFirstOrThrow()).pdf).length).toBe(gros.length);
  });

  it("REVENIR SUR UN REFUS dans un groupé (Greg, 26 décembre 2026) : possible jusqu'au délai, plus après", async () => {
    const { session, jeton } = await consultation();
    await publique().post(`/v1/negoce-session/${jeton}/refus`).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await publique().get(`/v1/negoce-session/${jeton}`).expect(200)).body).toMatchObject({ refuse: true, repriseOuverte: true });
    expect((await publique().post(`/v1/negoce-session/${jeton}/reprendre`).expect(200)).body).toMatchObject({ refuse: false, ouverte: true });
    await publique().post(`/v1/negoce-session/${jeton}/refus`);
    await ctx.prisma.agSession.update({ where: { id: session.id }, data: { reponsesAvant: new Date("2020-01-01T00:00:00.000Z") } });
    const tard = await publique().post(`/v1/negoce-session/${jeton}/reprendre`);
    expect(tard.status).toBe(409);
    expect(tard.body.error.details.reason).toBe("delai_passe");
  });

  it("6. « Offre bien reçue » : un accusé à chaque dépôt, avec le vrai lien stop ; après le délai, l'offre se relit sur la page", async () => {
    const { g, session, ref, jeton } = await consultation();
    const avantDepot = ctx.emails.sent.length;
    await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 900))).attach("pdf", pdf("offre"), "devis.pdf").expect(200);
    const accuses = () => ctx.emails.sent.slice(avantDepot).filter((m) => m.to === "devis@breizh-negoce.test" && m.subject.startsWith("Offre bien reçue"));
    expect(accuses()).toHaveLength(1);
    expect(accuses()[0]!.text).toContain("est bien enregistrée");
    expect(accuses()[0]!.text).toContain(`/negoce/session/${jeton}`);
    // Jamais un prix, un artisan ni un autre négoce dans l'accusé.
    expect(accuses()[0]!.text).not.toMatch(/900|Toitures A|Couvreur B/);
    sansCompteArtisan(accuses()[0]!);
    // Une mise à jour : un second accusé, qui le dit.
    await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 880))).expect(200);
    expect(accuses()).toHaveLength(2);
    expect(accuses()[1]!.text).toContain("mise à jour");
    // Après le délai : la page n'est plus ouverte, mais elle rend l'offre et sa date (« Votre offre a bien été reçue le … »).
    await g.post(`/v1/admin/ag/sessions/${session.id}/fin-du-delai`).expect(200);
    const page = (await publique().get(`/v1/negoce-session/${jeton}`).expect(200)).body;
    expect(page).toMatchObject({ ouverte: false, refuse: false, offre: { deposeLe: expect.any(String), pdfNom: "devis.pdf", lignes: [{ prixUnitaireHt: 880 }] } });
    // Et plus aucun dépôt ne passe (un refus se reprend jusqu'au délai, 26 décembre 2026).
    const tard = await publique().post(`/v1/negoce-session/${jeton}`).field("offre", JSON.stringify(offre(ref.id, 700)));
    expect(tard.status).toBe(409);
    expect(tard.body.error.details).toMatchObject({ reason: "delai_passe" });
  });
});

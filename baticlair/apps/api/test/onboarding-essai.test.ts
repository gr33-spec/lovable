import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PHRASE_IDENTITE_A_CONFIRMER, PHRASE_POURQUOI_SIRET } from "@baticlair/domain";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, WEB_ORIGIN, type TestContext } from "./support/test-app.js";

/**
 * LE NOUVEL ONBOARDING « ESSAIE D'ABORD » (Greg, 19 novembre 2026) : carte, département, métier, e-mail et portable ; le
 * SIRET seulement au moment d'envoyer aux négoces, de commander ou de grouper, et l'entreprise confirmée avant que rien ne
 * parte. Les comptes d'avant ne sont pas touchés : aucune de ces règles ne s'applique à eux.
 */
let ctx: TestContext;
const VARS = ["GROUPE_ADMINS", "ACHATS_GROUPES_V1"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE_ADMINS = "greg@example.fr";
  process.env.ACHATS_GROUPES_V1 = "on";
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

const SIRET = "73282932000074";

/** L'onboarding tel que le site l'envoie : un compte sans nom ni mot de passe choisi, puis l'entreprise « essai ». */
async function essai(email: string, metier = "roofing", departement = "22") {
  const agent = request.agent(ctx.app.getHttpServer());
  const r = await agent.post("/v1/auth/sign-up/email").set("origin", WEB_ORIGIN).send({ email, password: `${randomUUID()}${randomUUID()}`, name: "", callbackURL: "/chantiers/nouveau" });
  expect(r.status, r.text).toBe(200);
  const c = await agent.post("/v1/companies").send({ name: "Mon entreprise", trades: [metier], departement, telephone: "06 12 34 56 78", parcours: "essai" });
  expect(c.status, c.text).toBe(201);
  return { agent, companyId: c.body.id as string };
}

describe("nouvel onboarding", { timeout: 120_000 }, () => {
  it("e-mail et portable suffisent ; le portable est exigé ; la vérification de l'e-mail part comme avant", async () => {
    const { companyId } = await essai("yann@toitures.fr");
    const c = await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c).toMatchObject({ parcoursInscription: "essai", departement: "22", phone: "06 12 34 56 78", trades: ["roofing"], identiteConfirmeeLe: null, siret: null });
    expect(ctx.emails.sent.some((m) => m.to === "yann@toitures.fr")).toBe(true);
    const u = await ctx.prisma.user.findFirstOrThrow({ where: { email: "yann@toitures.fr" } });
    expect(u.emailVerified).toBe(false);

    const sansPortable = await signUp(ctx.app, "sans@toitures.fr");
    const r = await sansPortable.post("/v1/companies").send({ name: "Mon entreprise", trades: ["roofing"], departement: "22", telephone: "02 96 00 00 00", parcours: "essai" });
    expect(r.status).toBe(400);
    expect(r.body.error.details).toMatchObject({ reason: "portable_invalide" });
  });

  it("RÈGLE CHANGÉE (Greg, 8 décembre 2026) : le nom donné à l'inscription est celui de l'entreprise, partout ; l'annuaire ne l'écrase pas", async () => {
    const { agent, companyId } = await essai("yann@toitures.fr");
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } })).name).toBe("Mon entreprise");
    // L'adresse Mobiiz se fabrique toujours au premier besoin.
    expect(await ctx.prisma.adresseMobiiz.count({ where: { companyId } })).toBe(0);
    const me = (await agent.get("/v1/me").expect(200)).body;
    // Il a choisi son mot de passe : « Compte et sécurité » ne lui propose pas d'en « choisir un » (recette du 25 décembre 2026).
    expect(me.user.motDePasseChoisi).toBe(true);
    expect(me.companies[0].name).toBe("Mon entreprise");
    // Mon site : le nom, et une adresse tirée du nom (plus jamais « entreprise-… »).
    const page = (await agent.get("/v1/ma-page").expect(200)).body;
    expect(page.profil.nom).toBe("Mon entreprise");
    expect(page.reglages.adresse).not.toMatch(/^entreprise-/);
    await agent.put("/v1/company/identite").send({ siret: SIRET, prenom: "Yann", telephone: "06 12 34 56 78" }).expect(200);
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } })).name).toBe("Mon entreprise");
    const a = (await agent.get("/v1/company/adresse-mobiiz").expect(200)).body;
    expect(a.vueLe).toBeNull();
  });

  it("un compte d'avant sans nom : Mon site refuse de publier sans le nom ; le nom donné, l'adresse du site suit le nom", async () => {
    const { agent, companyId } = await essai("ancien-essai@toitures.fr");
    await ctx.prisma.company.update({ where: { id: companyId }, data: { name: "" } });
    await ctx.prisma.pageEntreprise.deleteMany({ where: { companyId } });
    const vide = (await agent.get("/v1/ma-page").expect(200)).body;
    expect(vide.reglages.adresse).toMatch(/^entreprise/);
    const refus = await agent.post("/v1/ma-page/publication");
    expect(refus.status).toBe(400);
    expect(refus.body.error.details).toMatchObject({ reason: "nom_entreprise_requis" });
    await agent.patch("/v1/company/profile").send({ name: "Toitures Le Goff" }).expect(200);
    const apres = (await agent.get("/v1/ma-page").expect(200)).body;
    expect(apres.profil.nom).toBe("Toitures Le Goff");
    expect(apres.reglages.adresse).toMatch(/goff/);
  });

  it("A3 (Greg, 8 décembre 2026) : un compte de l'ancien parcours sans mot de passe reçoit le lien pour le créer ; le lien le reconnecte et le note choisi", async () => {
    await essai("sans-mdp@toitures.fr");
    const neutre = await request(ctx.app.getHttpServer()).post("/v1/public/connexion/sans-mot-de-passe").set("origin", WEB_ORIGIN).send({ email: "sans-mdp@toitures.fr" });
    expect(neutre.status, neutre.text).toBe(200);
    // Un compte qui a choisi son mot de passe : réponse neutre, aucun e-mail.
    expect(neutre.body).toEqual({ sansMotDePasse: false });
    await ctx.prisma.user.update({ where: { email: "sans-mdp@toitures.fr" }, data: { motDePasseChoisi: false } });
    ctx.emails.sent.length = 0;
    const r = await request(ctx.app.getHttpServer()).post("/v1/public/connexion/sans-mot-de-passe").set("origin", WEB_ORIGIN).send({ email: "Sans-Mdp@toitures.fr" }).expect(200);
    expect(r.body).toEqual({ sansMotDePasse: true });
    // Une adresse inconnue : la même réponse neutre qu'un compte avec mot de passe.
    expect((await request(ctx.app.getHttpServer()).post("/v1/public/connexion/sans-mot-de-passe").set("origin", WEB_ORIGIN).send({ email: "inconnu@toitures.fr" }).expect(200)).body).toEqual({ sansMotDePasse: false });
    const mails = ctx.emails.sent.filter((m) => m.to === "sans-mdp@toitures.fr");
    expect(mails).toHaveLength(1);
    // Une seconde saisie dans les 10 minutes ne renvoie pas d'e-mail.
    await request(ctx.app.getHttpServer()).post("/v1/public/connexion/sans-mot-de-passe").set("origin", WEB_ORIGIN).send({ email: "sans-mdp@toitures.fr" }).expect(200);
    expect(ctx.emails.sent.filter((m) => m.to === "sans-mdp@toitures.fr")).toHaveLength(1);
    const visiteur = request.agent(ctx.app.getHttpServer());
    const lien = new URL(/https?:\/\/\S+/.exec(mails[0]!.text)![0]);
    const jeton = new URL((await visiteur.get(`${lien.pathname}${lien.search}`)).headers.location!).searchParams.get("token")!;
    await visiteur.post("/v1/auth/reset-password").set("origin", WEB_ORIGIN).send({ token: jeton, newPassword: "mon-mot-de-passe-solide" }).expect(200);
    const apres = (await visiteur.get("/v1/me").expect(200)).body;
    expect(apres.user.email).toBe("sans-mdp@toitures.fr");
    expect(apres.user.motDePasseChoisi).toBe(true);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { email: "sans-mdp@toitures.fr" } })).motDePasseChoisi).toBe(true);
  });

  it("mot de passe oublié : le lien de l'e-mail mène au nouveau mot de passe, puis la personne est connectée ; le lien ne sert qu'une fois ; plus de lien de connexion", async () => {
    await essai("yann@toitures.fr");
    ctx.emails.sent.length = 0;
    const visiteur = request.agent(ctx.app.getHttpServer());
    await visiteur.post("/v1/auth/request-password-reset").set("origin", WEB_ORIGIN).send({ email: "yann@toitures.fr", redirectTo: `${WEB_ORIGIN}/nouveau-mot-de-passe` }).expect(200);
    const mail = ctx.emails.sent.find((m) => m.to === "yann@toitures.fr" && /mot de passe/i.test(m.subject));
    expect(mail?.text).toMatch(/te reconnecter/);
    const lien = new URL(/https?:\/\/\S+/.exec(mail!.text)![0]);
    const ouvre = await visiteur.get(`${lien.pathname}${lien.search}`);
    expect(ouvre.status).toBe(302);
    const jeton = new URL(ouvre.headers.location!).searchParams.get("token")!;
    expect(jeton).toBeTruthy();
    await visiteur.get("/v1/me").expect(401);
    await visiteur.post("/v1/auth/reset-password").set("origin", WEB_ORIGIN).send({ token: jeton, newPassword: "nouveau-mot-de-passe-solide" }).expect(200);
    // Connecté directement, sans retaper le mot de passe.
    expect((await visiteur.get("/v1/me").expect(200)).body.user.email).toBe("yann@toitures.fr");
    // Une seconde fois, le même jeton ne connecte personne.
    const autre = request.agent(ctx.app.getHttpServer());
    await autre.post("/v1/auth/reset-password").set("origin", WEB_ORIGIN).send({ token: jeton, newPassword: "encore-un-autre-mot" }).expect(400);
    await autre.get("/v1/me").expect(401);
    // Un jeton faux ne connecte personne.
    await autre.post("/v1/auth/reset-password").set("origin", WEB_ORIGIN).send({ token: "faux", newPassword: "encore-un-autre-mot" }).expect(400);
    await autre.get("/v1/me").expect(401);
    // Ancien supprimé : le lien de connexion n'existe plus.
    const r = await request(ctx.app.getHttpServer()).post("/v1/auth/sign-in/magic-link").set("origin", WEB_ORIGIN).send({ email: "yann@toitures.fr", callbackURL: "/" });
    expect(r.status).toBe(404);
  });

  it("les 3 analyses offertes sont celles d'avant, pour le nouvel arrivant aussi", async () => {
    const { agent } = await essai("yann@toitures.fr");
    const { agent: ancien } = await signUpWithCompany(ctx.app, "ancien@toitures.fr", "Toitures Ancien");
    const a = (await agent.get("/v1/ai-usage/jauge").expect(200)).body;
    const b = (await ancien.get("/v1/ai-usage/jauge").expect(200)).body;
    expect(a).toEqual(b);
  });

  it("RÈGLE CHANGÉE (Greg, 25 décembre 2026) : un métier pas encore ouvert n'entre plus (avant : il entrait, noté sur la liste d'attente)", async () => {
    const agent = await signUp(ctx.app, "elec@exemple.fr");
    const r = await agent.post("/v1/companies").send({ name: "Élec", trades: ["electrical"], departement: "29", telephone: "06 12 34 56 78", parcours: "essai" });
    expect(r.status).toBe(403);
    expect(r.body.error.details.reason).toBe("metier_bientot");
    expect(await ctx.prisma.company.count()).toBe(0);
  });

  it("rien ne part chez un négoce ni ne se commande tant que l'entreprise n'est pas confirmée ; les comptes d'avant passent comme avant", async () => {
    const { agent } = await essai("yann@toitures.fr");
    const projet = randomUUID();
    for (const [methode, chemin] of [
      ["post", `/v1/projects/${projet}/price-requests`],
      ["post", `/v1/projects/${projet}/demandes-perso`],
      ["post", `/v1/price-requests/${randomUUID()}/recipients`],
      ["post", `/v1/price-request-recipients/${randomUUID()}/send`],
      ["post", `/v1/price-requests/${randomUUID()}/order`],
      ["post", `/v1/demandes-perso/${randomUUID()}/commander`],
    ] as const) {
      const r = await agent[methode](chemin).send({});
      expect(r.status, chemin).toBe(403);
      expect(r.body.error.details, chemin).toEqual({ reason: "identite_a_confirmer", phrase: PHRASE_IDENTITE_A_CONFIRMER });
    }
    // Un compte d'avant : la même route ne parle jamais d'identité (refus pour une autre raison, le projet n'existe pas).
    const { agent: ancien } = await signUpWithCompany(ctx.app, "ancien@toitures.fr", "Toitures Ancien");
    const r = await ancien.post(`/v1/projects/${projet}/demandes-perso`).send({});
    expect(r.status).not.toBe(403);
  });

  it("le SIRET : on dit pourquoi, l'annuaire montre l'entreprise et son activité, « C'est bien mon entreprise » la confirme", async () => {
    const { agent, companyId } = await essai("yann@toitures.fr");
    const avantSiret = (await agent.get("/v1/company/identite").expect(200)).body;
    expect(avantSiret).toMatchObject({ phrase: PHRASE_POURQUOI_SIRET, aConfirmer: true, complete: false, telephone: "06 12 34 56 78", departement: { code: "22", nom: "Côtes-d'Armor" } });
    const annuaire = (await agent.get(`/v1/company/identite/annuaire?siret=${SIRET}`).expect(200)).body;
    expect(annuaire).toHaveProperty("activite");
    // Rien n'est enregistré par l'aperçu.
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } })).siret).toBeNull();

    const apres = (await agent.put("/v1/company/identite").send({ siret: SIRET, prenom: "Yann", telephone: "06 12 34 56 78" }).expect(200)).body;
    expect(apres).toMatchObject({ aConfirmer: false, complete: true });
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } })).identiteConfirmeeLe).not.toBeNull();
    const r = await agent.post(`/v1/projects/${randomUUID()}/demandes-perso`).send({});
    expect(r.status).not.toBe(403);
  });

  it("le département : RÈGLE CHANGÉE (Greg, 26 décembre 2026), celui de l'adresse de l'entreprise sert de zone ; la carte, sans adresse", async () => {
    const { agent, companyId } = await essai("yann@toitures.fr", "roofing", "29");
    expect((await agent.get("/v1/ag/etat").expect(200)).body.zone).toEqual({ code: "29", nom: "Finistère" });
    await ctx.prisma.company.update({ where: { id: companyId }, data: { address: "3 rue des Ajoncs, 22300 Lannion" } });
    const id = (await agent.get("/v1/company/identite").expect(200)).body;
    expect(id.departement).toEqual({ code: "29", nom: "Finistère" });
    expect(id.departementEntreprise).toEqual({ code: "22", nom: "Côtes-d'Armor" });
    expect((await agent.get("/v1/ag/etat").expect(200)).body.zone).toEqual({ code: "22", nom: "Côtes-d'Armor" });
    await agent.patch("/v1/company/departement").send({ departement: "22" }).expect(200);
    expect((await agent.get("/v1/ag/etat").expect(200)).body.zone).toEqual({ code: "22", nom: "Côtes-d'Armor" });
    await agent.patch("/v1/company/departement").send({ departement: "99" }).expect(400);
  });

  it("un achat groupé attend aussi l'entreprise confirmée (parcours « essai » seulement)", async () => {
    const { agent, companyId } = await essai("yann@toitures.fr");
    await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET, siretVerifieLe: new Date() } });
    expect((await agent.get("/v1/ag/etat").expect(200)).body.verification.siretVerifie).toBe(false);
    await ctx.prisma.company.update({ where: { id: companyId }, data: { identiteConfirmeeLe: new Date() } });
    expect((await agent.get("/v1/ag/etat").expect(200)).body.verification.siretVerifie).toBe(true);
  });

  it("l'admin voit le décompte des inscrits par métier et par département", async () => {
    await essai("a@toitures.fr", "roofing", "22");
    const b = await essai("b@exemple.fr", "roofing", "22");
    const c = await essai("c@exemple.fr", "roofing", "56");
    // Deux comptes d'avant, d'un métier fermé depuis.
    await ctx.prisma.company.updateMany({ where: { id: { in: [b.companyId, c.companyId] } }, data: { trades: ["electrical"] } });
    const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest");
    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    const r = (await greg.agent.get("/v1/admin/liste-attente").expect(200)).body.inscritsParMetier;
    expect(r).toMatchObject({ total: 4, essai: 3 });
    expect(r.parMetier).toContainEqual({ metier: "electrical", libelle: "Électricité", nombre: 2, essai: 2 });
    expect(r.parMetier).toContainEqual({ metier: "roofing", libelle: "Couverture, charpente, zinguerie", nombre: 2, essai: 1 });
    expect(r.parDepartement).toContainEqual({ code: "22", nom: "Côtes-d'Armor", nombre: 2, essai: 2 });
    expect(r.parDepartement).toContainEqual({ code: "56", nom: "Morbihan", nombre: 1, essai: 1 });
  });
});

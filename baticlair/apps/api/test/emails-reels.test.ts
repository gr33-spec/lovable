import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config/config.js";
import { EmailSortantSender } from "../src/platform/email/email-sortant.sender.js";
import { CapturingEmailSender } from "../src/platform/email/capturing-email.sender.js";
import { resetPasswordEmail, verificationEmail } from "../src/modules/identity/infrastructure/emails.js";
import { garder, lienDesabonnement, miseEnPage, PHRASE_REPONSES, PIED_LEGAL, vouvoie } from "../src/platform/email/mise-en-page.js";
import type { AppLogger } from "../src/platform/logging/logger.js";
import { ARDOISE, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, WEB_ORIGIN, type TestContext } from "./support/test-app.js";

/**
 * LES E-MAILS RÉELS (Greg, 24 octobre 2026) : l'expéditeur vient d'EMAIL_DOMAINE et d'EMAIL_EXPEDITEUR ; en
 * prévisualisation, seuls les destinataires d'EMAILS_AUTORISES reçoivent leurs e-mails, les autres vont à l'adresse de
 * test avec l'objet « [TEST → destinataire réel] … » ; chaque e-mail qui part a le logo, le pied légal et un lien pour
 * ne plus en recevoir (celui de l'e-mail, sinon la page de ses réglages).
 */
const silencieux = { warn: () => undefined, error: () => undefined, info: () => undefined } as unknown as AppLogger;
const base = { DATABASE_URL: "postgresql://x@localhost/db", AUTH_SECRET: "a".repeat(32), NODE_ENV: "test" };

describe("la configuration des e-mails", () => {
  it("l'expéditeur est « Mobiiz <contact@domaine> » ; EMAIL_FROM l'emporte", () => {
    expect(loadConfig({ ...base, RESEND_API_KEY: "re_test", EMAIL_DOMAINE: "mobiiz.fr" }).resend).toEqual({ apiKey: "re_test", from: "Mobiiz <contact@mobiiz.fr>", replyTo: "contact@mobiiz.fr" });
    expect(loadConfig({ ...base, RESEND_API_KEY: "re_test", EMAIL_DOMAINE: "mobiiz.fr", EMAIL_EXPEDITEUR: "commande" }).resend?.from).toBe("Mobiiz <commande@mobiiz.fr>");
    expect(loadConfig({ ...base, RESEND_API_KEY: "re_test", EMAIL_DOMAINE: "mobiiz.fr", EMAIL_FROM: "X <x@y.fr>" }).resend?.from).toBe("X <x@y.fr>");
    expect(() => loadConfig({ ...base, RESEND_API_KEY: "re_test" })).toThrow(/EMAIL_DOMAINE/);
  });

  it("en prévisualisation, de vrais e-mails exigent la liste blanche ; en production, la garde est éteinte", () => {
    expect(() => loadConfig({ ...base, VERCEL_ENV: "preview", RESEND_API_KEY: "re_test", EMAIL_DOMAINE: "mobiiz.fr" })).toThrow(/EMAILS_AUTORISES/);
    const preview = loadConfig({ ...base, VERCEL_ENV: "preview", RESEND_API_KEY: "re_test", EMAIL_DOMAINE: "mobiiz.fr", EMAILS_AUTORISES: "Greg@Exemple.fr, @demo.fr" });
    expect(preview.emailGarde).toEqual({ autorises: ["greg@exemple.fr", "@demo.fr"], redirigerVers: "greg@exemple.fr" });
    expect(loadConfig({ ...base, VERCEL_ENV: "production", RESEND_API_KEY: "re_test", EMAIL_DOMAINE: "mobiiz.fr", EMAILS_AUTORISES: "greg@exemple.fr", ABONNEMENT: "off", CRON_SECRET: "secret-des-taches-0000" }).emailGarde).toBeNull();
  });
});

describe("la liste blanche", () => {
  const garde = { autorises: ["greg@exemple.fr", "@demo.fr"], redirigerVers: "greg@exemple.fr" };
  const mail = (to: string) => ({ to, subject: "Ta commande", text: "Bonjour" });
  it("une adresse ou un domaine autorisé reçoit son e-mail tel quel", () => {
    expect(garder(garde, mail("Greg@exemple.fr"))).toEqual(mail("Greg@exemple.fr"));
    expect(garder(garde, mail("artisan@demo.fr"))).toEqual(mail("artisan@demo.fr"));
  });
  it("les autres vont à l'adresse de test, objet « [TEST → destinataire réel] » ; sans adresse de test, rien ne part", () => {
    expect(garder(garde, mail("vrai@negoce.fr"))).toEqual({ to: "greg@exemple.fr", subject: "[TEST → vrai@negoce.fr] Ta commande", text: "Bonjour" });
    expect(garder({ autorises: ["@demo.fr"], redirigerVers: null }, mail("vrai@negoce.fr"))).toBeNull();
    expect(garder(null, mail("vrai@negoce.fr"))).toEqual(mail("vrai@negoce.fr"));
  });
  it("RÈGLE CHANGÉE (Greg, 23 novembre 2026) : un e-mail de compte part à la personne elle-même ; une adresse de test et tout autre e-mail restent détournés", () => {
    const compte = { ...mail("ami.artisan@gmail.com"), compte: true };
    expect(garder(garde, compte)).toEqual(compte);
    expect(garder(garde, { ...mail("x@example.fr"), compte: true })?.to).toBe("greg@exemple.fr");
    expect(garder(garde, { ...mail("y@test"), compte: true })?.to).toBe("greg@exemple.fr");
    // Un e-mail qui n'est pas de compte (demande de prix, commande) ne part jamais chez un vrai négoce.
    expect(garder(garde, mail("vrai@negoce.fr"))?.to).toBe("greg@exemple.fr");
    for (const e of [verificationEmail("a@b.fr", "", "https://x"), resetPasswordEmail("a@b.fr", "", "https://x")]) expect(e.compte).toBe(true);
  });
  it("le décorateur applique la garde puis la mise en page", async () => {
    const inner = new CapturingEmailSender();
    const sortant = new EmailSortantSender(inner, WEB_ORIGIN, garde, silencieux);
    await sortant.send(mail("vrai@negoce.fr"));
    expect(inner.sent[0]).toMatchObject({ to: "greg@exemple.fr", subject: "[TEST → vrai@negoce.fr] Ta commande" });
    expect(inner.sent[0]!.html).toContain(`${WEB_ORIGIN}/marque/logo-email.png`);
    // Clair et sombre (8 décembre 2026) : l'e-mail se déclare pour les deux, et donne ses couleurs sombres.
    expect(inner.sent[0]!.html).toContain(`<meta name="color-scheme" content="light dark">`);
    expect(inner.sent[0]!.html).toContain("prefers-color-scheme: dark");
    await new EmailSortantSender(inner, WEB_ORIGIN, { autorises: ["@demo.fr"], redirigerVers: null }, silencieux).send(mail("vrai@negoce.fr"));
    expect(inner.sent).toHaveLength(1);
  });
});

describe("la mise en page", () => {
  it("logo, pied légal, lien de désabonnement de l'e-mail (en pied, une fois) et en-tête List-Unsubscribe", () => {
    const m = miseEnPage({ to: "a@b.fr", subject: "Grille", text: "Bonjour,\n\nVoici la grille : https://x.fr/grille/1\n\nSe désabonner : https://x.fr/stop/9" }, WEB_ORIGIN);
    expect(m.html).toContain('alt="Mobiiz"');
    // DISCRÉTION (Greg, 28 novembre 2026) : ni le nom de la société, ni son adresse, ni son immatriculation ; « Mobiiz »,
    // le contact et le lien des mentions légales.
    expect(m.html + m.text).not.toMatch(/BATI INVEST|Ouipoure|Ploubazlanec|910 796|RCS|capital|SIRET/);
    expect(m.html).toContain(`href="${WEB_ORIGIN}/mentions-legales"`);
    expect(m.text).toContain(`Mobiiz · contact@mobiiz.fr · Mentions légales : ${WEB_ORIGIN}/mentions-legales`);
    expect(m.html).toContain('<a href="https://x.fr/grille/1"');
    expect(m.html).toContain('href="https://x.fr/stop/9"');
    expect(m.html).toContain("Ne plus recevoir ces e-mails");
    expect(m.text.match(/https:\/\/x\.fr\/stop\/9/g)).toHaveLength(1);
    expect(m.text).toContain(PIED_LEGAL);
    // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : avant (lot 8), « Mobiiz. Plus on est, moins on paie. » en pied de chaque
    // e-mail → plus aucun slogan dans un e-mail : le pied neutre seulement.
    expect(m.text).toContain("\n--\nMobiiz · contact@mobiiz.fr · Mentions légales");
    expect(m.text).not.toMatch(/Plus on est|moins on paie/);
    expect(m.html).not.toMatch(/Plus on est|moins on paie/);
    // L'information sur les réponses reçues (26 octobre 2026), sans le nom de la société depuis le 28 novembre.
    expect(m.text).toContain(PHRASE_REPONSES);
    expect(m.html).toContain("peut être reçue par Mobiiz pour être");
    expect(m.headers["List-Unsubscribe"]).toBe("<https://x.fr/stop/9>");
  });
  it("sans lien propre (un e-mail de compte), « Gérer tes e-mails » mène aux réglages ; le texte est échappé", () => {
    const m = miseEnPage({ to: "a@b.fr", subject: "Code", text: "Ton code : <123>" }, WEB_ORIGIN);
    expect(m.html).toContain("&lt;123&gt;");
    expect(m.html).toContain(`href="${WEB_ORIGIN}/compte"`);
    expect(m.html).toContain("Gérer tes e-mails");
  });
  it("un e-mail à un négoce ou à un client vouvoie jusque dans son pied (Greg, 12 décembre 2026)", () => {
    const negoce = miseEnPage({ to: "n@negoce.test", subject: "Devis bien reçu · BATI invest", text: "Bonjour,\n\nVotre devis est bien arrivé chez BATI invest.\nBATI invest vous recontacte directement.\n\nMerci,\nMobiiz" }, WEB_ORIGIN);
    expect(negoce.html).toContain("Gérer vos e-mails");
    expect(negoce.html).not.toContain("Gérer tes e-mails");
    expect(vouvoie({ text: "Ton site est en ligne. Tu peux le partager." })).toBe(false);
    expect(vouvoie({ text: "Bonjour", envoi: { companyId: "x", sorte: "demande" } })).toBe(true);
    expect(vouvoie({ text: "Vous et toi", vous: true })).toBe(true);
  });
  it("chaque phrasé de désabonnement des services est reconnu", () => {
    for (const l of ["Ne plus recevoir ces e-mails", "Se désabonner", "Stop", "Pour ne plus rien recevoir"]) {
      expect(lienDesabonnement({ text: `Bonjour\n\n${l} : https://x.fr/s` }, WEB_ORIGIN)).toEqual({ url: "https://x.fr/s", propre: true });
    }
  });
});

describe("recette « public » du 25 décembre 2026 : longs liens, désinscription en un clic, destinataire sans compte", () => {
  const long = `https://test.mobiiz.fr/negoce/session/${"a".repeat(180)}`;
  it("un long lien se coupe à l'affichage (il ne fait plus défiler l'e-mail de côté) ; l'adresse cliquée ne change pas", () => {
    const m = miseEnPage({ to: "n@negoce.test", subject: "Votre lien de connexion", text: `Bonjour,\n\n${long}\n\nMobiiz` }, WEB_ORIGIN);
    expect(m.html).toContain(`<a href="${long}"`);
    expect(m.html).toMatch(new RegExp(`<a href="${long}"[^>]*word-break:break-all`));
    expect(m.html).toMatch(/class="m-carte"[^>]*overflow-wrap:anywhere/);
  });
  it("« List-Unsubscribe-Post » (un clic) seulement quand l'e-mail porte un vrai lien de désinscription", () => {
    const avec = miseEnPage({ to: "a@b.fr", subject: "Groupé", text: `Bonjour\n\nNe plus recevoir ces e-mails : ${WEB_ORIGIN}/emails/stop/abc.def` }, WEB_ORIGIN);
    expect(avec.headers).toEqual({ "List-Unsubscribe": `<${WEB_ORIGIN}/emails/stop/abc.def>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    const sans = miseEnPage({ to: "a@b.fr", subject: "Ton compte", text: "Bonjour" }, WEB_ORIGIN);
    expect(sans.headers["List-Unsubscribe"]).toBe(`<${WEB_ORIGIN}/compte>`);
    expect(sans.headers["List-Unsubscribe-Post"]).toBeUndefined();
  });
  it("un destinataire sans compte ne lit jamais « Gérer tes e-mails » : ni lien vers /compte, ni en-tête", () => {
    const m = miseEnPage({ to: "visiteur@exemple.test", subject: "Merci, on a bien reçu ton signalement", text: "Bonjour,\n\nMerci.", sansCompte: true }, WEB_ORIGIN);
    expect(lienDesabonnement({ text: "Bonjour", sansCompte: true }, WEB_ORIGIN)).toBeNull();
    expect(m.headers).toEqual({});
    expect(`${m.text}${m.html}`).not.toMatch(/Gérer (tes|vos) e-mails/);
    expect(`${m.text}${m.html}`).not.toContain(`${WEB_ORIGIN}/compte`);
    expect(m.html).toContain(PIED_LEGAL.replace(/'/g, "&#39;"));
  });
});

describe("chaque e-mail d'un cycle, tel qu'il part", () => {
  let ctx: TestContext;
  const avant = { MODE_REGROUPEMENT: process.env.MODE_REGROUPEMENT, GROUPE: process.env.GROUPE, CRON_SECRET: process.env.CRON_SECRET };
  beforeAll(async () => {
    process.env.GROUPE = "on";
    process.env.CRON_SECRET = "secret-de-la-tache";
    // L'essai et le gratuit d'avant (25 octobre 2026) ne valent plus qu'hors du mode automatique (achat groupé par métier, 27 octobre 2026).
    process.env.MODE_REGROUPEMENT = "mois";
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
    for (const [cle, v] of Object.entries(avant)) {
      if (v === undefined) delete process.env[cle];
      else process.env[cle] = v;
    }
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.emails.sent.length = 0;
  });

  it("demande de prix au négoce, notification à l'artisan : logo et pied partout, et un vrai lien de désabonnement sur la notification", { timeout: 120_000 }, async () => {
    const A = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", [{ libelle: ARDOISE, quantite: "2400", unite: "pièces" }]);
    await A.agent.post(`/v1/projects/${A.projectId}/demandes-perso`).send({ but: "chiffrer", accord: true, articles: A.articles, negoces: [{ nom: "Négoce Alpha", email: "alpha@negoce.fr" }] }).expect(201);
    const jeton = /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(mailsVers(ctx, "alpha@negoce.fr").at(-1)!.text)![1]!;
    const srv = () => request(ctx.app.getHttpServer());
    const cles = ((await srv().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body.lignes as { cle: string }[]).map((l) => l.cle);
    await srv().post(`/v1/public/chiffrer/${jeton}`).send({ conditionsAcceptees: true, prix: Object.fromEntries(cles.map((c) => [c, 0.9])), livraisonHt: 0, delaiJours: 2, validiteJours: 14 }).expect(200);

    const sujets = ctx.emails.sent.map((e) => e.subject);
    expect(sujets.length).toBeGreaterThanOrEqual(2);
    for (const e of ctx.emails.sent) {
      const m = miseEnPage(e, WEB_ORIGIN);
      expect(m.html, e.subject).toContain('alt="Mobiiz"');
      expect(m.html, e.subject).toContain(PIED_LEGAL.replace(/'/g, "&#39;"));
      expect(m.headers["List-Unsubscribe"], e.subject).toMatch(/^<https?:\/\//);
    }
    // La notification à l'artisan porte son propre lien, jamais seulement les réglages.
    const notifications = ctx.emails.sent.filter((e) => /Tu as un nouveau message d'un négoce/.test(e.subject));
    expect(notifications.length, sujets.join(" | ")).toBe(1);
    for (const e of notifications) expect(lienDesabonnement(e, WEB_ORIGIN)?.propre, e.subject).toBe(true);
  });
});

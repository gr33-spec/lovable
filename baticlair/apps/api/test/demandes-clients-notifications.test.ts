/**
 * DEMANDES DES PARTICULIERS ET E-MAIL UNIQUE DE NOTIFICATION (Greg, 6 décembre 2026).
 * B : la photo facultative du formulaire (une, 10 Mo, réduite, sans métadonnées, vue seulement par l'artisan) ; la réponse
 *     de l'artisan part de son adresse Mobiiz, au seul e-mail du client ; la réponse du client revient dans le fil, mais
 *     seulement de son adresse ET authentifiée ; un compte « essai » confirme d'abord son entreprise.
 * C : un e-mail à chaque nouveau message, à l'adresse d'inscription (ou celle choisie, jamais une adresse Mobiiz), au plus
 *     un toutes les 15 minutes (le reste en récapitulatif, par la tâche) ; ouvrir sa messagerie annule l'attente ; le réglage
 *     « Un e-mail à chaque nouveau message » le coupe. La réponse chiffrée d'un négoce passe par le même e-mail.
 * Aucun appel réseau : le lecteur des e-mails reçus est simulé, aucun e-mail réel ne part.
 */
import { miseEnPage } from "../src/platform/email/mise-en-page.js";
import { createHmac } from "node:crypto";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EmailRecu, LecteurEmailRecu } from "../src/platform/email/contact-entrant.js";
import { EMAIL_RECU } from "../src/platform/tokens.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const SECRET = "whsec_" + Buffer.from("secret-du-webhook-clients-00000").toString("base64");
const CLES = ["GROUPE", "RESEND_WEBHOOK_SECRET", "EMAIL_DOMAINE", "CONTACT_RENVOI_VERS", "CRON_SECRET", "STOCKAGE_PHOTOS_DOSSIER"] as const;
const avant = Object.fromEntries(CLES.map((k) => [k, process.env[k]]));
const OK = { spf: "pass", dkim: "pass", dmarc: "pass" };
let recuSimule: Partial<EmailRecu> = {};
const lecteur: LecteurEmailRecu = {
  lire(): Promise<EmailRecu | null> {
    return Promise.resolve({ from: "Paul Client <paul@client.fr>", to: [], subject: "Re: Votre demande de devis", date: new Date().toISOString(), text: "Merci, jeudi matin me va très bien.", html: null, attachments: [], tropLourdes: [], authentification: OK, ...recuSimule });
  },
};
function signe(corps: string) {
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", Buffer.from(SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" };
}
const webhook = (to: string, from = "paul@client.fr", subject = "Re: Votre demande de devis") => {
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `em_${Math.random().toString(36).slice(2)}`, from, to: [to], subject } });
  return request(ctx.app.getHttpServer()).post("/v1/webhooks/resend").set(signe(corps)).send(corps);
};
const anon = () => request(ctx.app.getHttpServer());

beforeAll(async () => {
  process.env.GROUPE = "off";
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  process.env.EMAIL_DOMAINE = "mobiiz.fr";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.STOCKAGE_PHOTOS_DOSSIER = `${process.env.TMPDIR ?? "/tmp"}/mobiiz-clients-test-${process.pid}`;
  delete process.env.CONTACT_RENVOI_VERS;
  ctx = await createTestApp((b) => b.overrideProvider(EMAIL_RECU).useValue(lecteur));
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) if (v === undefined) delete process.env[k];
  else process.env[k] = v;
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.clear();
  recuSimule = {};
});

/** Un artisan avec son site en ligne ; rend l'agent et l'adresse du site. */
async function artisanEnLigne(email = "artisan@exemple.fr", nom = "Toits Dupont") {
  const a = await signUpWithCompany(ctx.app, email, nom);
  await a.agent.patch("/v1/ma-page").send({ visible: true }).expect(200);
  const adresse = (await a.agent.get("/v1/ma-page").expect(200)).body.reglages.adresse as string;
  ctx.emails.clear();
  return { ...a, adresse };
}
async function demande(adresse: string, corps: Record<string, string> = {}) {
  await anon().post(`/v1/public/pages/${adresse}/contact`).send({ nom: "Paul Client", email: "paul@client.fr", telephone: "0612345678", commune: "Paimpol", message: "Bonjour, plusieurs ardoises ont glissé après la tempête.", ...corps }).expect(200);
  return (await ctx.prisma.messageSite.findFirstOrThrow({ orderBy: { createdAt: "desc" } })).id;
}
const pourArtisan = (to = "artisan@exemple.fr") => ctx.emails.sent.filter((e) => e.to === to);

/** Une photo de téléphone : grande, tournée, avec un appareil et un auteur dans ses métadonnées. */
async function photoDeTelephone(largeur = 3000, hauteur = 2000): Promise<Buffer> {
  return sharp({ create: { width: largeur, height: hauteur, channels: 3, background: { r: 90, g: 100, b: 120 } } })
    .withExif({ IFD0: { Make: "Apple", Model: "iPhone 15", Artist: "Paul Client" } })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe("B : le formulaire du site, la photo facultative", () => {
  it("une photo jointe est gardée réduite (1 600 px), redressée, SANS métadonnées ; seule l'entreprise qui l'a reçue la voit", async () => {
    const a = await artisanEnLigne();
    await anon()
      .post(`/v1/public/pages/${a.adresse}/contact`)
      .field("nom", "Paul Client")
      .field("telephone", "0612345678")
      .field("email", "")
      .field("message", "Bonjour, voici la photo du toit.")
      .attach("photo", await photoDeTelephone(), "toit.jpg")
      .expect(200);
    const m = await ctx.prisma.messageSite.findFirstOrThrow({ include: { photo: true } });
    expect(m.email).toBeNull();
    expect(m.photo).toMatchObject({ type: "image/jpeg", largeur: 1067, hauteur: 1600 });
    const detail = (await a.agent.get(`/v1/boite/site/${m.id}`).expect(200)).body;
    expect(detail.photo).toEqual({ largeur: 1067, hauteur: 1600 });
    const res = await a.agent.get(`/v1/boite/site/${m.id}/photo`).buffer(true).parse((r, fin) => {
      const morceaux: Buffer[] = [];
      r.on("data", (c: Buffer) => morceaux.push(c));
      r.on("end", () => fin(null, Buffer.concat(morceaux)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    const meta = await sharp(res.body as Buffer).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation ?? 1).toBe(1);
    const b = await signUpWithCompany(ctx.app, "autre@exemple.fr", "Autre Toit");
    await b.agent.get(`/v1/boite/site/${m.id}/photo`).expect(404);
  });

  it("un fichier qui n'est pas une photo est refusé avec sa phrase ; rien n'est gardé, la limite n'est pas entamée", async () => {
    const a = await artisanEnLigne();
    const r = await anon().post(`/v1/public/pages/${a.adresse}/contact`).field("nom", "Paul Client").field("telephone", "0612345678").field("message", "Bonjour, voici un fichier.").attach("photo", Buffer.from("%PDF-1.4 pas une photo"), "devis.pdf").expect(400);
    expect(r.body.error.details.phrase).toContain("Choisis une photo");
    expect(await ctx.prisma.messageSite.count()).toBe(0);
    expect(await ctx.prisma.contactPage.count()).toBe(0);
  });
});

describe("B : répondre au client depuis Mobiiz, le fil", () => {
  it("la réponse part de l'adresse Mobiiz, au seul e-mail du client, avec l'étiquette ; elle est dans « Envoyés » et dans le fil", async () => {
    const a = await artisanEnLigne();
    const id = await demande(a.adresse);
    ctx.emails.clear();
    const r = (await a.agent.post(`/v1/boite/site/${id}/repondre`).send({ texte: "Bonjour, je peux passer jeudi matin." }).expect(200)).body;
    expect(r).toMatchObject({ envoye: true, adresse: "toits-dupont" });
    const mail = ctx.emails.sent.at(-1)!;
    const etiquette = (await ctx.prisma.messageSite.findUniqueOrThrow({ where: { id } })).etiquette!;
    expect(etiquette).toBeTruthy();
    expect(mail).toMatchObject({ to: "paul@client.fr", from: expect.stringContaining("toits-dupont@mobiiz.fr"), replyTo: `toits-dupont+r${etiquette}@mobiiz.fr` });
    expect(mail.subject).toContain("Votre demande de devis · Toits Dupont");
    expect(mail.text).toContain("Bonjour, je peux passer jeudi matin.");
    expect(mail.text).toContain("> Bonjour, plusieurs ardoises ont glissé");
    // Greg, 11 décembre 2026 : c'est l'artisan qui écrit au client. En tête, son nom (et son logo) ; Mobiiz seulement en bas
    // (« Envoyé via Mobiiz ») ; vouvoiement ; jamais le slogan des artisans.
    expect(mail.client).toMatchObject({ nom: "Toits Dupont" });
    const rendu = miseEnPage(mail, "https://test.mobiiz.fr");
    expect(rendu.html!.indexOf("Toits Dupont")).toBeLessThan(rendu.html!.indexOf("Envoyé via Mobiiz"));
    expect(rendu.html).not.toContain("logo-email.png");
    for (const t of [rendu.html!, rendu.text]) {
      expect(t).not.toMatch(/Plus on est, moins on paie/);
      expect(t).not.toMatch(/Gérer tes e-mails/);
      expect(t).toMatch(/Envoyé via Mobiiz/);
      expect(t).toMatch(/Gérer vos e-mails|Ne plus recevoir ces e-mails/);
    }
    const envoyes = (await a.agent.get("/v1/messagerie/envoyes").expect(200)).body.items as { sorte: string; destinataire: string }[];
    expect(envoyes[0]).toMatchObject({ sorte: "client", destinataire: "Paul Client <paul@client.fr>" });
    const fil = (await a.agent.get(`/v1/boite/site/${id}`).expect(200)).body.fil as { sens: string; texte: string }[];
    expect(fil).toEqual([expect.objectContaining({ sens: "envoye", texte: "Bonjour, je peux passer jeudi matin." })]);
    // Une autre entreprise ne peut pas répondre à sa place ; un client sans e-mail se rappelle.
    const b = await signUpWithCompany(ctx.app, "autre@exemple.fr", "Autre Toit");
    await b.agent.post(`/v1/boite/site/${id}/repondre`).send({ texte: "Bonjour" }).expect(404);
    await ctx.prisma.contactPage.deleteMany();
    const sansEmail = await demande(a.adresse, { email: "", nom: "Jeanne" });
    expect((await a.agent.post(`/v1/boite/site/${sansEmail}/repondre`).send({ texte: "Bonjour" }).expect(400)).body.error.details.reason).toBe("client_sans_email");
  });

  it("la réponse du client revient dans le MÊME fil quand elle vient de son adresse et qu'elle est authentifiée ; sinon elle attend d'être classée", async () => {
    const a = await artisanEnLigne();
    const id = await demande(a.adresse);
    await a.agent.post(`/v1/boite/site/${id}/repondre`).send({ texte: "Je passe jeudi." }).expect(200);
    const etiquette = (await ctx.prisma.messageSite.findUniqueOrThrow({ where: { id } })).etiquette!;
    await a.agent.get(`/v1/boite/site/${id}`).expect(200);
    const r = (await webhook(`toits-dupont+r${etiquette}@mobiiz.fr`)).body;
    expect(r).toMatchObject({ traite: true, rattache: true });
    const boite = (await a.agent.get("/v1/boite").expect(200)).body.items as { cle: string; sorte: string; extrait: string; nonLu: boolean }[];
    expect(boite.filter((i) => i.sorte === "site")).toEqual([expect.objectContaining({ cle: `site:${id}`, extrait: "Merci, jeudi matin me va très bien.", nonLu: true })]);
    expect(boite.some((i) => i.sorte === "negoce")).toBe(false);
    const fil = (await a.agent.get(`/v1/boite/site/${id}`).expect(200)).body.fil as { sens: string; texte: string }[];
    expect(fil.map((f) => f.sens)).toEqual(["envoye", "recu"]);
    expect(fil[1]!.texte).toBe("Merci, jeudi matin me va très bien.");
    const cloche = (await a.agent.get("/v1/alertes").expect(200)).body.items as { titre: string; categorie: string }[];
    expect(cloche.find((x) => x.titre === "Nouvelle réponse d'un client")).toMatchObject({ categorie: "site" });
    expect(await ctx.prisma.notificationMessage.findFirst({ where: { sorte: "client_reponse" } })).toMatchObject({ expediteur: "Paul Client", href: `/messages/site/${id}` });

    // Une autre adresse avec la même étiquette (transfert, fuite) : jamais dans le fil.
    recuSimule = { from: "Pirate <pirate@ailleurs.example>" };
    expect((await webhook(`toits-dupont+r${etiquette}@mobiiz.fr`, "pirate@ailleurs.example")).body).toMatchObject({ traite: true, rattache: false });
    // La bonne adresse, mais non authentifiée : pas dans le fil non plus.
    recuSimule = { authentification: { spf: "fail", dkim: "none", dmarc: "none" } };
    expect((await webhook(`toits-dupont+r${etiquette}@mobiiz.fr`)).body.rattache).toBe(false);
    expect(await ctx.prisma.emailRecuArtisan.count({ where: { messageSiteId: id } })).toBe(1);
    const raisons = (await ctx.prisma.emailRecuArtisan.findMany({ where: { messageSiteId: null } })).flatMap((e) => e.raisons);
    expect(raisons.join(" ")).toMatch(/Expéditeur différent du client de la demande|non authentifié/);
  });

  it("un compte « essai » sans entreprise confirmée : « Répondre » est refusé (identite_a_confirmer) et rien ne part", async () => {
    const a = await artisanEnLigne();
    const id = await demande(a.adresse);
    await ctx.prisma.company.update({ where: { id: a.companyId }, data: { parcoursInscription: "essai", identiteConfirmeeLe: null } });
    ctx.emails.clear();
    expect((await a.agent.post(`/v1/boite/site/${id}/repondre`).send({ texte: "Bonjour" }).expect(403)).body.error.details.reason).toBe("identite_a_confirmer");
    expect(ctx.emails.sent.filter((e) => e.to === "paul@client.fr")).toHaveLength(0);
  });
});

describe("C : un e-mail à chaque nouveau message, 15 minutes entre deux envois", () => {
  it("le premier part tout de suite ; les suivants attendent ; la tâche envoie UN récapitulatif une fois les 15 minutes passées", async () => {
    const a = await artisanEnLigne();
    await demande(a.adresse);
    expect(pourArtisan()).toHaveLength(1);
    await ctx.prisma.contactPage.deleteMany();
    await demande(a.adresse, { nom: "Jeanne Martin", message: "Une gouttière arrachée côté jardin." });
    await ctx.prisma.contactPage.deleteMany();
    await demande(a.adresse, { nom: "Louis", message: "Démoussage de ma toiture, merci." });
    expect(pourArtisan()).toHaveLength(1);
    // Trop tôt : la tâche n'envoie rien.
    await anon().get("/v1/internal/notifications-messages").set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect(pourArtisan()).toHaveLength(1);
    // Sans le secret de la tâche : refusé.
    await anon().get("/v1/internal/notifications-messages").expect(403);
    // 16 minutes plus tard (le dernier envoi est reculé) : un seul récapitulatif des deux messages.
    await ctx.prisma.notificationMessage.updateMany({ where: { envoyeLe: { not: null } }, data: { envoyeLe: new Date(Date.now() - 16 * 60_000) } });
    const r = (await anon().get("/v1/internal/notifications-messages").set("authorization", "Bearer secret-de-la-tache").expect(200)).body;
    expect(r).toEqual({ entreprises: 1, messages: 2 });
    const recap = pourArtisan().at(-1)!;
    expect(recap.subject).toBe("Tu as 2 nouveaux messages sur Mobiiz");
    expect(recap.text).toContain("Jeanne Martin (Paimpol), client : « Une gouttière arrachée côté jardin. »");
    expect(recap.text).toContain("Louis (Paimpol), client");
    expect(recap.html).toContain("Voir mes messages");
    expect(recap.text).toContain("Profil › Notifications");
    expect(recap.text).toMatch(/Ne plus recevoir ces e-mails : http/);
    // Rien n'est renvoyé deux fois.
    await ctx.prisma.notificationMessage.updateMany({ data: { envoyeLe: new Date(Date.now() - 16 * 60_000) } });
    await anon().get("/v1/internal/notifications-messages").set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect(pourArtisan()).toHaveLength(2);
  });

  it("ouvrir sa messagerie annule les e-mails qui attendaient (déjà vus) ; une panne de l'envoi laisse le message dans la file", async () => {
    const a = await artisanEnLigne();
    await demande(a.adresse);
    await ctx.prisma.contactPage.deleteMany();
    await demande(a.adresse, { nom: "Jeanne" });
    await a.agent.get("/v1/messagerie").expect(200);
    await ctx.prisma.notificationMessage.updateMany({ where: { envoyeLe: { not: null } }, data: { envoyeLe: new Date(Date.now() - 16 * 60_000) } });
    await anon().get("/v1/internal/notifications-messages").set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect(pourArtisan()).toHaveLength(1);
    // Une panne : le message reste dans la file et part au passage suivant.
    await ctx.prisma.contactPage.deleteMany();
    ctx.emails.failNext = 1;
    await demande(a.adresse, { nom: "Louis" });
    expect(pourArtisan()).toHaveLength(1);
    expect(await ctx.prisma.notificationMessage.count({ where: { envoyeLe: null, annuleLe: null } })).toBe(1);
    await anon().get("/v1/internal/notifications-messages").set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect(pourArtisan().at(-1)!.subject).toBe("Tu as une nouvelle demande d'un client sur Mobiiz");
  });

  it("l'adresse : celle de l'inscription, sinon celle choisie dans le profil (jamais une adresse Mobiiz) ; le réglage est allumé par défaut", async () => {
    const a = await artisanEnLigne();
    // L'e-mail de l'entreprise (profil) ne détourne plus les notifications : c'est l'adresse d'inscription.
    await a.agent.patch("/v1/company/profile").send({ email: "contact@toits-dupont.fr" }).expect(200);
    const r = (await a.agent.get("/v1/alertes/reglages").expect(200)).body;
    expect(r).toMatchObject({ emailsMessages: true, adresseNotifications: null });
    await demande(a.adresse);
    expect(ctx.emails.sent.at(-1)!.to).toBe("artisan@exemple.fr");
    const refus = await a.agent.put("/v1/alertes/reglages").send({ ...r, adresseNotifications: "toits-dupont@mobiiz.fr" }).expect(400);
    expect(refus.body.error.details.reason).toBe("adresse_mobiiz");
    expect((await a.agent.put("/v1/alertes/reglages").send({ ...r, adresseNotifications: " Bureau@Toits-Dupont.fr " }).expect(200)).body.adresseNotifications).toBe("bureau@toits-dupont.fr");
    await ctx.prisma.notificationMessage.updateMany({ data: { envoyeLe: new Date(Date.now() - 16 * 60_000) } });
    await ctx.prisma.contactPage.deleteMany();
    await demande(a.adresse, { nom: "Jeanne" });
    expect(ctx.emails.sent.at(-1)!.to).toBe("bureau@toits-dupont.fr");
  });
});

describe("C : la même règle partout", () => {
  it("le réglage coupé : aucun e-mail de message (la demande reste dans l'app), et un message d'un négoce non plus", async () => {
    const a = await artisanEnLigne();
    const r = (await a.agent.get("/v1/alertes/reglages").expect(200)).body;
    await a.agent.put("/v1/alertes/reglages").send({ ...r, emailsMessages: false }).expect(200);
    await demande(a.adresse);
    expect(pourArtisan()).toHaveLength(0);
    // Un e-mail d'un inconnu sur l'adresse Mobiiz : rangé dans l'app, aucun e-mail de notification.
    recuSimule = { from: "Négoce Dupont <ventes@dupont.example>", text: "Bonjour, voici notre devis." };
    await webhook("toits-dupont@mobiiz.fr", "ventes@dupont.example", "Devis");
    expect(pourArtisan()).toHaveLength(0);
    expect(await ctx.prisma.emailRecuArtisan.count()).toBe(1);
  });

  it("un e-mail reçu sur l'adresse Mobiiz n'est plus COPIÉ : l'e-mail unique dit l'expéditeur et le début, liens non cliquables", async () => {
    await artisanEnLigne();
    recuSimule = { from: "Négoce Dupont <ventes@dupont.example>", text: "Bonjour, voici notre devis : www.dupont.example/devis. Cordialement." };
    await webhook("toits-dupont@mobiiz.fr", "ventes@dupont.example", "Devis");
    const mail = pourArtisan().at(-1)!;
    expect(mail.subject).toBe("Tu as un nouveau message sur Mobiiz");
    expect(mail.subject).not.toContain("[Externe]");
    // Un expéditeur qui n'est pas le négoce d'une demande est nommé avec son adresse.
    expect(mail.text).toContain("Négoce Dupont (ventes@dupont.example) :");
    expect(mail.text).toContain("www[.]dupont[.]example");
    expect(mail.text).toContain("/messages/negoce/");
  });
});

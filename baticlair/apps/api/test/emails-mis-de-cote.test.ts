import { createHmac } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EmailRecu, LecteurEmailRecu } from "../src/platform/email/contact-entrant.js";
import { EMAIL_RECU } from "../src/platform/tokens.js";
import { artisanProbable } from "../src/modules/adresse-mobiiz/application/reponses-recues.service.js";
import { purgerSelonLeRegistre } from "../src/modules/privacy/application/purges.js";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * E-MAILS MIS DE CÔTÉ (adresse Mobiiz mal tapée). RÈGLE CHANGÉE (Greg, 24 décembre 2026) : avant, l'admin ouvrait le contenu
 * avec un motif → il ne voit que l'expéditeur, l'adresse visée et la date (jamais l'objet, le contenu ni les pièces
 * jointes), et réattribue l'e-mail à l'artisan probable sans l'ouvrir (au journal) ; le négoce reçoit un avis « adresse
 * inconnue » ; effacés après 30 jours. Les e-mails BLOQUÉS (suspects) suivent la même règle (Greg, 24 décembre 2026) : jamais
 * lus par l'admin, débloqués ou supprimés sans être ouverts, dossier « Bloqués » chez l'artisan, effacés après 30 jours.
 */
let ctx: TestContext;
const SECRET = "whsec_" + Buffer.from("secret-de-test-motif").toString("base64");
const CLES = ["GROUPE", "RESEND_WEBHOOK_SECRET", "EMAIL_DOMAINE", "GROUPE_ADMINS", "CONTACT_RENVOI_VERS"] as const;
const avant = Object.fromEntries(CLES.map((k) => [k, process.env[k]]));
let auth = { spf: "pass", dkim: "pass", dmarc: "pass" };
let pieces: { filename: string; contentType: string; contentBase64: string }[] = [];
const lecteur: LecteurEmailRecu = {
  lire(): Promise<EmailRecu | null> {
    return Promise.resolve({ from: "Négoce Dupont <ventes@dupont.example>", to: [], subject: "Re: votre demande", date: "2026-12-19T09:00:00.000Z", text: "Bonjour, voici notre devis confidentiel.", html: null, attachments: pieces, tropLourdes: [], authentification: auth });
  },
};
function signe(corps: string) {
  const ts = Math.floor(Date.now() / 1000);
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const sig = createHmac("sha256", Buffer.from(SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" };
}
const webhook = (to: string) => {
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `em_${Math.random().toString(36).slice(2)}`, from: "ventes@dupont.example", to: [to], subject: "Re: votre demande" } });
  return request(ctx.app.getHttpServer()).post("/v1/webhooks/resend").set(signe(corps)).send(corps);
};

beforeAll(async () => {
  process.env.GROUPE = "off";
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  process.env.EMAIL_DOMAINE = "mobiiz.fr";
  process.env.GROUPE_ADMINS = "greg@example.fr";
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
  auth = { spf: "pass", dkim: "pass", dmarc: "pass" };
  pieces = [];
});

describe("e-mails mis de côté : jamais lus par l'admin, réattribués sans être ouverts", () => {
  it("la liste : expéditeur, adresse visée, date et l'artisan probable ; jamais l'objet ni le contenu ; « Lire » n'existe plus", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    await webhook("toitures-martn@mobiiz.fr").expect(200);
    const liste = (await admin.get("/v1/admin/emails-mis-de-cote").expect(200)).body.items as Record<string, unknown>[];
    expect(liste).toHaveLength(1);
    expect(Object.keys(liste[0]!).sort()).toEqual(["adresse", "de", "id", "probable", "recuLe"]);
    expect(liste[0]).toMatchObject({ adresse: "toitures-martn@mobiiz.fr", probable: { adresse: "toitures-martin", entreprise: "Toitures Martin" } });
    expect(JSON.stringify(liste)).not.toContain("confidentiel");
    expect(JSON.stringify(liste)).not.toContain("Re: votre demande");
    const id = liste[0]!.id as string;
    // Ancien supprimé : la lecture avec un motif n'existe plus.
    expect((await admin.post(`/v1/admin/emails-mis-de-cote/${id}/lire`).send({ motif: "Signalement d'un artisan" })).status).toBe(404);

    // Réattribué sans être ouvert : il arrive chez l'artisan comme un message normal, et c'est au journal.
    const r = await admin.post(`/v1/admin/emails-mis-de-cote/${id}/rattacher`).send({ adresse: "toitures-martin" }).expect(200);
    expect(JSON.stringify(r.body)).not.toContain("confidentiel");
    expect((await admin.get("/v1/admin/emails-mis-de-cote").expect(200)).body.items).toHaveLength(0);
    const recus = (await artisan.get("/v1/recus").expect(200)).body.items as { texte: string | null }[];
    expect(recus).toHaveLength(1);
    expect(recus[0]!.texte).toContain("voici notre devis confidentiel");
    const trace = await ctx.prisma.journalAdmin.findFirstOrThrow({ where: { action: "email:rattache" } });
    expect(trace).toMatchObject({ email: "greg@example.fr" });
    expect(trace.cible).toContain(id);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:lu" } })).toBe(0);
  });

  it("le négoce reçoit l'avis « adresse inconnue », une fois par 24 heures, sans rien de son message", async () => {
    await webhook("adresse-inconnue@mobiiz.fr").expect(200);
    await webhook("autre-inconnue@mobiiz.fr").expect(200);
    const avis = ctx.emails.sent.filter((e) => e.to === "ventes@dupont.example");
    expect(avis).toHaveLength(1);
    expect(avis[0]!.subject).toBe("Adresse inconnue chez Mobiiz");
    expect(avis[0]!.text).toContain("Adresse inconnue chez Mobiiz, vérifie l'adresse de ton client.");
    expect(avis[0]!.text).not.toContain("confidentiel");
    expect(avis[0]!.text).not.toMatch(/plus on est/i);
  });

  it("effacés 30 jours après leur arrivée, réattribués ou non", async () => {
    const vieux = new Date("2026-11-01T10:00:00Z");
    await ctx.prisma.emailMisDeCote.createMany({
      data: [
        { adresse: "x@mobiiz.fr", de: "a@n.example", objet: "", recuLe: vieux },
        { adresse: "y@mobiiz.fr", de: "b@n.example", objet: "", recuLe: vieux, rattacheLe: vieux },
        { adresse: "z@mobiiz.fr", de: "c@n.example", objet: "", recuLe: new Date("2026-12-20T10:00:00Z") },
      ],
    });
    const bilan = await purgerSelonLeRegistre(ctx.prisma, new Date("2026-12-24T03:00:00Z"));
    expect(bilan.misDeCote).toBe(2);
    expect((await ctx.prisma.emailMisDeCote.findMany()).map((m) => m.adresse)).toEqual(["z@mobiiz.fr"]);
  });

  it("l'artisan probable : la seule adresse à deux lettres près, sinon personne", () => {
    const adresses = [{ adresse: "toitures-martin", company: { name: "Toitures Martin" } }, { adresse: "bati-invest", company: { name: "BATI INVEST" } }];
    expect(artisanProbable("toitures-martn@mobiiz.fr", adresses)).toEqual({ adresse: "toitures-martin", entreprise: "Toitures Martin" });
    expect(artisanProbable("batiinvest@mobiiz.fr", adresses)?.adresse).toBe("bati-invest");
    expect(artisanProbable("tout-autre-chose@mobiiz.fr", adresses)).toBeNull();
    expect(artisanProbable("ab@mobiiz.fr", [{ adresse: "aa", company: { name: "A" } }, { adresse: "bb", company: { name: "B" } }])).toBeNull();
  });

  it("BLOQUÉS : l'admin voit expéditeur, adresse, date et raison, jamais l'objet ni le contenu ; il débloque sans ouvrir", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    auth = { spf: "fail", dkim: "fail", dmarc: "fail" };
    await webhook("toitures-martin@mobiiz.fr").expect(200);
    const bloques = (await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items as Record<string, unknown>[];
    expect(bloques).toHaveLength(1);
    expect(Object.keys(bloques[0]!).sort()).toEqual(["adresse", "chezArtisan", "de", "dkim", "dmarc", "id", "raisons", "recuLe", "spf"]);
    expect(bloques[0]!.chezArtisan).toBe(true);
    expect(JSON.stringify(bloques)).not.toContain("confidentiel");
    expect(JSON.stringify(bloques)).not.toContain("Re: votre demande");
    const id = bloques[0]!.id as string;
    // Ancien supprimé : la lecture avec un motif.
    expect((await admin.post(`/v1/admin/emails-mis-de-cote/bloques/${id}/lire`).send({ motif: "Vérifier un e-mail bloqué" })).status).toBe(404);

    // Chez l'artisan : dans « Bloqués », avec sa raison ; ses pièces ne s'ouvrent pas.
    const chezLui = (await artisan.get("/v1/recus/indesirables").expect(200)).body.items as { id: string; bloque: boolean; raison: string }[];
    expect(chezLui).toHaveLength(1);
    expect(chezLui[0]).toMatchObject({ bloque: true });
    expect((await artisan.get("/v1/recus")).body.items).toHaveLength(0);

    const r = await admin.post(`/v1/admin/emails-mis-de-cote/bloques/${id}/debloquer`).expect(200);
    expect(JSON.stringify(r.body)).not.toContain("confidentiel");
    expect((await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items).toHaveLength(0);
    expect((await artisan.get("/v1/recus").expect(200)).body.items).toHaveLength(1);
    expect((await ctx.prisma.journalAdmin.findFirstOrThrow({ where: { action: "email:debloque" } })).cible).toBe(id);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:lu" } })).toBe(0);
  });

  it("BLOQUÉS : l'admin supprime sans ouvrir ; l'artisan, lui, ne télécharge jamais une pièce d'un e-mail bloqué", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    auth = { spf: "fail", dkim: "fail", dmarc: "fail" };
    pieces = [{ filename: "devis.pdf", contentType: "application/pdf", contentBase64: Buffer.from("%PDF-1.4 devis").toString("base64") }];
    await webhook("toitures-martin@mobiiz.fr").expect(200);
    const recu = (await artisan.get("/v1/recus/indesirables").expect(200)).body.items[0] as { id: string };
    const vue = (await artisan.get(`/v1/recus/${recu.id}`).expect(200)).body as { bloque: boolean; raison: string; fichiers: { id: string }[] };
    expect(vue.bloque).toBe(true);
    expect(vue.raison.length).toBeGreaterThan(3);
    expect(vue.fichiers).toHaveLength(1);
    expect((await artisan.get(`/v1/recus/${recu.id}/fichiers/${vue.fichiers[0]!.id}`)).status).toBe(400);

    const id = ((await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items[0] as { id: string }).id;
    await admin.post(`/v1/admin/emails-mis-de-cote/bloques/${id}/supprimer`).expect(200);
    expect((await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items).toHaveLength(0);
    expect((await artisan.get("/v1/recus/indesirables").expect(200)).body.items).toHaveLength(0);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:supprime" } })).toBe(1);
  });

  it("BLOQUÉS : la raison d'une pièce dangereuse, sans le nom de la pièce", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    pieces = [{ filename: "Facture.pdf.exe", contentType: "application/x-msdownload", contentBase64: Buffer.from("MZ binaire").toString("base64") }];
    await webhook("toitures-martin@mobiiz.fr").expect(200);
    const bloques = (await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items as { raisons: string[] }[];
    expect(bloques).toHaveLength(1);
    expect(bloques[0]!.raisons).toContain("Pièce jointe dangereuse (1)");
    expect(JSON.stringify(bloques)).not.toContain("Facture.pdf.exe");
  });

  it("BLOQUÉS : l'artisan débloque lui-même ; le bloqué quitte aussi la liste de l'admin", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    auth = { spf: "fail", dkim: "fail", dmarc: "fail" };
    await webhook("toitures-martin@mobiiz.fr").expect(200);
    const recu = (await artisan.get("/v1/recus/indesirables").expect(200)).body.items[0] as { id: string };
    await artisan.post(`/v1/recus/${recu.id}/indesirable`).send({ indesirable: false }).expect(200);
    expect((await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items).toHaveLength(0);
  });

  it("BLOQUÉS : effacés 30 jours après leur arrivée (chez l'artisan et chez l'admin) ; un e-mail débloqué reste", async () => {
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    void artisan;
    const companyId = (await ctx.prisma.company.findFirstOrThrow({ where: { name: "Toitures Martin" } })).id;
    const vieux = new Date("2026-11-01T10:00:00Z");
    await ctx.prisma.emailRecuArtisan.createMany({
      data: [
        { companyId, adresse: "toitures-martin", de: "x@n.example", objet: "a", recuLe: vieux, indesirable: true, indesirablePar: "mobiiz" },
        { companyId, adresse: "toitures-martin", de: "y@n.example", objet: "b", recuLe: vieux, indesirable: false },
      ],
    });
    await ctx.prisma.emailEntrant.create({ data: { adresse: "toitures-martin@mobiiz.fr", de: "x@n.example", objet: "a", suspect: true, recuLe: vieux } });
    const bilan = await purgerSelonLeRegistre(ctx.prisma, new Date("2026-12-24T03:00:00Z"));
    expect(bilan.bloques).toBe(2);
    expect((await ctx.prisma.emailRecuArtisan.findMany()).map((e) => e.objet)).toEqual(["b"]);
    expect(await ctx.prisma.emailEntrant.count({ where: { suspect: true } })).toBe(0);
  });

  it("un artisan n'ouvre jamais la liste et ne réattribue rien", async () => {
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    await webhook("adresse-inconnue@mobiiz.fr").expect(200);
    const m = await ctx.prisma.emailMisDeCote.findFirstOrThrow();
    expect((await artisan.get("/v1/admin/emails-mis-de-cote")).status).toBe(403);
    expect((await artisan.post(`/v1/admin/emails-mis-de-cote/${m.id}/rattacher`).send({ adresse: "toitures-martin" })).status).toBe(403);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:rattache" } })).toBe(0);
  });
});

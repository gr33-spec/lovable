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
 * inconnue » ; effacés après 30 jours. Les e-mails BLOQUÉS (indésirables) gardent leur règle du 19 décembre (motif).
 */
let ctx: TestContext;
const SECRET = "whsec_" + Buffer.from("secret-de-test-motif").toString("base64");
const CLES = ["GROUPE", "RESEND_WEBHOOK_SECRET", "EMAIL_DOMAINE", "GROUPE_ADMINS", "CONTACT_RENVOI_VERS"] as const;
const avant = Object.fromEntries(CLES.map((k) => [k, process.env[k]]));
let auth = { spf: "pass", dkim: "pass", dmarc: "pass" };
const lecteur: LecteurEmailRecu = {
  lire(): Promise<EmailRecu | null> {
    return Promise.resolve({ from: "Négoce Dupont <ventes@dupont.example>", to: [], subject: "Re: votre demande", date: "2026-12-19T09:00:00.000Z", text: "Bonjour, voici notre devis confidentiel.", html: null, attachments: [], tropLourdes: [], authentification: auth });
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

  /**
   * RÈGLE CHANGÉE (recette de nuit, 25 décembre 2026) : avant, l'admin lisait l'objet d'un e-mail bloqué dans la liste, et
   * son texte et ses pièces jointes avec un motif → plus jamais : l'expéditeur, l'adresse visée, la date, la raison.
   * L'ancien disparaît : la route de lecture répond 404.
   */
  it("un e-mail bloqué (indésirable) : l'admin ne lit ni l'objet, ni le contenu, ni les pièces jointes ; l'ancienne route n'existe plus", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    auth = { spf: "fail", dkim: "fail", dmarc: "fail" };
    await webhook("toitures-martin@mobiiz.fr").expect(200);
    const enBase = await ctx.prisma.emailEntrant.findFirstOrThrow({ where: { suspect: true } });
    expect(enBase.objet).toBe("Re: votre demande");
    await ctx.prisma.emailEntrant.update({ where: { id: enBase.id }, data: { raisons: ["Pièce jointe dangereuse : devis confidentiel.exe"] } });
    const bloques = (await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items as Record<string, unknown>[];
    expect(bloques).toHaveLength(1);
    // Ce que l'admin garde : qui, à qui, quand, pourquoi (et les contrôles de l'expéditeur). Rien d'autre.
    expect(Object.keys(bloques[0]!).sort()).toEqual(["adresse", "de", "dkim", "dmarc", "id", "raisons", "recuLe", "spf"]);
    expect((bloques[0]!.raisons as string[]).length).toBeGreaterThan(0);
    const sorti = JSON.stringify(bloques);
    expect(sorti).not.toContain("confidentiel");
    expect(sorti).not.toContain("votre demande");
    // L'ancienne route de lecture : 404, avec ou sans motif, et rien au journal.
    for (const corps of [{}, { motif: "Vérifier un e-mail bloqué" }]) {
      const r = await admin.post(`/v1/admin/emails-mis-de-cote/bloques/${bloques[0]!.id}/lire`).send(corps);
      expect(r.status).toBe(404);
      expect(JSON.stringify(r.body)).not.toContain("confidentiel");
    }
    expect((await admin.get(`/v1/admin/emails-mis-de-cote/bloques/${bloques[0]!.id}/lire`)).status).toBe(404);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:lu" } })).toBe(0);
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

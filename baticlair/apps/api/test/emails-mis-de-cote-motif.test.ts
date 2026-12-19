import { createHmac } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EmailRecu, LecteurEmailRecu } from "../src/platform/email/contact-entrant.js";
import { EMAIL_RECU } from "../src/platform/tokens.js";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * E-MAILS MIS DE CÔTÉ : LISIBLES EN ENTIER PAR L'ADMIN, AVEC UN MOTIF (Greg, 19 décembre 2026, paquet 2 de l'audit).
 * Par défaut, l'admin ne voit que l'expéditeur, l'objet et la date ; ouvrir le contenu demande un motif, noté au journal de
 * l'admin (qui, quand, pourquoi). Même règle pour les e-mails bloqués (indésirables). Un artisan n'y a jamais accès.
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

describe("e-mails mis de côté : le contenu ne s'ouvre qu'avec un motif, noté au journal", () => {
  it("la liste : expéditeur, objet, date ; « Lire » sans motif est refusé, avec un motif il rend le texte et note qui, quand, pourquoi", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    await webhook("adresse-inconnue@mobiiz.fr").expect(200);
    const liste = (await admin.get("/v1/admin/emails-mis-de-cote").expect(200)).body.items as Record<string, unknown>[];
    expect(liste).toHaveLength(1);
    expect(Object.keys(liste[0]!).sort()).toEqual(["adresse", "de", "id", "objet", "recuLe"]);
    expect(JSON.stringify(liste)).not.toContain("confidentiel");
    const id = liste[0]!.id as string;

    expect((await admin.post(`/v1/admin/emails-mis-de-cote/${id}/lire`).send({})).status).toBe(400);
    expect((await admin.post(`/v1/admin/emails-mis-de-cote/${id}/lire`).send({ motif: "" })).status).toBe(400);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:lu" } })).toBe(0);

    const lu = (await admin.post(`/v1/admin/emails-mis-de-cote/${id}/lire`).send({ motif: "Signalement d'un artisan" }).expect(200)).body;
    expect(lu.texte).toContain("voici notre devis confidentiel");
    const trace = await ctx.prisma.journalAdmin.findFirstOrThrow({ where: { action: "email:lu" } });
    expect(trace).toMatchObject({ email: "greg@example.fr" });
    expect(trace.cible).toContain(id);
    expect(trace.cible).toContain("motif : Signalement d'un artisan");
    expect(trace.createdAt).toBeInstanceOf(Date);
  });

  it("un e-mail bloqué (indésirable) : même règle, le contenu relu seulement avec un motif", async () => {
    const { agent: admin } = await signUpWithCompany(ctx.app, "greg@example.fr", "BATI INVEST");
    await doubleAuthentification(ctx, admin, "greg@example.fr");
    await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    auth = { spf: "fail", dkim: "fail", dmarc: "fail" };
    await webhook("toitures-martin@mobiiz.fr").expect(200);
    const bloques = (await admin.get("/v1/admin/emails-mis-de-cote/bloques").expect(200)).body.items as { id: string }[];
    expect(bloques).toHaveLength(1);
    expect(JSON.stringify(bloques)).not.toContain("confidentiel");
    expect((await admin.post(`/v1/admin/emails-mis-de-cote/bloques/${bloques[0]!.id}/lire`).send({})).status).toBe(400);
    const lu = (await admin.post(`/v1/admin/emails-mis-de-cote/bloques/${bloques[0]!.id}/lire`).send({ motif: "Vérifier un e-mail bloqué" }).expect(200)).body;
    expect(lu.texte).toContain("confidentiel");
    expect((await ctx.prisma.journalAdmin.findFirstOrThrow({ where: { action: "email:lu" } })).cible).toContain("motif : Vérifier un e-mail bloqué");
  });

  it("un artisan ne lit jamais un e-mail mis de côté, même avec un motif", async () => {
    const { agent: artisan } = await signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
    await webhook("adresse-inconnue@mobiiz.fr").expect(200);
    const m = await ctx.prisma.emailMisDeCote.findFirstOrThrow();
    expect((await artisan.post(`/v1/admin/emails-mis-de-cote/${m.id}/lire`).send({ motif: "Signalement d'un artisan" })).status).toBe(403);
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "email:lu" } })).toBe(0);
  });
});

import { createHmac } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EmailRecu, LecteurEmailRecu } from "../src/platform/email/contact-entrant.js";
import type { Alerter, AlertKind } from "../src/platform/alerts/alerter.js";
import { ALERTER, CONFIG, EMAIL_RECU } from "../src/platform/tokens.js";
import type { AppConfig } from "../src/platform/config/config.js";
import { ReponsesRecuesService } from "../src/modules/adresse-mobiiz/application/reponses-recues.service.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * CLASSER LES RÉPONSES LE MOINS SOUVENT POSSIBLE (Greg, 11 décembre 2026). Mobiiz range tout seul seulement sans aucun
 * doute : le repère de la demande ; l'adresse exacte du négoce (ou son domaine professionnel, ou une adresse apprise) ET
 * une seule demande possible. Sinon, rien : l'artisan choisit dans le message, en un geste. Aucun appel réseau.
 */
let ctx: TestContext;
const SECRET = "whsec_" + Buffer.from("secret-du-webhook-classement-00").toString("base64");
const CLES = ["GROUPE", "RESEND_WEBHOOK_SECRET", "EMAIL_DOMAINE", "GROUPE_ADMINS", "CONTACT_RENVOI_VERS"] as const;
const avant = Object.fromEntries(CLES.map((k) => [k, process.env[k]]));
const OK = { spf: "pass", dkim: "pass", dmarc: "pass" };
let recuSimule: Partial<EmailRecu> = {};
const alertes: { kind: AlertKind; message: string }[] = [];
const alerter: Alerter = { enabled: true, alert: (kind, message) => void alertes.push({ kind, message }) };
const lecteur: LecteurEmailRecu = {
  lire(): Promise<EmailRecu | null> {
    return Promise.resolve({ from: "Négoce Dupont <ventes@dupont.example>", to: [], subject: "Re: votre demande", date: "2026-11-22T09:00:00.000Z", text: "Bonjour, voici notre devis.", html: null, attachments: [], tropLourdes: [], authentification: OK, ...recuSimule });
  },
};
function signe(corps: string, id = `msg_${Math.random().toString(36).slice(2)}`, ts = Math.floor(Date.now() / 1000)) {
  const sig = createHmac("sha256", Buffer.from(SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" };
}
const corpsDe = (to: string, subject: string, from: string) => JSON.stringify({ type: "email.received", data: { email_id: `em_${Math.random().toString(36).slice(2)}`, from, to: [to], subject } });
const webhook = (to: string, subject = "Re: votre demande", from = "ventes@dupont.example") => {
  const corps = corpsDe(to, subject, from);
  return request(ctx.app.getHttpServer()).post("/v1/webhooks/resend").set(signe(corps)).send(corps);
};

beforeAll(async () => {
  process.env.GROUPE = "off";
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  process.env.EMAIL_DOMAINE = "mobiiz.fr";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  delete process.env.CONTACT_RENVOI_VERS;
  ctx = await createTestApp((b) => b.overrideProvider(EMAIL_RECU).useValue(lecteur).overrideProvider(ALERTER).useValue(alerter));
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
  alertes.length = 0;
});

async function demandeEnvoyee(agent: Agent, negoce: { name: string; email: string } = { name: "Négoce Dupont", email: "ventes@dupont.example" }, reference = "Dupont") {
  const q = (await agent.post("/v1/quantitatifs").send({ reference, adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] })).body;
  let current = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0];
    current = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await agent.post(`/v1/quantitatifs/${q.id}/validation`)).status).toBe(200);
  const existant = ((await agent.get("/v1/suppliers")).body.items as { id: string; email: string }[]).find((s) => s.email === negoce.email);
  const supplier = existant ?? (await agent.post("/v1/suppliers").send(negoce)).body;
  const res = await agent.post(`/v1/projects/${q.projetId}/price-requests`).send({ supplierIds: [supplier.id] });
  const recipientId = res.body.recipients[0].id as string;
  await agent.post(`/v1/price-request-recipients/${recipientId}/send`).expect(200);
  const etiquette = (await ctx.prisma.priceRequestRecipient.findUniqueOrThrow({ where: { id: recipientId } })).etiquette!;
  ctx.emails.clear();
  return { projectId: q.projetId as string, recipientId, etiquette };
}


type Recu = { id: string; demande: { recipientId: string } | null; rangeParMobiiz: boolean; simpleMessage: boolean };
const recu = async (agent: Agent, id: string) => (await agent.get(`/v1/recus/${id}`)).body as Recu;
const artisan = () => signUpWithCompany(ctx.app, "artisan@example.fr", "Toitures Martin");
const ADR = "toitures-martin@mobiiz.fr";

describe("A. Mobiiz classe tout seul seulement quand il n'y a aucun doute", () => {
  it("le repère de la demande dans l'objet : classé, « rangé par Mobiiz »", async () => {
    const { agent } = await artisan();
    const { recipientId, etiquette } = await demandeEnvoyee(agent);
    recuSimule = { subject: `Re: Demande de prix [réf. ${etiquette}]` };
    const r = (await webhook(ADR, `Re: Demande de prix [réf. ${etiquette}]`)).body;
    const e = await recu(agent, r.id);
    expect(e.demande?.recipientId).toBe(recipientId);
    expect(e.rangeParMobiiz).toBe(true);
  });

  it("le repère dans l'adresse de réponse : classé", async () => {
    const { agent } = await artisan();
    const { recipientId, etiquette } = await demandeEnvoyee(agent);
    const r = (await webhook(`toitures-martin+r${etiquette}@mobiiz.fr`)).body;
    expect((await recu(agent, r.id)).demande?.recipientId).toBe(recipientId);
  });

  it("l'adresse exacte du négoce, une seule demande en attente : classé dans cette demande, sans repère", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent);
    recuSimule = { subject: "Votre devis" };
    const r = (await webhook(ADR, "Votre devis")).body;
    expect(r.rattache !== undefined).toBe(true);
    const e = await recu(agent, r.id);
    expect(e.demande?.recipientId).toBe(recipientId);
    expect(e.rangeParMobiiz).toBe(true);
    // La notification mène au message, jamais à l'ancien écran de classement.
    const alerte = await ctx.prisma.alerteCourte.findFirst({ where: { cle: `negoce:${r.id}` } });
    expect(alerte?.href).toBe(`/messages/negoce/${r.id}`);
  });

  it("une seule demande envoyée dans les 30 jours, DÉJÀ répondue : la suite du même fil est classée avec elle", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent);
    await ctx.prisma.priceRequestRecipient.update({ where: { id: recipientId }, data: { reponduLe: new Date() } });
    recuSimule = { subject: "Complément" };
    const r = (await webhook(ADR, "Complément")).body;
    expect((await recu(agent, r.id)).demande?.recipientId).toBe(recipientId);
  });

  it("le nom de domaine professionnel du négoce (autre adresse, même société) : classé", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent);
    recuSimule = { from: "Julie <julie@dupont.example>", subject: "Devis" };
    const r = (await webhook(ADR, "Devis", "julie@dupont.example")).body;
    expect((await recu(agent, r.id)).demande?.recipientId).toBe(recipientId);
  });

  it("gmail : une AUTRE adresse gmail n'est jamais reconnue par le domaine ; seule l'adresse exacte l'est", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent, { name: "Négoce Martin", email: "negoce.martin@gmail.com" });
    recuSimule = { from: "Pierre <pierre.autre@gmail.com>", subject: "Devis" };
    const autre = (await webhook(ADR, "Devis", "pierre.autre@gmail.com")).body;
    expect((await recu(agent, autre.id)).demande).toBeNull();
    recuSimule = { from: "Négoce Martin <negoce.martin@gmail.com>", subject: "Devis" };
    const exacte = (await webhook(ADR, "Devis", "negoce.martin@gmail.com")).body;
    expect((await recu(agent, exacte.id)).demande?.recipientId).toBe(recipientId);
  });

  it("deux demandes possibles pour le même négoce : pas de classement, la question est posée (devinées, la plus probable d'abord)", async () => {
    const { agent } = await artisan();
    const a = await demandeEnvoyee(agent, undefined, "Toiture Lannion");
    const b = await demandeEnvoyee(agent, undefined, "Toiture Paimpol");
    recuSimule = { subject: "Devis Paimpol" };
    const r = (await webhook(ADR, "Devis Paimpol")).body;
    expect((await recu(agent, r.id)).demande).toBeNull();
    const p = (await agent.get(`/v1/recus/demandes?email=${r.id}`)).body as { devinees: { recipientId: string; chantier: string }[]; demandes: { negoces: unknown[] }[]; suggestion: unknown };
    expect(p.devinees.length).toBeGreaterThanOrEqual(2);
    expect(p.devinees.length).toBeLessThanOrEqual(3);
    // Même négoce, puis les mots de l'objet proches du nom du chantier : Paimpol d'abord.
    expect(p.devinees[0]!.recipientId).toBe(b.recipientId);
    expect(p.devinees[1]!.recipientId).toBe(a.recipientId);
    expect(p.suggestion).not.toBeNull();
    // « Autre demande » : une ligne par demande, jamais une par négoce.
    expect(p.demandes).toHaveLength(2);
  });

  it("l'adresse apprise : classé à la main une fois, l'e-mail suivant de la même adresse est rangé tout seul", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent);
    recuSimule = { from: "Comptoir <comptoir@autre-adresse.example>", subject: "Devis" };
    const premier = (await webhook(ADR, "Devis", "comptoir@autre-adresse.example")).body;
    expect((await recu(agent, premier.id)).demande).toBeNull();
    await agent.post(`/v1/recus/${premier.id}/rattacher`).send({ recipientId }).expect(200);
    const second = (await webhook(ADR, "Devis", "comptoir@autre-adresse.example")).body;
    const e = await recu(agent, second.id);
    expect(e.demande?.recipientId).toBe(recipientId);
    expect(e.rangeParMobiiz).toBe(true);
  });

  it("l'adresse apprise, mais deux demandes possibles : pas de classement", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent, undefined, "Toiture Lannion");
    recuSimule = { from: "Comptoir <comptoir@autre-adresse.example>", subject: "Devis" };
    const premier = (await webhook(ADR, "Devis", "comptoir@autre-adresse.example")).body;
    await agent.post(`/v1/recus/${premier.id}/rattacher`).send({ recipientId }).expect(200);
    await demandeEnvoyee(agent, undefined, "Toiture Paimpol");
    const second = (await webhook(ADR, "Devis", "comptoir@autre-adresse.example")).body;
    expect((await recu(agent, second.id)).demande).toBeNull();
  });

  it("« Annuler » d'un classement à la main oublie l'adresse apprise", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent);
    recuSimule = { from: "Comptoir <comptoir@autre-adresse.example>", subject: "Devis" };
    const premier = (await webhook(ADR, "Devis", "comptoir@autre-adresse.example")).body;
    await agent.post(`/v1/recus/${premier.id}/rattacher`).send({ recipientId }).expect(200);
    const annule = (await agent.post(`/v1/recus/${premier.id}/detacher`).send({}).expect(200)).body as Recu;
    expect(annule.demande).toBeNull();
    const second = (await webhook(ADR, "Devis", "comptoir@autre-adresse.example")).body;
    expect((await recu(agent, second.id)).demande).toBeNull();
  });

  it("« Changer de demande » : un e-mail rangé par Mobiiz passe dans une autre demande, et n'est plus « rangé par Mobiiz »", async () => {
    const { agent } = await artisan();
    const { recipientId } = await demandeEnvoyee(agent, undefined, "Toiture Lannion");
    const r = (await webhook(ADR, "Devis")).body;
    expect((await recu(agent, r.id)).demande?.recipientId).toBe(recipientId);
    const autre = await demandeEnvoyee(agent, { name: "Tuilerie de l'Ouest", email: "devis@tuilerie.example" }, "Toiture Paimpol");
    const change = (await agent.post(`/v1/recus/${r.id}/rattacher`).send({ recipientId: autre.recipientId }).expect(200)).body as Recu;
    expect(change.demande?.recipientId).toBe(autre.recipientId);
    expect(change.rangeParMobiiz).toBe(false);
  });

  it("un expéditeur non prouvé (DMARC absent) n'est jamais rangé tout seul, même à l'adresse exacte", async () => {
    const { agent } = await artisan();
    await demandeEnvoyee(agent);
    recuSimule = { authentification: null, subject: "Devis" };
    const r = (await webhook(ADR, "Devis")).body;
    expect((await recu(agent, r.id)).demande).toBeNull();
  });
});

describe("C. « Aucune, c'est un simple message »", () => {
  it("le message reste dans Messages, sans pastille « ? » ; « Annuler » le remet à relier", async () => {
    const { agent } = await artisan();
    await demandeEnvoyee(agent);
    recuSimule = { from: "Pub <promo@pub.example>", subject: "Promo" };
    const r = (await webhook(ADR, "Promo", "promo@pub.example")).body;
    const aRelier = async () => ((await agent.get("/v1/messagerie")).body.autres as { cle: string; aClasser?: boolean }[]).find((i) => i.cle === `negoce:${r.id}`);
    expect((await aRelier())?.aClasser).toBe(true);
    const s = (await agent.post(`/v1/recus/${r.id}/simple-message`).send({ simple: true }).expect(200)).body as Recu;
    expect(s.simpleMessage).toBe(true);
    const apres = await aRelier();
    expect(apres).toBeDefined();
    expect(apres?.aClasser).toBe(false);
    await agent.post(`/v1/recus/${r.id}/simple-message`).send({ simple: false }).expect(200);
    expect((await aRelier())?.aClasser).toBe(true);
  });
});

describe("E. ménage : ni recette interne ni données « (démo) » chez un artisan en production", () => {
  it("en production, un e-mail de recette@mobiiz.fr n'entre jamais dans les messages d'un artisan", async () => {
    const service = ctx.app.get(ReponsesRecuesService) as unknown as { enProduction: boolean };
    service.enProduction = true;
    try {
      const { agent } = await artisan();
      recuSimule = { from: "Recette <recette@mobiiz.fr>", subject: "Essai" };
      const r = (await webhook(ADR, "Essai", "recette@mobiiz.fr")).body;
      expect(r.raison).toBe("recette_interne");
      expect((await agent.get("/v1/recus")).body.items).toHaveLength(0);
    } finally {
      service.enProduction = false;
    }
  });

  it("en production, le chantier fictif et ses négoces « (démo) » ne se créent jamais", async () => {
    const config = ctx.app.get<AppConfig>(CONFIG);
    config.vercelProduction = true;
    try {
      const { agent } = await artisan();
      expect((await agent.post("/v1/demo/project")).status).toBe(403);
      expect(((await agent.get("/v1/suppliers")).body.items as { name: string }[]).some((s) => s.name.includes("(démo)"))).toBe(false);
    } finally {
      config.vercelProduction = false;
    }
  });
});

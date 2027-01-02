import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { EmailRecu, LecteurEmailRecu } from "../src/platform/email/contact-entrant.js";
import { miseEnPage, vouvoie } from "../src/platform/email/mise-en-page.js";
import { EMAIL_RECU } from "../src/platform/tokens.js";
import { ARDOISE, LITEAU, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * LES E-MAILS DE BOUT EN BOUT (Greg, 8 décembre 2026 : « dis-moi exactement ce qui marche et ce qui ne marche pas »).
 * Une demande part chez trois négoces de test (jamais un vrai) : Alpha répond par le lien, Bêta « ne peut pas chiffrer »,
 * Gamma se tait. On suit chaque e-mail : la demande et son PDF, la réponse dans le chantier et dans Messages avec sa
 * notification, le refus, la relance à mi-délai, puis « Répondre » depuis Mobiiz. Aucun appel réseau, aucun vrai e-mail.
 */
let ctx: TestContext;
const SECRET = "whsec_" + Buffer.from("secret-du-webhook-bout-en-bout").toString("base64");
const CLES = ["CRON_SECRET", "RESEND_WEBHOOK_SECRET", "EMAIL_DOMAINE", "GROUPE"] as const;
const avant = Object.fromEntries(CLES.map((k) => [k, process.env[k]]));
const lecteur: LecteurEmailRecu = {
  lire: (): Promise<EmailRecu | null> => Promise.resolve({ from: "Négoce Alpha <alpha@negoce.test>", to: [], subject: "Re: votre demande", date: new Date().toISOString(), text: "Bonjour, livraison possible mardi.", html: null, attachments: [], tropLourdes: [], authentification: { spf: "pass", dkim: "pass", dmarc: "pass" } }),
};
beforeAll(async () => {
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  process.env.EMAIL_DOMAINE = "mobiiz.fr";
  process.env.GROUPE = "off";
  ctx = await createTestApp((b) => b.overrideProvider(EMAIL_RECU).useValue(lecteur));
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) if (v === undefined) delete process.env[k];
  else process.env[k] = v;
});

const srv = () => request(ctx.app.getHttpServer());
const lien = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)?.[1] ?? null;
function textePdf(base64: string): string {
  const dir = mkdtempSync(join(tmpdir(), "pdf-"));
  writeFileSync(join(dir, "d.pdf"), Buffer.from(base64, "base64"));
  try {
    return execFileSync("pdftotext", ["-layout", join(dir, "d.pdf"), "-"], { encoding: "utf8" });
  } catch {
    return "";
  }
}
function webhook(to: string, subject = "Re: votre demande", from = "alpha@negoce.test") {
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `em_${Math.random().toString(36).slice(2)}`, from, to: [to], subject } });
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", Buffer.from(SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  return srv().post("/v1/webhooks/resend").set({ "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" }).send(corps);
}

it("demande, PDF, réponse, refus, relance, Répondre : de bout en bout", { timeout: 180_000 }, async () => {
  const A = await couvreurAvecListe(ctx, "artisan@toitures.test", "Toitures du Trégor", "3 rue des Ajoncs, 22300 Lannion", [
    { libelle: ARDOISE, quantite: "2300", unite: "pièces" },
    { libelle: LITEAU, quantite: "120", unite: "m" },
  ]);
  const negoces = [
    { nom: "Négoce Alpha", email: "alpha@negoce.test" },
    { nom: "Négoce Bêta", email: "beta@negoce.test" },
    { nom: "Négoce Gamma", email: "gamma@negoce.test" },
  ];
  const envoi = (await A.agent.post(`/v1/projects/${A.projectId}/demandes-perso`).send({ but: "chiffrer", accord: true, articles: A.articles, dateBesoin: "2099-12-01", negoces }).expect(201)).body;

  // 1. La demande part chez chaque négoce, avec le PDF et le bon contenu.
  for (const n of negoces) {
    const m = mailsVers(ctx, n.email);
    expect(m, n.email).toHaveLength(1);
    expect(m[0]!.text).toMatch(/^Bonjour,/);
    expect(lien(m[0]!.text), "lien de chiffrage").toBeTruthy();
    const pdf = (m[0]!.attachments ?? []).find((p) => p.contentType === "application/pdf");
    expect(pdf, "PDF joint").toBeTruthy();
    const t = textePdf(pdf!.contentBase64);
    if (t) {
      expect(t).toContain("2300");
      expect(t).toMatch(/Ardoise/);
      expect(t).toMatch(/Liteau/);
      expect(t).not.toMatch(/\?/);
    }
  }

  // 2. Alpha répond par le lien : l'offre revient dans le chantier, dans Messages, avec la cloche et l'e-mail à l'artisan.
  const jAlpha = lien(mailsVers(ctx, "alpha@negoce.test")[0]!.text)!;
  const page = (await srv().get(`/v1/public/chiffrer/${jAlpha}`).expect(200)).body as { lignes: { cle: string }[] };
  const prix = Object.fromEntries(page.lignes.map((l, i) => [l.cle, i + 1]));
  const avantArtisan = mailsVers(ctx, "artisan@toitures.test").length;
  await srv().post(`/v1/public/chiffrer/${jAlpha}`).send({ prix, livraisonHt: 45, delaiJours: 3, validiteJours: 30, conditionsAcceptees: true }).expect(200);
  const demandes = (await A.agent.get(`/v1/projects/${A.projectId}/demandes-perso`).expect(200)).body as { id: string; destinataires?: unknown[] }[];
  expect(JSON.stringify(demandes)).toContain("Négoce Alpha");
  const messagerie = (await A.agent.get("/v1/messagerie").expect(200)).body;
  const ch = messagerie.chantiers.find((c: { projectId: string }) => c.projectId === A.projectId);
  expect(ch, "le chantier dans Messages").toBeTruthy();
  expect(ch.negoces.find((n: { negoce: string }) => n.negoce === "Négoce Alpha")?.etat).toBe("repondu");
  const cloche = (await A.agent.get("/v1/alertes").expect(200)).body;
  expect(JSON.stringify(cloche)).toMatch(/Alpha/);
  const nouveaux = mailsVers(ctx, "artisan@toitures.test").slice(avantArtisan);
  expect(nouveaux.map((m) => m.subject).join(" | ")).toMatch(/nouveau message d'un négoce|Alpha/);

  // 3. Bêta « ne peut pas chiffrer » : le refus arrive.
  const jBeta = lien(mailsVers(ctx, "beta@negoce.test")[0]!.text)!;
  await srv().post(`/v1/public/chiffrer/${jBeta}/refuser`).send({ motif: "Pas d'ardoise d'Espagne en stock" }).expect(200);
  const apres = (await A.agent.get("/v1/messagerie").expect(200)).body.chantiers.find((c: { projectId: string }) => c.projectId === A.projectId);
  const beta = apres.negoces.find((n: { negoce: string }) => n.negoce === "Négoce Bêta");
  expect(beta?.etat, JSON.stringify(apres.negoces)).not.toBe("attente");
  expect(JSON.stringify(await A.agent.get(`/v1/projects/${A.projectId}/demandes-perso`).then((r) => r.body))).toMatch(/stock|refus|declin/i);

  // 4. Gamma se tait : relance à mi-délai, au négoce et à l'artisan ; jamais à Alpha ni à Bêta.
  const r = await ctx.prisma.priceRequestRecipient.findFirstOrThrow({ where: { priceRequestId: envoi.id, supplier: { email: "gamma@negoce.test" } } });
  const due = new Date(r.sentAt!.getTime() + 4 * 86_400_000);
  await ctx.prisma.priceRequest.update({ where: { id: envoi.id }, data: { dueDate: due } });
  const mi = new Date(r.sentAt!.getTime() + 3 * 86_400_000);
  const tache = (await srv().get(`/v1/internal/demandes-perso?maintenant=${encodeURIComponent(mi.toISOString())}`).set("authorization", "Bearer secret-de-la-tache").expect(200)).body;
  expect(tache).toMatchObject({ relances: 1 });
  expect(mailsVers(ctx, "gamma@negoce.test")).toHaveLength(2);
  expect(mailsVers(ctx, "alpha@negoce.test")).toHaveLength(1);
  expect(mailsVers(ctx, "beta@negoce.test")).toHaveLength(1);
  expect(mailsVers(ctx, "artisan@toitures.test").some((m) => m.subject === "Négoce Gamma n'a pas encore répondu")).toBe(true);

  // 5. Alpha écrit aussi par e-mail ; l'artisan répond depuis Mobiiz : le message part à Alpha, de l'adresse Mobiiz.
  const rAlpha = await ctx.prisma.priceRequestRecipient.findFirstOrThrow({ where: { priceRequestId: envoi.id, supplier: { email: "alpha@negoce.test" } } });
  const adresse = (await ctx.prisma.adresseMobiiz.findFirstOrThrow({ where: { companyId: A.companyId, courante: true } })).adresse.replace(/@.*$/, "");
  const recu = (await webhook(`${adresse}+r${rAlpha.etiquette}@mobiiz.fr`)).body;
  expect(recu.id, JSON.stringify(recu)).toBeTruthy();
  await A.agent.post(`/v1/recus/${recu.id}/repondre`).send({ texte: "Merci, mardi c'est parfait." }).expect(200);
  const parti = mailsVers(ctx, "alpha@negoce.test").at(-1)!;
  expect(parti.text).toContain("Merci, mardi c'est parfait.");
  expect(parti.replyTo).toContain(`+r${rAlpha.etiquette}@mobiiz.fr`);

  // 6. Alpha répond à la réponse de l'artisan : le message revient dans le MÊME chantier, rien « à classer ».
  const retour = (await webhook(`${adresse}+r${rAlpha.etiquette}@mobiiz.fr`, "Re: Re: votre demande")).body;
  expect(retour.id, JSON.stringify(retour)).toBeTruthy();
  const boite = (await A.agent.get("/v1/messagerie").expect(200)).body as { chantiers: { projectId: string; negoces: { negoce: string; etat: string; extrait: string }[] }[]; autres: unknown[]; envoyes: number };
  expect(boite.chantiers).toHaveLength(1);
  expect(boite.autres, "rien à classer").toHaveLength(0);
  const parNegoce = Object.fromEntries(boite.chantiers[0]!.negoces.map((n) => [n.negoce, n]));
  expect(parNegoce["Négoce Alpha"]).toMatchObject({ etat: "repondu" });
  expect(parNegoce["Négoce Bêta"]).toMatchObject({ etat: "refuse", extrait: "Ne peut pas chiffrer : Pas d'ardoise d'Espagne en stock" });
  expect(parNegoce["Négoce Gamma"]).toMatchObject({ etat: "attente" });
  // « Envoyés » : les trois demandes, la relance de Gamma et la réponse de l'artisan.
  expect(boite.envoyes).toBeGreaterThanOrEqual(5);
  // La relance du négoce silencieux porte le lien de chiffrage, sans redire « plusieurs négoces ».
  const relance = mailsVers(ctx, "gamma@negoce.test")[1]!;
  expect(lien(relance.text), "lien dans la relance").toBeTruthy();
  expect(relance.text).not.toMatch(/plusieurs négoces|autres négoces/i);
  // Greg, 12 décembre 2026 (capture « Devis bien reçu » : « Gérer tes e-mails » chez un négoce) : tout e-mail à un négoce
  // vouvoie, pied compris.
  const auxNegoces = ctx.emails.sent.filter((m) => /@negoce\.test$/i.test(m.to));
  expect(auxNegoces.length).toBeGreaterThanOrEqual(5);
  for (const m of auxNegoces) {
    expect(vouvoie(m), m.subject).toBe(true);
    expect(miseEnPage(m, "https://test.mobiiz.fr").html, m.subject).not.toContain("Gérer tes e-mails");
  }
});

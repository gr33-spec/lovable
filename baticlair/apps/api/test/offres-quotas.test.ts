import { runWithRequestContext } from "../src/platform/logging/request-context.js";
import { randomUUID } from "node:crypto";
import { PHRASE_ANALYSES_OFFERTES_UTILISEES, phrasePlafondAtteint } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AnalysisMeter } from "../src/modules/ai-usage/index.js";
import { DroitsService, PHRASE_EMAIL_A_VERIFIER } from "../src/modules/recentrage/application/droits.service.js";
import { ReglagePlafondsIa } from "../src/platform/reglages/reglage-plafonds-ia.js";
import { DEVIS_7954_PDF } from "./support/devis7954-pdf.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LES FORMULES ET LEURS GARDE-FOUS (RÈGLE CHANGÉE, Greg, 15 novembre 2026) : un compte GRATUIT a 3 analyses offertes EN
 * TOUT (devis, photo et liste confondus) ; un abonné PRO ou PRO MAX n'a aucun nombre à l'écran, mais un plafond CACHÉ en
 * euros par mois d'abonnement (10 € et 20 € pour commencer, réglables dans l'admin), dit seulement quand il est atteint ;
 * un devis de plus de 150 lignes compte pour 2 analyses offertes, et l'artisan le voit AVANT la lecture ; une analyse
 * demande une adresse e-mail vérifiée. Avant (30 octobre 2026) : Découverte 1 + 3, Essentiel 3 + 10, Pro 8 + 30 par mois.
 */
let ctx: TestContext;
const VARS = ["GROUPE", "ZONES_ACTIVES", "MODE_REGROUPEMENT"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  // Pro Max est masqué au lancement (Greg, 28 novembre 2026) ; ce fichier éprouve sa mécanique, rouverte par le réglage.
  process.env.PRO_MAX = "on";
  delete process.env.MODE_REGROUPEMENT; // le défaut : automatique
  process.env.GROUPE = "on";
  process.env.ZONES_ACTIVES = "22";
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
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64");
const ceMois = () => new Date().toISOString().slice(0, 7);
const JOUR = 86_400_000;
/** Un abonnement pris il y a 10 jours : le mois d'abonnement en cours a commencé il y a 10 jours. */
const abonner = (companyId: string, formule: "pro" | "promax") =>
  ctx.prisma.abonnement.create({ data: { companyId, statut: "actif", fournisseur: "simule", formule, periodeDebut: new Date(Date.now() - 10 * JOUR), periodeFin: new Date(Date.now() + 20 * JOUR) } });
/** Un appel IA payé par ce compte : `eur` euros (au taux des tests, 0,92 € pour 1 $). */
const depense = (companyId: string, eur: number, quand = new Date()) =>
  ctx.prisma.aiExecution.create({ data: { companyId, task: "takeoff_extraction", route: "text", provider: "anthropic", model: "test", promptId: "p", promptVersion: 1, costMicroUsd: BigInt(Math.round((eur / 0.92) * 1_000_000)), priceTableVersion: "test", status: "success", durationMs: 1, createdAt: quand } });
const analyse = (companyId: string, projectId: string, billingMonth: string, poids = 1) =>
  ctx.prisma.aiAnalysis.create({ data: { companyId, projectId, documentId: randomUUID(), kind: "client_quote", status: "completed", billable: true, billingMonth, poids } });
const scan = (companyId: string, quand = new Date()) =>
  ctx.prisma.aiExecution.create({ data: { companyId, task: "lecture_liste", route: "vision", provider: "anthropic", model: "test", promptId: "lecture_liste", promptVersion: 1, costMicroUsd: 0n, priceTableVersion: "test", status: "success", durationMs: 1, createdAt: quand } });

async function compte(email: string) {
  const a = await signUpWithCompany(ctx.app, email, "Toitures A", ["roofing"]);
  await a.agent.patch("/v1/company/profile").send({ name: "Toitures A", address: "3 rue de la Gare, 22300 Lannion", siret: null, phone: null, email: null }).expect(200);
  const projet = (await a.agent.post("/v1/projects").send({ name: "Chantier" }).expect(201)).body.id as string;
  return { ...a, projet };
}

describe("les formules et leurs garde-fous", () => {
  /** Un devis sur un NOUVEAU chantier. */
  const nouvelle = (a: { companyId: string; projet: string }) => ({ companyId: a.companyId, userId: null, projectId: randomUUID() as string, documentId: randomUUID(), kind: "client_quote" as const });

  it("Gratuit : 3 analyses offertes en tout, scans de liste compris ; la jauge le dit avant le dépôt, puis le paywall, sans rien dépenser", async () => {
    const a = await compte("a@toitures.fr");
    // Aucun compteur « formule » : seulement ce qui reste des analyses offertes.
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body).toEqual({ jauge: { limite: 3, utilisees: 0, restantes: 3, parMois: false }, quotas: null });
    const meter = ctx.app.get(AnalysisMeter);
    // Une analyse de devis (même ancienne) et un scan de liste : il en reste une.
    await analyse(a.companyId, randomUUID(), "2026-07");
    await scan(a.companyId);
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body.jauge).toMatchObject({ restantes: 1 });
    await expect(meter.begin(nouvelle(a))).resolves.toMatchObject({ status: "go" });
    // Un second scan : les trois sont prises. Ni devis ni liste ne sont plus lus.
    await scan(a.companyId);
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body.jauge).toMatchObject({ restantes: 0 });
    await expect(meter.begin(nouvelle(a))).rejects.toMatchObject({ code: "abonnement_requis", details: { refus: "lectures", phrase: PHRASE_ANALYSES_OFFERTES_UTILISEES } });
    const avant = await ctx.prisma.aiExecution.count({ where: { companyId: a.companyId } });
    const r = await a.agent.post(`/v1/projects/${a.projet}/liste?ecran=1`).attach("file", PNG, { filename: "liste.png", contentType: "image/png" });
    expect(r.status).toBe(402);
    expect(r.body.error.details).toMatchObject({ refus: "scans", phrase: "Tes 3 analyses offertes sont utilisées. Tes chantiers commencés vont jusqu'au bout. Pour en démarrer un autre avec Mobiiz, passe à Pro, ou note ta liste à la main : c'est gratuit." });
    expect(await ctx.prisma.aiExecution.count({ where: { companyId: a.companyId } })).toBe(avant);
    // L'assistant connecté ne coûte plus rien non plus : le code seul répond.
    expect(await meter.iaPermise(a.companyId, null)).toBe(false);
  });

  it("UNE ANALYSE OFFERTE = UN CHANTIER COMMENCÉ (Greg, 28 décembre 2026) : le 3e va jusqu'au bout (devis, photo, conversation), le 4e est refusé", async () => {
    const a = await compte("a@toitures.fr");
    const meter = ctx.app.get(AnalysisMeter);
    await analyse(a.companyId, randomUUID(), ceMois());
    await analyse(a.companyId, randomUUID(), ceMois());
    // Le 3e chantier commence par un devis.
    const surLe3e = () => ({ ...nouvelle(a), projectId: a.projet });
    const premier = await meter.begin(surLe3e());
    await meter.complete(premier.analysis.id);
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body.jauge).toMatchObject({ utilisees: 3, restantes: 0 });
    // Un devis de plus, même gros, une photo de liste, sa conversation : tout passe, rien ne se décompte.
    const gros = await meter.begin({ ...surLe3e(), poids: 2 });
    expect((await ctx.prisma.aiAnalysis.findUniqueOrThrow({ where: { id: gros.analysis.id } })).poids).toBe(1);
    await meter.complete(gros.analysis.id);
    await expect(meter.verifierScan(a.companyId, null, a.projet)).resolves.toBeUndefined();
    await a.agent.post(`/v1/projects/${a.projet}/liste?ecran=1`).attach("file", PNG, { filename: "liste.png", contentType: "image/png" }).expect((r) => expect(r.status).toBeLessThan(300));
    expect(await meter.iaPermise(a.companyId, null, { projetId: a.projet })).toBe(true);
    expect((await a.agent.get(`/v1/ai-usage/jauge?chantier=${a.projet}`).expect(200)).body.jauge).toBeNull();
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body.jauge).toMatchObject({ utilisees: 3 });
    // Un 4e chantier : ni devis, ni photo, ni conversation.
    await expect(meter.begin(nouvelle(a))).rejects.toMatchObject({ code: "abonnement_requis", details: { phrase: PHRASE_ANALYSES_OFFERTES_UTILISEES } });
    await expect(meter.verifierScan(a.companyId, null, randomUUID())).rejects.toMatchObject({ code: "abonnement_requis" });
    expect(await meter.iaPermise(a.companyId, null)).toBe(false);
    expect(await meter.iaPermise(a.companyId, null, { projetId: randomUUID() })).toBe(false);
    // Le chantier d'une autre entreprise n'ouvre rien.
    const b = await compte("b@toitures.fr");
    for (let i = 0; i < 3; i++) await analyse(b.companyId, randomUUID(), ceMois());
    expect(await meter.iaPermise(b.companyId, null, { projetId: a.projet })).toBe(false);
  });

  it("Pro : aucun compteur ; le plafond (10 € par mois d'abonnement, Greg, 18 décembre 2026) refuse avant tout appel, avec la date du renouvellement ; Pro Max passe", async () => {
    const a = await compte("a@toitures.fr");
    await abonner(a.companyId, "pro");
    const meter = ctx.app.get(AnalysisMeter);
    // Rien à compter à l'écran, et beaucoup d'analyses ne changent rien tant que le coût reste sous le plafond.
    for (let i = 0; i < 12; i++) await analyse(a.companyId, a.projet, ceMois());
    await depense(a.companyId, 9.5);
    // Ce qui a été dépensé AVANT le mois d'abonnement en cours ne compte pas.
    await depense(a.companyId, 50, new Date(Date.now() - 40 * JOUR));
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body).toEqual({ jauge: null, quotas: null });
    await expect(meter.begin(nouvelle(a))).resolves.toMatchObject({ status: "go" });
    expect(await meter.iaPermise(a.companyId, null)).toBe(true);
    // 10,10 € dépensés ce mois d'abonnement : le plafond est atteint.
    await depense(a.companyId, 0.6);
    const renouvellement = new Date((await ctx.prisma.abonnement.findUniqueOrThrow({ where: { companyId: a.companyId } })).periodeDebut!);
    renouvellement.setUTCMonth(renouvellement.getUTCMonth() + 1);
    // Pro Max rouvert par le réglage dans ce fichier : le message le propose (masqué, il ne le propose pas).
    const phrase = phrasePlafondAtteint("pro", renouvellement, true);
    expect(phrase).toMatch(/^Tu as atteint la limite d'analyses de ton mois\. Passe au Pro Max ou attends le renouvellement le \d+ \S+\.$/);
    await expect(meter.begin(nouvelle(a))).rejects.toMatchObject({ code: "abonnement_requis", details: { refus: "plafond", phrase } });
    const avant = await ctx.prisma.aiExecution.count({ where: { companyId: a.companyId } });
    const r = await a.agent.post(`/v1/projects/${a.projet}/liste?ecran=1`).attach("file", PNG, { filename: "liste.png", contentType: "image/png" });
    expect(r.status).toBe(402);
    expect(r.body.error.details).toMatchObject({ refus: "plafond", phrase });
    expect(await ctx.prisma.aiExecution.count({ where: { companyId: a.companyId } })).toBe(avant);
    expect(await meter.iaPermise(a.companyId, null)).toBe(false);
    // L'admin est prévenu une fois (file d'exceptions), sans le nom de l'entreprise dans le titre.
    const exceptions = await ctx.prisma.exceptionSupervision.findMany({ where: { companyId: a.companyId } });
    expect(exceptions.map((e) => e.titre)).toContain("Un abonné a atteint son plafond d'analyses du mois");
    expect(JSON.stringify(exceptions.map((e) => [e.titre, e.detail]))).not.toContain("Toitures A");

    // Le même coût en Pro Max (20 €) : rien n'est refusé.
    const b = await compte("b@toitures.fr");
    await abonner(b.companyId, "promax");
    await depense(b.companyId, 10.1);
    await expect(meter.begin(nouvelle(b))).resolves.toMatchObject({ status: "go" });

    // L'admin relève le plafond de Pro : appliqué tout de suite, sans redéploiement.
    await ctx.app.get(ReglagePlafondsIa).regler({ pro: 15, promax: 20 });
    await expect(meter.begin(nouvelle(a))).resolves.toMatchObject({ status: "go" });
  });

  it("un compte qui dépense plus de 1 € en un jour remonte à l'admin, une seule fois, sans être bloqué", async () => {
    const a = await compte("a@toitures.fr");
    await abonner(a.companyId, "promax");
    await depense(a.companyId, 1.2);
    const meter = ctx.app.get(AnalysisMeter);
    await expect(meter.begin(nouvelle(a))).resolves.toMatchObject({ status: "go" });
    await expect(meter.begin(nouvelle(a))).resolves.toMatchObject({ status: "go" });
    const e = await ctx.prisma.exceptionSupervision.findMany({ where: { companyId: a.companyId } });
    expect(e.map((x) => x.titre)).toEqual(["Un compte consomme anormalement des analyses"]);
    expect(e[0]!.detail).toMatch(/^1,20 € d'analyses le \d{4}-\d{2}-\d{2} \(seuil : 1 € par jour et par compte\)\.$/);
  });

  /** RÈGLE CHANGÉE (Greg, 27 décembre 2026) : avant, aucune analyse sans e-mail confirmé. */
  describe("L'IA SANS E-MAIL CONFIRMÉ : 3 analyses offertes, une limite par appareil, un plafond du jour", () => {
    const abo = { actif: true, etat: async () => ({ acces: "gratuit" }) } as never;
    const strict = (faites: Record<string, number> = {}) => {
      const d = new DroitsService(ctx.prisma, abo, { zonesActives: null, seuilZoneActive: 20, lecturesIaGratuitTotal: 3, emailVerifieExige: true });
      d.brancherChantiers(async (id) => ({ total: faites[id] ?? 0, projets: new Set() }));
      return d;
    };
    const sur = <T,>(appareil: string | undefined, ip: string, f: () => Promise<T>) => runWithRequestContext({ requestId: "test", ip, navigateur: "iPhone", ...(appareil ? { appareil } : {}) }, f);
    const sansEmail = async (email: string) => {
      const a = await compte(email);
      const u = await ctx.prisma.user.update({ where: { email }, data: { emailVerified: false } });
      return { ...a, userId: u.id };
    };

    it("un compte neuf passe ; la quatrième analyse non ; un chantier commencé se finit ; confirmer lève tout", async () => {
      const a = await sansEmail("a@toitures.fr");
      await sur("app-1", "1.1.1.1", () => expect(strict().verifierEmail(a.userId, a.companyId)).resolves.toBeUndefined());
      expect(await sur("app-1", "1.1.1.1", () => strict({ [a.companyId]: 3 }).refusSansEmail(a.userId, a.companyId))).toBe("analyses");
      expect(await sur("app-1", "1.1.1.1", () => strict({ [a.companyId]: 3 }).refusSansEmail(a.userId, a.companyId, false))).toBeNull();
      await ctx.prisma.user.update({ where: { id: a.userId }, data: { emailVerified: true } });
      expect(await sur("app-1", "1.1.1.1", () => strict({ [a.companyId]: 3 }).refusSansEmail(a.userId, a.companyId))).toBeNull();
      // En test (faux fournisseur, aucun coût), rien n'est exigé.
      await ctx.prisma.user.update({ where: { id: a.userId }, data: { emailVerified: false } });
      await expect(ctx.app.get(DroitsService).verifierEmail(a.userId, a.companyId)).resolves.toBeUndefined();
    });

    it("ses trois chantiers commencés vont jusqu'au bout, un quatrième non ; le plafond du jour, lui, vaut toujours", async () => {
      const a = await sansEmail("a@toitures.fr");
      const enCours = randomUUID();
      const d = strict();
      d.brancherChantiers(async () => ({ total: 3, projets: new Set([enCours]) }));
      await sur("app-1", "1.1.1.1", async () => {
        expect(await d.assistantPermis(a.companyId, a.userId, { projetId: enCours })).toBe(true);
        await expect(d.verifierEmail(a.userId, a.companyId, false)).resolves.toBeUndefined();
        expect(await d.assistantPermis(a.companyId, a.userId)).toBe(false);
        expect(await d.assistantPermis(a.companyId, a.userId, { projetId: randomUUID() })).toBe(false);
        await expect(d.verifierEmail(a.userId, a.companyId)).rejects.toMatchObject({ code: "abonnement_requis", details: { phrase: PHRASE_ANALYSES_OFFERTES_UTILISEES } });
        await ctx.app.get(ReglagePlafondsIa).reglerSansEmailJour(0);
        expect(await d.assistantPermis(a.companyId, a.userId, { projetId: enCours })).toBe(false);
      });
    });

    it("le même appareil, un second compte : ses analyses s'ajoutent ; un autre appareil passe ; un réseau s'arrête à 10 par jour", async () => {
      const a = await sansEmail("a@toitures.fr");
      const b = await sansEmail("b@toitures.fr");
      const c = await sansEmail("c@toitures.fr");
      const d = strict({ [a.companyId]: 2, [b.companyId]: 1 });
      await sur("app-1", "1.1.1.1", () => d.refusSansEmail(a.userId, a.companyId));
      expect(await sur("app-1", "2.2.2.2", () => d.refusSansEmail(b.userId, b.companyId))).toBe("appareil");
      await sur("app-1", "2.2.2.2", () => expect(d.verifierEmail(b.userId, b.companyId)).rejects.toMatchObject({ details: { reason: "email_non_verifie", phrase: PHRASE_EMAIL_A_VERIFIER } }));
      expect(await sur("app-2", "3.3.3.3", () => d.refusSansEmail(c.userId, c.companyId))).toBeNull();
      const e = strict({ [a.companyId]: 10 });
      await sur("app-3", "4.4.4.4", () => e.refusSansEmail(a.userId, a.companyId));
      expect(await sur("app-4", "4.4.4.4", () => e.refusSansEmail(c.userId, c.companyId))).toBe("reseau");
      // Rien de lisible en base : ni l'appareil, ni l'adresse.
      expect(JSON.stringify(await ctx.prisma.appareilEssai.findMany())).not.toMatch(/app-1|1\.1\.1\.1/);
    });

    it("le plafond du jour de tous ces comptes réunis (2 € au départ) se règle dans l'admin ; un compte confirmé n'est pas touché", async () => {
      const a = await sansEmail("a@toitures.fr");
      const b = await sansEmail("b@toitures.fr");
      const depenser = (eur: number) => ctx.prisma.aiExecution.create({ data: { companyId: a.companyId, userId: a.userId, task: "conversation", route: "text", provider: "anthropic", model: "x", promptId: "x", promptVersion: 1, inputTokens: 1, costMicroUsd: BigInt(Math.round(eur * 1_000_000)), priceTableVersion: "x", status: "success", durationMs: 1 } });
      await depenser(1.9);
      expect(await strict().refusSansEmail(b.userId, b.companyId)).toBeNull();
      await depenser(0.2);
      expect(await strict().refusSansEmail(b.userId, b.companyId)).toBe("jour");
      await ctx.app.get(ReglagePlafondsIa).reglerSansEmailJour(5);
      expect(await strict().refusSansEmail(b.userId, b.companyId)).toBeNull();
      await ctx.app.get(ReglagePlafondsIa).reglerSansEmailJour(0);
      await ctx.prisma.user.update({ where: { id: b.userId }, data: { emailVerified: true } });
      expect(await strict().refusSansEmail(b.userId, b.companyId)).toBeNull();
    });
  });

  it("un gros devis (plus de 150 lignes) : un compte gratuit le voit AVANT la lecture, rien n'est décompté ; « Lancer » le lit, il compte pour 2 ; un abonné n'a pas la question", async () => {
    const a = await compte("a@toitures.fr");
    // Le devis 7954 (anonymisé, régénéré à la volée) : 324 lignes.
    const deposer = async (c: { agent: typeof a.agent; projet: string }) => (await c.agent.post(`/v1/projects/${c.projet}/documents`).field("purpose", "client_quote").attach("file", Buffer.from(await DEVIS_7954_PDF()), { filename: "gros-devis.pdf", contentType: "application/pdf" }).expect(201)).body.id as string;
    const doc = await deposer(a);
    const refus = await a.agent.post("/v1/quantitatifs?ecran=1").send({ documentId: doc });
    expect(refus.status).toBe(409);
    expect(refus.body.error.details).toMatchObject({ reason: "gros_devis", poids: 2, restantes: 3 });
    expect(refus.body.error.details.lignes).toBeGreaterThan(150);
    expect(refus.body.error.details.message).toMatch(/^Ce devis fait \d+ lignes : il compte pour 2 analyses\. Il t'en reste 3\.$/);
    expect(await ctx.prisma.aiAnalysis.count({ where: { companyId: a.companyId } })).toBe(0);
    await a.agent.post("/v1/quantitatifs?ecran=1").send({ documentId: doc, confirmeGros: true }).expect((r) => expect([200, 201, 202]).toContain(r.status));
    const lue = await ctx.prisma.aiAnalysis.findFirstOrThrow({ where: { companyId: a.companyId, documentId: doc } });
    expect(lue.poids).toBe(2);
    expect((await a.agent.get("/v1/ai-usage/jauge").expect(200)).body.jauge).toMatchObject({ restantes: 1 });

    // Un abonné n'a pas de nombre d'analyses : aucune question, le devis est lu.
    const b = await compte("b@toitures.fr");
    await abonner(b.companyId, "pro");
    const docB = await deposer(b);
    await b.agent.post("/v1/quantitatifs?ecran=1").send({ documentId: docB }).expect((r) => expect([200, 201, 202]).toContain(r.status));
  });
});

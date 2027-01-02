import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MARQUE_UTF8, csvPourTableur } from "../src/platform/csv/csv.js";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, WEB_ORIGIN, type TestContext } from "./support/test-app.js";

/**
 * RECETTE DE NUIT DU 25 DÉCEMBRE 2026, TESTEUR « ADMIN ».
 * Défaut 7 : les exports CSV de l'admin commencent par la marque UTF-8, sinon Excel sous Windows casse les accents.
 * Défaut 13 : le code de l'admin est lié à LA session, jamais au compte ; le valider sur un appareil ne le fait pas
 * redemander sur l'autre, et demander un nouveau code ne ferme pas une session déjà validée.
 */
let ctx: TestContext;
const avant = { GROUPE: process.env.GROUPE, GROUPE_ADMINS: process.env.GROUPE_ADMINS, REFERENTIAL_VALIDATORS: process.env.REFERENTIAL_VALIDATORS };
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  process.env.REFERENTIAL_VALIDATORS = "greg@example.fr";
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

describe("les exports CSV de l'admin s'ouvrent dans Excel", () => {
  it("la marque UTF-8 est posée une seule fois, tout au début", () => {
    expect(csvPourTableur("article;prix\n")).toBe(`${MARQUE_UTF8}article;prix\n`);
    expect(csvPourTableur(csvPourTableur("a\n"))).toBe(`${MARQUE_UTF8}a\n`);
  });

  it("les prix observés et les corrections commencent par les octets EF BB BF, puis leur en-tête", async () => {
    const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    await ctx.prisma.observationPrix.create({
      data: { prixUnitaireHt: 1, quantite: 1, departement: "50", region: "Normandie", le: new Date(), type: "perso", statut: "propose", article: "liteau traité", libelle: "Liteau traité 27×40", unite: "m", source: "s1" },
    });
    const octets = (r: request.Response) => r.body as Buffer;
    const lire = (_: unknown, f: (e: Error | null, b: Buffer) => void) => {
      const morceaux: Buffer[] = [];
      (_ as NodeJS.ReadableStream).on("data", (m: Buffer) => morceaux.push(m)).on("end", () => f(null, Buffer.concat(morceaux)));
    };
    for (const route of ["/v1/admin/pilotage/observatoire.csv", `/v1/corrections/export.csv?mois=${new Date().toISOString().slice(0, 7)}`]) {
      const r = await greg.agent.get(route).set("x-company-id", greg.companyId).buffer(true).parse(lire).expect(200);
      expect(r.headers["content-type"], route).toMatch(/text\/csv; charset=utf-8/i);
      const b = octets(r);
      expect([b[0], b[1], b[2]], route).toEqual([0xef, 0xbb, 0xbf]);
      // Une seule marque, puis l'en-tête lisible ; les accents sont bien de l'UTF-8.
      const texte = b.subarray(3).toString("utf8");
      expect(texte.startsWith(MARQUE_UTF8), route).toBe(false);
      expect(texte.split("\n")[0], route).toMatch(/^[a-z_]+;/);
    }
    const prix = (await greg.agent.get("/v1/admin/pilotage/observatoire.csv").expect(200)).text;
    expect(prix).toContain("Liteau traité 27×40");
  });
});

describe("le code de l'admin : une validation par session", () => {
  /** Une seconde connexion du même compte (un autre appareil) : un autre cookie, donc une autre session. */
  async function autreAppareil(email: string) {
    const agent = request.agent(ctx.app.getHttpServer());
    await agent.post("/v1/auth/sign-in/email").set("origin", WEB_ORIGIN).send({ email, password: "motdepasse-solide" }).expect(200);
    return agent;
  }
  const valide = async (agent: ReturnType<typeof request.agent>) => (await agent.get("/v1/admin/pilotage/statut").expect(200)).body.deuxFacteurs as boolean;

  it("valider le code sur le téléphone ne le fait pas redemander sur le PC, et chaque appareil passe son propre code", async () => {
    const pc = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
    await doubleAuthentification(ctx, pc.agent, "greg@example.fr");
    expect(await valide(pc.agent)).toBe(true);

    const telephone = await autreAppareil("greg@example.fr");
    expect(await ctx.prisma.session.count()).toBe(2);
    // Le téléphone n'hérite pas de la validation du PC : la validation n'est pas liée au compte.
    expect(await valide(telephone)).toBe(false);
    await telephone.get("/v1/admin/pilotage").expect(403);
    await doubleAuthentification(ctx, telephone, "greg@example.fr");
    expect(await valide(telephone)).toBe(true);
    // Le PC reste ouvert.
    expect(await valide(pc.agent)).toBe(true);
    await pc.agent.get("/v1/admin/pilotage").expect(200);
    expect(await ctx.prisma.codeAdmin.count({ where: { valideLe: { not: null } } })).toBe(2);
  });

  it("demander un nouveau code ne ferme pas la session déjà validée ; elle s'éteint à son heure", async () => {
    const pc = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
    await doubleAuthentification(ctx, pc.agent, "greg@example.fr");
    // La même connexion dans une autre fenêtre redemande un code sans le saisir : rien ne se ferme.
    await pc.agent.post("/v1/admin/pilotage/code").expect(200);
    expect(await valide(pc.agent)).toBe(true);
    await pc.agent.get("/v1/admin/pilotage").expect(200);
    // Le code d'un autre appareil ne passe pas ici (il est lié à sa session).
    const telephone = await autreAppareil("greg@example.fr");
    await telephone.post("/v1/admin/pilotage/code").expect(200);
    const code = /(\d{6})/.exec(ctx.emails.sent.filter((m) => /code d'accès au pilotage/.test(m.subject)).at(-1)!.text)![1]!;
    await pc.agent.post("/v1/admin/pilotage/code/verifier").send({ code }).expect(400);
    expect(await valide(telephone)).toBe(false);
    // Deux heures après la validation : il faut un nouveau code, comme avant.
    await ctx.prisma.codeAdmin.updateMany({ data: { valideLe: new Date(Date.now() - 2 * 3_600_000 - 60_000), derniereActiviteLe: new Date() } });
    expect(await valide(pc.agent)).toBe(false);
    await pc.agent.get("/v1/admin/pilotage").expect(403);
  });
});

import { FIXATIONS_DU_BOIS_DEPART } from "@baticlair/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { couvreurAvecListe } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * LE TEST RÉEL DE GREG, CÔTÉ SERVEUR (26 décembre 2026) : les mots du métier ne se demandent plus « c'est quoi ? », les pattes
 * se disent déjà comptées, les feuilles de zinc disent au négoce à quoi elles servent, et la table des pointes se règle dans
 * l'admin (jamais par un artisan).
 */
let ctx: TestContext;
const VARS = ["GROUPE", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
type Ecran = { id: string; questions: { id: string; texte: string }[]; lignes: { libelle: string; quantite: string | null }[] };
const DEPART = [{ libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "10", unite: "pièces" }];

describe("le test réel de Greg, côté serveur", { timeout: 120_000 }, () => {
  it("sa dictée : aucun « c'est quoi ? », les pattes déjà comptées ; la table des pointes de l'admin change la liste suivante", async () => {
    const greg = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", DEPART);
    const artisan = await couvreurAvecListe(ctx, "artisan@example.fr", "Toitures Martin", "8 rue du Port, 22500 Paimpol", DEPART);
    const dictee = "Couverture zinc joint debout, longueur 17 m, rampant 5 m\nPattes\nHabillage de rive gauche\nVolige 200×18 mm\nPointes";
    const e = (await artisan.agent.post("/v1/quantitatifs?ecran=1").send({ dictee, propre: true }).expect(201)).body as Ecran;
    expect(e.questions.map((q) => q.texte).join(" ")).not.toMatch(/c'est quoi/i);
    expect(e.questions.map((q) => q.texte)).toContain("Habillage de rive : en quelle matière ?");
    const { projectId } = await ctx.prisma.quantitatif.findUniqueOrThrow({ where: { id: e.id } });
    const t = (await artisan.agent.get(`/v1/projects/${projectId}/takeoff`).expect(200)).body.takeoff as { dejaComptes: { texte: string }[] };
    expect(t.dejaComptes[0]?.texte).toMatch(/^Les pattes de joint debout sont déjà comptées/);
    expect(e.lignes.map((l) => l.libelle)).toContain("Pointes 50 mm pour voliges 18 mm");

    const url = "/v1/admin/vue/reglages/fixations";
    expect((await artisan.agent.get(url)).status).toBeGreaterThanOrEqual(401);
    expect((await artisan.agent.post(url).send({ table: [] })).status).toBeGreaterThanOrEqual(401);
    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    expect((await greg.agent.get(url).expect(200)).body).toMatchObject({ source: "defaut", table: FIXATIONS_DU_BOIS_DEPART });
    // Une pointe plus courte que le bois n'est pas acceptée.
    expect((await greg.agent.post(url).send({ table: [{ piece: "volige", epaisseur: 18, longueur: 15, parKg: 500 }] })).status).toBe(400);
    const table = FIXATIONS_DU_BOIS_DEPART.map((f) => (f.piece === "volige" ? { ...f, longueur: 55 } : f));
    await greg.agent.post(url).send({ table }).expect(200);
    const suivant = (await artisan.agent.post("/v1/quantitatifs?ecran=1").send({ dictee, propre: true }).expect(201)).body as Ecran;
    expect(suivant.lignes.map((l) => l.libelle)).toContain("Pointes 55 mm pour voliges 18 mm");
    await greg.agent.post(url).send({ table: [...FIXATIONS_DU_BOIS_DEPART] }).expect(200);
  });
});

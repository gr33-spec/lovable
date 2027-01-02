import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { dicter } from "./support/parler.js";

/**
 * LA TAILLE D'UNE FENÊTRE DE TOIT (Greg, 26 décembre 2026), par le serveur : demandée une fois quand rien ne la dit ; un
 * bouton, « Autre taille » écrite, « Je ne sais pas » : jamais reposée, et la ligne des ardoises dit ce qui est retiré.
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});
interface Ecran { questions: { id: string; texte?: string }[]; lignes: { libelle: string; hypothese?: string }[] }
const CLE = "engine:param:taille_fenetre@fenetre-de-toit";

describe("la taille d'une fenêtre de toit, demandée une fois", () => {
  it.each([
    ["un bouton", "114118", /2 Velux SK06 : −2,69 m²/],
    ["« Autre taille » écrite", "80 x 120", /2 Velux 80 × 120 : −1,92 m²/],
    ["« Autre taille », un code", "MK08", /2 Velux MK08 : −/],
    ["« Je ne sais pas »", null, /2 Velux sans taille : rien n'est retiré/],
  ])("%s", async (_, valeur, dit) => {
    const { agent } = await signUpWithCompany(ctx.app, "velux@toitures.fr", "Toitures Velux", ["roofing"]);
    const cree = await dicter(agent, "à Paimpol, 80 m² d'ardoise 32x22 et deux velux");
    expect(cree.status).toBe(200);
    const id = (cree.body as { id: string }).id;
    const lire = async () => (await agent.get(`/v1/quantitatifs/${id}?ecran=1`)).body as Ecran;
    expect((await lire()).questions.filter((q) => /taille_fenetre/.test(q.id)).map((q) => [q.id, q.texte])).toEqual([[CLE, "2 Velux : quelle taille ?"]]);
    const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: CLE, valeur }] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(201);
    const apres = await lire();
    expect(apres.questions.some((q) => /taille_fenetre/.test(q.id))).toBe(false);
    expect(apres.lignes.find((l) => /^Ardoises/.test(l.libelle))?.hypothese).toMatch(dit);
  }, 30_000);
});

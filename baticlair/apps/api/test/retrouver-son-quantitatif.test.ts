import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/** RETROUVER SON QUANTITATIF EN 2 SECONDES (Greg, 24 décembre 2026) : nom parlant, recherche, tri, dernière modification. */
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

type Agent = Awaited<ReturnType<typeof signUpWithCompany>>["agent"];
type Item = { id: string; name: string; lastActivityAt: string; resume: { titre: string | null; commune: string | null; lignes: number } };

async function creer(agent: Agent, libelle: string, reference?: string) {
  const r = await agent.post("/v1/quantitatifs").send({ lignes: [{ libelle, quantite: "900", unite: "pièces" }], ...(reference ? { reference } : {}) });
  expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(201);
  return r.body as { id: string; projetId: string };
}
const lister = async (agent: Agent, q = "") => (await agent.get(`/v1/projects?status=all&resume=1&limit=30${q}`).expect(200)).body as { items: Item[]; nextCursor: string | null };

describe("retrouver son quantitatif", () => {
  it("un nom parlant fait tout seul ; le nom choisi par l'artisan l'emporte pour de bon ; le nom du chantier (négoce) ne change pas", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures A");
    const { projetId } = await creer(agent, "Ardoise naturelle 32×22");
    const avant = (await lister(agent)).items[0]!;
    expect(avant.resume.titre).toBe("Réfection ardoise 32×22");
    expect(avant.name).toMatch(/^Liste du /);
    await agent.patch(`/v1/projects/${projetId}`).send({ name: "Maison de Marcel" }).expect(200);
    for (let i = 0; i < 2; i++) expect((await lister(agent)).items[0]).toMatchObject({ name: "Maison de Marcel", resume: { titre: null } });
  });

  it("la recherche lit le nom parlant et les matériaux (« 32x22 » comme « 32×22 »), jamais ceux d'une autre entreprise", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures A");
    const autre = await signUpWithCompany(ctx.app, "b@example.fr", "Toitures B");
    const ardoise = await creer(agent, "Ardoise naturelle 32×22");
    const volige = await creer(agent, "Volige sapin 18x200", "Chez Yann");
    await creer(autre.agent, "Volige sapin 18x200");
    await lister(agent);
    const ids = async (q: string) => (await lister(agent, `&q=${encodeURIComponent(q)}`)).items.map((x) => x.id);
    expect(await ids("volige")).toEqual([volige.projetId]);
    expect(await ids("refection 32x22")).toEqual([ardoise.projetId]);
    expect(await ids("yann")).toEqual([volige.projetId]);
    expect(await ids("cuivre")).toEqual([]);
  });

  it("A à Z : par le nom affiché, page après page, sans trou ni doublon", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures A");
    for (const nom of ["Zoé", "École", "abri", "Yvon"]) await creer(agent, "Volige sapin 18x200", nom);
    await creer(agent, "Ardoise naturelle 32×22");
    await lister(agent);
    const vus: string[] = [];
    let curseur = "";
    for (let i = 0; i < 5; i++) {
      const r = (await agent.get(`/v1/projects?status=all&resume=1&limit=2&tri=nom${curseur}`).expect(200)).body as { items: Item[]; nextCursor: string | null };
      vus.push(...r.items.map((x) => x.resume.titre ?? x.name));
      if (!r.nextCursor) break;
      curseur = `&cursor=${encodeURIComponent(r.nextCursor)}`;
    }
    expect(vus).toEqual(["abri", "École", "Réfection ardoise 32×22", "Yvon", "Zoé"]);
  });

  it("modifier un ancien quantitatif le remonte en haut de « Récents »", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures A");
    const ancien = await creer(agent, "Ardoise naturelle 32×22", "Ancien");
    const recent = await creer(agent, "Volige sapin 18x200", "Récent");
    expect((await lister(agent)).items.map((x) => x.id)).toEqual([recent.projetId, ancien.projetId]);
    await agent.post(`/v1/quantitatifs/${ancien.id}/dire`).send({ texte: "ajoute 2 fenêtres de toit" }).expect(200);
    expect((await lister(agent)).items.map((x) => x.id)).toEqual([ancien.projetId, recent.projetId]);
  });

  it("« Envoyés » : seulement ce qui est parti ; un quantitatif terminé sans envoi n'y est pas", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures A");
    const { projetId } = await creer(agent, "Volige sapin 18x200", "Terminé sans envoi");
    await agent.patch(`/v1/projects/${projetId}`).send({ status: "archived" }).expect(200);
    expect((await agent.get("/v1/projects?etape=parties&limit=30").expect(200)).body.items).toEqual([]);
    expect((await agent.get("/v1/projects?etape=a-preparer&limit=30").expect(200)).body.items).toEqual([]);
    expect((await lister(agent)).items).toHaveLength(1);
  });
});

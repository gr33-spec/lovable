import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makePdf, type FixtureRow } from "./support/pdf-fixtures.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * RETOURS DU COUVREUR TESTEUR, TRANCHÉS PAR GREG (29 novembre 2026), par l'API, avec un vrai PDF déposé :
 * - « Ne jamais modifier une dimension ou une référence écrite sur le devis (liteaux 18×38 → 27×40 interdit). »
 * - « Zinc à joint debout qui disparaît, et faîtage zinc ou à sec qui devient "bac acier" : corrige-les. »
 * - « Le nom de la ligne doit être identique dans l'appli et dans le PDF. »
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

async function deposer(agent: Agent, rows: FixtureRow[]) {
  const project = await agent.post("/v1/projects").send({ name: "Chantier", address: "3 rue de Siam, 22500 Paimpol" });
  const doc = await agent
    .post(`/v1/projects/${project.body.id}/documents`)
    .field("purpose", "client_quote")
    .attach("file", Buffer.from(await makePdf(["devis"], rows)), { filename: "devis.pdf", contentType: "application/pdf" });
  await agent.post(`/v1/documents/${doc.body.id}/takeoff`);
  const q = (await agent.get(`/v1/quantitatifs?projetId=${project.body.id}&ecran=1`)).body.items[0] as { id: string; questions: { id: string; texte: string }[]; lignes: { libelle: string }[] };
  return { projectId: project.body.id as string, q };
}

describe("retours du couvreur testeur (29 novembre 2026)", () => {
  it("devis d'ardoises : liteaux 18x38 gardés, faîtage zinc jamais « bac acier », aucune question de tuiles", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Le Bihan");
    const { q } = await deposer(agent, [
      ["1.2", "Fourniture et pose ardoises naturelles 32x22 au crochet", "85 m2", "95,00", "8 075,00"],
      ["1.3", "Liteaux sapin traité 18x38", "85 m2", "6,00", "510,00"],
      ["1.4", "Faîtage zinc", "11 ml", "45,00", "495,00"],
    ]);
    const tout = JSON.stringify({ questions: q.questions.map((x) => x.texte), lignes: q.lignes.map((l) => l.libelle) });
    expect(tout).not.toMatch(/bac acier|tuile/i);
    expect(tout).not.toMatch(/27×40|18×40/);
    expect(q.lignes.map((l) => l.libelle)).toContain("Liteaux sapin traité 18x38");
    // RÈGLE CHANGÉE (Greg, 11 décembre 2026, nuit) : le développé du faîtage zinc n'est plus jamais demandé (33 cm par
    // défaut, modifiable sur la ligne). Avant : « Faîtage en bande zinc : développé de la bande zinc ? ».
    expect(q.questions.filter((x) => /developpe/.test(x.id)).map((x) => x.texte).join(" ")).not.toMatch(/^Faîtage/);
  });

  it("devis zinc : la couverture à joint debout ne disparaît pas, même quand la lecture ne la rend pas", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "b@example.fr", "Zinc du Trégor");
    // La désignation touche la quantité (« 4 m 45 m2 ») : le double de lecture ne la voit pas ; le code la reprend.
    const { q } = await deposer(agent, [
      ["A1", "Couverture zinc joint debout 0,65 prépatiné, bacs de 4 m", "45 m2", "110,00", "4 950,00"],
      ["A2", "Bande de rive zinc", "14 ml", "42,00", "588,00"],
    ]);
    expect(q.lignes.some((l) => /joint debout/i.test(l.libelle))).toBe(true);
    expect(q.questions.map((x) => x.id).join(" ")).toMatch(/faconnage@couverture-zinc-joint-debout/);
  });

  it("devis de tuiles : « Faîtage à sec avec closoir » reste un faîtage de tuiles", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "c@example.fr", "Toitures de Guingamp");
    const { q } = await deposer(agent, [
      ["1", "Couverture en tuiles mécaniques HP10", "120 m2", "62,00", "7 440,00"],
      ["4", "Faîtage à sec avec closoir", "12 ml", "38,00", "456,00"],
    ]);
    expect(JSON.stringify(q)).not.toMatch(/bac acier/i);
  });
});

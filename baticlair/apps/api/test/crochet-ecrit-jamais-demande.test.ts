import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * Une information écrite n'est jamais demandée (Greg, 4 décembre 2026) :
 * « Crochet ardoise inox 90 mm » dit la taille des crochets, même avec des mots entre « crochet » et « 90 mm ».
 */
let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
});

describe("crochets écrits avec leur taille", () => {
  it("« Crochet ardoise inox 90 mm » : la taille des crochets n'est jamais demandée, ni à la création, ni après une phrase", async () => {
    process.env.ASSISTANT_IA = "off";
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const { agent } = await signUpWithCompany(ctx.app, "crochets@toitures.fr", "Toitures Crochets", ["roofing"]);
    const q = (
      await agent.post("/v1/quantitatifs?ecran=1").send({
        lignes: [
          { libelle: "Ardoise naturelle 32×22", quantite: "1200", unite: "pièces" },
          { libelle: "Crochet ardoise inox 90 mm", quantite: "1250", unite: "pièces" },
          { libelle: "Vis inox 4×40", quantite: "2", unite: "boîtes" },
        ],
      })
    ).body;
    const ids = (l: { id?: string; key?: string }[] | undefined) => JSON.stringify(l ?? []);
    expect(ids(q.questions)).not.toMatch(/longueur_crochet/);
    const r = (await agent.post(`/v1/quantitatifs/${q.id}/dire?ecran=1`).send({ texte: "ajoute 6 sacs de mortier" })).body;
    expect(ids(r.questions)).not.toMatch(/longueur_crochet/);
  });
});

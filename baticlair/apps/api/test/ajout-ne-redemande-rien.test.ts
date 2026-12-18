import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { QUESTION_EXPOSITION } from "./support/exposition.js";

// AJOUTER UN ARTICLE NE REDEMANDE RIEN (Greg, 12 décembre 2026, « comme une liste de courses ») : sur un devis déjà répondu,
// « Ajoute 2 boîtes de crochets de gouttière » ne rouvre aucune question (avant : le modèle de la gouttière, écrit au devis,
// redemandé, parce que la ligne ajoutée avait une donnée de plus et séparait la gouttière en deux).
let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
});

it("devis lu et répondu, puis « Ajoute 2 boîtes de crochets de gouttière » : la ligne arrive, aucune question rouverte", async () => {
  process.env.ASSISTANT_IA = "off";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  const { agent } = await signUpWithCompany(ctx.app, "ajout@toitures.fr", "Toitures Ajout", ["roofing"]);
  const cree = (await agent.post("/v1/quantitatifs?ecran=1").attach("file", readFileSync("../web/e2e/fixtures/devis-ardoise-zinguerie.pdf"), { filename: "devis.pdf", contentType: "application/pdf" })).body;
  const id = cree.id as string;
  let e = cree;
  for (let i = 0; i < 15 && e.questions?.length; i++) {
    const q = e.questions[0];
    e = (await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur: q.id === QUESTION_EXPOSITION ? "3" : q.boutons?.[0]?.valeur ?? "12", ...(q.boutons?.length ? {} : { unite: "m" }) }] })).body;
  }
  e = (await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] })).body;
  expect(e.phase).toBe("resultat");
  const r = await agent.post(`/v1/quantitatifs/${id}/dire?ecran=1`).send({ texte: "Ajoute 2 boîtes de crochets de gouttière" });
  expect(r.status).toBe(200);
  expect(r.body.phase).toBe("resultat");
  expect(r.body.questions ?? []).toEqual([]);
  expect((r.body.lignes as { libelle: string }[]).map((l) => l.libelle)).toEqual(expect.arrayContaining([expect.stringMatching(/crochets de gouttière/i)]));
  // « 2 boîtes » : le contenant est l'unité, l'article est ce qui suit « de » (avant : « Boites de crochets de gouttière · 2 pièces »).
  const ajoutee = (r.body.lignes as Record<string, unknown>[]).find((l) => l.libelle === "Crochets de gouttière");
  expect(JSON.stringify(ajoutee)).toMatch(/bo[iî]tes/);
});

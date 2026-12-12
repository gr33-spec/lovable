import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * UNE CASE « SUGGESTIONS » COCHÉE VAUT UN ARTICLE ÉCRIT : SES QUESTIONS SE POSENT (Greg, 18 novembre 2026). Faux couvreur
 * G2 (30 novembre 2026) : les clous d'ardoise cochés n'étaient pas dans la liste ; le calcul fermait leur question (la
 * longueur des rives) en « Je ne sais pas » et l'article disparaissait sans rien dire.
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

type E = { id: string; phase: string; questions: { id: string; texte: string; boutons?: { valeur: string }[] }[]; lignes: { libelle: string }[]; a_chiffrer: { libelle: string }[] };
const DICTEE = "je dois environ 54 m² d'ardoise 32x22 la pente est à 45° j'ai une gouttière bandeau avec les crochets gouttière bandeau de 25 sur 12 mètres et je dois prévoir également deux chatières";
const CHOIX: Record<string, string> = { "engine:param:longueur_crochet": "11", "engine:param:espacement_crochets": "0.5" };

async function jusquAuCalcul(agent: Agent): Promise<E> {
  let e = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE }).expect(201)).body as E;
  for (let i = 0; i < 12 && e.questions.length > 0; i++) {
    const q = e.questions[0]!;
    e = (await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur: CHOIX[q.id] ?? q.boutons?.[0]?.valeur ?? "12", ...(q.boutons?.length ? {} : { unite: "m" }) }] })).body as E;
  }
  return e;
}

describe("une suggestion cochée pose ses questions", () => {
  it("clous d'ardoise cochés : « Longueur totale de tes rives ? » avant la liste, puis les clous sont dans la liste", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "clous@example.fr", "Toitures Clous", ["roofing"]);
    const e = await jusquAuCalcul(agent);
    const coche = (await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "couverture-ardoises-crochet/clou" }] }).expect(200)).body as E;
    expect(coche.phase).toBe("questions");
    expect(coche.questions.map((q) => q.texte)).toEqual(["Pour les clous : longueur totale de tes rives (en mètres) ?"]);
    await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: coche.questions[0]!.id, valeur: "24", unite: "m" }] });
    const fin = (await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({}).expect(200)).body as E;
    expect(fin.lignes.map((l) => l.libelle)).toContain("Clous d'ardoise galva 2,7 × 30");
  }, 120_000);
});

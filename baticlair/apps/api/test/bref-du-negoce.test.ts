import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { brefComplet } from "@baticlair/domain";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LE BREF DU NÉGOCE (Greg, 6 décembre 2026, faux couvreur G1-r29 : « …, façonnage : sur place, en bobines, épaisseur du
 * zinc. ») : dans le PDF, « Le chantier en bref » est une phrase propre et complète, une info par morceau, jamais coupée.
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

type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };

describe("le bref du négoce dans le PDF", () => {
  it("zinc à joint debout, deux pans de 17 × 6 m : la phrase de Greg, complète", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "bref@example.fr", "BATI INVEST");
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "204 m² de couverture zinc naturel à joint debout, rampants de 6 m, deux pans, zinc 0,65, le chantier est à Vannes" });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const id = res.body.id as string;
    const projetId = res.body.projetId as string;
    let e = res.body as { questions: Q[] };
    for (let i = 0; i < 15 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      const valeur = q.id === QUESTION_EXPOSITION ? "1" : (q.boutons?.[0]?.valeur ?? null);
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
      e = r.body as { questions: Q[] };
    }
    const calc = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [] });
    expect(calc.status, JSON.stringify(calc.body).slice(0, 400)).toBe(200);
    const apercu = (await agent.post(`/v1/projects/${projetId}/price-requests/preview`).send({}).expect(200)).body as { document: { blocs: { numero: number; lignes: unknown[] }[] } };
    const bref = apercu.document.blocs.find((b) => b.numero === 0);
    expect(bref?.lignes).toHaveLength(1);
    const phrase = bref!.lignes[0] as string;
    expect(brefComplet(phrase), phrase).toBe(true);
    expect(phrase).toMatch(/^Couverture zinc à joint debout, 2 pans de 17 × 6 m \(204 m²\), zinc naturel 0,65 mm/);
    expect(phrase).not.toMatch(/façonnage|épaisseur du zinc\./i);
  }, 120_000);
  it("gouttières seules (grand test du 8 décembre 2026) : jamais « Couverture (gouttière) et (descente) »", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "bref2@example.fr", "BATI INVEST");
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "18 mètres de gouttière zinc demi-ronde de 25 avec 2 descentes de 5 m en 80, le chantier est à Lannion" });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const id = res.body.id as string;
    const projetId = res.body.projetId as string;
    let e = res.body as { questions: Q[] };
    for (let i = 0; i < 15 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      const valeur = q.id === QUESTION_EXPOSITION ? "1" : (q.boutons?.[0]?.valeur ?? null);
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
      e = r.body as { questions: Q[] };
    }
    const calc = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [] });
    expect(calc.status, JSON.stringify(calc.body).slice(0, 400)).toBe(200);
    const apercu = (await agent.post(`/v1/projects/${projetId}/price-requests/preview`).send({}).expect(200)).body as { document: { blocs: { numero: number; lignes: unknown[] }[] } };
    const phrase = (apercu.document.blocs.find((b) => b.numero === 0)?.lignes[0] ?? "") as string;
    expect(phrase).not.toMatch(/\(|Couverture/);
    expect(phrase).toMatch(/^Gouttière/);
    expect(brefComplet(phrase), phrase).toBe(true);
  }, 120_000);
});

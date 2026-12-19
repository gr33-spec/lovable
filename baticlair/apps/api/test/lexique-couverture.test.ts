import { afterEach, describe, expect, it } from "vitest";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * LE LEXIQUE COUVERTURE PAR L'API (Greg, 12 décembre 2026). « Jambon » avec un indice dans le poste (descente, zinc) : une
 * cuvette, sans question, avec son ⓘ ; sans aucun indice : UNE question courte à boutons (oui / non) ; « sandwich au jambon »
 * et « jambonneau » ne donnent jamais de cuvette. Zéro appel IA.
 */
let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
});
type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ligne = { libelle: string; texte: string; hypotheses?: string[] };
async function artisan(): Promise<Agent> {
  process.env.ASSISTANT_IA = "off";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, "lexique@toitures.fr", "Toitures Lexique", ["roofing"])).agent;
}
async function jusquALaListe(agent: Agent, dictee: string, repondre: (q: Q) => string | null = (q) => q.boutons?.[0]?.valeur ?? null) {
  const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee, propre: true });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
  const id = res.body.id as string;
  let e = res.body as { questions: Q[] };
  const posees: Q[] = [];
  for (let i = 0; i < 12 && e.questions.length > 0; i++) {
    const q = e.questions[0]!;
    posees.push(q);
    const valeur = q.id === QUESTION_EXPOSITION ? "2" : /chantier:commune/.test(q.id) ? "Lannion" : repondre(q);
    const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur }] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    e = r.body as { questions: Q[] };
  }
  await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] });
  const vue = (await agent.get(`/v1/quantitatifs/${id}?ecran=1`).expect(200)).body as { lignes: Ligne[] };
  return { posees, lignes: vue.lignes ?? [] };
}

describe("lexique couverture : le jambon", () => {
  it("« 1 descente zinc 3 m avec deux jambons » : une cuvette, aucune question sur le jambon", async () => {
    const agent = await artisan();
    const { posees, lignes } = await jusquALaListe(agent, "1 descente zinc 3 m avec deux jambons");
    expect(posees.map((q) => q.id).join(" ")).not.toMatch(/lexique:/);
    expect(lignes.map((l) => l.libelle).join(" | ")).toMatch(/Cuvette/i);
  });
  it("« deux jambons » sans indice : UNE question oui / non ; « oui » donne la cuvette", async () => {
    const agent = await artisan();
    const { posees, lignes } = await jusquALaListe(agent, "deux jambons", (q) => (q.id.startsWith("lexique:") ? "oui" : (q.boutons?.[0]?.valeur ?? null)));
    const q = posees.find((x) => x.id.startsWith("lexique:"));
    expect(q?.texte).toBe("Jambon : une cuvette de descente ?");
    expect(q?.boutons?.map((b) => b.valeur)).toEqual(["oui", "non"]);
    expect(lignes.map((l) => l.libelle).join(" | ")).toMatch(/Cuvette/i);
  });
  it("une autre réponse que oui / non est refusée", async () => {
    const agent = await artisan();
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "deux jambons", propre: true }).expect(201);
    const q = (res.body.questions as Q[]).find((x) => x.id.startsWith("lexique:"))!;
    await agent.post(`/v1/quantitatifs/${res.body.id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur: "peut-être" }] }).expect(400);
  });
  it("« sandwich au jambon » et « jambonneau » : jamais de cuvette", async () => {
    const agent = await artisan();
    for (const d of ["deux sandwichs au jambon", "deux jambonneaux pour la descente zinc"]) {
      const { posees, lignes } = await jusquALaListe(agent, d);
      expect(posees.map((q) => q.id).join(" ")).not.toMatch(/lexique:/);
      expect(lignes.map((l) => l.libelle).join(" | "), d).not.toMatch(/Cuvette/i);
    }
  });
});

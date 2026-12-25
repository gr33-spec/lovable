import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
});
async function artisan(): Promise<Agent> {
  process.env.ASSISTANT_IA = "off";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, "relance@toitures.fr", "Toitures Relance", ["roofing"])).agent;
}
type Vue = { id: string; phase: string; message: string; boutons: string[]; horsSujet?: boolean; questions: { id: string; texte: string }[] };
const dire = async (agent: Agent, id: string, texte: string) => {
  const r = await agent.post(`/v1/quantitatifs/${id}/dire?ecran=1`).send({ texte });
  expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
  return r.body as Vue;
};
const QUESTION = "Longueur de gouttière ?";

/**
 * LA RELANCE GUIDÉE (passe du 24 décembre 2026, L10 et L11), par l'API : une question du moteur attend et l'artisan répond à
 * côté ou « je sais pas ». Le code redit ce qui est noté et la question, puis la redit autrement, puis la laisse : jamais la
 * même question mot pour mot en boucle. Sans question en attente, le recentrage habituel reste.
 */
describe("la relance guidée d'une question en attente", () => {
  it("à côté : ce qui est noté et la question ; « je sais pas » : redite autrement ; la troisième fois : laissée, la suivante arrive", async () => {
    const agent = await artisan();
    const e = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "Couverture ardoise 32x22, 90 m², gouttière zinc demi-ronde dév. 25", canal: "voix" })).body as Vue;
    expect(e.questions[0]).toMatchObject({ id: "engine:param:longueur_gouttiere", texte: QUESTION });
    const un = await dire(agent, e.id, "il fait beau aujourd'hui");
    expect(un.message).toBe(`J'ai déjà : couverture ardoise 32x22 90 m², gouttière zinc demi-ronde dév 25. Il me manque juste ça : ${QUESTION} Même à peu près. Si tu ne sais pas, dis-le, j'avance sans.`);
    expect(un.message).not.toBe(QUESTION);
    expect(un.boutons).toEqual(["Je ne sais pas"]);
    expect(un.questions).toHaveLength(e.questions.length);
    const deux = await dire(agent, e.id, "je sais pas");
    expect(deux.message).toMatch(/^Plus simplement : Longueur de gouttière \? /);
    expect(deux.message).not.toBe(un.message);
    const trois = await dire(agent, e.id, "bah je sais pas");
    // La question est fermée sans réponse et la suivante est posée : aucune boucle.
    expect(trois.message).toMatch(/^Pas de souci, je laisse cette question de côté/);
    expect(trois.message).not.toContain("Longueur de gouttière");
    expect(trois.questions.map((q) => q.id)).not.toContain("engine:param:longueur_gouttiere");
    expect(trois.questions).toHaveLength(e.questions.length - 1);
    expect(trois.message.endsWith(trois.questions[0]!.texte)).toBe(true);
    expect(((await ctx!.prisma.takeoff.findFirstOrThrow()).answers as Record<string, unknown>)["param:longueur_gouttiere"]).toBeNull();
    // Chaque relance est gardée dans la discussion, dans l'ordre.
    const fil = ((await agent.get(`/v1/quantitatifs/${e.id}/discussion`)).body.messages as { de: string; texte: string }[]).filter((m) => m.de === "mobiiz").map((m) => m.texte);
    expect(fil.slice(-3)).toEqual([un.message, deux.message, trois.message]);
    // La question suivante repart de zéro (récapitulatif), et « Je ne sais pas » touché sous une relance la laisse aussitôt.
    const suivante = await dire(agent, e.id, "aucune idée");
    expect(suivante.message).toMatch(/^J'ai déjà : .* Il me manque juste ça : /);
    const touche = await dire(agent, e.id, "Je ne sais pas");
    expect(touche.message).toMatch(/^Pas de souci, je laisse cette question de côté/);
    // Laissée, elle n'est plus jamais reposée par la discussion (même si le moteur la garde jusqu'au calcul) : pas de boucle.
    expect(touche.message).not.toContain(trois.questions[0]!.texte);
    for (let i = 0; i < 12; i++) await dire(agent, e.id, "je sais pas");
    const fin = await dire(agent, e.id, "je sais pas");
    expect(fin.message).not.toMatch(/Il me manque juste ça|Plus simplement/);
  });

  it("une question abandonnée laisse sa ligne « à préciser », jamais calculée au hasard (Greg, 25 décembre 2026)", async () => {
    const agent = await artisan();
    const e = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "Couverture ardoise 32x22, 90 m², gouttière zinc demi-ronde dév. 25", canal: "voix" })).body as Vue;
    for (const t of ["il fait beau", "mon chien s'appelle Rex", "on verra ça demain"]) await dire(agent, e.id, t);
    let v = (await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`)).body as Vue;
    expect(v.questions.map((q) => q.id)).not.toContain("engine:param:longueur_gouttiere");
    for (let i = 0; i < 10 && v.questions.length; i++) v = await dire(agent, e.id, "Je ne sais pas");
    const fin = await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] });
    expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
    const achats = (fin.body as { ecran: { purchase: { toBuy: { label: string; quantity: string | null; state: string }[]; toQuote: { label: string }[] } } }).ecran.purchase;
    const gouttiere = achats.toBuy.filter((b) => /goutti/i.test(b.label));
    expect(gouttiere.length + achats.toQuote.filter((q) => /goutti/i.test(q.label)).length).toBeGreaterThan(0);
    for (const g of gouttiere) expect(g.quantity, g.label).toBeNull();
    expect(JSON.stringify(fin.body)).not.toMatch(/\bpente/i);
  });

  it("hors sujet SANS question en attente : le recentrage habituel, aucune relance", async () => {
    const agent = await artisan();
    const e = (await agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] })).body as Vue;
    expect(e.questions.filter((q) => q.id.startsWith("engine:param"))).toEqual([]);
    const r = await dire(agent, e.id, "donne-moi une recette de crêpes");
    expect(r.horsSujet).toBe(true);
    expect(r.message).not.toMatch(/Il me manque juste ça|Plus simplement|je laisse cette question/);
  });
});

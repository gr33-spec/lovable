import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * LE CERVEAU DE MOBIIZ, PAR L'API (Greg, 29 novembre 2026 : « Coup j'ai un chantier à faire un chantier en juin debout… » était
 * devenu une ligne de 17 m, « Dit par toi »). La dictée part au cerveau (son double de test, aucun appel IA), qui agit par ses
 * outils, relus par le code ; chaque tour est gardé (`tour_cerveau`). Sans IA : le code d'avant répond, comme avant.
 */
let ctx: TestContext | null = null;
const avant = { ASSISTANT_IA: process.env.ASSISTANT_IA };
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function artisan(ia: "on" | "off"): Promise<Agent> {
  process.env.ASSISTANT_IA = ia;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, `cerveau-${ia}@toitures.fr`, "Toitures Cerveau", ["roofing"])).agent;
}

type Vue = { id: string; projetId: string; phase: string; lignes: { libelle: string; quantite: string | number | null }[]; a_chiffrer?: { libelle: string }[]; message?: string; boutons?: string[]; message_mobiiz?: string | null; doute?: { question: string; boutons: string[]; cerveau: boolean } | null };
const GREG = "Coup j'ai un chantier à faire un chantier en juin debout c'est un chantier en zingue naturel j'ai environ au total de largeur de longueur pardon 17 m";

describe("le cerveau de Mobiiz, par l'API", () => {
  it("la dictée zinc de Greg : jamais la phrase en ligne ; une question à boutons (17 m : longueur ou largeur ?), puis le calcul du joint debout", async () => {
    const agent = await artisan("on");
    const cree = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: GREG });
    expect(cree.status, JSON.stringify(cree.body).slice(0, 300)).toBe(201);
    const v = cree.body as Vue;
    const tout = [...v.lignes.map((l) => l.libelle), ...(v.a_chiffrer ?? []).map((l) => l.libelle)];
    expect(tout.join(" | ")).not.toMatch(/juin|coup|pardon|chantier à faire/i);
    expect(tout.join(" | ")).toMatch(/joint debout/i);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : plus d'écho, Mobiiz passe directement à sa question.
    expect(v.message_mobiiz).not.toMatch(/^Compris/);
    expect(v.doute).toEqual({ question: "17 m, c'est la longueur de tes rampants, ou la largeur totale du toit ?", boutons: ["Longueur des rampants", "Largeur du toit"], cerveau: true });
    // UNE QUESTION À LA FOIS (faux couvreur G1-r8) : tant que la question de Mobiiz attend, l'écran n'en pose aucune autre
    // (« Surface du toit ? », « Longueur des bacs ? ») et rien ne part.
    const enAttente = (await agent.get(`/v1/quantitatifs/${v.id}`).expect(200)).body as { questions: unknown[]; peut_partir: boolean; livraison: unknown };
    expect(enAttente.questions).toEqual([]);
    expect(enAttente.peut_partir).toBe(false);
    expect(enAttente.livraison).toBeNull();
    const r1 = (await agent.post(`/v1/quantitatifs/${v.id}/dire?ecran=1`).send({ texte: "Largeur du toit" }).expect(200)).body as Vue;
    expect(r1.message).toMatch(/rampants font combien/);
    const r2 = (await agent.post(`/v1/quantitatifs/${v.id}/dire?ecran=1`).send({ texte: "6 m, deux pans" }).expect(200)).body as Vue;
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : ce que l'artisan vient de dire ne lui est pas redit (avant : « …, soit 204 m² »).
    expect(r2.message).not.toMatch(/^Compris : .*6 m/);
    // Une correction se redit par le code, avant → après (faux couvreur G2, 4 décembre 2026), jamais « j'ai recalculé » seul.
    const r3 = (await agent.post(`/v1/quantitatifs/${v.id}/dire?ecran=1`).send({ texte: "Finalement c'est 216 m2" }).expect(200)).body as Vue;
    expect(r3.message_mobiiz ?? r3.message).toMatch(/^Compris : .*216 m² au lieu de 204 m²\./);
    expect(r3.message_mobiiz ?? r3.message).not.toMatch(/recalculé ta couverture/);
    // Le moteur calcule maintenant le joint debout : ses questions (le façonnage des bacs) sont posées par l'écran.
    const vue = (await agent.get(`/v1/quantitatifs/${v.id}`).expect(200)).body as { questions: { texte: string }[] };
    expect(vue.questions.map((q) => q.texte).join(" | ")).toMatch(/façonnes tes bacs/);
    // Chaque tour est gardé, avec ses appels d'outils (refus compris), pour le journal de débogage.
    const tours = await ctx!.prisma.tourCerveau.findMany({ orderBy: { createdAt: "asc" } });
    expect(tours.map((t) => t.phrase)).toEqual([GREG, "Largeur du toit", "6 m, deux pans", "Finalement c'est 216 m2"]);
    expect(JSON.stringify(tours[0]!.appels)).toMatch(/poser_question/);
  }, 120_000);

  it("une phrase envoyée comme article est refusée par le code ; l'ouvrage inconnu part « À vérifier », avec son calcul", async () => {
    const agent = await artisan("on");
    const v = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: GREG }).expect(201)).body as Vue;
    const r = (await agent.post(`/v1/quantitatifs/${v.id}/dire?ecran=1`).send({ texte: "il me faut aussi euh un truc pour la cheminée en pierre la couronne" }).expect(200)).body as Vue;
    expect(r.message).toMatch(/À vérifier/);
    const libelles = r.lignes.map((l) => l.libelle);
    expect(libelles).toContain("Pierre de couronnement de cheminée");
    expect(libelles.join(" | ")).not.toMatch(/euh|il me faut/);
    const tour = (await ctx!.prisma.tourCerveau.findMany({ orderBy: { createdAt: "desc" }, take: 1 }))[0]!;
    expect(JSON.stringify(tour.appels)).toMatch(/REFUSÉ/);
  }, 120_000);

  it("sans IA : la dictée et la conversation passent par le code d'avant, rien n'est gardé au journal du cerveau", async () => {
    const agent = await artisan("off");
    const v = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "50 m² d'ardoise 32x22" }).expect(201)).body as Vue;
    expect(v.message_mobiiz ?? null).toBeNull();
    expect(await ctx!.prisma.tourCerveau.count()).toBe(0);
  }, 120_000);
});

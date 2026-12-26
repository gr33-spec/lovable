import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * UN MOT INCONNU NE SE REDEMANDE JAMAIS (Greg, 13 et 14 décembre 2026). « « Rives à Noé de… » : c'est quoi ? » : la réponse
 * (« Garder tel quel », « Retirer » ou un mot écrit) est reçue, gardée pour l'entreprise, et la question ne revient plus,
 * ni sur ce chantier ni sur le suivant. Avant (banc vraie IA du 13 décembre 2026, dictée L-Greg-40x40) : la réponse
 * n'était pas reçue par le serveur et la question revenait sans fin.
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

type Q = { id: string; texte: string };
type Ecran = { id: string; questions: Q[]; lignes: { libelle: string; quantite: string | null }[]; a_chiffrer: { libelle: string; raison: string }[] };
// Le texte de « Ce que j'ai compris » que l'IA a rendu pour la dictée réelle de Greg (rejeu du 13 décembre 2026).
const DICTEE = "Couverture ardoise fibrociment losangée 40×40, environ 55 m²\nCrochets inox 15 cm\nCrochets cosinus\nGouttière environ 12 m\nFaîtage zinc dév. 20, 12 m, je vais le faire moi-même\nRives à Noé de chaque côté avec entière\nBandes porte-solin sur les rives et au faîtage\nVentilation toute prête que je vais commander directement chez le fournisseur";
const leMot = (e: Ecran) => e.questions.find((q) => /je l'ajoute \?/.test(q.texte));

describe("un mot inconnu : une question, une réponse, jamais redemandé", () => {
  it("« Garder tel quel » : la ligne part telle qu'écrite et la question ne revient pas, même au chantier suivant", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "mot@example.fr", "Toitures Mot");
    const e = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE, propre: true }).expect(201)).body as Ecran;
    const q = leMot(e);
    expect(q?.texte).toBe("« Rives à Noé de… » : je l'ajoute ?");
    // Les crochets dits deux fois : UNE ligne, le mot de l'artisan d'abord.
    expect(e.lignes.filter((l) => /^Crochets/.test(l.libelle)).map((l) => l.libelle)).toEqual(["Crochets cosinus inox 15 cm"]);
    const r = await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: q!.id, valeur: "garder" }], ajouts: [], retraits: [] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
    const apres = (await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`).expect(200)).body as Ecran;
    expect(leMot(apres)).toBeUndefined();
    // Gardée telle qu'il l'a dite, sans quantité : elle part au négoce, qui la chiffrera.
    expect(apres.a_chiffrer.map((l) => [l.libelle, l.raison])).toContainEqual(["Rives à Noé de chaque côté avec entière", "Gardée telle que tu l'as dite : ton négoce la chiffrera."]);
    // Le chantier suivant : l'entreprise a déjà répondu, rien ne se redemande.
    const suivant = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE, propre: true }).expect(201)).body as Ecran;
    expect(leMot(suivant)).toBeUndefined();
  }, 60_000);

  it("« Retirer » : la ligne disparaît, la question aussi", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "mot2@example.fr", "Toitures Mot");
    const e = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE, propre: true }).expect(201)).body as Ecran;
    await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: leMot(e)!.id, valeur: "retirer" }], ajouts: [], retraits: [] }).expect(200);
    const apres = (await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`).expect(200)).body as Ecran;
    expect(leMot(apres)).toBeUndefined();
    expect([...apres.lignes, ...apres.a_chiffrer].some((l) => /Noé/.test(l.libelle))).toBe(false);
  }, 60_000);

  it("« Je ne sais pas » : reçue (la ligne gardée telle que dite), jamais « Cette réponse ne passe pas » (Greg, 20 décembre 2026)", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "mot3@example.fr", "Toitures Mot");
    const e = (await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE, propre: true }).expect(201)).body as Ecran;
    const r = await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: leMot(e)!.id, valeur: null }], ajouts: [], retraits: [] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
    const apres = (await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`).expect(200)).body as Ecran;
    expect(leMot(apres)).toBeUndefined();
  }, 60_000);
});

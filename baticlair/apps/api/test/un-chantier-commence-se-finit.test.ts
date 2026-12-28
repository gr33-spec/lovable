import { randomUUID } from "node:crypto";
import { PHRASE_ANALYSES_OFFERTES_UTILISEES } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";
import { parler } from "./support/parler.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * ON LAISSE FINIR LE CHANTIER EN COURS (Greg, 28 décembre 2026) : pour un compte gratuit, e-mail confirmé ou non, une analyse offerte = un
 * chantier commencé, pas un message. Le blocage ne vaut que pour le démarrage d'un 4e chantier. Le compte
 * sans e-mail confirmé suit la même règle (`offres-quotas.test.ts`, « L'IA SANS E-MAIL CONFIRMÉ »). Aucun appel à une vraie IA.
 */
let ctx: TestContext;
const VARS = { ASSISTANT_IA: "on", GROUPE: "on", LECTURES_IA_GRATUIT_TOTAL: undefined } as const;
const avant = Object.fromEntries(Object.keys(VARS).map((k) => [k, process.env[k]]));
const poser = (v: Record<string, string | undefined>) => Object.entries(v).forEach(([k, x]) => (x === undefined ? delete process.env[k] : (process.env[k] = x)));
beforeAll(async () => {
  poser(VARS);
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  poser(avant);
  ConversationDouble.repliques.clear();
});
beforeEach(() => resetDatabase(ctx.prisma));

const TOIT = "J'ai 60 m² de toit en HP10.";
const RIEN = "Ajoute 10 m de gouttière zinc.";

describe("compte gratuit", () => {
  it("trois chantiers racontés, le 3e continue autant qu'il veut ; le 4e est refusé avec la phrase Pro ; un chantier supprimé ne rend rien", async () => {
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    ConversationDouble.jouer(TOIT, { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Tuiles HP10, 60 m²" }] });
    ConversationDouble.jouer(RIEN, { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Gouttière zinc, 10 m" }] });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t = await parler(a.agent, { texte: TOIT });
      expect(t.erreur).toBeNull();
      ids.push(t.body.id as string);
    }
    for (let i = 0; i < 4; i++) expect((await parler(a.agent, { id: ids[2]!, texte: RIEN })).erreur).toBeNull();
    expect((await parler(a.agent, { id: ids[0]!, texte: RIEN })).erreur).toBeNull();
    const refus = await parler(a.agent, { texte: TOIT });
    expect(refus.erreur).toMatchObject({ raison: "offertes", phrase: PHRASE_ANALYSES_OFFERTES_UTILISEES });
    expect(await ctx.prisma.quantitatif.count()).toBe(3);
    // La liste à la main reste ouverte ; demander à Mobiiz de la reprendre serait un 4e chantier.
    const main = (await a.agent.post("/v1/quantitatifs?ecran=1").send({ telleQuelle: true, lignes: [{ libelle: "Sac de colle", quantite: "4", unite: "u" }] }).expect(201)).body;
    expect((await parler(a.agent, { id: main.id, texte: RIEN })).erreur).toMatchObject({ raison: "offertes" });
    // Supprimer un chantier ne rend pas son analyse.
    const projet = (await ctx.prisma.quantitatif.findUniqueOrThrow({ where: { id: ids[0]! } })).projectId;
    await ctx.prisma.project.delete({ where: { id: projet } });
    expect((await parler(a.agent, { texte: TOIT })).erreur).toMatchObject({ raison: "offertes" });
  });

  it("plusieurs photos lues pour la même liste à la main : une seule analyse, et son chantier ne compte pas deux fois", async () => {
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64");
    const brouillon = randomUUID();
    const restantes = async () => (await a.agent.get("/v1/ai-usage/jauge").expect(200)).body.jauge.restantes as number;
    for (let i = 0; i < 4; i++) await a.agent.post("/v1/assistant/document").field("brouillon", brouillon).attach("file", png, { filename: "bon.png", contentType: "image/png" }).expect(200);
    expect(await restantes()).toBe(2);
    const q = (await a.agent.post("/v1/quantitatifs?ecran=1").send({ brouillon, telleQuelle: true, lignes: [{ libelle: "Sac de colle", quantite: "4", unite: "u" }] }).expect(201)).body;
    expect(q.projetId).toBe(brouillon);
    ConversationDouble.jouer(RIEN, { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Gouttière zinc, 10 m" }] });
    expect((await parler(a.agent, { id: q.id, texte: RIEN })).erreur).toBeNull();
    expect(await restantes()).toBe(2);
  });
});

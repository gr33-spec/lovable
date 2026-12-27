import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * L'ANCIEN CHEMIN DU QUANTITATIF N'EXISTE PLUS (Greg, 27 décembre 2026 : « nettoie les anciens chemins restés dans le serveur »).
 * RÈGLE CHANGÉE : avant, `/dire`, `/dictee/au-propre` et `{ dictee }` répondaient encore, avec leur cerveau à outils → une seule porte
 * pour ce que dit l'artisan, `POST /v1/quantitatifs/parler`.
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
});
const fichiers = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "generated" ? [] : fichiers(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));

describe("l'ancien cerveau est supprimé", () => {
  it("ses routes répondent 404 ; une dictée envoyée à la création est refusée, rien n'est créé", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "ancien@example.fr", "Toitures Anciennes", ["roofing"]);
    const q = (await agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Sac de colle C2", quantite: "4", unite: "u" }] }).expect(201)).body as { id: string };
    await agent.post(`/v1/quantitatifs/${q.id}/dire`).send({ texte: "ajoute 2 chatières" }).expect(404);
    await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: "80 m² d'ardoise" }).expect(404);
    const avant = await ctx.prisma.quantitatif.count();
    await agent.post("/v1/quantitatifs").send({ dictee: "80 m² d'ardoise 32x22" }).expect(400);
    expect(await ctx.prisma.quantitatif.count()).toBe(avant);
  });
  it("aucune trace dans le serveur ni dans le site : services, prompts, réglage, routes", () => {
    const trace = /class (?:CerveauService|ComprehensionService)|cerveau\.service|comprehension\.service|direParLeCerveau|executerOutil|AI_COMPREHENSION_MODEL|CERVEAU_RELAIS|["'`][^"'`\n]*(?:\/dire\?|\/dire["'`]|dictee\/au-propre)/;
    const src = [...fichiers(join(import.meta.dirname, "../src")), ...fichiers(join(import.meta.dirname, "../../web/src"))];
    expect(src.length).toBeGreaterThan(300);
    // Les commentaires qui racontent la règle changée ne comptent pas.
    const code = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
    expect(src.filter((f) => trace.test(code(readFileSync(f, "utf8"))))).toEqual([]);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";
import { QUESTION_EXPOSITION, CHOIX } from "./support/exposition.js";

/**
 * LES PANS DANS LA FICHE, PAR L'API (Greg, 24 décembre 2026 : la fiche tient « pans (longueur, rampant, surface) » ; cas A03 de
 * la passe de lancement : « le pan nord fait 8 mètres de long, pas 10 » ne changeait pas la liste). Les pans sont gardés
 * d'un tour à l'autre, corrigés par la conversation ou à la main (`PATCH /fiche`, clés stables `param:partie_*@pN`), et la
 * liste suit. L'IA est jouée par le code (zéro appel).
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
type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ecran = { id: string; phase: string; questions: Q[]; lignes: { libelle: string; quantite: string | number | null }[]; message?: string };
type Champ = { cle: string; libelle: string; valeur: string; unite?: string; origine: string; modifiable: boolean; element?: string };
type Fiche = { rubriques: { cle: string; titre: string; champs: Champ[] }[] };
async function jusquALaListe(agent: Agent, id: string, e: Ecran): Promise<Ecran> {
  for (let i = 0; i < 15 && e.phase === "questions"; i++) {
    const q = e.questions.find((x) => x.id.startsWith("engine:"));
    if (!q) break;
    const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur: q.id === QUESTION_EXPOSITION ? "3" : CHOIX.includes(q.id.replace(/^engine:/, "")) ? null : (q.boutons?.[0]?.valeur ?? "12") }] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    e = r.body as Ecran;
  }
  const suggestions = ((e as unknown as { ecran?: { suggestions?: unknown[] } }).ecran?.suggestions ?? []).length > 0;
  const fin = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send(suggestions ? { reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] } : {});
  expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
  return fin.body as Ecran;
}
const ardoises = (e: Ecran) => Number(e.lignes.find((l) => /^Ardoises/.test(l.libelle))?.quantite);
const fiche = async (agent: Agent, id: string) => (await agent.get(`/v1/quantitatifs/${id}/fiche`)).body as Fiche;
const pans = (f: Fiche) => (f.rubriques.find((r) => r.cle === "pans")?.champs ?? []).map((c) => `${c.cle} | ${c.libelle} | ${c.valeur} | ${c.origine} | ${c.modifiable}`);

describe("les pans dans la fiche, par l'API", () => {
  it("A03 : deux pans de 10 × 5 m, puis « le pan nord fait 8 mètres de long, pas 10 », puis un champ de pan à la main", async () => {
    process.env.ASSISTANT_IA = "off";
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const { agent } = await signUpWithCompany(ctx.app, "pans@toitures.fr", "Toitures des Pans", ["roofing"]);
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "toit ardoise 32 22 deux pans de 10 mètres de long par 5 de rampant à Tréguier", canal: "voix" });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const id = res.body.id as string;
    const e = await jusquALaListe(agent, id, res.body as Ecran);
    expect(ardoises(e)).toBe(4337);
    expect(pans(await fiche(agent, id))).toEqual([
      "param:partie_longueur@p1 | Pan 1 · Longueur | 10 | voix | true",
      "param:partie_largeur@p1 | Pan 1 · Rampant | 5 | voix | true",
      "param:partie_surface@p1 | Pan 1 · Surface | 50 | voix | false",
      "param:partie_longueur@p2 | Pan 2 · Longueur | 10 | voix | true",
      "param:partie_largeur@p2 | Pan 2 · Rampant | 5 | voix | true",
      "param:partie_surface@p2 | Pan 2 · Surface | 50 | voix | false",
    ]);

    // Par la conversation : le pan nord seul change, aucune question sur l'autre pan, la liste suit.
    const dit = await agent.post(`/v1/quantitatifs/${id}/dire?ecran=1`).send({ texte: "le pan nord fait 8 mètres de long, pas 10", canal: "voix" });
    expect(dit.status, JSON.stringify(dit.body).slice(0, 300)).toBe(200);
    expect(dit.body.message).toBe("Compris : pan nord : longueur 8 m au lieu de 10 m. Je recalcule.");
    expect(ardoises(await jusquALaListe(agent, id, dit.body as Ecran))).toBe(3903);
    const apres = await fiche(agent, id);
    expect(pans(apres).slice(0, 4)).toEqual([
      "param:partie_nom@p1 | Pan nord · Nom | nord | voix | true",
      "param:partie_longueur@p1 | Pan nord · Longueur | 8 | voix | true",
      "param:partie_largeur@p1 | Pan nord · Rampant | 5 | voix | true",
      "param:partie_surface@p1 | Pan nord · Surface | 40 | voix | false",
    ]);
    // La surface du toit est la somme des pans : elle se lit, et se change par ses pans.
    const mesure = apres.rubriques.flatMap((r) => r.champs).find((c) => c.cle.startsWith("mesure:"))!;
    expect(mesure).toMatchObject({ valeur: "90", modifiable: false });
    expect((await agent.patch(`/v1/quantitatifs/${id}/fiche`).send({ cle: mesure.cle, valeur: "120" })).status).toBeGreaterThanOrEqual(400);

    // À la main : le champ « Pan 2 · Longueur » passe à 9 m ; 8 × 5 + 9 × 5 = 85 m².
    const p = await agent.patch(`/v1/quantitatifs/${id}/fiche?ecran=1`).send({ cle: "param:partie_longueur@p2", valeur: "9" });
    expect(p.status, JSON.stringify(p.body).slice(0, 300)).toBe(200);
    const aLaMain = await jusquALaListe(agent, id, p.body as Ecran);
    expect(ardoises(aLaMain)).toBe(Math.ceil(85 * 41.3 * 1.05) );
    const rouverte = await fiche(agent, id);
    expect(pans(rouverte)).toContain("param:partie_longueur@p2 | Pan 2 · Longueur | 9 | main | true");
    expect(rouverte.rubriques.flatMap((r) => r.champs).find((c) => c.cle.startsWith("mesure:"))!.valeur).toBe("85");
    // Une valeur illisible ou un pan inconnu sont refusés.
    expect((await agent.patch(`/v1/quantitatifs/${id}/fiche`).send({ cle: "param:partie_longueur@p2", valeur: "beaucoup" })).status).toBeGreaterThanOrEqual(400);
    expect((await agent.patch(`/v1/quantitatifs/${id}/fiche`).send({ cle: "param:partie_longueur@p9", valeur: "9" })).status).toBeGreaterThanOrEqual(400);
  }, 120_000);
});

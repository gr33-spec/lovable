import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { dicter } from "./support/parler.js";

/**
 * LA ZINGUERIE FAIT PARTIE DE LA COUVERTURE (Greg, 9 décembre 2026 : « gouttières, descentes, entourage de cheminée,
 * abergements… ouverte au lancement avec la Couverture ; vérifie qu'un couvreur peut faire un quantitatif qui mélange
 * ardoise et zinguerie sans changer de métier »). Réglage du lancement (`METIERS_OUVERTS_DEPART=couverture`) : la zinguerie est
 * ouverte avec la couverture, l'étanchéité reste fermée, et UN quantitatif de couvreur calcule ardoises et zinguerie
 * ensemble, sans changer de métier.
 */
let ctx: TestContext;
const avant = process.env.METIERS_OUVERTS_DEPART;
beforeAll(async () => {
  process.env.METIERS_OUVERTS_DEPART = "couverture";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.METIERS_OUVERTS_DEPART;
  else process.env.METIERS_OUVERTS_DEPART = avant;
});

type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ecran = { phase: string; questions: Q[]; lignes: { libelle: string; quantite: string | null; texte?: string | null }[] };

describe("couverture et zinguerie, un seul métier", () => {
  it("au lancement : couverture et zinguerie ouvertes, étanchéité fermée ; une liste ardoise + zinguerie se calcule d'un coup", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "zinc@example.fr", "Toitures Zinc", ["roofing"]);
    expect((await agent.get("/v1/health").expect(200)).body.features.metiersOuverts).toEqual(["couverture", "zinguerie"]);
    const metiers = (await agent.get("/v1/catalogue").expect(200)).body.metiers as { code: string; ouvert: boolean }[];
    expect(metiers.find((m) => m.code === "zinguerie")?.ouvert).toBe(true);
    // Un métier fermé ne se voit plus (Greg, 25 décembre 2026 ; avant : visible, « Bientôt »).
    expect(metiers.find((m) => m.code === "etancheite")).toBeUndefined();

    const dictee = "60 m² d'ardoise 32x22, 12 m de gouttière zinc demi-ronde de 33, 2 descentes de 3 m en zinc, un abergement de cheminée en zinc, le chantier est à Paimpol";
    const res = await dicter(agent, dictee);
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
    const id = res.body.id as string;
    let e = res.body as Ecran;
    for (let i = 0; i < 25 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      const nombre = /longueur|rampant|hauteur/i.test(q.texte) ? "6" : /combien de feuilles/i.test(q.texte) ? "3" : null;
      const valeur = q.id === QUESTION_EXPOSITION ? "3" : (q.boutons?.[0]?.valeur ?? nombre ?? "1");
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur, ...(/longueur|rampant|hauteur/i.test(q.texte) ? { unite: "m" } : {}) }] });
      expect(r.status, `${q.texte} → ${JSON.stringify(r.body).slice(0, 300)}`).toBeLessThan(300);
      e = r.body as Ecran;
    }
    expect(e.questions).toHaveLength(0);
    const fin = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] });
    expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
    const texte = ((fin.body as Ecran).lignes ?? []).map((l) => `${l.libelle} = ${l.texte ?? l.quantite}`).join(" | ");
    if (process.env.LISTE_ZINC) (await import("node:fs")).writeFileSync(process.env.LISTE_ZINC, texte.split(" | ").join("\n"));
    // Une seule liste : l'ardoise et toute la zinguerie, calculées par la même fiche couverture.
    expect(texte).toMatch(/Ardoises naturelles/);
    expect(texte).toMatch(/Gouttière zinc demi-ronde/);
    expect(texte).toMatch(/descente/i);
    // RÈGLE CHANGÉE (Greg, 1er janvier 2027) : un abergement façonné sans dimensions fait demander la souche (ici le premier
    // bouton, 30 × 30 cm) ; ses feuilles sont comptées, plus de « dimensions à préciser » une fois la question répondue.
    expect(texte).toMatch(/Feuilles zinc naturel 2 × 1 m, 0,65 mm = \d pièces?/);
    expect(texte).not.toMatch(/dimensions à préciser/);
    // Le quantitatif reste celui d'un couvreur : jamais passé à un autre métier.
    const metiersDuCalcul = (await ctx.prisma.takeoff.findMany({ select: { trade: true } })).map((t) => t.trade);
    expect(metiersDuCalcul.length).toBeGreaterThan(0);
    expect(new Set(metiersDuCalcul)).toEqual(new Set(["roofing"]));
  }, 120_000);
});

import type { VaAvec } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * « JE SAISIS MA LISTE » : CATALOGUE INTELLIGENT (Greg, 27 décembre 2026) : « Va avec », la recherche rangée, le catalogue par
 * ouvrage, et une liste composée au catalogue qui part telle quelle (rien relu, rien ajouté, aucune question).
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
const ARDOISE = { designation: "Ardoise naturelle 32×22 · Espagne 1er choix", qte: "80", unite: "m² de toit" };
type Groupe = { titre: string; produits: { libelle: string; choix: { nom: string; options: { valeur: string }[] } | null }[] };

describe("catalogue intelligent", { timeout: 120_000 }, () => {
  it("va avec : une ardoise de 80 m² donne son nombre et ses compléments ; les crochets se changent ; rien n'est créé", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const r = await agent.post("/v1/catalogue/va-avec").send({ materiau: ARDOISE, liste: [] }).expect(200);
    const v = r.body.vaAvec as VaAvec;
    expect(v.materiau).toEqual({ designation: ARDOISE.designation, quantite: "3470", unite: "pièces", suit: true });
    expect(v.articles.find((a) => a.cle === "crochet")).toMatchObject({ designation: "Crochets d'ardoise inox à agrafe standard, longueur 11 cm", quantite: "6", unite: "boîtes de 500", necessaire: true });
    const neuf = (await agent.post("/v1/catalogue/va-avec").send({ materiau: { ...ARDOISE, reponses: { "param:longueur_crochet": "9" } } }).expect(200)).body.vaAvec as VaAvec;
    expect(neuf.articles.find((a) => a.cle === "crochet")!.designation).toContain("longueur 9 cm");
    expect(Number(neuf.materiau.quantite)).toBeLessThan(3470);
    // Un crochet n'entraîne rien ; une clé inventée est refusée.
    expect((await agent.post("/v1/catalogue/va-avec").send({ materiau: { designation: "Crochet d'ardoise inox à agrafe 90 mm" } }).expect(200)).body.vaAvec).toBeNull();
    await agent.post("/v1/catalogue/va-avec").send({ materiau: { ...ARDOISE, reponses: { "x:y": "1" } } }).expect(400);
    expect(await ctx.prisma.project.count()).toBe(0);
  });

  it("recherche : « crochet » est rangé par famille, une carte par article, la longueur dedans ; « Pour ton chantier » d'après la liste", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    const g = (await agent.get("/v1/catalogue?q=crochet").expect(200)).body.groupes as Groupe[];
    expect(g.map((x) => x.titre)).toEqual(expect.arrayContaining(["Crochets d'ardoise", "Crochets de gouttière"]));
    const agrafe = g.find((x) => x.titre === "Crochets d'ardoise")!.produits.filter((p) => p.libelle === "Crochet d'ardoise inox à agrafe");
    expect(agrafe).toHaveLength(1);
    expect(agrafe[0]!.choix).toMatchObject({ nom: "Longueur" });
    expect(agrafe[0]!.choix!.options.map((o) => o.valeur)).toContain("90 mm");
    const m = (await agent.post("/v1/catalogue/pour-mon-chantier").send({ q: "crochet", liste: [{ ...ARDOISE, qte: "3470", unite: "pièces" }] }).expect(200)).body.articles as { designation: string }[];
    expect(m.map((a) => a.designation)).toEqual(["Crochets d'ardoise inox à agrafe standard, longueur 11 cm", "Crochets d'ardoise inox à pointe standard, longueur 11 cm"]);
    expect((await agent.post("/v1/catalogue/pour-mon-chantier").send({ q: "crochet", liste: [] }).expect(200)).body.articles).toEqual([]);
  });

  it("par ouvrage : la couverture s'ouvre sur ce qu'on pose ; la zinguerie garde ses rayons", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "c@toitures.fr", "Toitures C", ["roofing"]);
    const c = (await agent.get("/v1/catalogue").expect(200)).body as { ouvrages: { libelle: string; familles: { libelle: string }[] }[] };
    expect(c.ouvrages[0]).toMatchObject({ libelle: "Couverture ardoise" });
    expect(c.ouvrages[0]!.familles.map((f) => f.libelle)).toEqual(["Ardoises", "Fixations", "Support", "Accessoires", "Zinguerie"]);
    expect((await agent.get("/v1/catalogue?metier=zinguerie").expect(200)).body.ouvrages).toBeNull();
  });

  it("la liste composée au catalogue part telle quelle : mêmes lignes, mêmes quantités, aucune question, rien d'ajouté", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "d@toitures.fr", "Toitures D", ["roofing"]);
    const lignes = [
      { libelle: ARDOISE.designation, quantite: "3470", unite: "pièces" },
      { libelle: "Crochets d'ardoise inox à agrafe standard, longueur 11 cm", quantite: "6", unite: "boîtes de 500" },
      { libelle: "Voliges sapin 18 mm", quantite: "84", unite: "m²" },
      { libelle: "Bande de rive zinc, zinc naturel 0,65 mm, dév. 33 cm", quantite: "8", unite: "longueurs de 2 m" },
      { libelle: "Patte à tasseau", quantite: null, unite: "pièces" },
    ];
    const q = await agent.post("/v1/quantitatifs?ecran=1").send({ telleQuelle: true, lignes });
    expect(q.status, JSON.stringify(q.body).slice(0, 400)).toBe(201);
    const p = q.body.ecran.purchase as { toBuy: { label: string; quantity: string | null; state: string }[]; toQuote: { label: string }[]; questions: unknown[] };
    expect(p.toBuy.map((b) => [b.label, b.quantity, b.state])).toMatchInlineSnapshot(`
      [
        [
          "Ardoise naturelle 32×22 · Espagne 1er choix",
          "3470 pièces",
          "ready",
        ],
        [
          "Crochets d'ardoise inox à agrafe standard, longueur 11 cm",
          "6 boîtes de 500",
          "ready",
        ],
        [
          "Voliges sapin 18 mm",
          "84 m²",
          "ready",
        ],
        [
          "Bande de rive zinc, zinc naturel 0,65 mm, dév. 33 cm",
          "8 longueurs de 2 m",
          "ready",
        ],
        [
          "Patte à tasseau",
          null,
          "ready",
        ],
      ]
    `);
    expect(p.questions ?? []).toEqual([]);
    expect(q.body.ecran.questions ?? []).toEqual([]);
  });

  it("un complément choisi au catalogue ne revient jamais en « Déjà écrit par toi » ; ce que l'artisan a écrit, si", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "e@toitures.fr", "Toitures E", ["roofing"]);
    const lignes = [
      { libelle: "Crochets d'ardoise inox à agrafe standard, longueur 11 cm", quantite: "6", unite: "boîtes de 500", duCatalogue: true },
      { libelle: "Crochets inox maison", quantite: "90", unite: "pièces" },
    ];
    await agent.post("/v1/quantitatifs?ecran=1").send({ telleQuelle: true, lignes }).expect(201);
    const ecrits = (await agent.get("/v1/catalogue?q=crochets").expect(200)).body.ecrits as { designation: string }[];
    expect(ecrits.map((e) => e.designation)).toEqual(["Crochets inox maison"]);
  });
});

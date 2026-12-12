/**
 * Admin › « Articles les plus fréquents » (Greg, 29 novembre 2026) : un article compte une fois par chantier, on dit chez
 * combien d'entreprises, et s'il est déjà au catalogue des sessions (actif ou en pause). Jamais un nom ni une quantité.
 */
import { describe, expect, it } from "vitest";
import { articlesLesPlusFrequents } from "../src/index.js";

describe("articles les plus fréquents", () => {
  const listes = [
    { chantier: "p1", entreprise: "e1", lignes: [{ designation: "Ardoise naturelle 32x22 Espagne 1er choix" }, { designation: "Crochets inox 100" }, { designation: "Gouttière zinc dév. 33" }] },
    // Deux demandes du même chantier (tri par métier) : une seule apparition.
    { chantier: "p1", entreprise: "e1", lignes: [{ designation: "Gouttière zinc dév. 33" }] },
    { chantier: "p2", entreprise: "e2", lignes: [{ designation: "Ardoises naturelles 32 × 22 · Espagne · 1er choix" }, { designation: "Gouttiere zinc dev 33" }, { designation: "Main d'oeuvre" }] },
    { chantier: "p3", entreprise: "e2", lignes: [{ designation: "Voliges sapin 18x200" }, { designation: "Gouttière zinc dév. 33" }, { designation: "" }] },
  ];

  it("compte les chantiers et les entreprises, une fois par chantier", () => {
    const r = articlesLesPlusFrequents(listes, [
      { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, active: false },
      { type: "volige", attributs: { format: "18x200" }, active: true },
    ]);
    expect(r.listes).toBe(3);
    const nom = (re: RegExp) => r.articles.find((a) => re.test(a.article));
    expect(r.articles[0]).toMatchObject({ chantiers: 3, entreprises: 2, catalogue: null });
    expect(r.articles[0]!.article).toMatch(/^Gouttière/);
    expect(nom(/^Ardoise naturelle/)).toMatchObject({ article: "Ardoise naturelle · 32 × 22 · Espagne · 1er choix", chantiers: 2, entreprises: 2, produit: "ardoise", catalogue: "pause" });
    expect(nom(/^Voliges/)).toMatchObject({ chantiers: 1, catalogue: "actif" });
    expect(nom(/^Crochets/)).toMatchObject({ chantiers: 1, produit: null, catalogue: null });
    expect(r.articles.some((a) => /main d/i.test(a.article))).toBe(false);
  });

  it("ne dit ni quantité, ni nom d'entreprise, ni chantier", () => {
    const r = articlesLesPlusFrequents(listes);
    expect(JSON.stringify(r)).not.toMatch(/"p[123]"|"e[12]"/);
  });
});

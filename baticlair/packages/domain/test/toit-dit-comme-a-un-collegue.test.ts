import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL as R, calculerLaFiche, comprendreEnCode, ficheDeLaDictee, toitDitCommeAUnCollegue, unTour } from "../src/index.js";

/**
 * LE TOIT DIT COMME À UN COLLÈGUE (Greg, 23 décembre 2026, à la voix) : « le rampant fait 10 mètres de long et la longueur du
 * chantier fait 25 mètres. En haut j'ai un faîtage, à droite une rive, en bas une gouttière ». Avant : la surface, le faîtage
 * et la gouttière étaient redemandés. Attendu : 250 m², faîtage 25 m, rive 10 m, gouttière 25 m, jamais redemandés.
 */
const GREG = "Couverture ardoise 32x22 à Paimpol. Le rampant fait 10 mètres de long et la longueur du chantier fait 25 mètres. En haut j'ai un faîtage, à droite j'ai une rive, en bas j'ai une gouttière.";
const lignes = (d: string) => ficheDeLaDictee(R, d).lecture.lignes.map((l) => `${l.designation} | ${l.quantite} ${l.unite}`);
const questions = (d: string) => calculerLaFiche(R, ficheDeLaDictee(R, d), { demanderLaCommune: true }).purchase.questions.map((q) => q.key);
const JAMAIS = ["engine:param:surface", "engine:param:longueur_faitage", "engine:param:longueur_gouttiere", "engine:param:longueur_rives"];

describe("le toit dit par son rampant et sa longueur", () => {
  it.each([
    [GREG, "250"],
    ["ardoise 32x22 à Paimpol le rampant fait 10 m la longueur du chantier fait 25 m en haut un faîtage à droite une rive en bas une gouttière", "250"],
    ["Rampant 7 m\nLongueur 20 m\nArdoise 30x20\nFaîtage\nRive à gauche\nGouttière en bas", "140"],
    ["Couverture ardoise 30x20, la longueur fait 20 m et le rampant 7 m, un faîtage, une rive à gauche et une gouttière en bas", "140"],
  ])("%s", (d, surface) => {
    const l = lignes(d);
    expect(l[0]).toMatch(new RegExp(`\\| ${surface} m²$`));
    expect(l.some((x) => /^Faîtage \| \d+ ml$/.test(x))).toBe(true);
    expect(l.some((x) => /^Rives? \| \d+ ml$/.test(x))).toBe(true);
    expect(l.some((x) => /^Gouttière \| \d+ ml$/.test(x))).toBe(true);
    expect(l.join(" ")).not.toMatch(/longueur du chantier|en haut|à droite|j'ai/i);
    for (const q of questions(d)) expect(JAMAIS).not.toContain(q);
  });

  it("Greg : 250 m², faîtage 25 m, rive 10 m, gouttière 25 m", () => {
    expect(lignes(GREG)).toEqual(["Couverture ardoise 32x22 | 250 m²", "Faîtage | 25 ml", "Rive | 10 ml", "Gouttière | 25 ml"]);
  });

  it("deux pans : gouttière des deux côtés, rives de chaque côté = 2 rampants par pignon (24 décembre 2026 ; avant : 12 m)", () => {
    expect(lignes("Toiture tuiles HP10 deux pans, rampant de 6 m, longueur 12 m, avec le faîtage et les gouttières, rives de chaque côté")).toEqual([
      "Toiture tuiles HP10 deux pans | 144 m²", "Faîtage | 12 ml", "Gouttière | 24 ml", "Rives | 24 ml",
    ]);
  });

  it("une longueur dite l'emporte, une surface dite aussi ; une croupe : rien n'est déduit", () => {
    expect(toitDitCommeAUnCollegue("Ardoise 32x22 rampant 6 m longueur 10 m, faîtage 12 m")).not.toMatch(/10 m de faîtage/);
    expect(toitDitCommeAUnCollegue("Ardoise 80 m², rampant 6 m, longueur 10 m")).toBe("Ardoise 80 m², rampant 6 m, longueur 10 m");
    expect(toitDitCommeAUnCollegue("Ardoise avec une croupe, rampant 6 m, longueur 10 m")).toBe("Ardoise avec une croupe, rampant 6 m, longueur 10 m");
    expect(toitDitCommeAUnCollegue("Ardoise 32x22, faîtage")).toBe("Ardoise 32x22, faîtage");
  });

  it("dans la conversation (le code, sans IA) : la même phrase règle la fiche, rien n'est redemandé", () => {
    const phrase = "Le rampant fait 10 mètres de long et la longueur du chantier fait 25 mètres. En haut j'ai un faîtage, à droite j'ai une rive, en bas j'ai une gouttière.";
    for (const depart of ["Couverture ardoise 32x22 à Paimpol", "Couverture ardoise 32x22 à Paimpol, faîtage, gouttière"]) {
      const t = unTour(R, ficheDeLaDictee(R, depart), phrase, (v) => comprendreEnCode(R, v, phrase));
      const l = t.fiche.lecture.lignes.map((x) => `${x.designation} | ${x.quantite} ${x.unite}`);
      expect(l[0]).toMatch(/\| 250 m²$/);
      expect(l.filter((x) => /^Faîtage \| 25 ml$/.test(x))).toHaveLength(1);
      expect(l.filter((x) => /^Gouttière \| 25 ml$/.test(x))).toHaveLength(1);
      expect(l.filter((x) => /^Rive \| 10 ml$/.test(x))).toHaveLength(1);
      expect(t.message).not.toMatch(/pas compris/);
      const q = calculerLaFiche(R, t.fiche, { demanderLaCommune: true }).purchase.questions.map((x) => x.key);
      for (const k of q) expect(JAMAIS).not.toContain(k);
    }
  });
});

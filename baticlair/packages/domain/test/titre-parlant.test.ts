import { describe, expect, it } from "vitest";
import { estUnNomAutomatique, titreParlant } from "../src/index.js";

describe("LE NOM PARLANT D'UN QUANTITATIF (Greg, 24 décembre 2026)", () => {
  it.each([
    [["Couverture en ardoise naturelle 32x22 au crochet", "Gouttière zinc"], 2, "Réfection ardoise 32×22 · 2 pans"],
    [["Crochets d'ardoise inox", "Ardoises 40-24 fibres-ciment"], null, "Réfection ardoise fibres-ciment 40×24"],
    [["Remplacement d'ardoises cassées"], null, "Réparation ardoise"],
    [["Tuiles HP 10 rouge"], 1, "Réfection tuile HP10 · 1 pan"],
    [["Couverture zinc à joint debout"], null, "Réfection zinc joint debout"],
    [["Gouttière zinc demi-ronde dév. 25", "Descentes zinc"], 2, "Gouttières zinc"],
    [["Raccord pour ardoises", "Velux MK04"], null, "Fenêtre de toit"],
    [["Placo BA13 standard"], null, "Placo BA13 standard"],
    [[], 2, null],
  ])("%j, %s pan(s) → %s", (designations, pans, attendu) => {
    expect(titreParlant({ designations, pans })).toBe(attendu);
  });

  it("le nom choisi par l'artisan n'est jamais pris pour un nom de Mobiiz", () => {
    expect(estUnNomAutomatique("Chantier Paimpol (22500)", { communes: ["Paimpol (22500)"] })).toBe(true);
    expect(estUnNomAutomatique("Liste du 18 novembre", {})).toBe(true);
    expect(estUnNomAutomatique("Nouveau chantier", {})).toBe(true);
    expect(estUnNomAutomatique("Chantier Dupont", { communes: ["Paimpol"] })).toBe(false);
    expect(estUnNomAutomatique("Maison de Marcel", { designations: ["Ardoise"] })).toBe(false);
  });
});

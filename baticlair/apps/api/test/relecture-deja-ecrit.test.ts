import { describe, expect, it } from "vitest";
import { dejaEcritSurLaListe } from "../src/modules/takeoff/application/fiche-relecture.js";

// Banc vraie IA du 11 décembre 2026, P3 : « 60 m2 d'ardoise 32x22 » dicté, puis la relecture rouvrait « Quel format d'ardoise ? ».
describe("la relecture ne redemande pas ce qui est écrit sur la liste", () => {
  const lignes = ["Ardoises naturelles Espagne 1er choix 32×22", "Crochets d'ardoise inox à agrafe standard, longueur 10 cm"];
  it("un bouton déjà écrit dans une ligne : question écartée", () => {
    expect(dejaEcritSurLaListe({ boutons: [{ label: "32 x 22 cm" }, { label: "40 x 25 cm" }] }, lignes)).toBe(true);
  });
  it("aucun bouton écrit : la question reste", () => {
    expect(dejaEcritSurLaListe({ boutons: [{ label: "40 x 25 cm" }, { label: "30 x 20 cm" }] }, lignes)).toBe(false);
    expect(dejaEcritSurLaListe({ boutons: [{ label: "Oui" }, { label: "Non" }] }, lignes)).toBe(false);
    expect(dejaEcritSurLaListe({}, lignes)).toBe(false);
  });
});

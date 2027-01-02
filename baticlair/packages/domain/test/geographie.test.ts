/**
 * Greg, 6 novembre 2026 (prompt maître, point 10 ; lot 5) : la recherche par département, région ou rayon ; une distance
 * entre chefs-lieux, dite approximative ; deux secteurs voisins se rapprochent seulement si les deux artisans l'acceptent.
 */
import { describe, expect, it } from "vitest";
import { DEPARTEMENTS, REGIONS, departementsAutour, departementsDeLaRegion, distanceDepartements, memeSecteur, pointSurLaCarte, regionDe } from "../src/index.js";


describe("la géographie des secteurs", () => {
  it("chaque département a un nom, une région et des coordonnées plausibles ; les codes sont uniques", () => {
    expect(DEPARTEMENTS).toHaveLength(101);
    expect(new Set(DEPARTEMENTS.map((d) => d.code)).size).toBe(101);
    for (const d of DEPARTEMENTS) if (d.code.length === 2) expect(pointSurLaCarte(d.code, 400, 400)).not.toBeNull();
    expect(REGIONS).toContain("Bretagne");
    expect(departementsDeLaRegion("Bretagne").sort()).toEqual(["22", "29", "35", "56"]);
    expect(regionDe("2a")).toBe("Corse");
  });

  it("les distances entre chefs-lieux : Saint-Brieuc–Rennes ≈ 90 km, Paris–Marseille ≈ 660 km", () => {
    expect(distanceDepartements("22", "22")).toBe(0);
    expect(distanceDepartements("22", "35")).toBeGreaterThan(80);
    expect(distanceDepartements("22", "35")).toBeLessThan(100);
    expect(distanceDepartements("75", "13")).toBeGreaterThan(640);
    expect(distanceDepartements("75", "13")).toBeLessThan(680);
    expect(distanceDepartements("22", "99")).toBeNull();
  });

  it("autour de son département : le sien d'abord, puis du plus proche au plus loin", () => {
    const autour = departementsAutour("22", 100);
    expect(autour[0]).toBe("22");
    expect(autour).toContain("35");
    expect(autour).not.toContain("44");
    expect(departementsAutour("22", 0)).toEqual(["22"]);
  });

  it("un secteur voisin ne se rapproche que si les deux artisans acceptent ce rayon, et l'écart se dit", () => {
    expect(memeSecteur("22", "35", 0).ok).toBe(false);
    expect(memeSecteur("22", "35", 100).ok).toBe(true);
    // (Le rapprochement continu des besoins, `comparerBesoins`, est supprimé avec l'ancien groupé le 30 novembre 2026.)
  });
});

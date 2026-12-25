// Lot C (Greg, 15 novembre 2026), RÈGLE CHANGÉE le 8 puis le 9 décembre 2026 : au lancement, la Couverture et sa Zinguerie sont
// utilisables, l'Étanchéité reste fermée ; les autres métiers restent visibles avec le badge « Bientôt ».
import { describe, expect, it } from "vitest";
import { lireMetiersOuverts, lotOuvertV1, METIERS_CATALOGUE, METIER_DU_LOT_V1, LOTS_V1, metierOuvert } from "../src/index.js";

describe("ouverture des métiers", () => {
  it("sans réglage : la production ouvre la Couverture et sa Zinguerie, le site de test ouvre tout", () => {
    expect(lireMetiersOuverts(undefined)).toEqual(["couverture", "zinguerie"]);
    expect(lireMetiersOuverts("")).toEqual(["couverture", "zinguerie"]);
  });
  it("le réglage ouvre un métier sans toucher aux écrans ; un code inconnu est ignoré ; jamais une application sans métier", () => {
    expect(lireMetiersOuverts("couverture, peinture ,zinguerie")).toEqual(["couverture", "peinture", "zinguerie"]);
    expect(lireMetiersOuverts("TOUS")).toBe("tous");
    expect(lireMetiersOuverts("plomberie,inconnu")).toEqual(["plomberie"]);
    expect(lireMetiersOuverts("n-importe-quoi")).toEqual(["couverture", "zinguerie"]);
    // La zinguerie suit la couverture.
    expect(lireMetiersOuverts("couverture,peinture")).toEqual(["couverture", "peinture", "zinguerie"]);
  });
  it("au lancement : Zinguerie et Étanchéité restent des métiers à part ; la Zinguerie est ouverte, l'Étanchéité « Bientôt » ; ouverts d'abord", () => {
    const o = lireMetiersOuverts(undefined);
    expect(METIERS_CATALOGUE.filter((m) => metierOuvert(m, o)).sort()).toEqual(["couverture", "zinguerie"]);
    expect(metierOuvert("peinture", o)).toBe(false);
    expect(METIERS_CATALOGUE).toContain("zinguerie");
    expect(METIERS_CATALOGUE).toContain("etancheite");
    expect(metierOuvert("zinguerie", o)).toBe(true);
    expect(metierOuvert("etancheite", o)).toBe(false);
  });
  it("chaque lot des achats groupés a son métier ; « Divers » n'ouvre que si tout est ouvert", () => {
    for (const l of LOTS_V1) expect(Object.keys(METIER_DU_LOT_V1), l.id).toContain(l.id);
    const o = lireMetiersOuverts(undefined);
    expect(LOTS_V1.filter((l) => lotOuvertV1(l.id, o)).map((l) => l.id).sort()).toEqual(["couverture", "zinguerie"]);
    expect(LOTS_V1.every((l) => lotOuvertV1(l.id, "tous"))).toBe(true);
  });
});

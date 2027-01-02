/**
 * « Préciser » (Greg, 29 novembre 2026) : un article incomplet ne peut devenir qu'une référence du catalogue qu'aucune de
 * ses valeurs écrites ne contredit ; un article d'un autre format, ou d'un autre produit, n'en a aucune (il n'apparaît pas).
 */
import { describe, expect, it } from "vitest";
import { referenceDuBesoin, referencesPossibles } from "../src/index.js";

const CATALOGUE = [
  { libelle: "32 × 22", type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" } },
  { libelle: "30 × 20", type: "ardoise", attributs: { format: "30x20", origine: "espagne", qualite: "1" } },
  { libelle: "Volige", type: "volige", attributs: { format: "18x200" } },
];

describe("références possibles d'un article incomplet", () => {
  it("le format écrit choisit ; ce qui manque se précise ; ce qui contredit écarte", () => {
    expect(referencesPossibles(CATALOGUE, { type: "ardoise", attributs: { format: "30x20" } }).map((r) => r.libelle)).toEqual(["30 × 20"]);
    expect(referencesPossibles(CATALOGUE, { type: "ardoise", attributs: {} }).map((r) => r.libelle)).toEqual(["32 × 22", "30 × 20"]);
    expect(referencesPossibles(CATALOGUE, { type: "ardoise", attributs: { format: "35x25" } })).toEqual([]);
    expect(referencesPossibles(CATALOGUE, { type: "ardoise", attributs: { format: "32x22", origine: "france" } })).toEqual([]);
    expect(referencesPossibles(CATALOGUE, { type: "tuile", attributs: {} })).toEqual([]);
    // Complet : la référence elle-même, sans rien à préciser.
    expect(referenceDuBesoin(CATALOGUE, { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" } })?.libelle).toBe("32 × 22");
  });
});

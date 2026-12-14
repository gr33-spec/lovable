import { describe, expect, it } from "vitest";
import { concerne, type CommandeDArtisan, type GrilleChiffree, type LigneDeGrille } from "../src/index.js";

// LISTES MULTIMÉTIERS, NÉGOCES GÉNÉRALISTES OU SPÉCIALISTES (Greg, 25 octobre 2026) : l'app range chaque ligne dans sa
// famille ; un spécialiste ne reçoit que ses familles ; l'artisan voit les meilleures combinaisons livraison comprise.

const TUILES: LigneDeGrille = { cle: "tuile#pièces", designation: "Tuile terre cuite Romane", quantite: 100, unite: "pièces", famille: "couverture" };
const PLACO: LigneDeGrille = { cle: "ba13#plaques", designation: "Plaque de plâtre BA13 2,50 × 1,20 m", quantite: 50, unite: "plaques", famille: "second_oeuvre" };
const paliers = (prix: number) => ({ gratuiteJusquaKm: 10, paliers: [{ jusquaKm: 100, prixHt: prix }], maxKm: 100 });
const grille = (negoceId: string, prix: Record<string, number>, livraison = 50): GrilleChiffree => ({ negoceId, prix, livraison: paliers(livraison) });
const artisan = (lignes: LigneDeGrille[]): CommandeDArtisan => ({ companyId: "A", lignes, chantiers: 1, distances: { G: [40], C: [40], P: [40] } });
const nom = (id: string) => ({ G: "Généraliste", C: "Couverture Pro", P: "Placo Pro" })[id] ?? id;

describe("un spécialiste ne reçoit que ses familles", () => {
  const specialisteCouverture = { generaliste: false, familles: ["couverture"] };
  it("un cycle avec seulement du placo ne le concerne pas : rien ne lui part", () => {
    expect(concerne([PLACO], specialisteCouverture)).toBe(false);
    expect(concerne([PLACO], { generaliste: true, familles: [] })).toBe(true);
  });
});


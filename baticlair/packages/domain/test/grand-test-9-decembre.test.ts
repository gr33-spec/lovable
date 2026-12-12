import { describe, expect, it } from "vitest";
import { comprendreEnCode, dicteeAuPropre, ecranDeLecture, ficheDeLaDictee, lectureDeLaDictee, ROOFING_REFERENTIAL as ref, vueDeLaFiche, withoutLabour } from "../src/index.js";

/**
 * GRAND TEST DE NON-RÉGRESSION (Greg, 9 décembre 2026) : les défauts relevés par le juge sur le chemin sans IA, rejoués
 * ici pour ne plus revenir.
 */
const lignes = (brut: string) => {
  const l = lectureDeLaDictee(ref, dicteeAuPropre(ref, brut).texte);
  return { contexte: l.contexte, lignes: l.lignes.map((x) => `${x.designation} · ${x.quantite ?? "?"} ${x.unite ?? ""}`.trim()) };
};

describe("grand test du 9 décembre 2026", () => {
  it("le couvreur pressé : une phrase sans virgule, plusieurs ouvrages (avant : « Gouttière · 70 m² »)", () => {
    const { lignes: l } = lignes("ardoize 30x20 70m2 faitage 10m 2 rive de 7m goutiere zing 14m");
    expect(l.some((x) => /^Ardoise/i.test(x) && x.includes("70 m²"))).toBe(true);
    expect(l.some((x) => /^Faîtage/i.test(x) && x.includes("10 ml"))).toBe(true);
    expect(l.some((x) => /^Gouttière/i.test(x) && x.includes("14 ml"))).toBe(true);
    expect(l.some((x) => /gouttière/i.test(x) && x.includes("m²"))).toBe(false);
  });

  it("une croupe : l'ardoise, les arêtiers et le faîtage chacun leur ligne, à leur longueur", () => {
    const { lignes: l, contexte } = lignes("le chantier est à Tréguier, 95 m2 d'ardoise 32x22 avec une croupe, 14 m d'arêtiers fermés en zinc un faîtage zinc de 9 m et un velux mk06 à poser");
    expect(contexte).toEqual({ chantier: "à Tréguier" });
    expect(l.some((x) => /^Ardoise/i.test(x) && x.includes("95 m²"))).toBe(true);
    expect(l.some((x) => /arêtier/i.test(x) && x.includes("14 ml"))).toBe(true);
    expect(l.some((x) => /^Faîtage/i.test(x) && x.includes("9 ml"))).toBe(true);
    expect(l.filter((x) => /arêtier/i.test(x))).toHaveLength(1);
  });

  it("la commune dite au milieu ou en fin de phrase est le lieu du chantier, jamais collée à une ligne", () => {
    for (const [dit, commune] of [
      ["60 m2 d'ardoise 32x22 a paimpol rampant 5 m", "à Paimpol"],
      ["remplacement de 15 ardoises 32x22 et 3 m de faîtage a paimpol", "à Paimpol"],
      ["toiture en tuiles mécaniques de 90 m2 avec 10 m de faitage chantier a guingamp", "à Guingamp"],
    ] as const) {
      const r = lignes(dit);
      expect(r.contexte, dit).toEqual({ chantier: commune });
      expect(r.lignes.some((x) => /paimpol|guingamp|chantier/i.test(x)), dit).toBe(false);
    }
    // « il y a deux pans » n'est pas une commune.
    expect(lignes("il y a deux pans à 45°").contexte).toBeNull();
  });

  it("« juin debout » et « zingue » : les erreurs d'écoute du couvreur, remises au propre sans IA", () => {
    expect(dicteeAuPropre(ref, "un chantier en juin debout en zingue naturel").texte).toBe("un chantier en joint debout en zinc naturel");
    expect(dicteeAuPropre(ref, "goutiere zing 14m").texte).toMatch(/zinc/);
  });

  it("« à poser » ne part pas au négoce", () => {
    expect(withoutLabour("Velux mk06 à poser")).toBe("Velux mk06");
  });

  it("le petit vilain : « -5 ardoises » ne touche rien, Mobiiz demande ce qu'il veut (avant : 5 ardoises au lieu de 2 287)", () => {
    const fiche = ficheDeLaDictee(ref, "60 m2 d'ardoise 32x22 rampant 5 m");
    const c = comprendreEnCode(ref, vueDeLaFiche(ref, fiche), "-5 ardoises");
    expect(c.modifications).toEqual([]);
    expect(c.doute?.question).toMatch(/négative/);
  });

  it("un produit habituel proposé (un seul chantier) se confirme : jamais « Tuiles · ? » sans question", () => {
    const lecture = lectureDeLaDictee(ref, dicteeAuPropre(ref, "toiture en tuiles mécaniques de 90 m2 avec 10 m de faitage").texte);
    const answers = { "param:longueur_rampant": { value: "5.5", unit: "m" } };
    const e = ecranDeLecture({ ref, lecture, answers, preferences: { proposals: { tuile: "edilians-hp10-huguenot" } } });
    const q = e.questions.find((x) => x.key === "product:tuile");
    expect(q?.text).toBe("D'habitude, tu prends : Tuiles HP10. On garde pour ce chantier ?");
    const oui = ecranDeLecture({ ref, lecture, answers: { ...answers, "product:tuile": "edilians-hp10-huguenot" }, preferences: { proposals: { tuile: "edilians-hp10-huguenot" } } });
    expect(oui.questions.some((x) => x.key === "product:tuile")).toBe(false);
  });

  it("Greg, 9 décembre (D46) : le négoce reçoit « pour 2 cheminées de 1 × 1 m », jamais la note de calcul", async () => {
    const { hypothesePourLeNegoce } = await import("../src/trust/purchase-view.js");
    expect(hypothesePourLeNegoce("Compté pour 2 cheminées de 1 m × 1 m, tour × 1,3 pour les retours")).toBe("pour 2 cheminées de 1 × 1 m");
    expect(hypothesePourLeNegoce("Compté pour 2 cheminées de 1,5 m × 1 m, soit 10 m de solin")).toBe("pour 2 cheminées de 1,5 × 1 m");
    expect(hypothesePourLeNegoce("Compté pour 1 cheminée de 4 m de tour, × 1,3 pour les retours")).toBe("pour 1 cheminée de 4 m de tour");
  });
});

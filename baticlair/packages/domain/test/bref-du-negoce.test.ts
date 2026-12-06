import { describe, expect, it } from "vitest";
import { brefComplet, brefDuNegoce, brefMorceauComplet, type SiteBrief } from "../src/index.js";

// LE BREF DU NÉGOCE (Greg, 6 décembre 2026, faux couvreur G1-r29 : « …, façonnage : sur place, en bobines, épaisseur du
// zinc. ») : une phrase propre et complète, une info par morceau ; une info qui manque ne se dit pas, jamais coupée.
const brief = (o: Partial<SiteBrief> = {}): SiteBrief => ({ ouvrage: "couverture zinc à joint debout", ville: "Vannes", faits: [], situation: null, complements: [], ...o });

describe("le bref du négoce", () => {
  it("G1 : la phrase de Greg", () => {
    expect(brefDuNegoce(brief({ mesures: { surface: 204, rampant: 6, largeur: 34, pans: 2, materiau: "zinc naturel 0,65 mm" } }))).toBe("Couverture zinc à joint debout, 2 pans de 17 × 6 m (204 m²), zinc naturel 0,65 mm.");
  });

  it("une info qui manque ne se dit pas", () => {
    expect(brefDuNegoce(brief({ mesures: { surface: 204, materiau: "zinc naturel 0,65 mm" } }))).toBe("Couverture zinc à joint debout, 204 m², zinc naturel 0,65 mm.");
    expect(brefDuNegoce(brief({ mesures: {} }))).toBe("Couverture zinc à joint debout.");
    expect(brefDuNegoce(brief({ ouvrage: null, mesures: {} }))).toBeNull();
    // Des dimensions qui ne retombent pas sur la surface ne se disent pas par pan.
    expect(brefDuNegoce(brief({ mesures: { surface: 150, rampant: 6, largeur: 34, pans: 2 } }))).toBe("Couverture zinc à joint debout, 2 pans, 150 m², rampant 6 m.");
  });

  it("chaque combinaison donne une phrase complète", () => {
    const champs = { surface: 204, rampant: 6, largeur: 34, pans: 2, pente: 30, materiau: "zinc naturel 0,65 mm", voligeage: true } as const;
    const cles = Object.keys(champs) as (keyof typeof champs)[];
    for (let masque = 0; masque < 1 << cles.length; masque++) {
      const mesures = Object.fromEntries(cles.filter((_, i) => masque & (1 << i)).map((k) => [k, champs[k]]));
      for (const o of [{}, { complements: ["2 descentes"], situation: "bord de mer" }]) {
        const t = brefDuNegoce(brief({ mesures, ...o }));
        expect(t, JSON.stringify(mesures)).not.toBeNull();
        expect(brefComplet(t!), t!).toBe(true);
        expect(t).toMatch(/^\p{Lu}.*\.$/u);
      }
    }
  });

  it("le garde-fou refuse une phrase qui finit sur un mot sans valeur", () => {
    expect(brefComplet("Aspect du zinc : zinc naturel, deux pans, façonnage : sur place, en bobines, épaisseur du zinc.")).toBe(false);
    expect(brefComplet("Descentes, hauteur d'une descente.")).toBe(false);
    expect(brefComplet("Couverture en ardoises, format.")).toBe(false);
    expect(brefComplet("Couverture en ardoises de.")).toBe(false);
    expect(brefMorceauComplet("épaisseur du zinc")).toBe(false);
    expect(brefMorceauComplet("façonnage :")).toBe(false);
    expect(brefComplet("Couverture zinc à joint debout, 2 pans de 17 × 6 m (204 m²), zinc naturel 0,65 mm.")).toBe(true);
    expect(brefComplet("Couverture en ardoises, 200 m², ardoises naturelles Espagne 1er choix 32×22, 2 descentes.")).toBe(true);
    // Le matériau garde ses mots (« 1er choix 32×22 »), coupé avant une donnée dictée.
    expect(brefDuNegoce(brief({ ouvrage: "couverture en ardoises", mesures: { surface: 200, materiau: "ardoises naturelles Espagne 1er choix 32×22" } }))).toBe("Couverture en ardoises, 200 m², ardoises naturelles Espagne 1er choix 32×22.");
  });
});

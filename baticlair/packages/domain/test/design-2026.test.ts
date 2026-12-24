/**
 * LA PASSE « SITES ARTISANS 2026 » (Greg, 24 décembre 2026) : le design est une donnée à part du modèle. Un site d'avant
 * (aucun design noté, instantané publié sans cette clé) reste au design d'origine ; les communes d'intervention affichées
 * sont celles que l'artisan a écrites sur ses propres chantiers, jamais inventées.
 */
import { describe, expect, it } from "vitest";
import { CHAMPS_PUBLIES, DESIGN_2026, DESIGN_DES_NOUVELLES_PAGES, communesDesChantiers, designDe, memeInstantane, type InstantanePublie } from "../src/page-entreprise/index.js";

describe("design 2026 des sites d'artisans", () => {
  it("un design inconnu, vide ou absent est le design d'origine ; les nouvelles pages naissent en 2026", () => {
    expect(designDe("2026")).toBe(DESIGN_2026);
    for (const v of [null, undefined, "", "2025", "2027", 2026, {}]) expect(designDe(v)).toBeNull();
    expect(DESIGN_DES_NOUVELLES_PAGES).toBe(DESIGN_2026);
  });

  it("le design fait partie de ce qui se publie ; un instantané d'avant (sans la clé) vaut « design d'origine »", () => {
    expect(CHAMPS_PUBLIES).toContain("design");
    const base = { photos: [], realisations: [] } as unknown as InstantanePublie;
    const ancien = { ...base, champs: { accroche: "Ardoise" } } as unknown as InstantanePublie;
    const meme = { ...base, champs: { accroche: "Ardoise", design: null } } as unknown as InstantanePublie;
    const nouveau = { ...base, champs: { accroche: "Ardoise", design: "2026" } } as unknown as InstantanePublie;
    expect(memeInstantane(ancien, meme)).toBe(true);
    expect(memeInstantane(ancien, nouveau)).toBe(false);
  });

  it("les communes des chantiers : écrites par l'artisan, une fois chacune, lisibles, huit au plus, jamais celles des exemples", () => {
    const chantier = (commune: string | null, exemple = false) => ({ commune, exemple }) as never;
    expect(communesDesChantiers([chantier("PAIMPOL"), chantier("Paimpol"), chantier("  "), chantier(null), chantier("tréguier"), chantier("Treguier"), chantier("Lannion", true)])).toEqual(["Paimpol", "Tréguier"]);
    expect(communesDesChantiers(Array.from({ length: 12 }, (_, i) => chantier(`Ville${i}`)))).toHaveLength(8);
    expect(communesDesChantiers([])).toEqual([]);
  });
});

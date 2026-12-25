/**
 * UN SEUL DESIGN (Greg, 24 décembre 2026 : « le design 2026 n'est pas une option, c'est LE design de Mobiiz ») : plus aucun
 * choix de design dans le moteur ; ce qu'un artisan publie ne porte plus de design. Les communes d'intervention affichées
 * sont celles que l'artisan a écrites sur ses propres chantiers, jamais inventées.
 */
import { describe, expect, it } from "vitest";
import * as pageEntreprise from "../src/page-entreprise/index.js";
import { CHAMPS_PUBLIES, communesDesChantiers, memeInstantane, type InstantanePublie } from "../src/page-entreprise/index.js";

describe("un seul design pour les sites d'artisans", () => {
  it("ANCIEN SUPPRIMÉ : le moteur ne connaît plus de choix de design", () => {
    for (const nom of ["DESIGN_2026", "DESIGN_DES_NOUVELLES_PAGES", "designDe"]) expect(pageEntreprise).not.toHaveProperty(nom);
    expect(CHAMPS_PUBLIES as readonly string[]).not.toContain("design");
  });

  it("un site publié du temps du choix (instantané avec un design) n'a rien « à publier » de ce seul fait", () => {
    const base = { photos: [], realisations: [] } as unknown as InstantanePublie;
    const sans = { ...base, champs: { accroche: "Ardoise" } } as unknown as InstantanePublie;
    const origine = { ...base, champs: { accroche: "Ardoise", design: null } } as unknown as InstantanePublie;
    const en2026 = { ...base, champs: { accroche: "Ardoise", design: "2026" } } as unknown as InstantanePublie;
    expect(memeInstantane(sans, origine)).toBe(true);
    expect(memeInstantane(sans, en2026)).toBe(true);
  });

  it("les communes des chantiers : écrites par l'artisan, une fois chacune, lisibles, huit au plus, jamais celles des exemples", () => {
    const chantier = (commune: string | null, exemple = false) => ({ commune, exemple }) as never;
    expect(communesDesChantiers([chantier("PAIMPOL"), chantier("Paimpol"), chantier("  "), chantier(null), chantier("tréguier"), chantier("Treguier"), chantier("Lannion", true)])).toEqual(["Paimpol", "Tréguier"]);
    expect(communesDesChantiers(Array.from({ length: 12 }, (_, i) => chantier(`Ville${i}`)))).toHaveLength(8);
    expect(communesDesChantiers([])).toEqual([]);
  });
});

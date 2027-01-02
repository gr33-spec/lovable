import { describe, expect, it } from "vitest";
import { cequiSuitLeRecommencement } from "../src/lecture/reprises-dites.js";
import { dicteeAuPropre, dicteeVaAuMoteur, lectureDeLaDictee, unChantierEstDit, uneMesureEstDite } from "../src/lecture/dictee.js";
import { dicteePropreValide, raisonDuRefus } from "../src/ia/prompts/dictee.js";
import { referentialFor } from "../src/referential/registry.js";

/** Essai vocal de Greg, 26 décembre 2026, 17 h 16 : une membrane, « je me suis planté », puis tout un chantier d'ardoise. */
const ref = referentialFor("roofing")!;
const MEMBRANE = "J'ai un chantier en membrane EPDM de 80 m². ";
const ARDOISE = "c'est un chantier en ardoise 32x22, 60 m² à Paimpol, avec 10 m de faîtage zinc et 12 m de gouttière zinc.";

describe("un autre chantier annoncé après « je me suis planté »", () => {
  for (const reprise of ["Ah non, je me suis planté, ", "ah non je me suis trompé, en fait ", "Non pardon, ", "Finalement, "])
    it(`« ${reprise} » : seul le chantier d'ardoise compte`, () => {
      const t = cequiSuitLeRecommencement(MEMBRANE + reprise + ARDOISE);
      expect(t).not.toMatch(/membrane/i);
      expect(t).toMatch(/ardoise 32x22, 60 m²/);
      const lignes = lectureDeLaDictee(ref, dicteeAuPropre(ref, MEMBRANE + reprise + ARDOISE).texte).lignes.map((l) => l.designation).join(" | ");
      expect(lignes).toMatch(/ardoise/i);
      expect(lignes).not.toMatch(/membrane|epdm/i);
      expect(dicteeVaAuMoteur(ref, dicteeAuPropre(ref, MEMBRANE + reprise + ARDOISE).texte)).toBe(true);
    });
  it("le texte au propre de l'IA, sans la membrane, est accepté", () => {
    const propre = "Couverture ardoise 32×22, 60 m², Paimpol\nFaîtage zinc 10 m\nGouttière zinc 12 m";
    expect(dicteePropreValide(MEMBRANE + "Ah non, je me suis planté, " + ARDOISE, propre)).toBe(true);
  });
  it("une simple correction n'efface rien", () => {
    for (const t of ["Ardoise 60 m², gouttière zinc 12 m, je me suis trompé, c'est du PVC", "Couverture ardoise, 10 m de faîtage, je me suis trompé, le toit fait 60 m²", "60 m² d'ardoise, finalement ajoute 12 m de gouttière"])
      expect(cequiSuitLeRecommencement(t)).toBe(t);
  });
});

describe("un chantier dit à la voix est reconnu", () => {
  it("un ouvrage et une mesure suffisent", () => {
    expect(unChantierEstDit(ref, "Alors voilà, j'ai une toiture en ardoise à refaire, ça fait à peu près soixante mètres carrés")).toBe(true);
    expect(unChantierEstDit(ref, "Bonjour, il fait 20 degrés")).toBe(false);
    expect(unChantierEstDit(ref, "J'ai un chantier en ardoise")).toBe(false);
  });
  it("une mesure en chiffres ou en lettres", () => {
    for (const t of ["60 m²", "soixante mètres carrés", "une trentaine d'ardoises", "8 par 6 mètres", "12 m de gouttière", "18 ardoises cassées", "deux descentes"]) expect(uneMesureEstDite(t), t).toBe(true);
    for (const t of ["j'ai un chantier en membrane", "un toit en ardoise, deux pans", "un chantier en ardoise 32x22 à Paimpol", "des tuiles HP10", "une gouttière de 25"]) expect(uneMesureEstDite(t), t).toBe(false);
  });
  it("un refus du texte au propre dit sa raison", () => {
    expect(raisonDuRefus("60 m² d'ardoise", "Ardoise 75 m²")).toBe("nombre_ajoute");
  });
});

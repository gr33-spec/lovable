import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, calculerLaFiche, ficheDeLaDictee, interpreterReponsesNumerotees, surfaceDeDeuxLongueurs, validerInterpretation } from "../src/index.js";

/**
 * Test réel de Greg sur iPhone (20 décembre 2026) : le toit dicté par sa longueur et sa largeur, puis « Surface du toit ? »
 * reposée ; « je t'ai donné la longueur et la largeur » noté « Noté : la largeur. » ; « 17m par 6.10 m » refusé (« plusieurs
 * valeurs »). La surface se tire des deux côtés, jamais redemandée ; une phrase n'est jamais une surface.
 */
const DICTEES = [
  "Couverture zinc joint debout à Paimpol, longueur 17 m, largeur 6,10 m",
  "Couverture zinc joint debout, toit de 17 m de long et 6,10 m de large, à Paimpol",
  "Joint debout zinc 17 m par 6,10 m à Paimpol",
  "joint debout zinc longueur 17 mètres largeur 6 mètres 10 à paimpol",
  "Couverture zinc joint debout\nlongueur 17 m, largeur 6,10 m\nChantier à Paimpol",
];

describe("le toit dit par sa longueur et sa largeur", () => {
  for (const d of DICTEES)
    it(d.replace(/\n/g, " / "), () => {
      const f = ficheDeLaDictee(ROOFING_REFERENTIAL, d);
      expect(f.lecture.lignes.some((l) => l.quantite === "103.7" && l.unite === "m²")).toBe(true);
      const e = calculerLaFiche(ROOFING_REFERENTIAL, f, { demanderLaCommune: true });
      expect(e.purchase.questions.map((q) => q.key)).not.toContain("engine:param:surface");
    });

  it("un seul pan : la largeur est aussi le rampant (longueur des bacs jamais demandée)", () => {
    const e = calculerLaFiche(ROOFING_REFERENTIAL, ficheDeLaDictee(ROOFING_REFERENTIAL, "Couverture zinc joint debout un pan 17 m sur 6,10 m"), { demanderLaCommune: true });
    expect(e.purchase.questions.map((q) => q.key)).not.toContain("engine:param:surface");
    expect(e.purchase.questions.map((q) => q.key)).not.toContain("engine:param:longueur_rampant");
  });

  it("un format ou un compte n'est jamais une surface", () => {
    expect(surfaceDeDeuxLongueurs("ardoise 32 x 22 à Paimpol")).toBeNull();
    expect(ficheDeLaDictee(ROOFING_REFERENTIAL, "60 m² d'ardoise 32x22 à Paimpol").lecture.lignes.some((l) => l.quantite === "704")).toBe(false);
  });
});

const SURFACE = [{ numero: 1, cle: "engine:param:surface", texte: "Surface du toit ?", options: [{ label: "50 m²", value: "50" }, { label: "100 m²", value: "100" }], unite: "m2", libre: "written" as const, numerique: false }];

describe("la réponse à « Surface du toit ? »", () => {
  for (const t of ["17m par 6.10 m", "17 x 6,10", "longueur 17 m largeur 6,10 m", "17 m de long et 6,10 m de large"])
    it(t, () => {
      const [r] = interpreterReponsesNumerotees(SURFACE as never, t);
      expect(r!.statut).toBe("compris");
      expect(r!.valeur).toBe("103.7");
    });

  it("une phrase n'est jamais notée comme surface, ni par le code ni par l'IA", () => {
    const t = "La surface tu la connais, je t'ai donné la longueur et la largeur";
    expect(interpreterReponsesNumerotees(SURFACE as never, t)[0]!.statut).not.toBe("compris");
    const ia = validerInterpretation(SURFACE as never, t, { reponses: [{ numero: 1, statut: "compris", valeur: "la largeur" }] } as never);
    expect(ia[0]!.statut).not.toBe("compris");
  });
});

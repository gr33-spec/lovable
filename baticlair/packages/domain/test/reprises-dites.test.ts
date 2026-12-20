import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, calculerLaFiche, ficheDeLaDictee, surfaceDeDeuxLongueurs } from "../src/index.js";
import { reprisesDites, sujetAnnonce } from "../src/lecture/reprises-dites.js";

/**
 * Greg, 20 décembre 2026 : « 6 mètres linéaires de gouttière, j'ai autant de faîtage, et j'ai autant de gouttière de l'autre
 * côté » ; « toi tu le comprends, est-ce que Mobiiz le comprend ? ». Les reprises sont réécrites par le code, sans IA.
 */
const lignes = (d: string) => ficheDeLaDictee(ROOFING_REFERENTIAL, d).lecture.lignes.map((l) => `${l.designation} | ${l.quantite} ${l.unite}`);
const questions = (d: string) => calculerLaFiche(ROOFING_REFERENTIAL, ficheDeLaDictee(ROOFING_REFERENTIAL, d), { demanderLaCommune: true }).purchase.questions.map((q) => q.key);

describe("ce que l'artisan dit en reprenant ce qu'il vient de dire", () => {
  it("la phrase de Greg : autant de faîtage, autant de gouttière de l'autre côté", () => {
    const d = "J'ai une toiture en ardoise 32x22 de 60 m² à Paimpol, 6 mètres linéaires de gouttière, j'ai autant de faîtage, et j'ai autant de gouttière de l'autre côté";
    expect(lignes(d)).toEqual(["Toiture en ardoise 32x22 | 60 m²", "Gouttière | 12 ml", "Faîtage | 6 ml"]);
    expect(questions(d).some((k) => /longueur_faitiere/.test(k))).toBe(false);
  });
  it("des deux côtés, pareil pour le faîtage", () => {
    expect(lignes("Ardoise 32x22 60 m² à Paimpol, 6 m de gouttière zinc des deux côtés, pareil pour le faîtage")).toEqual(["Ardoise 32x22 | 60 m²", "Gouttière zinc | 12 ml", "Faîtage | 6 ml"]);
  });
  it("c'est pas 10, c'est 12", () => {
    expect(lignes("Ardoise 32x22 60 m² à Paimpol, 10 m de gouttière, non c'est pas 10 c'est 12 m")).toEqual(["Ardoise 32x22 | 60 m²", "Gouttière | 12 ml"]);
  });
  it("je me suis trompé de chantier : seul ce qui suit compte", () => {
    expect(lignes("Tuiles 80 m² à Lannion, je me suis trompé de chantier, ardoise 32x22 50 m² à Paimpol")).toEqual(["Ardoise 32x22 | 50 m²"]);
  });
  it("sans longueur dite avant, « autant » reste tel quel (rien d'inventé)", () => {
    expect(reprisesDites("autant de faîtage")).toBe("autant de faîtage");
  });
  it("une surface n'est jamais reprise comme longueur", () => {
    expect(reprisesDites("60 m² d'ardoise, autant de faîtage")).toBe("60 m² d'ardoise, autant de faîtage");
  });
  it("2 pans de 17 m par 6 m, 60 + 40", () => {
    expect(surfaceDeDeuxLongueurs("2 pans de 17 m par 6 m")).toBe(204);
    expect(surfaceDeDeuxLongueurs("60 + 40")).toBe(100);
    expect(ficheDeLaDictee(ROOFING_REFERENTIAL, "Joint debout zinc 2 pans de 17 m par 6 m à Paimpol").lecture.lignes.some((l) => l.quantite === "204")).toBe(true);
  });
  it("changer de sujet : « attends, on va plutôt parler de l'entourage de cheminée »", () => {
    expect(sujetAnnonce("Attends, on va plutôt parler de l'entourage de cheminée")).toBe("entourage de cheminée");
    expect(sujetAnnonce("Finalement, parlons d'abord du faîtage")).toBe("faîtage");
    expect(sujetAnnonce("12 m de gouttière")).toBeNull();
  });
});

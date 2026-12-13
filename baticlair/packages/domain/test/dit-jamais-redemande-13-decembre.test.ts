import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL as ref, dicteePropreValide, ecranDeLecture, interpreterReponsesNumerotees, mesureApresLeCompte } from "../src/index.js";
import { lectureDeLaDictee } from "../src/lecture/dictee.js";

/**
 * Test réel de Greg sur iPhone (13 décembre 2026), dictée « couverture zinc joint debout naturel » : une information DITE ne
 * se redemande jamais. « Je façonne les bacs » puis « Tu façonnes tes bacs ? » ; « je façonne » puis le pliage des pièces ;
 * « 1 de 3 m » à « Combien de descentes ? » rangé « 3 », puis « Hauteur d'une descente ? ».
 */
const questions = (texte: string) =>
  ecranDeLecture({ ref, lecture: lectureDeLaDictee(ref, texte), demanderLaCommune: true, answers: {} })
    .purchase.questions.map((q) => q.question?.key ?? "")
    .filter(Boolean);

describe("une information dite ne se redemande jamais", () => {
  it("« je façonne les bacs » : plus de « Tu façonnes tes bacs ? »", () => {
    expect(questions("couverture zinc joint debout naturel 102 m², rampant 6 m")).toContain("param:faconnage");
    expect(questions("couverture zinc joint debout naturel 102 m², rampant 6 m, je façonne les bacs")).not.toContain("param:faconnage");
  });

  it("« je façonne » pour le zinc : plus de question sur le pliage des pièces", () => {
    const sans = questions("gouttière zinc de 33 sur 17 m, rives zinc 12 m, faîtage zinc 17 m");
    expect(sans.some((k) => k.startsWith("param:faconnage"))).toBe(true);
    const avec = questions("gouttière zinc de 33 sur 17 m, rives zinc 12 m, faîtage zinc 17 m, je façonne");
    expect(avec.some((k) => k.startsWith("param:faconnage"))).toBe(false);
  });

  it("« Ce que j'ai compris » ne perd jamais le façonnage dit", () => {
    expect(dicteePropreValide("joint debout 102 m2 je façonne les bacs", "Couverture zinc joint debout, 102 m²")).toBe(false);
    expect(dicteePropreValide("joint debout 102 m2 je façonne les bacs", "Couverture zinc joint debout, 102 m², je façonne les bacs")).toBe(true);
  });

  it("« 1 de 3 m » à « Combien de descentes ? » : 1 descente, et la hauteur de 3 m gardée", () => {
    const q = [{ numero: 1, cle: "param:nb_descentes@gouttiere", texte: "Combien de descentes ?", options: [1, 2, 3, 4].map((n) => ({ label: String(n), value: String(n) })), unite: "u" }];
    for (const dit of ["1 de 3 ml", "1 de 3m", "1 descente de 3 m"]) {
      const [r] = interpreterReponsesNumerotees(q, dit);
      expect(r).toMatchObject({ statut: "compris", valeur: "1" });
      expect(mesureApresLeCompte(dit)?.longueur).toBe("3");
    }
    expect(mesureApresLeCompte("2 descentes de 4,5 mètres")).toEqual({ compte: "2", longueur: "4.5" });
    expect(mesureApresLeCompte("6")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL as ref, calculerLaFiche, ecranDeLecture, ficheDeLaDictee } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";

/**
 * Greg, 14 décembre 2026 : 1) les tubes de descente toujours en nombre de tubes (zinc 2 m, PVC 4 m), jamais en mètres,
 * par tous les chemins (devis, dictée, suggestion cochée) : « 6 m » → « 3 tubes de 2 m » (longueur totale, arrondie au
 * tube) ; 2) les crochets d'ardoise à pointe en boîtes de 500, comme à agrafe, recalculés sur les ardoises (1 sur 5).
 */
const liste = (e: ReturnType<typeof ecranDeLecture>) => e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`);

describe("tubes de descente et crochets en boîtes (14 décembre 2026)", () => {
  it("D-2026-020 lu par la vraie IA, lignes marquées comme sur le serveur : 3 tubes de 2 m, crochets 4 + 1 boîtes de 500", () => {
    const brut = JSON.parse(readFileSync(new URL("./vraie-ia/d020-14-decembre.json", import.meta.url), "utf8"));
    const lecture = lectureParLeCode(ref, { metier: null, lots: [], ...brut } as LectureDevis);
    // Sur le serveur, une ligne lue dans un PDF compte comme « écrite » (origine « document ») : la règle vaut quand même.
    const lines = new Map(lecture.lignes.map((l) => [l.ref, { enteredByArtisan: true }]));
    const e = ecranDeLecture({ ref, lecture, lines, answers: { "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" }, "param:qualite_ardoise@couverture-ardoises-crochet": { value: "1", unit: "u" } } } as never);
    const l = liste(e);
    expect(l).toContain("Tuyaux de descente en zinc Ø80 mm · 3 tubes de 2 m");
    expect(l.some((x) => /descente[^·]*· \d+ m(l)?$/.test(x))).toBe(false);
    expect(l).toContain("Ardoises naturelles Espagne 1er choix 32×22 · 2 022 pièces");
    const agrafe = e.purchase.toBuy.find((b) => /à agrafe/.test(b.label))!;
    const pointe = e.purchase.toBuy.find((b) => /à pointe/.test(b.label))!;
    // 2 022 ardoises : 1 sur 5 à pointe (405), le reste à agrafe (1 618), puis arrondis à la boîte.
    expect([agrafe.quantity, agrafe.approx]).toEqual(["4 boîtes de 500", "1 618 pièces"]);
    expect([pointe.quantity, pointe.approx]).toEqual(["1 boîte de 500", "405 pièces"]);
  });

  for (const [dit, attendu] of [
    ["2 descentes zinc Ø80 de 3 m", "3 tubes de 2 m"],
    ["6 m de descente zinc Ø80", "3 tubes de 2 m"],
    ["descentes PVC Ø100 10 m", "3 tubes de 4 m"],
  ] as const)
    it(`dictée « ${dit} » : ${attendu}`, () => {
      const e = calculerLaFiche(ref, ficheDeLaDictee(ref, dit));
      expect(e.purchase.toBuy.filter((b) => /^Tubes de descente/.test(b.label)).map((b) => b.quantity)).toEqual([attendu]);
    });

  it("suggestion « Tuyaux de descente » cochée (2 descentes de 3 m) : 3 tubes de 2 m", () => {
    const f = ficheDeLaDictee(ref, "12 m de gouttière zinc demi-ronde de 25");
    Object.assign(f.donnees, { "suggestions:choisies": "descente/tube", "param:nb_descentes": { value: "2", unit: "u" }, "param:hauteur_descente": { value: "3", unit: "m" } });
    const e = calculerLaFiche(ref, f);
    expect(e.purchase.toBuy.filter((b) => /^Tubes de descente/.test(b.label)).map((b) => b.quantity)).toEqual(["3 tubes de 2 m"]);
  });
});

import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee } from "../src/fiche-chantier/fiche-de-chantier.js";
import { dicteePropreValide } from "../src/ia/prompts/dictee.js";
import { dicteeAuPropre, dicteeVaAuMoteur } from "../src/lecture/dictee.js";
import { ficheFacts } from "../src/referential/fiche.js";
import { referentialFor } from "../src/referential/index.js";

/** Les défauts vus au rejeu à la vraie IA du 24 décembre 2026 (58 cas) : chacun garde son test. */
const ref = referentialFor("roofing")!;
const liste = (texte: string) => calculerLaFiche(ref, ficheDeLaDictee(ref, texte), { demanderLaCommune: true });
const lignes = (texte: string) => liste(texte).purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`);

describe("rejeu à la vraie IA du 24 décembre 2026", () => {
  it("« de vingt-cinq douze mètres » : le développé, puis la longueur, avec ou sans l'IA", () => {
    const dit = "gouttière zinc demi ronde de vingt-cinq douze mètres de chaque côté de la maison à Paimpol";
    expect(dicteePropreValide(dit, "Gouttière zinc demi-ronde dév. 25, 12 m de chaque côté\nChantier à Paimpol")).toBe(true);
    expect(dicteePropreValide(dit, "Gouttière zinc demi-ronde dév. 25, 47 m\nChantier à Paimpol")).toBe(false);
    expect(dicteeVaAuMoteur(ref, dicteeAuPropre(ref, dit).texte)).toBe(true);
    expect(lignes(dit)[0]).toMatch(/dév\. 25 · 8 longueurs de 4 m/);
  });

  it("« petite réparation à Pontrieux 18 ardoises trente vingt cassées » : 18 ardoises et leurs crochets", () => {
    const dit = "petite réparation à Pontrieux dix-huit ardoises trente vingt cassées à remplacer";
    expect(dicteePropreValide(dit, "18 ardoises 30×20 cassées à remplacer\nChantier à Pontrieux")).toBe(true);
    expect(dicteeVaAuMoteur(ref, dicteeAuPropre(ref, dit).texte)).toBe(true);
    expect(lignes(dit)).toEqual(["Ardoises 30x20 · 18 pièces", "Crochets d'ardoise · 1 boîte de 500"]);
  });

  it("« Rives zinc de chaque côté, que j'achète toutes faites » : le façonnage ne se redemande pas", () => {
    const e = liste("Couverture tuiles HP10, 2 pans, longueur 10 m, rampant 5 m\nRives zinc de chaque côté, que j'achète toutes faites\nChantier à Paimpol");
    expect(e.questions.map((q) => q.text)).toEqual([]);
    expect(e.purchase.toBuy.some((b) => /^Rives zinc/.test(b.label) && b.quantity === "10 longueurs de 2 m")).toBe(true);
  });

  it("« Toit ardoise en place » : le support, jamais commandé", () => {
    expect(lignes("Toit ardoise en place\nAbergement de cheminée zinc\nJe façonne tout\nChantier à Lannion").join(" | ")).not.toMatch(/ardoise/i);
  });

  it("« Descentes : zinc Ø100 » dit un diamètre, jamais cent descentes", () => {
    const donnee = (valeur: string) => ({ cle: "descentes", libelle: "Descentes", valeur, origine: "devis", preuve: null, regle: null });
    const lu = (valeur: string) => ficheFacts(ref, { donnees: [donnee(valeur)] } as never).filter((f) => f.key === "nb_descentes").map((f) => f.value);
    expect(lu("zinc Ø100")).toEqual([]);
    expect(lu("3")).toEqual(["3"]);
  });
});

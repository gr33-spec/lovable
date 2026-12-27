import { describe, expect, it } from "vitest";
import { appliquerLesGestes, calculerLaFiche, ficheVide, gesteLu, ROOFING_REFERENTIAL as REF, tableauDuChantier, type FicheDeChantier } from "../src/index.js";

/** Trouvé en retirant l'ancien chemin (27 décembre 2026) : quantité dite écrasée, longueurs déduites figées, article perdu. */
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true });
const tour = (f: FicheDeChantier, dit: string, gestes: object[]) => appliquerLesGestes(REF, f, gestes.map((g) => gesteLu(g)!), { dit, calculer, phrase: dit }).fiche;
const lignes = (f: FicheDeChantier) => tableauDuChantier(REF, f, calculer(f)).map((x) => `${x.nom} = ${x.quantite}`).join("\n");
const TOIT = [{ g: "ajoute", article: "Couverture ardoise 32×22", quantite: "60", unite: "m²" }, { g: "ajoute", article: "Rampant 6 m" }, { g: "ajoute", article: "Un pan" }];

describe("rien de dit ne se perd ni ne se fige", () => {
  it("« 2 feuilles » pour les rives : 2 feuilles, même si le rampant est connu", () => {
    const f = tour(ficheVide("roofing"), "60 m² d'ardoise, rampant 6 m, un pan, et deux feuilles de zinc pour les rives", [...TOIT, { g: "ajoute", article: "Rives zinc façonnées", quantite: "2", unite: "feuilles" }]);
    expect(lignes(f)).toMatch(/euilles? zinc.*= 2 /);
  });
  it("le rampant corrigé : la rive déduite suit ; une longueur dite ne bouge pas", () => {
    const dit = "60 m² d'ardoise, rampant 6 m, un pan, une rive à gauche en zinc";
    const f = tour(ficheVide("roofing"), dit, [...TOIT, { g: "ajoute", article: "Rive zinc à gauche" }]);
    const rive = (x: FicheDeChantier) => x.lecture.lignes.find((l) => /rive/i.test(l.designation))!.quantite;
    expect(Number(rive(f))).toBe(6);
    expect(Number(rive(tour(f, `${dit}\nfinalement le rampant fait 7 m`, [{ g: "donnee", cle: "param:longueur_rampant", valeur: "7" }])))).toBe(7);
    const g = tour(f, `${dit}\nla rive fait 5 m`, [{ g: "change", id: f.lecture.lignes.find((l) => /rive/i.test(l.designation))!.ref, quantite: "5", unite: "m" }]);
    expect(Number(rive(tour(g, `${dit}\nla rive fait 5 m\nrampant 7 m`, [{ g: "donnee", cle: "param:longueur_rampant", valeur: "7" }])))).toBe(5);
  });
  it.each(["ligne", "article"])("un article dit en deux mentions, sans quantité, reste au tableau (%s)", (cle) => {
    const f = tour(ficheVide("roofing"), "50 m² d'ardoise 32x22, gouttière bandeau avec les crochets, gouttière bandeau de 25", [TOIT[0]!, { g: "ajoute", [cle]: "Gouttière bandeau avec les crochets, gouttière bandeau de 25" }]);
    expect(lignes(f)).toMatch(/^Gouttière bandeau/m);
    expect(lignes(f).match(/^Gouttière/gm)).toHaveLength(1);
  });
});

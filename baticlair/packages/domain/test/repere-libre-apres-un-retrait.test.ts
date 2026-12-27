import { expect, it } from "vitest";
import { appliquerALaFiche, ROOFING_REFERENTIAL as ref, calculerLaFiche, controleFinal, ficheVide, type FicheDeChantier } from "../src/index.js";

/**
 * UN REPÈRE N'EST JAMAIS REDONNÉ (27 décembre 2026). « 80 m² d'ardoise, 3 chatières, 14 m de faîtage », « enlève les chatières »,
 * « ajoute un Velux » : le Velux prenait le repère du faîtage ; à l'enregistrement, le faîtage et le Velux disparaissaient.
 */
const element = (f: FicheDeChantier, mots: string, quantite: string, unite: string) => appliquerALaFiche(ref, f, [{ type: "element", mots, quantite, unite }]);

it("un retrait, puis un ajout : chaque élément garde son repère à lui", () => {
  let f = element(element(element(ficheVide("roofing"), "Ardoises 30x20", "80", "m²"), "Chatières", "3", "u"), "Faîtage en zinc", "14", "ml");
  const chatieres = f.lecture.lignes.find((l) => /chati/i.test(l.designation))!.ref;
  f = appliquerALaFiche(ref, f, [{ type: "retirer", element: chatieres }]);
  f = element(f, "Velux 78x98", "1", "u");
  const reperes = f.lecture.lignes.map((l) => l.ref);
  expect(new Set(reperes).size).toBe(reperes.length);
  expect(f.lecture.lignes.map((l) => l.designation).join(" | ")).toMatch(/Faîtage.*Velux/);
});

it("un même article dit deux fois dans la conversation se demande avant l'envoi", () => {
  const f = element(element(ficheVide("roofing"), "Chatières", "2", "u"), "Chatières", "3", "u");
  const p = controleFinal(ref, f, calculerLaFiche(ref, f));
  expect(p.map((x) => x.code)).toContain("doublon");
  expect(p[0]!.doute.boutons.every((b) => b.modifications.length > 0)).toBe(true);
});

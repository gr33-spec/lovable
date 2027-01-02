import { describe, expect, it } from "vitest";
import { calculerLaFiche, dicteeAuPropre, ficheDeLaDictee, phraseDesConstats, ROOFING_REFERENTIAL as ref, type FicheDeChantier } from "../src/index.js";

/**
 * PHOTO DE TOIT (Greg, 21 décembre 2026 : « ça a analysé qu'il y avait tant de Velux, tant de chatières, de la terre cuite au
 * faîtage, et ça m'a posé les bonnes questions »). Ce que l'artisan confirme de la photo, plus la surface qu'il dit, devient
 * une phrase que le moteur calcule : ardoises, crochets, fenêtres, raccords, chatières, faîtières.
 */
describe("photo de toit : de ce qui se voit à la liste", () => {
  const vu = [
    { libelle: "Couverture ardoise naturelle", quantite: null },
    { libelle: "Fenêtres de toit", quantite: "2" },
    { libelle: "Chatières", quantite: "4" },
    { libelle: "Faîtage terre cuite", quantite: null },
  ];
  it("la phrase : la surface dite va à la couverture, les nombres vus devant leurs éléments", () => {
    expect(phraseDesConstats(vu, ["Les deux pans"], "80")).toBe("80 m² de couverture ardoise naturelle, 2 fenêtres de toit, 4 chatières, faîtage terre cuite, les deux pans");
    expect(phraseDesConstats(vu, [], null)).toBe("Couverture ardoise naturelle, 2 fenêtres de toit, 4 chatières, faîtage terre cuite");
  });
  it("le moteur calcule la liste, et pose ses questions (format, crochets, faîtage), jamais la surface", () => {
    let f: FicheDeChantier = ficheDeLaDictee(ref, dicteeAuPropre(ref, phraseDesConstats(vu, ["Les deux pans"], "80")).texte);
    const posees: string[] = [];
    for (let i = 0; i < 15; i++) {
      const q = calculerLaFiche(ref, f).questions[0];
      if (!q) break;
      posees.push(q.key);
      const o = q.options?.[0];
      f = { ...f, donnees: { ...f.donnees, [q.key]: o ? (q.key.startsWith("product:") ? o.value : { value: o.value, unit: q.unit ?? "u" }) : { value: "10", unit: q.unit ?? "u" } } };
    }
    expect(posees.some((k) => /surface/.test(k))).toBe(false);
    const liste = calculerLaFiche(ref, f).purchase.toBuy;
    const ligne = (re: RegExp) => liste.find((b) => re.test(b.label));
    expect(Number(ligne(/^Ardoises/)?.order?.count)).toBeGreaterThan(1500);
    expect(ligne(/^Fenêtres de toit/)?.quantity).toBe("2 pièces");
    expect(ligne(/^Chatières/)?.quantity).toBe("4 pièces");
    expect(ligne(/^Raccords d'étanchéité pour ardoises/)?.quantity).toBe("2 pièces");
    expect(ligne(/^Crochets d'ardoise/)).toBeTruthy();
  });
});

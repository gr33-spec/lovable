import { describe, expect, it } from "vitest";
import { styleDuMessage, type TourDuCerveau } from "../src/index.js";

// Style de Mobiiz relevé par le juge du faux couvreur (5 décembre 2026), demandé par Greg le 6 décembre 2026.
const tour = (o: Partial<TourDuCerveau> = {}): TourDuCerveau => ({ fiche: { lecture: {} as never, donnees: {} } as never, modifications: [], refus: [], question: null, recalcul: false, ...o });
const sansQuestion = { questions: [] } as never;
const avecQuestion = { questions: [{}] } as never;
const modif = [{ type: "donnee", cle: "pente", valeur: "45" }] as never;

describe("style du message de Mobiiz", () => {
  it("« Compris : » une seule fois, au début", () => {
    const r = styleDuMessage("Compris : zinc à joint debout, 17 m de large. Compris : rampants de 6 m. Ta liste est prête.", tour(), sansQuestion, "");
    expect(r).toBe("Compris : zinc à joint debout, 17 m de large, rampants de 6 m. Ta liste est prête.");
    expect(r.match(/Compris/g)).toHaveLength(1);
  });

  it("une surface pas encore sûre ne s'annonce pas tant qu'une question attend", () => {
    const r = styleDuMessage("Compris : 17 m de large, rampants de 6 m, soit 204 m². Ton toit a combien de pans ?", tour({ question: { question: "Ton toit a combien de pans ?", boutons: ["1", "2"] } as never }), avecQuestion, "17 m de large et 6 m de rampant");
    expect(r).not.toMatch(/204/);
    expect(r).toBe("Compris : 17 m de large, rampants de 6 m. Ton toit a combien de pans ?");
  });

  it("la surface dite par l'artisan, ou sûre (aucune question de Mobiiz), reste", () => {
    expect(styleDuMessage("Compris : deux pans, soit 204 m². Tu façonnes tes bacs ?", tour(), avecQuestion, "6 m, deux pans")).toMatch(/204 m²/);
    expect(styleDuMessage("Compris : ardoise, 54 m². Agrafe ou pointe ?", tour(), avecQuestion, "54 m² d'ardoise")).toMatch(/54 m²/);
    expect(styleDuMessage("Compris : deux pans, soit 204 m². Ta liste est prête.", tour(), sansQuestion, "deux pans")).toMatch(/204 m²/);
  });

  it("après un changement, trois phrases au plus, la question gardée", () => {
    const r = styleDuMessage("Compris : pente 45° au lieu de 30°. Dans ta liste : crochets 13 cm au lieu de 10. Le reste ne bouge pas. Ta liste est prête. Autre chose ?", tour({ modifications: modif }), sansQuestion, "la pente est à 45");
    expect(r.split(/(?<=[.!?])\s+(?=\p{Lu})/u)).toHaveLength(3);
    expect(r.endsWith("Autre chose ?")).toBe(true);
    expect(r.startsWith("Compris : pente 45°")).toBe(true);
  });

  it("« dév. 25 » ne coupe pas une phrase", () => {
    const t = "Compris : gouttière dév. 25 au lieu de 33. Dans ta liste : gouttière 4 longueurs. Le reste ne bouge pas.";
    expect(styleDuMessage(t, tour({ modifications: modif }), sansQuestion, "")).toBe(t);
  });
});

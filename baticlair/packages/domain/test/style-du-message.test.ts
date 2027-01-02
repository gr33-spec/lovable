import { describe, expect, it } from "vitest";
import { styleDuMessage, type TourDuCerveau } from "../src/index.js";

// Style de Mobiiz relevé par le juge du faux couvreur (5 décembre 2026), demandé par Greg le 6 décembre 2026.
const tour = (o: Partial<TourDuCerveau> = {}): TourDuCerveau => ({ fiche: { lecture: {} as never, donnees: {} } as never, modifications: [], refus: [], question: null, recalcul: false, ...o });
const sansQuestion = { questions: [] } as never;
const avecQuestion = { questions: [{}] } as never;
const modif = [{ type: "donnee", cle: "pente", valeur: "45" }] as never;

describe("style du message de Mobiiz", () => {
  it("« Compris : » une seule fois, au début, quand il dit des changements", () => {
    const r = styleDuMessage("Compris : pente 45° au lieu de 30°. Compris : j'ajoute les faîtières. Ta liste est prête.", tour({ modifications: modif }), sansQuestion, "");
    expect(r).toBe("Compris : pente 45° au lieu de 30°, j'ajoute les faîtières. Ta liste est prête.");
    expect(r.match(/Compris/g)).toHaveLength(1);
  });

  // RÈGLE CHANGÉE (Greg, 6 décembre 2026, faux couvreur G1-r29) : avant, « Compris : 17 m de large, rampants de 6 m, deux
  // pans. » redisait la phrase de l'artisan ; on passe directement à la question suivante.
  it("pas d'écho : ce que l'artisan vient de dire ne lui est jamais redit", () => {
    expect(styleDuMessage("Compris : 17 m de large, rampants de 6 m, deux pans.", tour(), avecQuestion, "les 17 mètres cest la largeur du toit les rampants ils font 6 mètres et jai deux pans")).toBe("C'est noté.");
    expect(styleDuMessage("Compris : couverture en zinc naturel à joint debout, environ 17 m. Tes 17 m, c'est la largeur du toit ou la longueur du rampant ?", tour({ question: { question: "Tes 17 m ?", boutons: ["Largeur", "Rampant"] } as never }), avecQuestion, "chantier en zingue naturel 17 m")).toBe("Tes 17 m, c'est la largeur du toit ou la longueur du rampant ?");
    expect(styleDuMessage("Compris : deux pans, soit 204 m². Tu façonnes tes bacs ?", tour(), avecQuestion, "6 m, deux pans")).toBe("Tu façonnes tes bacs ?");
    expect(styleDuMessage("Compris : 17 m de large, rampants de 6 m, soit 204 m². Ton toit a combien de pans ?", tour({ question: { question: "Ton toit a combien de pans ?", boutons: ["1", "2"] } as never }), avecQuestion, "17 m de large et 6 m de rampant")).toBe("Ton toit a combien de pans ?");
  });

  it("un changement, lui, se confirme", () => {
    expect(styleDuMessage("Compris : pente 45° au lieu de 30°. Je recalcule.", tour({ modifications: modif }), sansQuestion, "finalement la pente est à 45")).toMatch(/^Compris : pente 45° au lieu de 30°/);
    expect(styleDuMessage("Compris : j'ajoute les faîtières.", tour(), sansQuestion, "ajoute des faitieres")).toBe("Compris : j'ajoute les faîtières.");
  });

  it("une surface pas encore sûre ne s'annonce pas tant qu'une question attend", () => {
    const r = styleDuMessage("C'est ajouté : la gouttière, soit 204 m². Ton toit a combien de pans ?", tour({ question: { question: "Ton toit a combien de pans ?", boutons: ["1", "2"] } as never }), avecQuestion, "17 m de large et 6 m de rampant");
    expect(r).not.toMatch(/204/);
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

import { describe, expect, it } from "vitest";
import { reponseMalEntendue, type QuestionNumerotee } from "../src/assistant/reponses-libres-numerotees.js";
import { nombresDits } from "../src/lecture/nombres-dits.js";

/** Vraies conversations du 26 décembre 2026 : « Demi-ronde » entendu « Demeure », « zéro soixante-cinq » entendu « 065 ». */
const modele: QuestionNumerotee = { numero: 1, cle: "engine:modele", texte: "Modèle de gouttière ?", unite: null, libre: "text", options: [{ label: "Zinc demi-ronde", value: "demi-ronde" }, { label: "Zinc nantaise", value: "nantaise" }, { label: "PVC", value: "pvc" }] };

describe("un mot mal entendu se fait redire, il n'est jamais noté", () => {
  it("aucun bouton nommé : à redire", () => {
    for (const t of ["Demeure.", "Ça.", "Teddy stop.", "J'ai ça. Tu montes ?"]) expect(reponseMalEntendue(t, modele), t).toBe(true);
  });
  it("un bouton nommé, « je ne sais pas », une consigne ou une phrase : comme avant", () => {
    for (const t of ["Demi-ronde.", "la nantaise", "PVC", "Je ne sais pas.", "ajoute deux naissances", "tu m'entends ?", "je veux du cuivre patiné", "je voudrais une gouttière en cuivre"]) expect(reponseMalEntendue(t, modele), t).toBe(false);
  });
  it("« 065 » est 0,65, un numéro ou un code postal ne change pas", () => {
    expect(nombresDits("065")).toBe("0,65");
    expect(nombresDits("en 065")).toBe("en 0,65");
    expect(nombresDits("06500 Menton")).toBe("06500 Menton");
    expect(nombresDits("0612345678")).toBe("0612345678");
  });
});

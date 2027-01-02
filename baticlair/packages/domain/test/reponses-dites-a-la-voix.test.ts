import { describe, expect, it } from "vitest";
import { interpreterReponsesNumerotees, type QuestionNumerotee } from "../src/assistant/reponses-libres-numerotees.js";

// VRAIES CONVERSATIONS À VOIX HAUTE (site de test, 26 décembre 2026) : la transcription met des points, des virgules et des nombres
// en lettres ; « Gouttière Demi-ronde. dév. 25 » partait dans la liste.
const o = (...l: string[]) => l.map((label) => ({ value: label.toLowerCase(), label }));
const q = (texte: string, options: { value: string; label: string }[], plus: Partial<QuestionNumerotee> = {}) => ({ numero: 1, cle: "q", texte, options, unite: null, ...plus }) as QuestionNumerotee;
const GOUTTIERE = q("Modèle de gouttière ?", o("Zinc demi-ronde", "Zinc nantaise", "Zinc havraise", "PVC"));
const ARDOISE = q("Qualité de l'ardoise ?", o("Espagne 1er choix", "Espagne 2e choix", "Ardoise NF (type Cupa)"));
const EPAISSEUR = q("Épaisseur du zinc ?", [{ value: "0.65", label: "0,65 mm" }, { value: "0.8", label: "0,80 mm" }], { unite: "mm" });
const HAUTEUR = q("Hauteur d'une descente ?", [], { unite: "m", numerique: true });

describe("une réponse dite à la voix trouve son bouton", () => {
  it.each([
    [GOUTTIERE, "Demi-ronde.", "Zinc demi-ronde"],
    [GOUTTIERE, "demie ronde", "Zinc demi-ronde"],
    [GOUTTIERE, "Une demi-ronde en zinc.", "Zinc demi-ronde"],
    [GOUTTIERE, "Nantaise.", "Zinc nantaise"],
    [GOUTTIERE, "En PVC.", "PVC"],
    [ARDOISE, "Espagne, premier choix.", "Espagne 1er choix"],
    [ARDOISE, "Premier choix.", "Espagne 1er choix"],
    [ARDOISE, "Deuxième choix.", "Espagne 2e choix"],
    [EPAISSEUR, "Zéro soixante-cinq.", "0,65 mm"],
    [EPAISSEUR, "0,65.", "0,65 mm"],
    [HAUTEUR, "Trois mètres.", "3 mètres"],
  ])("%# « %s »", (question, dit, attendu) => {
    const [r] = interpreterReponsesNumerotees([question], dit);
    expect(r).toMatchObject({ statut: "compris", libelle: attendu });
  });

  it("« en zinc » seul ne choisit pas entre trois modèles en zinc ; « ardoise d'Angers » n'est pas « Ardoise NF »", () => {
    expect(interpreterReponsesNumerotees([GOUTTIERE], "En zinc.")[0]!.statut).toBe("ambigu");
    expect(interpreterReponsesNumerotees([ARDOISE], "Ardoise d'Angers.")[0]!.statut).toBe("ambigu");
  });

  it("ce qui s'écrit librement garde ses mots, sans le point de la transcription", () => {
    const teinte = q("Quelle teinte ?", o("Noir"), { libre: "written" });
    expect(interpreterReponsesNumerotees([teinte], "Rouge deux tons.")[0]).toMatchObject({ statut: "compris", valeur: "Rouge deux tons" });
  });
});

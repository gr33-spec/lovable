import { describe, expect, it } from "vitest";
import { calculerLaFiche, changementDeFaconnage, comprendreEnCode, ficheDeLaDictee, unTour, ROOFING_REFERENTIAL as ref, type FicheDeChantier } from "../src/index.js";

/**
 * CHANGEMENT D'AVIS EN COURS DE ROUTE (Greg, 13 décembre 2026, test réel sur iPhone) : « Finalement est-ce que tu peux modifier
 * je vais pas faire sonner moi-même je vais le déléguer… compter des choses toute façon façonner » recevait « Je n'ai pas
 * compris ». Toutes les pièces passent en « je commande façonné » et la liste se recalcule ; même sans l'IA.
 */
const PHRASE_GREG =
  "Finalement est-ce que tu peux modifier je vais pas faire sonner moi-même je vais le déléguer j'ai pas envie de m'embêter avec ça donc est-ce que tu peux compter des des choses toute façon façonner";

describe("changement d'avis sur le façonnage", () => {
  it.each([
    [PHRASE_GREG, "2"],
    ["finalement je commande tout façonné", "2"],
    ["je ne plie pas, je prends des pièces toutes faites", "2"],
    ["finalement je façonne moi-même", "1"],
    ["je fais sonner tout", "1"],
    ["la pente est à 45°", null],
  ])("« %s » → %s", (t, v) => expect(changementDeFaconnage(t)).toBe(v));

  it("la phrase de Greg, lue par le code : toutes les pièces en « je commande façonné », plus de feuilles de zinc", () => {
    let fiche: FicheDeChantier = ficheDeLaDictee(ref, "rive zinc 10 m, noue zinc 6 m, je façonne moi-même, chantier à Lannion");
    for (let i = 0; i < 20; i++) {
      const q = calculerLaFiche(ref, fiche).questions[0];
      if (!q) break;
      fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: q.options?.length ? { value: q.options[0]!.value, unit: q.unit ?? "u" } : null } };
    }
    const avant = calculerLaFiche(ref, fiche).purchase.toBuy.map((b) => b.label);
    expect(avant.some((l) => /^Feuilles zinc/.test(l))).toBe(true);
    const u = unTour(ref, fiche, PHRASE_GREG, (vue) => comprendreEnCode(ref, vue, PHRASE_GREG));
    expect(u.doute).toBeNull();
    expect(u.message).toBe("C'est noté : tu commandes les pièces façonnées. J'ai mis la liste à jour.");
    const apres = calculerLaFiche(ref, u.fiche).purchase.toBuy.map((b) => b.label);
    expect(apres.some((l) => /^Feuilles zinc/.test(l))).toBe(false);
  });
});

describe("la dictée mal entendue, corrigée par le code (banc CA5)", () => {
  it("« fête âge », « goûts tierce », « des sentes » : faîtage, gouttière, descentes", async () => {
    const { dicteeAuPropre } = await import("../src/index.js");
    expect(dicteeAuPropre(ref, "8 m de fête âge zinc et 12 m de goûts tierce zinc de 25, deux des sentes").texte).toMatch(/faîtage zinc.*gouttière zinc.*descentes/i);
  });
});

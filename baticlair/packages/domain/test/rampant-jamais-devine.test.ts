import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee, ROOFING_REFERENTIAL as ref, type EngineAnswer } from "../src/index.js";

/**
 * RÈGLE CHANGÉE (Greg, 8 décembre 2026, check UX point 9 : « Rampant à 5,5 m par défaut : interdit. Une mesure n'est jamais
 * devinée : on la demande, et rien d'incertain ne part dans le PDF. ») : avant, 5,5 m supposés pour l'ardoise et les tuiles
 * quand rien n'était dit ; maintenant lu au devis ou à la voix, sinon UNE question à boutons.
 */
const REPONDU: Record<string, EngineAnswer> = {
  "param:egout_compris": { value: "1", unit: "u" },
  "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" },
  "param:qualite_ardoise": { value: "1", unit: "u" },
  "suggestions:choisies": "aucune",
};
const calc = (texte: string, donnees: Record<string, EngineAnswer> = {}) => {
  const f = ficheDeLaDictee(ref, texte);
  return calculerLaFiche(ref, { ...f, donnees: { ...f.donnees, ...REPONDU, ...donnees } });
};
const ardoises = (c: ReturnType<typeof calc>) => c.purchase.toBuy.find((b) => /^Ardoises/.test(b.label));

describe("le rampant n'est jamais deviné", () => {
  it("non dit : UNE question à boutons, et les ardoises attendent (aucune quantité, rien ne part)", () => {
    const c = calc("60 m² d'ardoise 32x22");
    const q = c.purchase.questions.find((d) => d.question?.key === "param:longueur_rampant")?.question;
    expect(q?.text).toBe("Longueur du rampant (de l'égout au faîtage) ?");
    expect(q?.options?.map((o) => o.label)).toEqual(expect.arrayContaining(["Jusqu'à 5,5 m", "5,5 à 8 m", "Plus de 8 m"]));
    expect(ardoises(c)?.quantity ?? null).toBeNull();
    expect(c.purchase.canValidate).toBe(false);
    // Jamais une hypothèse « Longueur du rampant 5,5 m » dite sur la liste.
    expect((c.purchase.assumptions ?? []).map((a) => a.key)).not.toContain("param:longueur_rampant");
  });

  it("dit (« rampant 6 m ») : pris, jamais redemandé", () => {
    const c = calc("60 m² d'ardoise 32x22, rampant 6 m");
    expect(c.purchase.questions.map((d) => d.question?.key)).not.toContain("param:longueur_rampant");
    expect(ardoises(c)?.quantity).toMatch(/pièces$/);
  });

  it("répondu au bouton : calculé", () => {
    const c = calc("60 m² d'ardoise 32x22", { "param:longueur_rampant": { value: "5.5", unit: "m" } });
    expect(c.purchase.questions.map((d) => d.question?.key)).not.toContain("param:longueur_rampant");
    expect(ardoises(c)?.quantity).toMatch(/pièces$/);
  });
});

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
  it("non dit, sur l'ardoise : aucune question, les ardoises sont calculées (le rampant ne change pas la commande)", () => {
    // RÈGLE CHANGÉE (Greg, 14 décembre 2026, devis D-2026-020) : le nombre d'ardoises au m² vient de la table Cupa, par le
    // format et la taille du crochet (arrondi au cm). Le rampant ne règle plus que le recouvrement du DTU, d'où la taille du
    // crochet : de 4 à 12 m, même crochet, même commande. Une donnée qui ne change rien ne se demande pas (règle des 3 %) ;
    // elle reste dite et modifiable. Avant : « Longueur du rampant ? » et les ardoises attendaient.
    const c = calc("60 m² d'ardoise 32x22");
    expect(c.purchase.questions.map((d) => d.question?.key)).not.toContain("param:longueur_rampant");
    expect(ardoises(c)?.quantity).toBe(ardoises(calc("60 m² d'ardoise 32x22, rampant 12 m"))?.quantity);
    expect(ardoises(c)?.quantity).toMatch(/pièces$/);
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

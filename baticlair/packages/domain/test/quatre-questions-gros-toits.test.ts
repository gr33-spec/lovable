import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee, ROOFING_REFERENTIAL as ref, type FicheDeChantier } from "../src/index.js";

/**
 * 4 QUESTIONS AU PLUS SUR UN GROS TOIT D'ARDOISE (Greg, 13 décembre 2026 : « tout ce qui a une valeur par défaut sûre part
 * directement avec une ⓘ modifiable »). La discussion est rejouée comme l'artisan : premier bouton à chaque question.
 */
function jouer(dictee: string) {
  let f: FicheDeChantier = ficheDeLaDictee(ref, dictee);
  const posees: string[] = [];
  for (let i = 0; i < 14; i++) {
    const e = calculerLaFiche(ref, f, { demanderLaCommune: true });
    const q = e.purchase.questions.find((x) => x.question && !(x.question.key in f.donnees));
    if (!q?.question) return { posees, e };
    const c = (q.question.options ?? []).find((o) => o.value && !/sais pas|autre/i.test(o.label));
    const v = c ? c.value : /hauteur/i.test(q.text) ? "5" : "1";
    f = { ...f, donnees: { ...f.donnees, [q.question.key]: { value: String(v), unit: q.question.unit ?? "u" } } };
    posees.push(q.text);
  }
  throw new Error("discussion sans fin");
}

describe("gros toits d'ardoise : 4 questions au plus, le reste en ⓘ", () => {
  it("réfection 180 m², croupes, arêtiers, noue, gouttière : ni « Surface du toit ? », ni « Complète », ni arêtier ardoise/zinc ou 25/33", () => {
    const { posees, e } = jouer("Réfection complète 180 m² ardoise 30x20, 2 croupes, arêtiers 4 de 6 m, faîtage 14 m, égout 40 m, noue 5 m, chatières, gouttière demi-ronde 40 m, 4 descentes Ø80");
    expect(posees.length).toBeLessThanOrEqual(4);
    expect(posees.join(" | ")).not.toMatch(/Surface du toit|paquet fait combien|ardoise ou en zinc|biaises|bande de 25 ou de 33/);
    const s = JSON.stringify(e.purchase);
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir) : rien d'écrit sur l'arêtier → en ardoise à 3 biaises (Bretagne), ⓘ.
    expect(s).toContain("Arêtiers en ardoise, par défaut");
    expect(s).toContain("Arêtier à 3 biaises, par défaut");
    // « arêtiers 4 de 6 m » : 24 m d'arêtiers.
    expect(s).toMatch(/24 m d'arêtiers|Arêtier : 24 m/);
  });
  it("« 150 m2 ardoise 32x22 » sans « de » : la surface est lue, jamais redemandée", () => {
    const { posees } = jouer("150 m2 ardoise naturelle 32x22 avec crochets, liteaux, écran sous toiture, faîtage zinc 12 m, rives zinc 16 m, noue zinc 6 m, gouttière zinc 25 m, 2 descentes");
    expect(posees.join(" | ")).not.toMatch(/Surface du toit/);
  });
  it("200 m² avec noues, cheminée, Velux : 4 questions au plus", () => {
    const { posees } = jouer("200 m² d'ardoise 32x22 à Paimpol, faîtage 15 m, 2 rives de 8 m, 2 noues de 6 m, gouttière zinc 30 m, 3 descentes de 5 m, une cheminée, 2 velux MK04");
    expect(posees.length).toBeLessThanOrEqual(4);
  });
  it("un arêtier dit en ardoise (« fermés à 3 biaises ») reste en ardoise : aucune bande de zinc", () => {
    const { posees, e } = jouer("120 m² d'ardoise 32x22 à Lannion, arêtiers fermés à 3 biaises 12 m, faîtage 10 m");
    expect(posees.join(" | ")).not.toMatch(/bande de 25 ou de 33|ardoise ou en zinc/);
    expect(JSON.stringify(e.purchase)).toMatch(/ardoises pour 12 m d'arêtiers/);
  });
});

import { describe, expect, it } from "vitest";
import { lectureParLeCode, dicteeAuPropre, dicteeVaAuMoteur, ecranDeLecture, lectureDeLaDictee, ROOFING_REFERENTIAL as ref, withoutLabour } from "../src/index.js";

// Les 3 défauts restants (Greg, 12 décembre 2026), corrigés à la cause et gardés au banc.
const liste = (texte: string) => {
  const t = dicteeAuPropre(ref, texte).texte;
  const lecture = lectureDeLaDictee(ref, t);
  const answers: Record<string, string | null> = {};
  let e = ecranDeLecture({ ref, preferences: {}, lecture, answers });
  for (let i = 0; i < 10; i++) {
    const ouvertes = e.purchase.questions.filter((q) => q.question && !(q.key in answers));
    if (ouvertes.length === 0) break;
    for (const q of ouvertes) answers[q.key] = q.question!.options?.[0]?.value ?? null;
    e = ecranDeLecture({ ref, preferences: {}, lecture, answers });
  }
  return { moteur: dicteeVaAuMoteur(ref, t), lecture, e };
};

describe("les 3 défauts du 12 décembre 2026", () => {
  it("J4 : « deux jambonneaux pour la descente zinc » part au moteur et fait sa liste (2 jambonneaux), jamais une liste vide", () => {
    const { moteur, e } = liste("Deux jambonneaux pour la descente zinc.");
    expect(moteur).toBe(true);
    expect(e.purchase.toBuy.map((b) => [b.label, b.quantity])).toEqual([["Jambonneaux pour la descente zinc", "2 pièces"]]);
    expect(e.purchase.toQuote).toEqual([]);
  });

  it("« un jambon sur le chéneau » : « un » = 1, une cuvette avec son ⓘ", () => {
    const { moteur, e } = liste("Un jambon sur le chéneau.");
    expect(moteur).toBe(true);
    const cuvette = e.purchase.toBuy.find((b) => /cuvette/i.test(b.label));
    expect(cuvette?.quantity).toBe("1 pièce");
  });

  it("les nombres en lettres, de un à douze", () => {
    const mots = ["un", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"];
    mots.forEach((m, i) => {
      const n = i === 0 ? 1 : i;
      const l = lectureDeLaDictee(ref, `${m} jambon sur la descente zinc`).lignes[0]!;
      expect([m, l.quantite]).toEqual([m, String(n)]);
    });
  });

  it("« une gouttière de 25 » reste un ouvrage mesuré : « une » ne vaut pas 1 mètre", () => {
    expect(lectureDeLaDictee(ref, "une gouttière bandeau de 25").lignes[0]!.quantite).toBeNull();
  });

  it("jamais un « à » qui pend en fin de ligne (« …pattes coulissantes à »)", () => {
    const { e } = liste("Couverture zinc en joint debout 60 m² avec pattes coulissantes");
    for (const b of e.purchase.toBuy) expect(b.label).not.toMatch(/\s(?:à|de|en|et|avec|pour|sur)$/i);
    expect(withoutLabour("Couverture zinc en joint debout avec pattes coulissantes à")).toBe("Couverture zinc en joint debout avec pattes coulissantes");
  });

  it("« 2 boîtes de crochets de gouttière » : le contenant est l'unité, l'article est ce qui suit « de »", () => {
    const l = lectureParLeCode(ref, lectureDeLaDictee(ref, "2 boîtes de crochets de gouttière")).lignes[0]!;
    expect([l.designation, l.quantite, l.unite]).toEqual(["Crochets de gouttière", "2", "boîtes"]);
    // La quantité de l'artisan est finale (Greg, 13 décembre 2026) : en boîtes, elle part telle quelle, jamais recalculée.
    expect(l.fournitures.map((f) => [f.emplacement, f.quantite, f.unite])).toEqual([[null, "2", "boîtes"]]);
    expect(lectureDeLaDictee(ref, "1 rouleau d'écran sous toiture").lignes[0]!.unite).toBe("rouleau");
  });
});

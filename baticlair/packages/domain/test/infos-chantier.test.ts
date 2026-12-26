import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, type SiteFact } from "../src/index.js";
import { planOf } from "./support/plan-of.js";
import { EGOUT_COMPRIS_OUI, readQuote } from "./support/read-quote.js";

/**
 * INFOS CHANTIER FACULTATIVES (docs/infos-chantier-facultatives.md) : la note tapée par l'artisan au dépôt ou dans le
 * chat, ou le commentaire d'un croquis. Seule une mesure nommée devient un fait ; elle passe devant le devis et
 * l'explication dit les deux ; deux documents qui se contredisent font une question avec les deux valeurs.
 */
const ARDOISES = [{ ref: "1", designation: "Couverture en ardoises naturelles 30x22 posées au crochet", quantity: "200", unit: "m²" }];
// Ces tests portaient sur la pente ; elle n'existe plus (Greg, 25 décembre 2026) : ils portent sur le rampant.
/** La note de l'artisan (« Rampant 6 m »), telle que la lecture la rend : un fait du chantier, origine artisan. */
const NOTE_RAMPANT: SiteFact[] = [{ key: "longueur_rampant", value: "6", unit: "m", evidence: "Votre note (« Rampant 6 m »)", origin: "artisan" }];

describe("la note de l'artisan passe devant le devis, et l'explication dit les deux", () => {
  it("devis « rampant 7 m » et note « Rampant 6 m » : 6 m retenu, origine artisan, le devis cité", () => {
    const line = { ...ARDOISES[0]!, designation: `${ARDOISES[0]!.designation}, rampant 7 m` };
    const plan = planOf(ROOFING_REFERENTIAL, [line], NOTE_RAMPANT);
    expect(plan.inputs[0]!.params.longueur_rampant).toMatchObject({ value: "6", unit: "m", origin: "artisan" });
    expect(plan.inputs[0]!.params.longueur_rampant!.evidence).toMatch(/^Votre note \(« Rampant 6 m »\) ; .*7 m$/);
    expect(plan.contradictions).toEqual([]);
    const v = readQuote([line], {}, NOTE_RAMPANT);
    expect(v.questions.map((q) => q.question?.key)).not.toContain("param:longueur_rampant");
    expect(v.assumptions.some((a) => a.key === "param:longueur_rampant")).toBe(false);
  });

  it("note sans devis : aucune hypothèse, aucune question", () => {
    const v = readQuote(ARDOISES, {}, NOTE_RAMPANT);
    expect(v.assumptions.map((a) => a.key)).not.toContain("param:longueur_rampant");
  });
});

describe("deux documents qui se contredisent : une question avec les deux valeurs, rien ne part", () => {
  it("devis « rampant 7 m » et lecture IA de l'en-tête « 6 m » : question à deux boutons, bacs en attente ; la réponse tranche", () => {
    const line = { ...ARDOISES[0]!, designation: "Couverture zinc à joint debout, rampant 7 m" };
    const v = readQuote([line], { "param:faconnage@couverture-zinc-joint-debout": { value: "1", unit: "u" } }, [{ key: "longueur_rampant", value: "6", unit: "m", evidence: "Devis, en-tête (« Rampant : 6 m »)", origin: "devis" }]);
    const q = v.questions.find((d) => d.question?.key === "param:longueur_rampant")!;
    expect(q.question).toMatchObject({ text: "Longueur du rampant : 7 m (devis : « rampant »), ou 6 m (en-tête du devis : « Rampant : 6 m ») ?", options: [{ value: "7" }, { value: "6" }] });
    expect(v.toBuy.some((b) => b.needIds.some((n) => /bacs|bobine/.test(n)))).toBe(false);
    const answered = readQuote([line], { "param:faconnage@couverture-zinc-joint-debout": { value: "1", unit: "u" }, "param:longueur_rampant": { value: "6", unit: "m" } }, [{ key: "longueur_rampant", value: "6", unit: "m", evidence: "Devis, en-tête", origin: "devis" }]);
    expect(answered.questions.map((d) => d.question?.key)).not.toContain("param:longueur_rampant");
    expect(answered.toBuy.some((b) => b.needIds.some((n) => /bacs|bobine/.test(n)))).toBe(true);
  });
});

/**
 * POINT 4 DU CHECK UX (Greg, 8 décembre 2026) : « Info redemandée (« Espagne 1er choix ») : bug. Ce qui est répondu dans
 * la discussion met à jour la ligne aussitôt. Ajoute un test. »
 *
 * Le cas : D-2026-020 (devis d'essai du parcours). La lecture marque l'ardoise « qualité, teinte à préciser » ; la
 * discussion pose la question du calcul « Ton ardoise : 1er choix, 2e choix, ou NF ? » et l'artisan répond « Espagne 1er
 * choix ». Avant : la désignation disait bien « Espagne 1er choix », mais la ligne restait orange « Qualité, teinte à
 * préciser » et la redemandait. Une réponse du calcul (ou une habitude) ferme maintenant le sujet qu'elle tranche.
 */
import { describe, expect, it } from "vitest";
import { D2026_020_LECTURE, ecranDeLecture, ROOFING_REFERENTIAL, type EngineAnswer } from "../src/index.js";

const ecran = (answers: Record<string, EngineAnswer>, preferences: Record<string, EngineAnswer> = {}) =>
  ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: D2026_020_LECTURE, answers, preferences: preferences as never });
const ardoise = (v: ReturnType<typeof ecran>) => {
  const b = v.purchase.toBuy.find((x) => /^Ardoises naturelles/.test(x.label))!;
  const row = v.purchase.screen.groups.flatMap((g) => g.rows).find((r) => r.itemKey === b.key)!;
  return { label: b.label, reason: row.reason ?? "", asks: (b.asks ?? []).map((a) => a.text) };
};

describe("ce qui est répondu dans la discussion met à jour la ligne", () => {
  it("avant la réponse, la qualité se demande", () => {
    const a = ardoise(ecran({}));
    expect(`${a.reason} ${a.asks.join(" ")}`).toMatch(/qualit/i);
  });

  it("« Espagne 1er choix » répondu : écrit sur la ligne, plus jamais redemandé sur elle", () => {
    const a = ardoise(ecran({ "param:qualite_ardoise": "1" }));
    expect(a.reason).not.toMatch(/qualit/i);
    expect(a.asks.join(" ")).not.toMatch(/qualit/i);
  });

  it("une habitude d'entreprise vaut une réponse", () => {
    const a = ardoise(ecran({}, { params: { qualite_ardoise: "1" } } as never));
    expect(a.reason).not.toMatch(/qualit/i);
  });
});

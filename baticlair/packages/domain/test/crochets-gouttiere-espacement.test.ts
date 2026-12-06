import { expect, it } from "vitest";
/**
 * RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant (30 novembre), « Tes crochets de gouttière : un tous les 50 cm, ou tous les
 * 40 cm ? », et « Je ne sais pas » → 40 cm → jamais demandé : la valeur de la région (Bretagne : 50 cm, NF DTU 40.5 : 50 cm au
 * plus), dite par une ⓘ sur la ligne, jamais « à confirmer » ; « 40 cm » d'un toucher recalcule.
 */
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour } from "../src/cerveau/cerveau.js";
it("Greg, 6 décembre 2026 : crochets de gouttière tous les 50 cm par défaut, ⓘ, aucune question ; 40 cm recalcule", () => {
  const ref = referentialFor("roofing")!;
  const calc = (f: any) => calculerLaFiche(ref, f, { validated: new Set(), demanderLaCommune: true });
  let t = nouveauTour(ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] } as any, {}));
  t = executerOutil(ref, t, "modifier_fiche", { modifications: [{ type: "ajouter", texte: "gouttière zinc demi-ronde de 25 sur 12 m avec les crochets" }] }, calc).tour;
  const p = calc(t.fiche).purchase;
  expect(p.questions.map((x) => x.question?.key)).not.toContain("param:espacement_crochets");
  const crochets = p.toBuy.find((b) => /^Crochets de gouttière/.test(b.label))!;
  // 12 m ÷ 0,5 + 1 = 25.
  expect(crochets.quantity).toBe("25 pièces");
  expect(crochets.assumptionKeys).toContain("param:espacement_crochets");
  expect(p.assumptions.find((a) => a.key === "param:espacement_crochets")?.value).toBe("un tous les 50 cm");
  expect((crochets.toConfirm ?? []).map((r) => r.text).join(" ")).not.toMatch(/Espacement/);
  const c40 = calc({ ...t.fiche, donnees: { ...t.fiche.donnees, "param:espacement_crochets": { value: "0.4", unit: "m" } } }).purchase.toBuy.find((b) => /^Crochets de gouttière/.test(b.label))!;
  // 12 m ÷ 0,4 + 1 = 31.
  expect(c40.quantity).toBe("31 pièces");
});

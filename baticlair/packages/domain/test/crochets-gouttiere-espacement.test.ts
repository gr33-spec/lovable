import { expect, it } from "vitest";
/** Greg, 30 novembre 2026 : crochets de gouttière, la question « 40 ou 50 cm ? » ; « Je ne sais pas » → 40 cm, « À vérifier ». */
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour } from "../src/cerveau/cerveau.js";
import { EXPOSITION_KEY } from "../src/lecture/lecture.js";
it("Greg, 30 novembre 2026 : crochets de gouttière, « Je ne sais pas » → 40 cm, « À vérifier », jamais la zone", () => {
  const ref = referentialFor("roofing")!;
  const calc = (f: any) => calculerLaFiche(ref, f, { validated: new Set(), demanderLaCommune: true });
  let t = nouveauTour(ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] } as any, {}));
  t = executerOutil(ref, t, "modifier_fiche", { modifications: [{ type: "ajouter", texte: "gouttière zinc demi-ronde de 25 sur 12 m avec les crochets" }] }, calc).tour;
  const q = calc(t.fiche).purchase.questions.find((x) => x.question?.key === "param:espacement_crochets")!.question!;
  expect(q.options!.map((o) => o.label)).toEqual(["Tous les 50 cm", "Tous les 40 cm"]);
  const f = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:espacement_crochets": null } };
  const p = calc(f).purchase;
  expect(p.questions.map((x) => x.question?.key)).not.toContain(EXPOSITION_KEY);
  const crochets = p.toBuy.find((b) => /^Crochets de gouttière/.test(b.label))!;
  const c40 = calc({ ...t.fiche, donnees: { ...t.fiche.donnees, "param:espacement_crochets": { value: "0.4", unit: "m" } } }).purchase.toBuy.find((b) => /^Crochets de gouttière/.test(b.label))!;
  expect(crochets.quantity).toBe(c40.quantity);
  expect((crochets.rules ?? []).map((r) => r.text).join(" ")).toMatch(/Espacement des crochets : un tous les 40 cm, pris par défaut \(tu ne savais pas\)/);
});

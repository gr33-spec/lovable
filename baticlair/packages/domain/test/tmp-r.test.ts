import { it } from "vitest";
import { referentialFor } from "../src/index.js";
import { ecranDeLecture } from "../src/lecture/lecture.js";
const ref = referentialFor("roofing")!;
it("tmp", { timeout: 60000 }, () => {
  const lignes = [
    { ref: "1", designation: "Couverture zinc joint debout", quantite: "40", unite: "m²", role: "fourniture_et_pose" as const, fournitures: [] },
    { ref: "2", designation: "Couverture ardoise naturelle 32x22", quantite: "120", unite: "m²", role: "fourniture_et_pose" as const, fournitures: [] },
  ];
  for (const flag of [false, true]) {
    const e = ecranDeLecture({ ref, lecture: { source: "devis", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes } as never, demanderLaCommune: flag, options: { acceptDraft: true }, validated: new Set(), preferences: {}, extraFacts: [{ key: "zone", value: "3", unit: "u", evidence: "x", origin: "document" }] });
    console.log("F", flag, JSON.stringify(e.purchase.questions.filter((q) => q.question).map((q) => q.question!.key)));
  }
});

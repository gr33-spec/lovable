/**
 * Greg, 27 décembre 2026 : « sort TOUJOURS un quantitatif complet et juste ». « Je sais pas » à une précision (le traitement des
 * liteaux) remplaçait la ligne « Liteaux · 440 m » par la phrase du devis : les liteaux étaient perdus, les tuiles comptées deux fois.
 * Et le recouvrement des tuiles canal, valeur technique, ne se demande plus : 15 cm, ⓘ, modifiable.
 */
import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, QUESTIONS_LAISSEES, type LectureDevis } from "../src/index.js";
import { calculerLaFiche, ficheDe } from "../src/fiche-chantier/fiche-de-chantier.js";

const lecture = {
  metier: "couverture", lots: [], fiche: { donnees: [] }, bref: [], notes: [],
  questions: [{ cle: "traitement_des_liteaux", texte: "Traitement des liteaux ?", boutons: [{ label: "classe 2", valeur: "classe 2" }, { label: "classe 3", valeur: "classe 3" }], unite: null, donnee: "traitement des liteaux", ligne: null }],
  lignes: [{ ref: "1:001", role: "fourniture", designation: "Tuiles canal Charentaise sable avec liteaunage", quantite: "100", unite: "m2", fournitures: [
    { nom: "Tuiles canal", quantite: "100", unite: "m2", precision: null, ouvrage: "couverture-tuiles-canal", emplacement: "tuile", donnees: { produit: "edilians-canal-charentaise" }, attend: [], aPreciser: [] },
    { nom: "Liteaux", quantite: null, unite: null, precision: null, ouvrage: "couverture-tuiles-canal", emplacement: "liteau", donnees: {}, attend: ["traitement_des_liteaux"], aPreciser: [] },
  ] }],
} as unknown as LectureDevis;
const liste = (answers: Record<string, string>) => calculerLaFiche(ROOFING_REFERENTIAL, ficheDe({ ...lecture, source: "devis" } as never, answers as never), { validated: new Set(), demanderLaCommune: true } as never).purchase;

describe("une précision laissée de côté", () => {
  it("les liteaux gardent leur compte, et les tuiles ne reviennent pas en m²", () => {
    const p = liste({ [QUESTIONS_LAISSEES]: JSON.stringify(["fiche:traitement_des_liteaux"]) });
    expect(p.toBuy.map((b) => `${b.label} = ${b.quantity}`)).toContain("Liteaux 27×40 = 440 ml");
    expect(p.toQuote).toEqual([]);
  });
  it("le recouvrement des tuiles canal ne se demande pas", () => {
    expect(liste({}).questions.map((q) => q.question?.text ?? "").join(" ")).not.toMatch(/recouvrement/i);
  });
});

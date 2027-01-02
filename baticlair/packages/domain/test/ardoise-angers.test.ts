import { describe, expect, it } from "vitest";
import { calculerLaFiche, dicteeAuPropre, ficheDeLaDictee, ROOFING_REFERENTIAL as ref, type EngineAnswer, type FicheDeChantier } from "../src/index.js";
import { CROCHETS_A_AGRAFE, EGOUT_COMPRIS_OUI, readQuote } from "./support/read-quote.js";

/**
 * Greg, 7 décembre 2026 : « Ardoise d'Angers : la retirer du catalogue (Trélazé fermé en 2014). Si un devis la mentionne,
 * Mobiiz la lit et propose l'équivalent en ardoise d'Espagne, en le signalant à l'artisan. »
 */
function liste(phrase: string) {
  let fiche: FicheDeChantier = ficheDeLaDictee(ref, dicteeAuPropre(ref, phrase).texte);
  const posees: string[] = [];
  for (let i = 0; i < 40; i++) {
    const q = calculerLaFiche(ref, fiche, { demanderLaCommune: true }).purchase.questions.find((x) => x.question)?.question;
    if (!q) break;
    posees.push(q.key);
    const valeur: EngineAnswer = !q.options?.length ? (q.unit === "m" ? { value: "10", unit: "m" } : null) : q.key.startsWith("product:") ? q.options[0]!.value : { value: q.options[0]!.value, unit: q.unit ?? "u" };
    fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: valeur } };
  }
  const p = calculerLaFiche(ref, { ...fiche, donnees: { ...fiche.donnees, "suggestions:choisies": "aucune" } }, { demanderLaCommune: true }).purchase;
  return { posees, lignes: p.toBuy.map((b) => b.label) };
}

describe("ardoise d'Angers : l'équivalent Espagne 1er choix, dit à l'artisan", () => {
  it("dictée : la qualité n'est pas redemandée, la ligne dit l'équivalent", () => {
    for (const phrase of ["le chantier est à Paimpol, 80 m² d'ardoise d'Angers 32x22", "le chantier est à Paimpol, 80 m² d'ardoise de Trélazé 32x22"]) {
      const r = liste(phrase);
      expect(r.posees.filter((k) => /qualite_ardoise/.test(k)), phrase).toEqual([]);
      expect(r.lignes.find((l) => /^Ardoises naturelles/.test(l)), phrase).toBe("Ardoises naturelles Espagne 1er choix (équivalent de l'ardoise d'Angers, plus produite) 32×22");
    }
  });

  it("devis : jamais « Angers » commandé au négoce", () => {
    const v = readQuote([{ ref: "1", designation: "Couverture en ardoises naturelles d'Angers 32x22 au crochet", quantity: "80", unit: "m²" }], { ...EGOUT_COMPRIS_OUI, ...CROCHETS_A_AGRAFE });
    const ardoise = v.toBuy.find((b) => /^Ardoises naturelles/.test(b.label))?.label ?? "";
    expect(ardoise).toMatch(/Espagne 1er choix \(équivalent de l'ardoise d'Angers, plus produite\)/);
  });
});

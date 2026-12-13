import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL as ref, ecranDeLecture, type EngineAnswer } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { lectureDeLaDictee } from "../src/lecture/dictee.js";

/**
 * Greg, 13 décembre 2026 : deux règles, rejouées sur les lectures réelles de la recette (R07, R14 ; rejeu en vraie IA du
 * 13 décembre), sans appel au modèle.
 *  1. RANG D'ÉGOUT : « X ml de reprise du rang d'égout » = 2 rangs (doublis + premier rang) ; ardoises = arrondi_sup(ml × 2 ×
 *     100 ÷ largeur en cm), un crochet par ardoise, ⓘ « Calculé sur 2 rangs », modifiable.
 *  2. ARDOISE FIBRES-CIMENT : manuel de pose Eternit, 40×24 de 24,6 à 29 au m² (recouvrement 70 à 120 mm) ; à 45°, 85 mm,
 *     25,8 au m². Même méthode pour les autres formats (joint de 6,3 mm tiré des deux bornes).
 */
const LECTURES: LectureDevis[] = readFileSync(new URL("./vraie-ia/r07-r14-13-decembre.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => ({ metier: null, lots: [], ...JSON.parse(l) }) as LectureDevis);
const lecture = (motif: string) => LECTURES.find((l) => JSON.stringify(l).includes(motif))!;

function ecran(l: LectureDevis, imposees: Record<string, EngineAnswer> = {}) {
  const answers: Record<string, EngineAnswer> = { ...imposees };
  let e = ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers });
  for (let i = 0; i < 4; i++) {
    let plus = false;
    for (const q of e.purchase.questions.map((x) => x.question).filter((x): x is NonNullable<typeof x> => !!x)) {
      if (q.key in answers) continue;
      const v = q.options?.[0]?.value ?? "1";
      answers[q.key] = q.key.startsWith("product:") ? v : { value: v, unit: q.unit ?? "u" };
      plus = true;
    }
    if (!plus) break;
    e = ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers });
  }
  return e.purchase;
}
const ligne = (p: ReturnType<typeof ecran>, motif: RegExp) => p.toBuy.find((b) => motif.test(b.label));

describe("rang d'égout : 2 rangs, ml × 2 ÷ largeur, un crochet par ardoise (R14)", () => {
  it("R14 : « Reprise rang d'égout ardoise · 10 ml » ne part plus en mètres ; 32×22 → 91 ardoises, ⓘ « Calculé sur 2 rangs »", () => {
    const p = ecran(lecture("Reprise rang"), { "product:ardoise": "ardoise-32x22" });
    const a = ligne(p, /^Ardoises 32×22/)!;
    expect(a.quantity).toBe("91 pièces");
    expect(a.hypotheses).toContain("Calculé sur 2 rangs");
    expect(a.defautsModifiables?.find((d) => d.cle === "param:rangs_egout")?.choix.map((c) => c.value)).toEqual(["1", "2", "3"]);
    expect(ligne(p, /^Crochets d'ardoise/)).toBeDefined();
    expect(p.toBuy.some((b) => /\bml\b/.test(b.quantity ?? "") && /rang d'égout/i.test(b.label))).toBe(false);
    // Une seule question sur l'ardoise : celle du format (« Quelle ardoise ? » du modèle ne se pose pas en plus).
    const e0 = ecranDeLecture({ ref, lecture: lecture("Reprise rang"), demanderLaCommune: true, answers: {} });
    expect(e0.purchase.questions.filter((q) => /ardoise/i.test(q.text)).length).toBe(1);
  });

  it("« 3 rangs » d'un toucher recalcule : 137 ardoises", () => {
    const p = ecran(lecture("Reprise rang"), { "product:ardoise": "ardoise-32x22", "param:rangs_egout": { value: "3", unit: "u" } });
    expect(ligne(p, /^Ardoises 32×22/)!.quantity).toBe("137 pièces");
  });

  it("à la voix : « 10 ml de doublis ardoise 30x20 » → 100 ardoises et leurs crochets", () => {
    const e = ecranDeLecture({ ref, lecture: lectureDeLaDictee(ref, "10 ml de doublis ardoise 30x20 à Paimpol"), demanderLaCommune: true, answers: {} });
    expect(ligne(e.purchase, /^Ardoises 30×20/)!.quantity).toBe("100 pièces");
    expect(ligne(e.purchase, /^Crochets d'ardoise/)).toBeDefined();
  });

  it("une bande d'égout zinc reste une bande de zinc", () => {
    const p = ecran(lecture("Reprise rang"), { "product:ardoise": "ardoise-32x22" });
    expect(p.toBuy.some((b) => /^Ardoises/.test(b.label) && /zinc/i.test(b.label))).toBe(false);
    expect(ligne(p, /zinc/i)).toBeDefined();
  });
});

describe("ardoise fibres-ciment : la fiche Eternit (R07)", () => {
  const produit = (id: string) => ref.products.find((x) => x.id === id)!;
  it("40×24 : 24,6 à 29 au m² (70 à 120 mm), 25,8 à 45° ; les bornes de la fiche retombent juste", () => {
    const p = produit("ardoise-fc-40x24");
    expect([p.attributes.ardoises_par_m2_min!.value, p.attributes.ardoises_par_m2!.value, p.attributes.ardoises_par_m2_max!.value]).toEqual(["24.6", "25.8", "29.0"]);
  });
  it("autres formats, même méthode : 40×22, 45×30, 60×30", () => {
    const v = (id: string) => [produit(id).attributes.ardoises_par_m2_min!.value, produit(id).attributes.ardoises_par_m2!.value, produit(id).attributes.ardoises_par_m2_max!.value];
    expect(v("ardoise-fc-40x22")).toEqual(["26.8", "28.1", "31.6"]);
    expect(v("ardoise-fc-45x30")).toEqual(["17.2", "17.9", "19.8"]);
    expect(v("ardoise-fc-60x30")).toEqual(["12.3", "12.7", "13.6"]);
  });
  it("R07 : 70 m² de 40×24 → 1 897 ardoises (avant 1 992, 27,1 au m²), la fourchette dans la ⓘ", () => {
    const p = ecran(lecture("40x24"));
    const a = ligne(p, /^Ardoises fibres-ciment.*40×24/)!;
    expect(a.quantity).toBe("1 897 pièces");
    expect(a.hypotheses?.some((h) => /Fiche Eternit : de 24,6 à 29 au m²/.test(h) && /25,8 au m² à 45°/.test(h))).toBe(true);
  });
});

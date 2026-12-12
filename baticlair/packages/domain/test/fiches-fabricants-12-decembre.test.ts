import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL as ref, ecranDeLecture } from "../src/index.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";
import { valeurEtUnite } from "../src/trust/unite.js";
import { communeDansLaLecture } from "../src/lecture/lecture.js";

/**
 * QUANTITÉS DES FICHES FABRICANTS (Greg, 12 décembre 2026) : « Les quantités ne doivent jamais être estimées par l'IA : elles
 * viennent des fiches techniques des fabricants. » Le même devis (D-2026-015, tuiles HP10, 120 m²) lu deux fois, avec ou
 * sans ce que le modèle a rangé lui-même (données, fiche, questions), donne la même liste. Un modèle inconnu prend la
 * valeur moyenne de sa famille, dite sous l'article.
 */
const brut = readFileSync(new URL("./vraie-ia/d015-execution-1.json", import.meta.url), "utf8");
const liste = (texte: string, pauvre = false) => {
  const l = JSON.parse(texte);
  const lu = pauvre ? { ...l, fiche: { donnees: [] }, questions: [], lignes: l.lignes.map((x: any) => ({ ...x, fournitures: x.fournitures.map((f: any) => ({ ...f, donnees: {} })) })) } : l;
  const lecture = lectureParLeCode(ref, { metier: null, lots: [], ...lu });
  const e = ecranDeLecture({ ref, lecture, demanderLaCommune: true, answers: { "param:coudes_par_descente": { value: "2", unit: "u" } } });
  return { e, lignes: e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`) };
};
const qte = (lignes: string[], debut: RegExp) => lignes.find((l) => debut.test(l))?.split(" · ").pop();

describe("fiches fabricants : un même devis, une même liste", () => {
  it("D-2026-015 lu en entier ou dépouillé : la même liste, aux chiffres de la fiche HP10", () => {
    const a = liste(brut).lignes;
    const b = liste(brut, true).lignes;
    expect(b).toEqual(a);
    expect(qte(a, /^Tuiles HP10/)).toBe("1 251 pièces");
    expect(qte(a, /^Liteaux 27×40/)).toBe("492 ml");
    expect(qte(a, /^Faîtières/)).toBe("25 pièces");
    expect(qte(a, /^Tuiles de rive gauches/)).toBe("32 pièces");
    expect(qte(a, /^Tuiles de rive droites/)).toBe("32 pièces");
    expect(qte(a, /^Chatières/)).toBe("10 pièces");
  });
  it("le rampant d'un toit en tuiles ne se demande ni ne se confirme, devis compris", () => {
    const { e } = liste(brut);
    expect(e.purchase.questions.map((q) => q.key).join(" ")).not.toMatch(/rampant/);
    const tuiles = e.purchase.toBuy.find((b) => /^Tuiles HP10/.test(b.label))!;
    expect(JSON.stringify(tuiles)).not.toMatch(/rampant Jusqu|m m\b/);
    expect(tuiles.hypotheses).toContain("Pente 45° par défaut, pureau du fabricant (rampant non dit)");
  });
  it("un modèle de tuile non reconnu : la valeur moyenne de la famille, avec son ⓘ, jamais « Quel produit ? »", () => {
    const inconnu = brut.replace(/ type HP10| HP10|HP10 /g, "").replace(/"tuile_hp10": ?"1"/g, '"zz": "0"');
    const { e, lignes } = liste(inconnu);
    const tuiles = e.purchase.toBuy.find((b) => /^Tuiles ·|^Tuiles$/.test(`${b.label} ·`) || b.label === "Tuiles")!;
    expect(tuiles.quantity).toBe("1 361 pièces");
    expect(tuiles.hypotheses?.[0]).toBe("Valeur moyenne, modèle non reconnu");
    expect(e.purchase.questions.map((q) => q.text).join(" ")).not.toMatch(/Quel produit/);
    expect(lignes).toEqual(liste(inconnu, true).lignes);
  });
  it("chaque tuile de la table cite une fiche datée", () => {
    for (const p of ref.products.filter((x) => x.family === "roof_tile")) {
      for (const a of ["largeur_utile", "pureau_min", "pureau_max"]) {
        const s = ref.sources.find((x) => x.id === (p.attributes as any)[a]?.source);
        expect(s, `${p.id} ${a}`).toBeTruthy();
        expect(s!.retrievedAt, `${p.id} ${a}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
});

describe("jamais l'unité en double", () => {
  it.each([
    ["Jusqu'à 5,5 m", "m", "Jusqu'à 5,5 m"],
    ["5,5", "m", "5,5 m"],
    ["45", "°", "45°"],
    ["45°", "°", "45°"],
    ["12 ml", "m", "12 ml"],
    ["60", "m2", "60 m²"],
    ["60 m²", "m2", "60 m²"],
    ["Sur les chevrons", "m", "Sur les chevrons"],
    ["3", "u", "3"],
  ])("%s + %s → %s", (v, u, attendu) => expect(valeurEtUnite(v, u)).toBe(attendu));
});

describe("la commune écrite au devis n'est jamais redemandée (Greg, 12 décembre 2026, Reims)", () => {
  const lecture = (designation: string | null, fiche: { cle: string; libelle: string; valeur: string }[] = []) =>
    ({ lignes: designation ? [{ designation, fournitures: [] }] : [], contexte: null, fiche: { donnees: fiche.map((d) => ({ ...d, origine: "devis" })) }, bref: [] }) as never;
  it.each([
    ["en-tête « Chantier : 51100 Reims »", lecture("Chantier : 51100 Reims")],
    ["une ligne « … à Reims »", lecture("Couverture à Reims")],
    ["la commune lue par l'IA dans la fiche", lecture(null, [{ cle: "commune", libelle: "Commune du chantier", valeur: "Reims" }])],
  ])("%s", (_t, l) => expect(communeDansLaLecture(l)?.insee).toBe("51454"));
  it("D-2026-015 avec son en-tête : plus de question sur la commune", () => {
    const l = JSON.parse(brut);
    l.lignes.unshift({ ref: "0", designation: "Chantier : 51100 Reims", quantite: null, unite: null, role: "sans_fourniture", fournitures: [] });
    const lu = lectureParLeCode(ref, { metier: null, lots: [], ...l });
    const e = ecranDeLecture({ ref, lecture: lu, demanderLaCommune: true, answers: { "param:coudes_par_descente": { value: "2", unit: "u" } } });
    expect([...e.questions, ...e.purchase.questions].map((q) => `${q.key} ${"text" in q ? q.text : ""}`).join(" ")).not.toMatch(/commune/i);
  });
});

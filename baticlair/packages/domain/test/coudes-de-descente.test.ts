import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL, calculerLaFiche, ficheDeLaDictee, ecranDeLecture, type FicheDeChantier } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";

/**
 * LES COUDES DE DESCENTE (Greg, 12 décembre 2026, chantier tuiles D-2026-015 avec 2 descentes PVC) : la liste avait
 * « Coudes de descente PVC Ø80 » (4) ET « Jeux de coudes » (2), la question des coudes revenait, puis « jeux de coudes avec
 * dévoiement ? » à la fin. Règle : UNE question pour toutes les descentes (« Combien de coudes par descente ? », 2 · 3 · 4 ·
 * Autre), UNE ligne « Coudes de descente [matière] Ø[diamètre] » = coudes par descente × descentes ; « Jeux de coudes » et
 * la question du dévoiement n'existent plus ; un nombre de coudes écrit ou dit n'est jamais demandé.
 * RÈGLE CHANGÉE (Greg, 26 décembre 2026, « le moteur calcule ») : la question n'est plus posée ; 2 coudes par descente par
 * défaut (la valeur de la base, ⓘ modifiable) ; seul ce que l'artisan dit d'une descente le change.
 */
const ref = ROOFING_REFERENTIAL;
const PARCOURS = { demanderLaCommune: true } as const;
const questionsCoudes = (e: ReturnType<typeof ecranDeLecture>) => e.purchase.questions.filter((q) => /coude|dévoiement/i.test(`${q.key} ${q.text}`));
const lignesCoudes = (e: ReturnType<typeof ecranDeLecture>) => [...e.purchase.toBuy, ...e.purchase.toQuote.map((b) => ({ ...b, quantity: null as string | null }))].filter((b) => /coude/i.test(b.label));

/** D-2026-015 tel que le vrai modèle l'a lu chez Greg : la ligne « comprenant 2 jeux de coudes » donne aussi une fourniture « Jeux de coudes », et une question du modèle sur le dévoiement. */
function d2026015CommeChezGreg(): LectureDevis {
  const brut = JSON.parse(readFileSync(new URL("./lectures/roofing-8e34ede5eb0d.json", import.meta.url), "utf8"));
  const lecture = { metier: null, lots: [], ...brut.lecture } as LectureDevis;
  const lignes = lecture.lignes.map((l) =>
    /descente/i.test(l.designation) ? { ...l, fournitures: [...l.fournitures, { nom: "Jeux de coudes", quantite: "2", unite: "u", ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] } : l,
  );
  const questions = [...lecture.questions, { cle: "jeux_de_coudes_devoiement", ligne: null, texte: "Tes jeux de coudes : avec dévoiement ?", boutons: [{ label: "Oui", valeur: "oui" }, { label: "Non", valeur: "non" }] }];
  return { ...lecture, lignes, questions } as LectureDevis;
}

describe("coudes de descente : une question, une ligne", () => {
  it("D-2026-015 comme chez Greg : une seule ligne de coudes, une seule question, jamais « Jeux de coudes » ni le dévoiement", () => {
    const lecture = lectureParLeCode(ref, d2026015CommeChezGreg());
    const e = ecranDeLecture({ ref, lecture, ...PARCOURS });
    const q = questionsCoudes(e);
    expect(q).toEqual([]);
    const l = lignesCoudes(e);
    expect(l.map((b) => `${b.label} · ${b.quantity}`)).toEqual(["Coudes de descente PVC sable Ø80 · 4 pièces"]);
    expect(l.some((b) => /^Jeux/i.test(b.label))).toBe(false);
    // 3 coudes par descente, 2 descentes : 6, et la question ne revient pas.
    const apres = ecranDeLecture({ ref, lecture, ...PARCOURS, answers: { "param:coudes_par_descente": { value: "3", unit: "u" } } });
    expect(questionsCoudes(apres)).toEqual([]);
    expect(lignesCoudes(apres).map((b) => `${b.label} · ${b.quantity}`)).toEqual(["Coudes de descente PVC sable Ø80 · 6 pièces"]);
  });

  for (const n of [1, 2, 3])
    for (const matiere of ["PVC", "zinc"]) {
      it(`${n} descente(s) ${matiere} avec coudes : aucune question, 2 × ${n} par défaut, puis ${n} × la correction sur UNE ligne`, () => {
        const fiche = ficheDeLaDictee(ref, `${n} descentes ${matiere} Ø80 de 4 m avec coudes`);
        const e = calculerLaFiche(ref, fiche, PARCOURS);
        expect(questionsCoudes(e)).toEqual([]);
        expect(lignesCoudes(e).map((b) => b.quantity)).toEqual([`${2 * n} pièce${2 * n > 1 ? "s" : ""}`]);
        const avec: FicheDeChantier = { ...fiche, donnees: { ...fiche.donnees, "param:coudes_par_descente": { value: "4", unit: "u" } } };
        const apres = calculerLaFiche(ref, avec, PARCOURS);
        expect(questionsCoudes(apres)).toEqual([]);
        const l = lignesCoudes(apres);
        expect(l).toHaveLength(1);
        expect(l[0]!.label).toMatch(new RegExp(`^Coudes (?:de )?descente ${matiere}`));
        expect(l[0]!.quantity).toBe(`${4 * n} pièce${4 * n > 1 ? "s" : ""}`);
      });
    }

  it("« 3 coudes par descente » dit : jamais demandé, 3 × descentes", () => {
    const e = calculerLaFiche(ref, ficheDeLaDictee(ref, "2 descentes PVC Ø80 de 4 m avec 3 coudes par descente"), PARCOURS);
    expect(questionsCoudes(e)).toEqual([]);
    expect(lignesCoudes(e).map((b) => b.quantity)).toEqual(["6 pièces"]);
  });

  it("sans coudes au devis ni cochés : aucune question sur les coudes (règle numéro un)", () => {
    const e = calculerLaFiche(ref, ficheDeLaDictee(ref, "2 descentes PVC Ø80 de 4 m"), PARCOURS);
    expect(questionsCoudes(e)).toEqual([]);
    expect(lignesCoudes(e)).toEqual([]);
  });
});

describe("coudes de descente : la vraie lecture de D-2026-015 (banc vraie IA du 12 décembre 2026)", () => {
  it("le modèle nomme « Coudes », « Tubes de descente », « Colliers » : la liste dit la matière de la ligne, aucune question, une ligne de coudes", () => {
    const brut = JSON.parse(readFileSync(new URL("./vraie-ia/d015-execution-1.json", import.meta.url), "utf8"));
    const lecture = lectureParLeCode(ref, { metier: null, lots: [], ...brut } as LectureDevis);
    const e = ecranDeLecture({ ref, lecture, ...PARCOURS });
    expect(questionsCoudes(e)).toEqual([]);
    const apres = ecranDeLecture({ ref, lecture, ...PARCOURS, answers: { "param:coudes_par_descente": { value: "2", unit: "u" } } });
    expect(questionsCoudes(apres)).toEqual([]);
    const descente = apres.purchase.toBuy.filter((b) => /descente/i.test(b.label)).map((b) => `${b.label} · ${b.quantity}`);
    expect(descente).toEqual(["Tubes de descente PVC Ø80, longueur 4 m · 2 tubes de 4 m", "Coudes de descente PVC Ø80 · 4 pièces", "Colliers de descente PVC Ø80 · 6 pièces"]);
    expect(lignesCoudes(apres).some((b) => /jeux?/i.test(b.label))).toBe(false);
  });
});

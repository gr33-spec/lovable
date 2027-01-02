import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, calculerLaFiche, dicteeAuPropre, ecranDeLecture, ficheDeLaDictee, lectureDeLaDictee } from "../src/index.js";

/**
 * DOUBLONS (Greg, 27 décembre 2026) : « Deux lignes identiques se suivent : ce sont bien deux quantités ? » ne se pose que
 * sur des lignes LUES sur un devis (PDF, photo), où un doublon est possible. Une dictée, un texte ou une ligne écrite par
 * Mobiiz ne la pose jamais ; la gouttière sur deux côtés est UNE ligne qui dit son calcul (« 2 × 10 m = 20 m »).
 */
const ref = ROOFING_REFERENTIAL;
const base = lectureDeLaDictee(ref, dicteeAuPropre(ref, "Gouttière zinc dév 25, 10 m").texte);
const deuxFois = (refs: [string, string]) => ({ ...base, lignes: refs.map((r) => ({ ...base.lignes[0]!, ref: r })) });
const doublons = (e: ReturnType<typeof ecranDeLecture>) => e.validation.issues.filter((i) => i.code === "DUPLICATE_LINE");

describe("doublons : seulement sur un devis lu", () => {
  it("la même ligne deux fois sur un devis : la question reste", () => {
    const { source: _dictee, ...devis } = deuxFois(["d1", "d2"]);
    expect(doublons(ecranDeLecture({ ref, lecture: devis, demanderLaCommune: true }))).toHaveLength(1);
  });

  it("la même ligne deux fois dans une dictée : jamais la question", () => {
    const dictee = deuxFois(["voix:1", "voix:2"]);
    expect(dictee.source).toBe("dictee");
    expect(doublons(ecranDeLecture({ ref, lecture: dictee, demanderLaCommune: true }))).toEqual([]);
  });

  it("une ligne de Mobiiz (« dit… ») qui répète une ligne du devis : jamais la question", () => {
    const { source: _dictee, ...devis } = deuxFois(["d1", "dit1:1"]);
    expect(doublons(ecranDeLecture({ ref, lecture: devis, demanderLaCommune: true }))).toEqual([]);
  });

  it("gouttière sur deux côtés : une seule ligne, « 2 × 10 m = 20 m »", () => {
    const fiche = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 50 m², deux pans, longueur 10 m, rampant 2,5 m\nGouttière dév. 25 sur bandeau zinc des deux côtés, avec crochets");
    const e = calculerLaFiche(ref, { ...fiche, donnees: { ...fiche.donnees, "suggestions:choisies": "aucune" } }, { demanderLaCommune: true });
    const g = e.purchase.toBuy.filter((b) => /^Goutti/.test(b.label));
    expect(g).toHaveLength(1);
    expect(g[0]!.hypotheses?.[0]).toMatch(/^Calculé sur 2 × 10 m = 20 m de gouttière/);
    expect(doublons(e)).toEqual([]);
  });
});

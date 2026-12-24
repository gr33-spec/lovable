import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL as ref, ecranDeLecture } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { dicteeAuPropre, lectureDeLaDictee } from "../src/lecture/dictee.js";

/**
 * LOT DE FINITION AVANT LANCEMENT (Greg, 13 décembre 2026) : les devis sous 8/10 du rejeu en vraie IA, rejoués sur leurs
 * lectures réelles enregistrées (`vraie-ia/recette-lancement-13-decembre.jsonl`), sans appel au modèle. Chaque question est
 * répondue par son premier bouton (ce qu'un artisan pressé ferait) ; la liste ne doit plus rien avoir « à chiffrer », en double
 * ni dans une mauvaise unité.
 */
const LECTURES: LectureDevis[] = readFileSync(new URL("./vraie-ia/recette-lancement-13-decembre.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => ({ metier: null, lots: [], ...JSON.parse(l) }) as LectureDevis);
const lecture = (motif: string) => LECTURES.find((l) => JSON.stringify(l).includes(motif))!;
// Les lectures du rejeu du 13 décembre (aca0090e) : la même IA lit autrement ; les trois défauts restants y sont tenus.
const REJEU: LectureDevis[] = readFileSync(new URL("./vraie-ia/recette-lancement-13-decembre-rejeu.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => ({ metier: null, lots: [], ...JSON.parse(l) }) as LectureDevis);
const rejeu = (motif: string) => REJEU.find((l) => JSON.stringify(l).includes(motif))!;

function liste(l: LectureDevis, imposees: Record<string, string> = {}) {
  const answers: Record<string, { value: string; unit: string }> = {};
  let e = ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers });
  for (let i = 0; i < 4; i++) {
    let plus = false;
    for (const q of e.purchase.questions.map((x) => x.question).filter((x): x is NonNullable<typeof x> => !!x)) {
      if (answers[q.key]) continue;
      answers[q.key] = { value: imposees[q.key] ?? q.options?.[0]?.value ?? "1", unit: q.unit ?? "u" };
      plus = true;
    }
    if (!plus) break;
    e = ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers });
  }
  return {
    lignes: e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity ?? "?"}`),
    aChiffrer: e.purchase.toQuote.map((b) => b.label),
  };
}

describe("finition avant lancement : les défauts des devis sous 8/10 (Greg, 13 décembre 2026)", () => {
  it("R05 : la rive et l'égout zinc partent en bandes zinc (feuilles, 33 cm par défaut), jamais « à chiffrer »", () => {
    const r = liste(lecture("Bande d'egout zinc"), { "param:faconnage@pieces-pliees": "1", "param:faconnage@couverture-zinc-joint-debout": "1" });
    expect(r.lignes.join("\n")).not.toMatch(/Rive zinc · |Bande d'egout zinc · /);
    expect(r.aChiffrer).toEqual([]);
    expect(r.lignes.find((x) => /^Feuilles zinc/.test(x))).toMatch(/· 6 pièces/);
  });

  it("R08 : « Mortier solin, 1 forfait » devient le mortier calculé sur le solin (sacs de 25 kg)", () => {
    const r = liste(lecture("Mortier solin"));
    expect(r.lignes).toContain("Mortier solin · 1 sac de 25 kg");
    expect(r.aChiffrer).toEqual([]);
  });

  it("R12 : la visserie au forfait est comptée (vis au m²), les rives de bac acier en longueurs de 2 m", () => {
    const r = liste(lecture("Visserie"), { "param:nb_pans": "2" });
    expect(r.lignes.find((x) => /^Visserie/.test(x))).toMatch(/boîtes de 100/);
    expect(r.lignes).toContain("Rives bac acier RAL 7016, longueur 2 m · 9 pièces");
    expect(r.aChiffrer).toEqual([]);
  });

  it("R16 : les tubes de descente en tubes (6 ml de zinc = 3 tubes de 2 m), le bardelis une seule fois, avec sa longueur", () => {
    const r = liste(lecture("Bardelis"));
    // Greg, 24 décembre 2026 : les dauphins de 1 m du devis se retirent des tubes.
    expect(r.lignes).toContain("Tubes de descente zinc Ø80 · 2 tubes de 2 m");
    expect(r.lignes.filter((x) => /Bardelis/.test(x))).toEqual(["Bardelis ardoise en rive · 8 ml"]);
  });

  it("R19 : « Velux GGL SK06 + raccord pour tuiles » : la fenêtre, un seul raccord à sa taille (le volet n'en ajoute pas)", () => {
    const r = liste(lecture("SK06 + raccord"));
    expect(r.lignes.filter((x) => /Raccord/i.test(x))).toEqual(["Raccords d'étanchéité pour tuiles (type EDW), SK06 (114 × 118) · 1 pièce"]);
  });

  it("R06 : « Raccord ardoises autour des fenêtres, 4 m² » est de l'ardoise à fournir, pas un second raccord", () => {
    const r = liste(lecture("Raccord ardoises autour"));
    expect(r.lignes.some((x) => /^Ardoises/.test(x))).toBe(true);
    expect(r.lignes.filter((x) => /Raccord/i.test(x))).toHaveLength(1);
  });

  it("R07 : le faîtage fibres-ciment est sur sa propre ligne, jamais sur les ardoises", () => {
    const r = liste(lecture("Faîtage ardoise fibres-ciment"));
    expect(r.lignes).toContain("Faîtage ardoise fibres-ciment · 9 ml");
    expect(r.lignes.filter((x) => /^Ardoises fibres-ciment/.test(x))).toHaveLength(1);
  });

  it("R11 : le modèle de tuile écrit (« Romane Sans ») est gardé, compté avec sa fiche", () => {
    const r = liste(lecture("Romane Sans"));
    expect(r.lignes[0]).toMatch(/^Tuiles Romane Sans, rouge · /);
  });

  it("V05 : une dictée de réparation compte les crochets avec les ardoises (1 par ardoise)", () => {
    const l = lectureDeLaDictee(ref, dicteeAuPropre(ref, "Remplacement de 30 ardoises cassées 30 20 et 2 m de faîtage zinc à Tréguier").texte);
    const r = liste(l);
    expect(r.lignes).toContain("Ardoises 30x20 · 30 pièces");
    expect(r.lignes).toContain("Crochets d'ardoise · 1 boîte de 500");
  });

  it("rejeu : R05 le faîtage et l'égout zinc en feuilles, R12 une seule visserie, R27 pas de « Tuiles de rive » sans quantité", () => {
    const r05 = liste(rejeu("Bande d'egout zinc"), { "param:faconnage@pieces-pliees": "1", "param:faconnage@couverture-zinc-joint-debout": "1" });
    expect(r05.aChiffrer).toEqual([]);
    const r12 = liste(rejeu("Visserie"), { "param:nb_pans": "2" });
    expect(r12.lignes.filter((x) => /^Visserie/.test(x))).toHaveLength(1);
    expect(r12.aChiffrer).toEqual([]);
    const r27 = liste(rejeu("Tuiles HP10 vieilli"));
    expect(r27.lignes.join("\n")).not.toMatch(/Tuiles de rive · \?/);
    expect(r27.aChiffrer).toEqual([]);
  });
});

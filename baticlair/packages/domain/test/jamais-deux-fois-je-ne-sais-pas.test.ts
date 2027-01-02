import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL, ecranDeLecture } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { dicteeAuPropre, lectureDeLaDictee } from "../src/lecture/dictee.js";

/**
 * UNE QUESTION N'EST JAMAIS POSÉE DEUX FOIS, « JE NE SAIS PAS » COMPRIS (Greg, 14 décembre 2026 : « une seule réponse vaut
 * pour tout le chantier, zinc ET ardoise »). Sur les 28 vraies lectures de la recette et des dictées de témoins, l'artisan
 * répond « Je ne sais pas » à tout, tour après tour : aucune donnée déjà répondue pour le chantier ou son groupe ne revient
 * sous une autre forme (`param:X` puis `param:X@groupe`, ou l'inverse). Seule une donnée propre à une pièce se demande
 * pour chacune (le développé de la rive, puis celui de la noue).
 */
const ref = ROOFING_REFERENTIAL;
const LECTURES: LectureDevis[] = readFileSync(new URL("./vraie-ia/recette-lancement-12-decembre.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => ({ metier: null, lots: [], ...JSON.parse(l) }) as LectureDevis);
const DICTEES = [
  "couverture zinc joint debout 40 m2 et ardoise 32x22 120 m2, gouttière zinc 20 m, 2 descentes",
  "80 m2 ardoise 32x22 à Paimpol, faîtage zinc 10 m, 2 rives de 6 m, noue zinc 5 m, abergement de cheminée, porte-solin 4 m",
  "tuiles HP10 90 m2, faîtage 10 m, gouttière pvc 12 m, velux mk04 et velux sk06",
];
const commune = (k: string) => {
  const m = /^param:([a-z0-9_]+)(?:@(.+))?$/.exec(k);
  if (!m) return null;
  const groupe = m[2] !== undefined && ref.workItems.some((w) => w.params.some((p) => p.key === m[1] && p.groupe?.id === m[2]));
  return m[2] === undefined || groupe ? m[1]! : null;
};

describe("« Je ne sais pas » à tout : aucune question ne revient sous une autre forme", () => {
  const tous = [...LECTURES.map((l, i) => [`lecture ${i + 1}`, l] as const), ...DICTEES.map((d) => [d, lectureDeLaDictee(ref, dicteeAuPropre(ref, d).texte)] as const)];
  for (const [nom, l] of tous)
    it(nom, () => {
      const answers: Record<string, null> = {};
      const reposees: string[] = [];
      for (let tour = 0; tour < 8; tour++) {
        const e = ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers });
        const nouvelles = e.purchase.questions.flatMap((q) => (q.question && !(q.question.key in answers) ? [q.question.key] : []));
        if (!nouvelles.length) break;
        const dejaCommunes = new Set(Object.keys(answers).map(commune).filter(Boolean));
        reposees.push(...nouvelles.filter((k) => commune(k) && dejaCommunes.has(commune(k))));
        for (const k of nouvelles) answers[k] = null;
      }
      expect(reposees).toEqual([]);
    });
  it("R7 : « Velux GGL SK06 + raccord pour tuiles » et un volet : le raccord pour tuiles, aucune question sur la couverture", () => {
    const l = LECTURES.find((x) => JSON.stringify(x).includes("raccord pour tuiles"))!;
    const e = ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers: {} });
    expect(e.purchase.toBuy.map((b) => b.label)).toContain("Raccords d'étanchéité pour tuiles (type EDW), SK06 (114 × 118)");
    expect(e.purchase.questions.filter((q) => q.question?.key.includes("raccord_couverture"))).toEqual([]);
  });
});

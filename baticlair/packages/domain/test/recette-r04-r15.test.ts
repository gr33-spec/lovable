import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL, ecranDeLecture } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";

/**
 * RECETTE R04 À R15 À LA VRAIE IA (Greg, 14 décembre 2026, 0,66 $) : les lectures réelles sont enregistrées
 * (`vraie-ia/recette-lancement-r04-r15.jsonl`) et rejouées ici sans appel IA. R06 et R14 reposaient « Quelle ardoise ? »
 * (question du modèle sous sa clé à lui) après « Quelle ardoise ? Donne son format. » de la fiche : une question n'est
 * jamais posée deux fois.
 */
const ref = ROOFING_REFERENTIAL;
const LECTURES: LectureDevis[] = readFileSync(new URL("./vraie-ia/recette-lancement-r04-r15.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => ({ metier: null, lots: [], ...JSON.parse(l) }) as LectureDevis);
const lecture = (motif: string) => LECTURES.find((x) => JSON.stringify(x).includes(motif))!;
const textes = (l: LectureDevis, answers: Record<string, { value: string; unit: string }>) =>
  ecranDeLecture({ ref, lecture: l, demanderLaCommune: false, answers }).purchase.questions.flatMap((d) => (d.question ? [d.question.text] : []));

describe("R06, R14 : « Quelle ardoise ? » une seule fois", () => {
  for (const [nom, motif] of [["R06 (raccord autour des Velux)", "Raccord ardoises autour des fenêtres"], ["R14 (rang d'égout)", "Reprise rang d'égout ardoise"]] as const) {
    it(`${nom} : avant la réponse, une seule question sur l'ardoise ; après, aucune`, () => {
      const l = lecture(motif);
      expect(textes(l, {}).filter((t) => /^Quelle ardoise/.test(t))).toHaveLength(1);
      expect(textes(l, { "product:ardoise": { value: "ardoise-40x25", unit: "" } }).filter((t) => /^Quelle ardoise/.test(t))).toEqual([]);
    });
  }
});

describe("R09 : « pose crochet inox 9 cm » écrit sur la ligne des ardoises", () => {
  it("les crochets sortent à 9 cm, jamais à la taille calculée", () => {
    const e = ecranDeLecture({ ref, lecture: lecture("Ard. nat. 30x20"), demanderLaCommune: true, answers: { "param:qualite_ardoise": { value: "1", unit: "u" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" }, "param:hauteur_descente": { value: "3", unit: "m" }, "param:modele_gouttiere": { value: "1", unit: "u" } } });
    const crochets = e.purchase.toBuy.filter((b) => /^Crochets d'ardoise/.test(b.label)).map((b) => b.label);
    expect(crochets.length).toBeGreaterThan(0);
    for (const c of crochets) expect(c).toMatch(/longueur 9 cm/);
  });
});

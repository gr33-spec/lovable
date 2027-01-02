import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { ecranDeLecture } from "../src/lecture/lecture.js";

// Banc vraie IA du 11 décembre 2026, D46, exécution 8 : la lecture a posé « Tes crochets d'ardoise font quelle taille ? »
// pour tout le chantier. La question n'est pas posée (la taille se calcule d'après le pureau), mais le calcul attendait sa
// réponse : les crochets partaient « longueur » sans taille.
describe("une question du modèle sur une donnée que le code calcule ne vide jamais le calcul", () => {
  const ref = referentialFor("roofing")!;
  // La vraie lecture de l'exécution 8, telle qu'enregistrée (devis de test anonymisé).
  const lecture: LectureDevis = JSON.parse(readFileSync(new URL("./vraie-ia/d46-execution-8.json", import.meta.url), "utf8"));
  it("la lecture pose bien la question ; la taille des crochets reste calculée", () => {
    expect(lecture.questions.some((q) => q.cle === "longueur_crochet" && q.ligne === null)).toBe(true);
    const e = ecranDeLecture({ ref, lecture, answers: {
      "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" },
      "param:longueur_rampant": { value: "6", unit: "m" },
      "param:developpe": { value: "100", unit: "mm" },
      "param:faconnage@pieces-pliees": { value: "1", unit: "u" },
      "param:qualite_ardoise": { value: "1", unit: "u" },
      "param:modele_gouttiere": { value: "1", unit: "u" },
      "param:feuilles_cheminee": { value: "1", unit: "u" },
      "param:perimetre_cheminee": { value: "4", unit: "m" },
      "fiche:modele_ardoise_jouees": "les mêmes ardoises que le toit",
      "chantier:commune": "Lannion",
    }, preferences: {} });
    const crochets = [...e.purchase.toBuy, ...e.purchase.toQuote].map((i) => i.label).filter((x) => /^Crochets d'ardoise inox/.test(x));
    expect(crochets.length).toBeGreaterThan(0);
    for (const c of crochets) expect(c).toMatch(/longueur \d+ cm/);
  });
});

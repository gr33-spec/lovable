import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, type TourDuCerveau } from "../src/cerveau/cerveau.js";

/**
 * MODÈLE DE LA GOUTTIÈRE (Greg, 5 décembre 2026) : « ajoute « PVC » et « Autre (je précise) » aux boutons, en plus de « Je ne
 * sais pas ». Pour le zinc, garde demi-ronde, nantaise, havraise. » Et : « un modèle de gouttière dit à la voix doit s'écrire
 * sur la ligne envoyée au négoce, exactement comme s'il était écrit au devis. »
 */
const ref = referentialFor("roofing")!;
const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f, { validated: new Set(), demanderLaCommune: true });
const dire = (texte: string, plus: [string, unknown][] = []): TourDuCerveau => {
  let tour = nouveauTour(vide());
  for (const [nom, entree] of [["modifier_fiche", { modifications: [{ type: "ajouter", texte }] }], ...plus] as [string, unknown][]) tour = executerOutil(ref, tour, nom, entree, calc).tour;
  return tour;
};
const labels = (t: TourDuCerveau) => { const p = calc(t.fiche).purchase; return [...p.toBuy, ...p.toQuote].map((b) => b.label); };

describe("modèle de la gouttière : zinc, PVC, Autre", () => {
  it("la question propose les trois zincs, PVC, « Autre (je précise) » (et « Je ne sais pas » vient de l'écran)", () => {
    const q = calc(dire("gouttière de 25 sur 12 m").fiche).purchase.questions.find((x) => x.question?.key === "param:modele_gouttiere")!.question!;
    expect(q.text).toBe("Ta gouttière : zinc demi-ronde, zinc nantaise, zinc havraise ou PVC ?");
    expect(q.options?.map((o) => o.label)).toEqual(["Zinc demi-ronde", "Zinc nantaise", "Zinc havraise", "PVC"]);
    expect(q.autre).toBe("Autre (je précise)");
  });

  it("« PVC » : la gouttière passe en PVC, avec ses propres règles ; plus de « zinc » sur ses lignes", () => {
    const t = dire("gouttière de 25 sur 12 m", [["repondre_question", { question: "param:modele_gouttiere", valeur: "4" }]]);
    const l = labels(t);
    const g = l.find((x) => /^Gouttière/.test(x))!;
    expect(g, l.join(" | ")).toMatch(/^Gouttière PVC/);
    expect(l.filter((x) => /gouttière|Naissance/i.test(x)).join(" | ")).not.toMatch(/zinc/i);
    expect(calc(t.fiche).purchase.questions.map((x) => x.question?.key)).not.toContain("param:modele_gouttiere");
  });

  it("« Autre (je précise) » : ce qui s'écrit part tel quel sur la ligne de la gouttière", () => {
    const t = dire("gouttière de 25 sur 12 m", [["repondre_question", { question: "param:modele_gouttiere", valeur: "zinc moulurée" }]]);
    expect(labels(t).find((x) => /^Gouttière/.test(x))).toMatch(/^Gouttière zinc moulurée/);
  });

  it("le modèle dit à la voix s'écrit sur la ligne, sans question", () => {
    const t = dire("gouttière nantaise de 25 sur 12 m");
    expect(labels(t).find((x) => /^Gouttière/.test(x))).toMatch(/^Gouttière zinc nantaise/);
    expect(calc(t.fiche).purchase.questions.map((x) => x.question?.key)).not.toContain("param:modele_gouttiere");
  });
});

describe("D46-r26 : la matière des descentes", () => {
  it("des tubes cochés dans « Suggestions » : « Tes descentes : en zinc, en PVC ou en alu ? », puis la matière sur la ligne du négoce", async () => {
    const { readFileSync } = await import("node:fs");
    const { SUGGESTIONS_KEY } = await import("../src/lecture/lecture.js");
    const d = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
    const f0 = ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, {});
    const coche = { ...f0, donnees: { ...f0.donnees, [SUGGESTIONS_KEY]: "descente/tube,descente/collier", "param:nb_descentes": { value: "2", unit: "u" }, "param:hauteur_descente": { value: "3", unit: "m" } } } as FicheDeChantier;
    // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : la matière des descentes suit la gouttière (ici zinc), une ⓘ sur la ligne ;
    // plus de question. « Modifier » rouvre la question (zinc, PVC, alu).
    expect(calc(coche).purchase.questions.find((x) => x.question?.key === "param:matiere_descente")).toBeUndefined();
    const tubes = calc(coche).purchase.toBuy.find((b) => /^Tubes de descente/.test(b.label))!;
    expect(tubes.label).toMatch(/descente zinc/);
    expect(tubes.hypotheses).toContain("Descentes en zinc : même matière que la gouttière, par défaut");
    const zinc = calc({ ...coche, donnees: { ...coche.donnees, "param:matiere_descente": { value: "1", unit: "u" } } } as FicheDeChantier).purchase.toBuy.map((b) => b.label);
    expect(zinc.filter((l) => /descente/i.test(l)).every((l) => /descente zinc/.test(l)), zinc.join(" | ")).toBe(true);
    expect(zinc.some((l) => /^Tubes de descente zinc/.test(l)), zinc.join(" | ")).toBe(true);
  });
});

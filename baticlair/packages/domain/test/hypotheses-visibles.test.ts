import { describe, expect, it } from "vitest";
import { calculerAvecLeRampant } from "./support/rampant.js";
import { readFileSync } from "node:fs";
import { phraseDHypothese, referentialFor, reponsesDuRectangle, type EngineAnswer } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";

/**
 * TROIS FINITIONS DE GREG (5 décembre 2026) : 1) une dimension supposée se demande (« J'ai vu une cheminée. J'ai pris 1 m × 1 m
 * en moyenne, ça te va ? », « Oui, 1 × 1 m » / « Non, je donne les dimensions ») ; 2) la dimension retenue s'écrit sur la
 * ligne (« Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin »).
 */
const ref = referentialFor("roofing")!;
const calc = (f: FicheDeChantier) => calculerAvecLeRampant(ref, f, { validated: new Set(), demanderLaCommune: false });
const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === "perimetre_cheminee")!;
const devis = (plus: Record<string, EngineAnswer> = {}) => {
  const d = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
  return ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, { "param:longueur_crochet": { value: "11", unit: "cm" }, "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" }, "param:qualite_ardoise": { value: "1", unit: "u" }, ...plus });
};
const enM = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [`param:${k}`, { value: v, unit: "m" }]));

describe("hypothèse = question, hypothèse visible (Greg, 5 décembre 2026)", () => {
  it("la cheminée : « J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ? », « Oui, 1 × 1 m », « Non, je donne les dimensions »", () => {
    // Greg, 13 décembre 2026 : quand l'artisan plie, « combien de feuilles ? » suffit et la taille ne se demande pas ; commandé
    // façonné, la taille sert aux bandes et se demande.
    expect(calc(devis()).purchase.questions.some((x) => x.question?.key === "param:perimetre_cheminee")).toBe(false);
    const q = calc(devis({ "param:faconnage@pieces-pliees": { value: "2", unit: "u" } })).purchase.questions.find((x) => x.question?.key === "param:perimetre_cheminee")!.question!;
    // Le devis écrit 2 cheminées : la question dit le nombre (D46-r19).
    expect(q.text).toBe("J'ai vu 2 cheminées. J'ai pris 1 m × 1 m en moyenne pour chacune, ça te va ?");
    expect(q.options?.map((o) => o.label)).toEqual(["Oui, 1 × 1 m"]);
    expect(q.autre).toBe("Non, je donne les dimensions");
  });

  it("« Oui » vaut 1 × 1 m ; « 1,2 × 0,8 », « 120 x 80 » ou « 1,2 m sur 0,8 m » valent leur périmètre et leurs côtés ; un texte qui n'est pas un rectangle ne vaut rien", () => {
    expect(reponsesDuRectangle(def, "4")).toEqual({ perimetre_cheminee: "4", largeur_cheminee: "1", profondeur_cheminee: "1" });
    expect(reponsesDuRectangle(def, "1,2 × 0,8")).toEqual({ perimetre_cheminee: "4", largeur_cheminee: "1.2", profondeur_cheminee: "0.8" });
    expect(reponsesDuRectangle(def, "120 x 80")).toEqual({ perimetre_cheminee: "4", largeur_cheminee: "1.2", profondeur_cheminee: "0.8" });
    expect(reponsesDuRectangle(def, "1,5 m sur 0,6 m")).toEqual({ perimetre_cheminee: "4.2", largeur_cheminee: "1.5", profondeur_cheminee: "0.6" });
    expect(reponsesDuRectangle(def, "grande")).toBeNull();
    expect(reponsesDuRectangle(def, "5")).toBeNull();
  });

  it("la ligne du solin dit la dimension retenue : « Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin » ; changée, tout suit", () => {
    const e = calc(devis(enM(reponsesDuRectangle(def, "4")!)));
    const solin = e.purchase.toBuy.find((b) => /porte-solin/i.test(b.label))!;
    expect(solin.hypotheses).toEqual(["Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin"]);
    expect(solin.quantity).toMatch(/^4 /);
    const e2 = calc(devis(enM(reponsesDuRectangle(def, "1,5 × 1")!)));
    const solin2 = e2.purchase.toBuy.find((b) => /porte-solin/i.test(b.label))!;
    expect(solin2.hypotheses).toEqual(["Compté pour 2 cheminées de 1,5 m × 1 m, soit 10 m de solin"]);
    expect(solin2.quantity).toMatch(/^5 /);
    // L'entourage se calcule sur les dimensions : plus de « combien de feuilles ? ».
    expect(e2.purchase.questions.map((q) => q.question?.key)).not.toContain("param:feuilles_cheminee");
  });

  it("D46-r20 : les feuilles disent chaque pièce (cheminée, puis faîtage) ; la gouttière dit sa longueur", () => {
    const e = calc(devis({ ...enM(reponsesDuRectangle(def, "4")!), "param:developpe": { value: "330", unit: "mm" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } }));
    const feuilles = e.purchase.toBuy.find((b) => /^Feuilles zinc/.test(b.label))!;
    const phrase = phraseDHypothese(feuilles, [])!;
    expect(phrase.texte, phrase.texte).toMatch(/^Compté pour 2 cheminées de 1 m × 1 m ; zinc naturel 0,65 mm, pièces de 2 m, quantité estimée d'après le développé, à vérifier ; faîtage : [\d,]+ m en bande de 33 cm$/);
    expect(phrase.cle).toBe("param:perimetre_cheminee");
    const gouttiere = e.purchase.toBuy.find((b) => /^Gouttière/.test(b.label))!;
    expect(phraseDHypothese(gouttiere, [])?.texte).toMatch(/^Calculé sur [\d,]+ m de gouttière, en longueurs de 4 m arrondies au-dessus$/);
  });

  it("le badge « À vérifier » devient une phrase : la dimension retenue d'abord, sinon la raison dite comme une hypothèse", () => {
    expect(phraseDHypothese({ hypotheses: ["Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin"], hypotheseCle: "param:perimetre_cheminee" }, ["Une réponse est attendue"])).toEqual({ texte: "Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin", cle: "param:perimetre_cheminee" });
    expect(phraseDHypothese({}, ["Épaisseur du zinc 0,65 mm : valeur par défaut"])).toEqual({ texte: "Pris par défaut : épaisseur du zinc 0,65 mm", cle: null });
    expect(phraseDHypothese({}, ["Ardoise Espagne 1er choix : modèle par défaut"])).toEqual({ texte: "Modèle pris par défaut : Ardoise Espagne 1er choix", cle: null });
    expect(phraseDHypothese({}, [])).toBeNull();
  });

  it("G2-r20 : « Je ne sais pas » à la taille des crochets, la taille retenue est dite sur les ardoises et les crochets", () => {
    const e = calc(devis({ "param:longueur_crochet": null as never }));
    for (const b of e.purchase.toBuy.filter((x) => /^(Ardoises naturelles|Crochets d'ardoise)/.test(x.label))) {
      expect(phraseDHypothese(b, (b.toConfirm ?? []).map((t) => t.text))?.texte, b.label).toBe("Taille des crochets : 10 cm, pris par défaut (tu ne savais pas)");
    }
    // Taille donnée : rien à dire.
    const e2 = calc(devis());
    expect(e2.purchase.toBuy.filter((x) => /^Crochets d'ardoise/.test(x.label)).flatMap((b) => b.toConfirm ?? []).map((t) => t.text).join()).not.toMatch(/Taille des crochets/);
  });
});

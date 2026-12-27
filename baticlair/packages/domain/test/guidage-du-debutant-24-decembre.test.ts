import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee, vueDeLaFiche, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { ficheStructuree } from "../src/fiche-chantier/fiche-structuree.js";
import { sansAbreviations } from "../src/referential/abreviations.js";
import { questionsDeFinDuMetier } from "../src/referential/guidage.js";
import { referentialFor } from "../src/referential/index.js";

/**
 * LE GUIDAGE DU DÉBUTANT ET LE JARGON BRUT (Greg, 24 décembre 2026, passe de lancement à la vraie IA).
 *  a) l'artisan guidé (« je dois refaire un toit ») qui n'a jamais parlé de zinguerie reçoit UNE fois, à la fin, « Les
 *     gouttières et descentes : zinc, PVC, ou rien à prévoir ? » ; jamais celui qui a dicté son chantier ; jamais deux fois ;
 *  b) « Toit », avant le choix de la couverture, n'est ni une ligne de la liste ni un élément de la fiche : une question ;
 *  c) le jargon brut se lit par le code : « gout », « dév », « DEP », « 8 par 6 » sur un pan.
 */
const ref = referentialFor("roofing")!;
const GOUTTIERES = "mot:gouttieres et descentes";
const repondre = (f: FicheDeChantier, reponses: Record<string, string | { value: string; unit: string }>): FicheDeChantier => ({ ...f, donnees: { ...f.donnees, ...reponses } }) as FicheDeChantier;
const ecran = (f: FicheDeChantier) => calculerLaFiche(ref, f, { demanderLaCommune: true });
const questions = (f: FicheDeChantier) => ecran(f).purchase.questions.map((q) => q.text);
const liste = (f: FicheDeChantier) => ecran(f).purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`);
const GUIDE = { "mot:toit": "Couverture ardoise", "product:ardoise": "ardoise-32x22", "param:surface": { value: "90", unit: "m2" }, "param:qualite_ardoise": { value: "1", unit: "u" } };

describe("b) « je dois refaire un toit » : une question, jamais une ligne ni un élément « Toit »", () => {
  const f = ficheDeLaDictee(ref, "Je dois refaire un toit");
  it("la liste est vide : ni à commander, ni à chiffrer", () => {
    const e = ecran(f);
    expect(e.purchase.toBuy).toEqual([]);
    expect(e.purchase.toQuote).toEqual([]);
    expect(questions(f)).toEqual(["Ton toit, tu le refais en quoi ?"]);
  });
  it("la fiche structurée n'a aucun champ « Toit »", () => {
    expect(ficheStructuree(ref, f).rubriques.flatMap((r) => r.champs)).toEqual([]);
  });
  it("le choix fait, la couverture est un élément de la fiche", () => {
    const champs = ficheStructuree(ref, repondre(f, GUIDE)).rubriques.flatMap((r) => r.champs.map((c) => c.valeur));
    expect(champs.join(" | ")).not.toMatch(/^Toit$/m);
    expect(liste(repondre(f, GUIDE)).join(" | ")).toMatch(/Ardoises naturelles Espagne 1er choix 32×22 · 3 903 pièces/);
  });
});

describe("a) la question des gouttières : une fois, à la fin, à l'artisan guidé seulement", () => {
  const debut = ficheDeLaDictee(ref, "Je dois refaire un toit");
  it("c'est une donnée du métier, avec ses trois boutons", () => {
    const [q] = questionsDeFinDuMetier("roofing");
    expect(q?.question).toBe("Les gouttières et descentes : zinc, PVC, ou rien à prévoir ?");
    expect(q?.choix.map((c) => c.label)).toEqual(["Zinc", "PVC", "Rien à prévoir"]);
    expect(questionsDeFinDuMetier("painting")).toEqual([]);
  });
  it("jamais tant qu'une autre question attend (la couverture, le format, la surface, la qualité)", () => {
    const { "param:qualite_ardoise": _q, ...sansQualite } = GUIDE;
    const { "param:surface": _s, ...sansSurface } = GUIDE;
    for (const f of [debut, repondre(debut, { "mot:toit": "Couverture ardoise" }), repondre(debut, sansSurface), repondre(debut, sansQualite)]) expect(questions(f).some((t) => /gouttières et descentes/.test(t))).toBe(false);
  });
  it("la couverture et sa mesure connues : elle arrive, seule, avec ses boutons ; la commune attend", () => {
    const e = ecran(repondre(debut, GUIDE));
    expect(e.purchase.questions.map((q) => [q.key, q.text, q.question?.options?.map((o) => o.label)])).toEqual([[GOUTTIERES, "Les gouttières et descentes : zinc, PVC, ou rien à prévoir ?", ["Zinc", "PVC", "Rien à prévoir"]]]);
    expect(e.purchase.livraison).toBeUndefined();
  });
  it("« Rien à prévoir » : rien n'est ajouté, et elle ne revient jamais", () => {
    const avant = liste(repondre(debut, GUIDE));
    const f = repondre(debut, { ...GUIDE, [GOUTTIERES]: "rien" });
    expect(liste(f)).toEqual(avant);
    expect(ecran(f).purchase.toQuote).toEqual([]);
    expect(questions(f)).toEqual([]);
    // « Je ne sais pas » (rangé « garder » par le serveur) : rien non plus.
    expect(liste(repondre(debut, { ...GUIDE, [GOUTTIERES]: "garder" }))).toEqual(avant);
  });
  it.each([["zinc", /zinc/i], ["pvc", /PVC/]])("« %s » : la gouttière et les descentes sont dites, et le moteur pose SES questions, rien d'autre", (valeur, matiere) => {
    const f = repondre(debut, { ...GUIDE, [GOUTTIERES]: valeur });
    const e = ecran(f);
    expect(liste(f).join(" | ")).toMatch(/Gouttière/);
    expect(liste(f).join(" | ")).toMatch(/descente/i);
    expect(liste(f).join(" | ")).toMatch(matiere);
    expect(e.purchase.toQuote).toEqual([]);
    expect(e.purchase.questions.every((q) => q.key.startsWith("engine:param:"))).toBe(true);
    expect(e.purchase.questions.some((q) => q.key === GOUTTIERES)).toBe(false);
    // Aucune quantité inventée : tant que le moteur attend sa longueur, la gouttière n'a pas de quantité.
    expect(e.purchase.toBuy.filter((b) => /Gouttière|descente/i.test(b.label)).every((b) => b.quantity === null)).toBe(true);
  });
  it("jamais à l'artisan qui a dicté son chantier, même sans zinguerie", () => {
    const f = repondre(ficheDeLaDictee(ref, "Couverture ardoise 32×22, 90 m²"), { "param:qualite_ardoise": { value: "1", unit: "u" } });
    expect(questions(f).some((t) => /gouttières et descentes/.test(t))).toBe(false);
  });
  it("jamais quand l'artisan guidé a déjà parlé de gouttière ou de descente", () => {
    const f0 = ficheDeLaDictee(ref, "Je dois refaire un toit\nGouttière zinc demi-ronde de 25, 12 m");
    const f = repondre(f0, GUIDE);
    expect(questions(f).some((t) => /gouttières et descentes/.test(t))).toBe(false);
  });
});

describe("c) le jargon brut, lu par le code", () => {
  it.each([
    ["gout zinc 16 dév 25", "gouttière zinc 16 m dév. 25"],
    ["Goutt. zinc dev 33, 12 m", "gouttière zinc dév. 33, 12 m"],
    ["2 DEP", "2 descentes"],
    ["1 dep zinc", "1 descente zinc"],
    ["3 EP diam 80", "3 descentes diam 80"],
    ["gouttière et DEP en zinc", "gouttière et descentes en zinc"],
  ])("« %s » → « %s »", (dit, attendu) => expect(sansAbreviations("roofing", dit)).toBe(attendu));
  it.each(["dépose de la couverture", "zinc ep 0,65", "zinc ép. 0,65 mm", "bande d'égout 12 m", "le devis de la toiture", "dev du client", "2 ep 0,65 mm", "goutte d'eau", "chéneau", "depuis hier"])("« %s » ne change pas", (dit) => expect(sansAbreviations("roofing", dit)).toBe(dit));
  it("un autre métier n'a pas ces abréviations", () => expect(sansAbreviations("painting", "2 DEP, gout zinc")).toBe("2 DEP, gout zinc"));
  it("« 2 pans 8 par 6, ardoise 32 22 crochet inox, gout zinc 16 dév 25, 2 DEP » : trois éléments, 96 m², 16 m de gouttière, 2 descentes", () => {
    const f = ficheDeLaDictee(ref, "2 pans 8 par 6, ardoise 32 22 crochet inox, gout zinc 16 dév 25, 2 DEP");
    expect(vueDeLaFiche(ref, f).elements.map((e) => `${e.mots} | ${e.quantite ?? ""} ${e.unite ?? ""}`.trim())).toEqual(["Ardoise 32x22 crochet inox | 96 m²", "Gouttière zinc dév 25 | 16 ml", "Descentes | 2 u"]);
    expect(f.donnees["param:longueur_rampant"]).toEqual({ value: "6", unit: "m" });
    const l = liste(f).join(" | ");
    expect(l).toMatch(/Ardoises naturelles 32×22 · 4 240 pièces/);
    expect(l).toMatch(/Gouttière zinc dév\. 25/);
    expect(ecran(f).purchase.toQuote).toEqual([]);
  });
  it("« 32 22 » n'est un format qu'après l'ardoise : jamais un pan, jamais une mesure", () => {
    const f = ficheDeLaDictee(ref, "ardoise 32 22, 80 m²");
    expect(vueDeLaFiche(ref, f).elements.map((e) => `${e.mots} | ${e.quantite}`)).toEqual(["Ardoise 32x22 | 80"]);
  });
});

import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, ecranDeLecture, ficheDeLaDictee, lectureDeLaDictee, type EngineAnswer } from "../src/index.js";
type Answers = Readonly<Record<string, EngineAnswer>>;

/**
 * RÈGLE UNIQUE (Greg, 13 décembre 2026, tous métiers) : une information dite ne se redemande jamais ; la quantité de
 * l'artisan est finale ; une réponse générale (« je façonne ») vaut pour tout ; une question n'est jamais posée deux fois.
 * Les deux cas réels de Greg et cinq variantes, par le code (le banc vraie IA rejoue les mêmes : test/faux-couvreur/banc-redondance).
 */
const ecran = (t: string, answers: Answers = {}) => ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: lectureDeLaDictee(ROOFING_REFERENTIAL, t), demanderLaCommune: true, answers });
const questions = (t: string, answers: Answers = {}) => ecran(t, answers).purchase.questions.flatMap((q) => (q.question ? [q.question.key] : []));
const achats = (t: string, answers: Answers = {}) => ecran(t, answers).purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`);

describe("jamais redemandé : le banc des 7", () => {
  it("cas réel 1 : « je façonne » dit, ni les bacs ni le pliage du zinc ne se redemandent", () => {
    const q = questions("couverture zinc joint debout naturel 2 pans de 17 m par 6 m, je façonne, faîtage zinc 17 m, 2 rives de 6 m");
    expect(q.filter((k) => k.includes("faconnage"))).toEqual([]);
  });
  it("cas réel 2 : « une feuille » pour la cheminée, la taille de la cheminée ne se demande plus (avant comme après la réponse)", () => {
    const t = "abergement de cheminée en zinc, je façonne";
    // Règle changée (Greg, 1er janvier 2027) : sans dimensions, UNE question, celle de la souche ; jamais le nombre de feuilles.
    expect(questions(t)).toEqual(["param:souche_cheminee"]);
    expect(questions(t, { "param:feuilles_cheminee": { value: "1", unit: "u" } })).toEqual([]);
    expect(achats(t, { "param:feuilles_cheminee": { value: "1", unit: "u" } })).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 1 pièce"]);
  });
  it("« je façonne tout » vaut pour les bacs, les pièces et l'abergement", () => {
    expect(questions("couverture zinc joint debout 60 m2 rampant 5 m, abergement de cheminée, noue zinc 6 m, je façonne tout").filter((k) => k.includes("faconnage"))).toEqual([]);
  });
  it("« je commande façonné » vaut pour les bacs et les pièces", () => {
    const t = "couverture zinc joint debout 60 m2 rampant 5 m, rive zinc 10 m, faîtage zinc 8 m, je commande façonné";
    expect(questions(t).filter((k) => k.includes("faconnage"))).toEqual([]);
    expect(achats(t).some((a) => a.startsWith("Bacs joint debout"))).toBe(true);
  });
  it("« 3 feuilles » dites pour la cheminée : prises telles quelles, aucune question", () => {
    expect(questions("abergement de cheminée en zinc 3 feuilles, je façonne")).toEqual([]);
    expect(achats("abergement de cheminée en zinc 3 feuilles, je façonne")).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 3 pièces"]);
  });
  it("« 3 boîtes de crochets » : la quantité de l'artisan remplace le calcul (jamais 700 crochets en plus)", () => {
    const a = achats("80 m2 d'ardoise 32x22 à Paimpol, 3 boîtes de crochets");
    expect(a.filter((x) => /^Crochets/.test(x))).toEqual(["Crochets · 3 boîtes"]);
  });
  it("« 4 longueurs de 4 m » de gouttière : 4 longueurs, pas un calcul", () => {
    const t = "gouttière zinc 25 : 4 longueurs de 4 m, 2 descentes de 3 m";
    expect(achats(t)[1]).toBe("Tubes de descente zinc Ø80, longueur 2 m · 3 tubes de 2 m");
    expect(achats(t)[0]).toBe("Gouttière zinc 25, longueur unitaire 4 m · 4 longueurs");
    expect(questions(t)).toEqual([]);
  });
});

describe("jamais redemandé : le texte de « Ce que j'ai compris » (rejeu vraie IA R5, R7)", () => {
  const ecranPropre = (t: string) => ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: ficheDeLaDictee(ROOFING_REFERENTIAL, t).lecture, demanderLaCommune: true, answers: {} });
  it("« Abergement de cheminée zinc, 3 feuilles, je façonne » : 3 feuilles, aucune question", () => {
    const e = ecranPropre("Abergement de cheminée zinc, 3 feuilles, je façonne");
    expect(e.purchase.questions.filter((q) => q.question)).toEqual([]);
    expect(e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`)).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 3 pièces"]);
  });
  it("« Gouttière zinc dév. 25, 4 longueurs de 4 m » : 4 longueurs, la longueur de gouttière n'est pas redemandée", () => {
    const e = ecranPropre("Gouttière zinc dév. 25, 4 longueurs de 4 m");
    expect(e.purchase.questions.filter((q) => q.question)).toEqual([]);
    expect(e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`)).toEqual(["Gouttière zinc dév 25, longueur unitaire 4 m · 4 longueurs"]);
  });
  it("« 4 longueurs de gouttière zinc dév. 25 de 4 m » (quantité en tête) : 4 longueurs, jamais 5", () => {
    const e = ecranPropre("4 longueurs de gouttière zinc dév. 25 de 4 m\n2 descentes de 3 m");
    expect(e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`)[0]).toBe("Gouttière zinc dév 25, longueur unitaire 4 m · 4 longueurs");
  });
});

describe("la quantité de l'artisan est finale : « N feuilles », une ligne par référence (Greg, 17 novembre et 13 décembre 2026)", () => {
  const detail = (t: string) => ecran(t).purchase.toBuy.map((b) => (b.postes ?? []).map((p) => p.texte));
  const cas: [string, string[]][] = [
    ["noue zinc 2 feuilles, je façonne", ["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 2 pièces"]],
    ["rive zinc 3 feuilles, je façonne", ["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 3 pièces"]],
    ["porte-solin 1 feuille, je façonne", ["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 1 pièce"]],
    ["3 feuilles de zinc pour la noue", ["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 3 pièces"]],
    ["noue cuivre 2 feuilles", ["Feuilles cuivre 2 × 1 m, 0,6 mm · 2 pièces"]],
  ];
  for (const [t, liste] of cas)
    it(`« ${t} » : aucune question de longueur, de développé ni de pliage`, () => {
      expect(questions(t)).toEqual([]);
      expect(achats(t)).toEqual(liste);
    });
  it("« noue 2 feuilles, rive 3 feuilles » : UNE ligne de 5, le détail par pièce sous la flèche, chaque pièce modifiable", () => {
    const t = "noue zinc 2 feuilles, rive zinc 3 feuilles";
    expect(questions(t)).toEqual([]);
    expect(achats(t)).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 5 pièces"]);
    expect(detail(t)).toEqual([["Noue : 2 feuilles, ta réponse", "Rive zinc : 3 feuilles, ta réponse"]]);
    expect(ecran(t).purchase.toBuy[0]!.postes!.map((p) => p.cle)).toEqual(["param:feuilles_noue@noue", "param:feuilles_bande@bandes-zinc"]);
  });
  it("des feuilles dites et des feuilles calculées par Mobiiz se réunissent aussi : noue 6 m + rive 3 feuilles", () => {
    const t = "noue zinc 6 m, rive zinc 3 feuilles, je façonne";
    expect(achats(t)).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 5 pièces"]);
    expect(detail(t)[0]).toEqual(["Noue : 3 pièces de 2 m (6 ml), développé 50 cm, 2 par feuille", "Rive zinc : 3 feuilles, ta réponse"]);
  });
  it("cheminée 3 feuilles et noue 2 feuilles : une ligne de 5, aucune question", () => {
    const t = "abergement de cheminée en zinc 3 feuilles, noue zinc 2 feuilles";
    expect(questions(t)).toEqual([]);
    expect(achats(t)).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 5 pièces"]);
  });
  // RÈGLE CHANGÉE (Greg, 28 décembre 2026) : avant, une feuille → « dimensions à préciser », toujours sans question.
  // RÈGLE CHANGÉE (Greg, 1er janvier 2027) : avant, sans question → une seule, les dimensions de la souche ; la liste n'attend pas.
  it("l'abergement de cheminée sans nombre : une question (la souche), et « dimensions à préciser » en attendant", () => {
    expect(questions("abergement de cheminée en zinc, je façonne")).toEqual(["param:souche_cheminee"]);
    expect(achats("abergement de cheminée en zinc, je façonne").join(" | ")).toMatch(/^1 abergement de cheminée, dimensions à préciser/);
  });
});

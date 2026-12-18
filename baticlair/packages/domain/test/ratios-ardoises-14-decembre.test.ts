import { describe, expect, it } from "vitest";
import { calculerLaFiche, computeWorkItem, ficheDeLaDictee, ROOFING_REFERENTIAL, type WorkItemInput } from "../src/index.js";
import { REFERENTIEL_COMPLET } from "./support/complet.js";

/**
 * RATIOS DES ARDOISES (Greg, 14 décembre 2026, comparaison Mobiiz / ChatGPT sur le devis D-2026-020 : « les RATIOS doivent
 * être justes »). Le nombre d'ardoises au m² vient TOUJOURS de la table Cupa Pizarras (référentiel §34), lue par le format ET
 * la taille du crochet : un crochet de L cm pose l'ardoise avec le plus grand recouvrement que Cupa donne pour ce crochet
 * (colonne « crochet » de la table), d'où le pureau, les ardoises et les liteaux au m². Avant : le pureau venait du seul
 * recouvrement du NF DTU 40.11 (30°, région III → 47,9 au m² pour du 32×22), le crochet écrit était ignoré : 2 500 ardoises et
 * 559 ml de liteaux pour 48 m², au lieu de 1 843 et 412 de base.
 */
const calc = (format: string, crochet: string, surface = "48") => computeWorkItem(REFERENTIEL_COMPLET, {
  workItemId: "couverture-ardoises-crochet",
  params: {
    surface: { value: surface, unit: "m2", origin: "devis" },
    qualite_ardoise: { value: "1", unit: "u", origin: "artisan" },
    egout_compris: { value: "1", unit: "u", origin: "artisan" },
    type_crochet: { value: "1", unit: "u", origin: "artisan" },
    longueur_rampant: { value: "5.5", unit: "m", origin: "artisan" },
    longueur_crochet: { value: crochet, unit: "cm", origin: "devis" },
  },
  products: { ardoise: { productId: `ardoise-${format}`, origin: "devis" } },
  mentioned: ["ardoise"],
} as WorkItemInput);
const need = (r: ReturnType<typeof calc>, id: string) => r.needs.find((n) => n.needId === id)!;
const trace = (r: ReturnType<typeof calc>, label: string) => need(r, "ardoises").trace.find((t) => t.label === label)?.value;

describe("ratios des ardoises : table Cupa, format et crochet", () => {
  it("D-2026-020 : 48 m², 32×22, crochets de 9 cm → base 1 843 ardoises et 412 ml de liteaux ; la perte et le conditionnement une seule fois", () => {
    const r = calc("32x22", "9");
    // Table Cupa 32×22, crochet 9 cm : recouvrement 87 mm, pureau (320 − 87) / 2 = 11,65 cm, 38,4 ardoises au m².
    expect(trace(r, "Ardoises au m² (table Cupa Pizarras)")).toBe("38,4");
    expect(trace(r, "Pureau")).toBe("11,65");
    // Base : 48 × 38,4 = 1 843,2 ; perte 5 % UNE fois : 1 935,36 → 1 936 ardoises commandées.
    expect(trace(r, "Besoin calculé")).toBe("1 843,2");
    expect(need(r, "ardoises").quantity?.value).toBe("1935.36");
    expect(need(r, "ardoises").purchase?.order.count).toBe("1936");
    // Liteaux : 48 / 0,1165 = 412,02 ml de base ; 10 % de chute UNE fois : 453,22 ml.
    expect(need(r, "liteaux-ardoise").quantity?.value).toBe("453.22");
    // Crochets : un par ardoise commandée (1 936), 4 sur 5 à agrafe : 1 549 → 4 boîtes de 500 (le conditionnement une fois),
    // 1 sur 5 à pointe : 388 → 1 boîte de 500 (Greg, 14 décembre 2026).
    expect(Math.ceil(Number(need(r, "crochets-ardoise").quantity?.value))).toBe(1549);
    expect(need(r, "crochets-ardoise").purchase?.order.count).toBe("4");
    expect(Math.ceil(Number(need(r, "crochets-ardoise-pointe").quantity?.value))).toBe(388);
    expect(need(r, "crochets-ardoise-pointe").purchase?.order.count).toBe("1");
  });

  // Une valeur de la table Cupa par format courant et par crochet courant (référentiel §34, docs/tableau-ardoises.md).
  it.each([
    ["30x20", "8", "44,1"], ["30x20", "9", "46,2"], ["30x20", "10", "48,5"], ["30x20", "11", "49,2"],
    ["30x22", "8", "40,2"], ["30x22", "9", "42,1"], ["30x22", "10", "44,1"], ["30x22", "11", "44,8"],
    ["32x22", "8", "36,9"], ["32x22", "9", "38,4"], ["32x22", "10", "40,2"], ["32x22", "11", "41,3"],
    ["35x25", "10", "31,2"], ["35x25", "11", "32,5"], ["35x25", "12", "33,9"],
    ["40x22", "10", "29,6"], ["40x22", "11", "30,6"], ["40x22", "12", "31,5"],
    ["40x25", "12", "27,8"],
  ])("%s au crochet de %s cm : %s ardoises au m² (table Cupa)", (format, crochet, auM2) => {
    const r = calc(format, crochet);
    expect(need(r, "ardoises").status).toBe("calculated");
    expect(trace(r, "Ardoises au m² (table Cupa Pizarras)")).toBe(auM2);
  });

  it("un crochet plus long ne donne jamais moins d'ardoises, et la ⓘ du calcul cite la table et le crochet", () => {
    const n = ["8", "9", "10", "11"].map((c) => Number(need(calc("32x22", c), "ardoises").quantity?.value));
    expect(n).toEqual([...n].sort((a, b) => a - b));
    const postes = need(calc("32x22", "9"), "ardoises").postes?.map((p) => p.texte);
    expect(postes?.[0]).toBe("Surface 48 m² × 38,4 au m² (table Cupa, crochet 9 cm)");
  });

  it("hors table (crochet que Cupa ne donne pas pour ce format) : la formule de Cupa, dite « hors table », jamais un chiffre sans source", () => {
    const r = calc("32x22", "12");
    expect(need(r, "ardoises").status).toBe("calculated");
    expect(need(r, "ardoises").trace.map((t) => t.label)).toContain("Ardoises au m² (formule Cupa Pizarras, hors table)");
  });
});

describe("suggestions qui manquaient (Greg, 14 décembre 2026) : cases déjà calculées, jamais ajoutées d'office", () => {
  const sugg = (texte: string) => {
    const f = ficheDeLaDictee(ROOFING_REFERENTIAL, texte);
    const c = calculerLaFiche(ROOFING_REFERENTIAL, f);
    return { liste: c.purchase.toBuy.map((b) => b.label), cases: (c.suggestions ?? []).map((s) => `${s.label}${s.quantite ? ` (${s.quantite})` : ""}`) };
  };
  it("des descentes seules : « Naissances (une par descente) », comptées, en case", () => {
    const r = sugg("2 descentes zinc Ø80 de 3 m");
    expect(r.cases).toContain("Naissances (une par descente) (2 pièces)");
    expect(r.liste.some((l) => /^Naissances/.test(l))).toBe(false);
  });
  it("gouttière et descentes : une seule case de naissances (celle de la gouttière), et les talons", () => {
    const r = sugg("12 m de gouttière zinc demi-ronde de 25, 2 descentes zinc de 3 m");
    expect(r.cases.filter((c) => /^Naissances/.test(c))).toEqual(["Naissances (une par descente)"]);
    expect(r.cases.some((c) => /^Talons \(fonds\) de gouttière/.test(c))).toBe(true);
  });
  // Greg, 14 décembre 2026 (2e message) : « la naissance relie la gouttière à la descente : une par descente » ; « 2 talons par
  // tronçon » ; les pointes aussi pour une liste de liteaux seuls. Cases déjà comptées, une fois les questions répondues.
  const suggA = (texte: string, donnees: Record<string, unknown> = {}) => {
    const f = ficheDeLaDictee(ROOFING_REFERENTIAL, texte);
    Object.assign(f.donnees, donnees);
    const c = calculerLaFiche(ROOFING_REFERENTIAL, f);
    return { liste: c.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`), cases: (c.suggestions ?? []).map((s) => `${s.label}${s.quantite ? ` (${s.quantite})` : ""}`) };
  };
  it("gouttière et 2 descentes : 2 naissances ; 2 tronçons : 4 talons", () => {
    const r = suggA("30 m de gouttière zinc demi-ronde de 25 en 2 tronçons, 2 descentes zinc Ø80 de 3 m");
    expect(r.cases).toContain("Naissances (une par descente) (2 pièces)");
    expect(r.cases).toContain("Talons (fonds) de gouttière, 2 par tronçon (4 pièces)");
    expect(suggA("12 m de gouttière zinc demi-ronde de 25, 1 descente zinc Ø80 de 3 m").cases).toEqual(expect.arrayContaining(["Naissances (une par descente) (1 pièce)", "Talons (fonds) de gouttière, 2 par tronçon (2 pièces)"]));
  });
  it("naissances déjà comptées au devis : pas de case", () => {
    const r = suggA("12 m de gouttière zinc demi-ronde de 25 avec 1 naissance, 1 descente zinc Ø80 de 3 m");
    expect(r.cases.some((c) => /^Naissances/.test(c))).toBe(false);
  });
  it("une liste de liteaux seuls : « Pointes pour liteaux », comptées ; cochée, la ligne s'ajoute", () => {
    expect(suggA("liteaux 18x38 200 ml").cases).toEqual(["Pointes pour liteaux (2 boîtes de 1 kg)"]);
    expect(suggA("200 ml de liteaux 27x40").cases).toEqual(["Pointes pour liteaux (2 boîtes de 1 kg)"]);
    const r = suggA("liteaux 18x38 200 ml", { "suggestions:choisies": "liteaux-seuls/pointe" });
    expect(r.liste).toContain("Pointes galva annelées 2,8 × 60 pour liteaux, boîte de 1 kg · 2 boîtes de 1 kg");
    expect(r.cases).toEqual([]);
  });
  it("un écran : « Adhésif pour l'écran sous-toiture », en rouleaux de 25 m ; des liteaux : « Pointes pour liteaux »", () => {
    expect(sugg("écran sous toiture 50 m²").cases).toContain("Adhésif pour l'écran sous-toiture (2 rouleaux de 25 m)");
    expect(sugg("60 m² d'ardoise 32x22 avec liteaux 18x38").cases).toContain("Pointes pour liteaux");
  });
});

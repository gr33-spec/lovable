import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, calculerLaFiche, deuxArticlesSansQuantite, ficheDeLaDictee } from "../src/index.js";

/**
 * Chantier de Paimpol de Greg (22 décembre 2026), le même que sa conversation avec ChatGPT : 2 pans de 12 × 6 m, ardoise 32×22
 * au crochet à agrafe, 4 Velux 78×98, écran, contre-lattes et liteaux, gouttière zinc demi-ronde, 2 descentes de 3 m, rives en
 * ardoise, faîtage terre cuite sur closoir ventilé. Le toit donne la gouttière et le faîtage : jamais redemandés.
 */
const R = ROOFING_REFERENTIAL;
const liste = (t: string) => {
  const e = calculerLaFiche(R, ficheDeLaDictee(R, t), { demanderLaCommune: true });
  return { e, lignes: [...e.purchase.toBuy, ...e.purchase.toQuote] as unknown as { label: string; quantity: string | null; state?: string }[] };
};

describe("chantier de Paimpol (comparé à ChatGPT)", () => {
  it("d'un seul trait : 144 m², gouttière et faîtage d'après le toit, rien de redemandé", () => {
    const { e, lignes } = liste("Couverture ardoise 32x22, deux pans de 12 m par 6 m de rampant, crochets à agrafe, 4 velux 78x98, gouttière zinc demi-ronde, 2 descentes de 3 m, faîtage terre cuite sur closoir ventilé, chantier à Paimpol");
    const cles = e.purchase.questions.map((q) => q.key);
    expect(cles.some((k) => /surface|longueur_gouttiere|longueur_faitage|longueur_faitiere/.test(k))).toBe(false);
    expect(lignes.some((l) => /^(?:Pans|Rampant)\b/.test(l.label))).toBe(false);
    expect(lignes.find((l) => /^Gouttière/.test(l.label))!.quantity).toMatch(/^7 longueurs/);
    expect(lignes.find((l) => /^Faîtières/.test(l.label))!.quantity).toMatch(/^\d+/);
    expect(lignes.find((l) => /^Closoir/.test(l.label))!.quantity).toMatch(/^3 rouleaux/);
  });

  it("la remise au propre de l'IA, une ligne par article : contre-lattes ET liteaux", () => {
    const { lignes } = liste("Couverture ardoise, deux pans, longueur 12 m, rampant 6 m, pente 45\nArdoises 32×22 crochet agrafe\nÉcran neuf\nContre-lattes et liteaux neufs\nChantier à Paimpol");
    expect(lignes.some((l) => /^Contre-liteaux/.test(l.label))).toBe(true);
    expect(lignes.some((l) => /^Liteaux/.test(l.label))).toBe(true);
  });

  it("deux articles sans nombre, reliés par « et », font deux lignes ; le qualificatif suit", () => {
    expect(deuxArticlesSansQuantite(R, "Contre-lattes et liteaux neufs")).toEqual(["Contre-lattes neufs", "Liteaux neufs"]);
    expect(deuxArticlesSansQuantite(R, "rives et égout en zinc")).toEqual(["Rives en zinc", "Égout en zinc"]);
    expect(deuxArticlesSansQuantite(R, "Pan de derrière pareil et sans velux")).toEqual(["Pan de derrière pareil et sans velux"]);
    expect(deuxArticlesSansQuantite(R, "2 gouttières et 3 descentes")).toEqual(["2 gouttières et 3 descentes"]);
  });

  it("sans la taille du toit, rien n'est supposé : la longueur de gouttière se demande", () => {
    const { e } = liste("Couverture ardoise 32x22 80 m², gouttière zinc demi-ronde, chantier à Paimpol");
    expect(e.purchase.questions.some((q) => /longueur_gouttiere/.test(q.key))).toBe(true);
  });
});

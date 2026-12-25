import { describe, expect, it } from "vitest";
import { questionsDuMoteur } from "../src/cerveau/cerveau.js";
import { ROOFING_REFERENTIAL, calculerLaFiche, ficheDeLaDictee, surfaceDuToitDite, uneLigneUnArticle, type FicheDeChantier } from "../src/index.js";

/**
 * LE TEXTE REMIS AU PROPRE PAR L'IA, UNE LIGNE = UN ARTICLE (rejeu de Z-Greg-1 et V3 à la vraie IA, 12 décembre 2026). Les deux
 * textes ci-dessous sont ceux que le vrai modèle a rendus sous « Ce que j'ai compris ». Avant : rangés comme une dictée brute,
 * coupés aux virgules et collés à la ligne d'avant (« Solin zinc, sans coude Sortie de toit Ø 125 que je façonne… »), le toit
 * sans surface (« Surface du toit ? » redemandée), « surface 54 m² » devenue une ligne « Surface » à chiffrer.
 */
const ref = ROOFING_REFERENTIAL;
const Z_GREG_1 = `Couverture zinc, longueur 17 m, rampant 5,50 m
Solin zinc 4 m
Gouttière pendante zinc dév. 25 sur bandeau 13 m, crochets tous les 50 cm
1 descente zinc 3 m avec jambon, sans coude
Sortie de toit Ø 125 que je façonne
Habillage bandeau zinc dév. 25, 17 m
Habillage de rive zinc dév. 25, 1 rive 5,50 m
Bande porte-solin zinc 10 m`;
const V3 = `Couverture ardoise fibrociment, pente 30 %, surface 54 m²
Gouttière 12 m
Chantier à Paimpol`;

function calcul(texte: string, reponses: FicheDeChantier["donnees"] = {}) {
  const f = ficheDeLaDictee(ref, texte);
  const e = calculerLaFiche(ref, { ...f, donnees: { ...f.donnees, ...reponses } }, { demanderLaCommune: true });
  return { f, e, articles: e.purchase.toBuy.map((b) => [b.label, b.quantity] as const), questions: questionsDuMoteur(e.purchase).map((q) => q.id) };
}

describe("une ligne du texte propre = un article", () => {
  it("la forme du comptoir : la mesure devant, la surface du toit d'après sa longueur et son rampant", () => {
    expect(uneLigneUnArticle("Couverture zinc, longueur 17 m, rampant 5,50 m")).toBe("93,5 m² de couverture zinc rampant 5,50 m");
    expect(uneLigneUnArticle("Couverture zinc joint debout, deux pans, longueur 17 m, rampant 6 m")).toMatch(/^204 m² de /);
    expect(uneLigneUnArticle("Couverture ardoise fibrociment, pente 30 %, surface 54 m²")).toBe("54 m² de couverture ardoise fibrociment pente 30 %");
    expect(uneLigneUnArticle("Habillage bandeau zinc dév. 25, 17 m")).toBe("17 m d'habillage bandeau zinc dév 25");
    expect(uneLigneUnArticle("Habillage de rive zinc dév. 25, 1 rive 5,50 m")).toBe("5,5 m d'habillage de rive zinc dév 25");
  });

  it("Z-Greg-1 : huit lignes, aucune collée à une autre, le toit à 93,5 m²", () => {
    const { f } = calcul(Z_GREG_1);
    expect(f.lecture.lignes.map((l) => [l.quantite, l.unite])).toEqual([
      ["93.5", "m²"], ["4", "ml"], ["13", "ml"], ["1", "u"], ["1", "u"], ["17", "ml"], ["5.5", "ml"], ["10", "ml"],
    ]);
    expect(f.donnees["param:longueur_rampant"]).toEqual({ value: "5.50", unit: "m" });
  });

  it("Z-Greg-1 : la liste attendue, sans redemander la surface ni le pliage", () => {
    const avant = calcul(Z_GREG_1);
    expect(avant.questions).not.toContain("param:surface");
    expect(avant.questions).not.toContain("param:faconnage@pieces-pliees");
    const { articles, e } = calcul(Z_GREG_1, { "param:faconnage@couverture-zinc-joint-debout": { value: "1", unit: "u" }, "param:developpe@bande-porte-solin": { value: "250", unit: "mm" } });
    const de = (re: RegExp) => articles.filter(([l]) => re.test(l));
    expect(de(/^Gouttière/)).toEqual([["Gouttière zinc demi-ronde dév. 25", "4 longueurs de 4 m"]]);
    expect(de(/^Crochets de gouttière/)).toEqual([["Crochets de gouttière bandeau dév. 25", "27 pièces"]]);
    expect(de(/^Tubes de descente/)).toEqual([["Tubes de descente zinc Ø80, longueur 2 m", "2 tubes de 2 m"]]);
    expect(de(/jambon/i)).toEqual([["Cuvettes de descente (jambons) zinc Ø80", "1 pièce"]]);
    expect(de(/^Feuilles/)).toEqual([["Feuilles zinc naturel 2 × 1 m, 0,65 mm", "5 pièces"]]);
    expect(de(/fa[îi]tage|dauphin|coude|125|façonn/i)).toEqual([]);
    expect(e.purchase.toQuote).toEqual([]);
  });

  it("V3 : 54 m² d'ardoise fibres-ciment, jamais une ligne « Surface », seule question le format", () => {
    const { f, questions } = calcul(V3, { "param:modele_gouttiere": { value: "1", unit: "u" } });
    expect(f.lecture.lignes.map((l) => [l.designation, l.quantite, l.unite])).toEqual([["Couverture ardoise fibrociment", "54", "m²"], ["Gouttière", "12", "ml"]]);
    expect(f.donnees["chantier:commune"]).toBe("Paimpol (22500)");
    expect(f.donnees["param:pente"]).toBeUndefined(); // plus aucune pente (Greg, 25 décembre 2026)
    expect(questions).not.toContain("param:surface");
    expect(questions).toEqual(["product:ardoise"]);
  });

  it("sans IA, d'un seul souffle : le toit dit par sa longueur et son rampant prend sa surface (jamais « 17 m » de couverture)", () => {
    expect(surfaceDuToitDite("couverture zinc joint debout un pan longueur 17 m rampant 5,50 m, solin zinc 4 m")).toBe("couverture zinc joint debout un pan 93,5 m² rampant 5,50 m, solin zinc 4 m");
    expect(surfaceDuToitDite("ardoise 60 m² longueur 10 m rampant 6 m")).toBe("ardoise 60 m² longueur 10 m rampant 6 m");
    const { f } = calcul("couverture zinc joint debout un pan longueur 17 m rampant 5,50 m, solin zinc 4 m, bande porte-solin zinc 10 m");
    expect(f.lecture.lignes[0]).toMatchObject({ quantite: "93.5", unite: "m²" });
  });
});

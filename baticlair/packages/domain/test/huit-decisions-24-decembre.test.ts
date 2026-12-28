import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee } from "../src/fiche-chantier/fiche-de-chantier.js";
import { referentialFor } from "../src/referential/index.js";

/** Les huit réponses de Greg du 24 décembre 2026 (passe « parfait avant lancement »), et les deux cas faibles. */
const ref = referentialFor("roofing")!;
const ecran = (texte: string, ajoutees: { designation: string; quantite: string; unite: string }[] = []) => {
  const f = ficheDeLaDictee(ref, texte);
  const lignes = ajoutees.map((l, i) => ({ ref: `main:${i}`, alaMain: true as const, role: "fourniture" as const, designation: l.designation, quantite: l.quantite, unite: l.unite, fournitures: [{ nom: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] }));
  return calculerLaFiche(ref, { ...f, lecture: { ...f.lecture, lignes: [...f.lecture.lignes, ...lignes] } }, {
    demanderLaCommune: true,
    lines: new Map(lignes.map((l) => [l.ref, { aLaMain: true, enteredByArtisan: true, designation: l.designation, quantity: l.quantite, unit: l.unite }])),
  });
};
const article = (e: ReturnType<typeof ecran>, re: RegExp) => e.purchase.toBuy.filter((b) => re.test(b.label));
const quantite = (texte: string, re: RegExp) => article(ecran(texte), re).map((b) => b.quantity);

describe("les huit décisions du 24 décembre 2026", () => {
  it("1. rives de chaque côté sur deux pans : quatre rampants", () => {
    expect(quantite("Couverture tuiles HP10, deux pans, longueur 10 m, rampant 5 m\nRives zinc achetées toutes faites de chaque côté", /rive/i)).toEqual(["10 longueurs de 2 m"]);
  });

  const TOIT = "Couverture ardoise 32×22 Espagne 1er choix, 60 m², crochets inox 11 cm\nChantier à Bégard";
  it("2. crochets ajoutés à la main : le même article remplace le calcul, sa quantité est finale", () => {
    const calcules = article(ecran(TOIT), /^crochets/i);
    expect(calcules).toHaveLength(2);
    const e = article(ecran(TOIT, [{ designation: "Crochets d'ardoise inox", quantite: "3000", unite: "pièces" }]), /^crochets/i);
    expect(e.map((b) => b.quantity)).toEqual(["3000 pièces"]);
    const agrafe = article(ecran(TOIT, [{ designation: "Crochets à agrafe", quantite: "6", unite: "boîtes" }]), /^crochets/i);
    expect(agrafe.map((b) => b.quantity).sort()).toEqual([calcules.find((b) => /pointe/.test(b.label))!.quantity, "6 boîtes"].sort());
  });

  it("2. un article différent (crochets cosinus, crochets de gouttière) s'ajoute", () => {
    for (const designation of ["Crochets cosinus inox 12 cm", "Crochets de gouttière"])
      expect(article(ecran(TOIT, [{ designation, quantite: "200", unite: "pièces" }]), /^crochets/i), designation).toHaveLength(3);
  });

  it("3. petite réparation : une boîte de 500, « 18 nécessaires » sous la ligne", () => {
    const [c] = article(ecran("18 ardoises 32×22 cassées à remplacer\nChantier à Paimpol"), /^crochets/i);
    expect(c!.quantity).toBe("1 boîte de 500");
    expect(c!.order).toEqual({ count: "1", unit: "boîte de 500" });
    expect(c!.hypotheses).toContain("18 nécessaires");
    expect(c!.hypotheseVisible).toBe(true);
  });

  it("4. gouttière zinc : une longueur de chute par côté, dite et modifiable", () => {
    const zinc = "Gouttière zinc demi-ronde dév. 25";
    expect(quantite(`${zinc}, 12 m`, /^gouttière/i)).toEqual(["4 longueurs de 4 m"]);
    for (const dit of [`${zinc}, 12 m de chaque côté`, `${zinc}, 2 x 12 m`, `12 m de gouttière zinc demi-ronde de 25 et autant de l'autre côté`, `${zinc}, 24 m sur 2 côtés`]) {
      const [g] = article(ecran(dit), /^gouttière/i);
      expect(g!.quantity, dit).toBe("8 longueurs de 4 m");
      expect(g!.hypotheses, dit).toContain("Une longueur de chute par côté, modifiable");
    }
    expect(quantite(`${zinc}, 12 m d'un côté et 9 m de l'autre`, /^gouttière/i)).toEqual(["7 longueurs de 4 m"]);
    expect(quantite("Couverture ardoise 32×22 Espagne 1er choix, deux pans, longueur 12 m, rampant 5 m\nGouttière zinc demi-ronde dév. 25", /^gouttière/i)).toEqual(["8 longueurs de 4 m"]);
  });

  it("4. « 2 x 5 m » écrit pour une noue ne compte pas deux côtés de gouttière", () => {
    expect(quantite("Couverture ardoise 32×22 Espagne 1er choix, 60 m²\nNoues zinc dév. 50 (2 x 5 m), 10 m\nGouttière zinc demi-ronde dév. 33, 26 m", /^gouttière/i)).toEqual(["7 longueurs de 4 m"]);
  });

  it("« 2 pans de 60 m² » = 120 m², « + » sépare deux articles (exemples de « Photo ou voix »)", () => {
    const n = Number(quantite("Réfection ardoise 32×22, 2 pans de 60 m²", /^ardoises/i)[0]!.replace(/\D/g, ""));
    expect(n).toBeGreaterThan(4600);
    expect(quantite("Gouttière zinc 12 m + 2 descentes", /^gouttière/i)).toEqual(["4 longueurs de 4 m"]);
  });

  it("5. gouttière PVC qui tombe juste : rien en plus", () => {
    expect(quantite("Gouttière PVC grise de 25, 12 m de chaque côté", /^gouttière/i)).toEqual(["6 longueurs de 4 m"]);
  });

  // RÈGLE CHANGÉE (Greg, 28 décembre 2026) : avant, une feuille par cheminée → sans dimensions, « N abergements de cheminée,
  // dimensions à préciser », aucune feuille comptée, toujours aucune question.
  it("6. tour de cheminée sans dimensions : jamais demandé, « dimensions à préciser », aucune feuille", () => {
    const e = ecran("Entourage de cheminée zinc\nJe façonne\nChantier à Paimpol");
    expect(article(e, /^feuilles/i)).toEqual([]);
    expect(article(e, /abergement/i).map((b) => b.label)).toEqual(["1 abergement de cheminée, dimensions à préciser"]);
    expect(e.questions.map((q) => q.text).join(" ")).not.toMatch(/feuilles/);
    const deux = ecran("2 entourages de cheminée zinc\nJe façonne\nChantier à Paimpol");
    expect(article(deux, /abergement/i).map((b) => b.label)).toEqual(["2 abergements de cheminée, dimensions à préciser"]);
    // Le nombre de feuilles dit reste final.
    expect(quantite("Entourage de cheminée zinc 3 feuilles\nJe façonne\nChantier à Paimpol", /^feuilles/i)).toEqual(["3 pièces"]);
  });

  it("7. les dauphins de 1 m se retirent des tubes, et « Voir le calcul » le dit", () => {
    const [t] = article(ecran("2 descentes zinc Ø80, 5 m chacune, avec dauphins fonte"), /^tubes/i);
    expect(t!.quantity).toBe("4 tubes de 2 m");
    expect(t!.postes!.map((p) => p.texte).join(" ")).toMatch(/moins 2 m de dauphin = 8 m/);
    expect(quantite("2 descentes zinc Ø80, 5 m chacune", /^tubes/i)).toEqual(["5 tubes de 2 m"]);
  });

  it("8. des ardoises cassées ont toujours leurs crochets, que la lecture range l'ardoise ou non", () => {
    for (const ouvrage of ["remaniage-ardoises", null]) {
      const lecture = { source: "ia", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [{ ref: "1", role: "fourniture_et_pose", designation: "Remplacement d'ardoises cassées 32x22", quantite: "40", unite: "U", fournitures: [{ nom: "Ardoises 32x22", quantite: "40", unite: "u", ouvrage, emplacement: ouvrage ? "ardoise" : null, donnees: {}, attend: [], aPreciser: [], precision: null }] }] };
      const e = calculerLaFiche(ref, { lecture: lecture as never, donnees: {} }, { demanderLaCommune: true });
      expect(article(e, /^ardoises/i).map((b) => b.quantity), String(ouvrage)).toEqual(["40 pièces"]);
      expect(article(e, /^crochets/i).map((b) => [b.quantity, b.hypotheses?.[0]]), String(ouvrage)).toEqual([["1 boîte de 500", "40 nécessaires"]]);
    }
  });

  it("des liteaux dits ne ramènent pas de contre-liteaux", () => {
    const l = (t: string) => ecran(t).purchase.toBuy.map((b) => b.label).join(" | ");
    expect(l("Couverture tuiles HP10, 100 m², avec les liteaux\nChantier à Merdrignac")).not.toMatch(/contre/i);
    expect(l("Couverture ardoise 32×22 Espagne 1er choix, 80 m², avec les liteaux\nChantier à Merdrignac")).not.toMatch(/contre/i);
    expect(l("Couverture tuiles HP10, 100 m², avec les liteaux et les contre-liteaux\nChantier à Merdrignac")).toMatch(/Contre-liteaux/);
  });
});

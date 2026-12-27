import { describe, expect, it } from "vitest";
import { chercherDansLeCatalogue, lienVaAvec, LIENS_VA_AVEC, M2_DE_TOIT, OUVRAGES, pourTonChantier, rangerLesResultats, ROOFING_REFERENTIAL, TOUT_LE_CATALOGUE, vaAvec, vueDesOuvrages, type ChoixDeVue } from "../src/index.js";

/**
 * « JE SAISIS MA LISTE » : CATALOGUE INTELLIGENT (Greg, 27 décembre 2026) : « le moteur calcule, l'IA ne fait que remplir ».
 * Les liens matériau → compléments, la recherche rangée, le catalogue par ouvrage.
 */
const COUVREUR = TOUT_LE_CATALOGUE.filter((a) => a.metier === "couverture" || a.metier === "zinguerie");
const ardoise = (o = {}) => ({ designation: "Ardoise naturelle 32×22 · Espagne 1er choix", qte: "80", unite: M2_DE_TOIT, ...o });
const lignes = (v: ReturnType<typeof vaAvec>) => Object.fromEntries(v!.articles.map((a) => [a.designation, a.quantite === null ? null : `${a.quantite} ${a.unite}`]));

describe("les liens « va avec »", () => {
  it("chaque emplacement cité existe dans la fiche couverture ; chaque article cité existe au catalogue, à son unité", () => {
    const slots = new Set(ROOFING_REFERENTIAL.workItems.flatMap((w) => w.slots.map((s) => `${w.id}/${s.key}`)));
    for (const l of LIENS_VA_AVEC) {
      if (l.principal) expect(slots, l.id).toContain(`${l.ouvrage}/${l.principal}`);
      expect(new Set(l.complements.map((c) => c.cle)).size, `${l.id} : clés uniques`).toBe(l.complements.length);
      for (const c of l.complements) {
        expect(!!c.slot !== !!c.article, `${l.id}/${c.cle} : un emplacement ou un article`).toBe(true);
        if (c.slot && !c.slot.startsWith("bois/")) expect(slots, `${l.id}/${c.cle}`).toContain(c.slot);
        if (c.article) expect(TOUT_LE_CATALOGUE.find((a) => a.designation === c.article!.designation)?.unite, `${l.id}/${c.article.designation}`).toBe(c.article.unite);
      }
    }
  });

  it("chaque grande famille de matériaux a son lien ; un accessoire n'entraîne rien", () => {
    const attendus: Record<string, string> = {
      "Ardoise naturelle 32×22 · Espagne 1er choix": "ardoise",
      "Ardoise fibres-ciment 40×24 · noir bleuté": "ardoise-fibres-ciment",
      "Tuile HP 10 Huguenot, réf. 205 (Edilians) Rouge": "tuile",
      "Tuile plate 17×27 · rouge": "tuile",
      "Tuile canal 50 cm rouge": "tuile-canal",
      "Bobine de zinc naturel · 0,65 mm · largeur 650 mm": "joint-debout",
      "Couvre-joint zinc pour tasseaux naturel": "tasseaux",
      "Bac acier nervuré 0,63 mm · galvanisé": "bac-acier",
      "Gouttière demi-ronde zinc dév. 25 · naturel": "gouttiere",
      "Gouttière PVC demi-ronde Ø 25 · gris": "gouttiere-pvc-alu",
      "Tuyau de descente zinc Ø 80 · naturel": "descente",
      "Fenêtre de toit à rotation 78×98": "fenetre-de-toit",
      "Liteau 18×40 · sapin traité classe 2": "liteaux",
      "Volige 18×200 · sapin brut": "voliges",
      "Plaque fibres-ciment ondulée 2,50 m": "plaque-fibres-ciment",
      "Bardeau bitumé rectangulaire · noir": "bardeau",
    };
    for (const [d, id] of Object.entries(attendus)) expect(lienVaAvec(d)?.id, d).toBe(id);
    for (const d of ["Crochet d'ardoise inox à agrafe 90 mm", "Tuile de rive gauche", "Tuile chatière rouge", "Raccord d'étanchéité fenêtre de toit 78×98 · tuiles", "Rive bac acier anthracite", "Collier de descente Ø 80 · à bracelet", "Ardoise de faîtage (lignolet) Espagne"]) expect(lienVaAvec(d), d).toBeNull();
  });
});

describe("les quantités viennent du moteur", () => {
  it("80 m² de toit en 32×22 : le nombre d'ardoises, puis chaque complément ; la longueur débloque faîtage et rives", () => {
    const sans = vaAvec(ardoise())!;
    expect(sans.materiau).toMatchObject({ quantite: "3470", unite: "pièces" });
    expect(lignes(sans)).toMatchObject({
      "Crochets d'ardoise inox à agrafe standard, longueur 11 cm": "6 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 11 cm": "2 boîtes de 500",
      "Liteaux 18×40": "812 ml",
      "Pointes 50 mm pour liteaux 18×40": "3 boîtes de 1 kg",
      "Contre-liteaux 27×40": "140 ml",
      "Pointes 70 mm pour contre-liteaux 27×40": "2 boîtes de 1 kg",
    });
    expect(sans.articles.filter((a) => a.manque).map((a) => [a.cle, a.manque])).toEqual([["faitiere", "longueur"], ["rives", "longueur"], ["clou", "longueur"]]);
    const avec = vaAvec(ardoise(), [], { longueur: 10 })!;
    expect(lignes(avec)).toMatchObject({ Faîtières: "30 pièces", "Bande de rive zinc, zinc naturel 0,65 mm, dév. 33 cm": "8 longueurs de 2 m" });
    // Un seul pan : pas de faîtage à proposer.
    expect(vaAvec(ardoise(), [], { longueur: 10, pans: 1 })!.articles.some((a) => a.cle === "faitiere")).toBe(false);
  });

  it("en pièces, la surface se déduit ; la commune donne la zone des crochets ; leur longueur se change", () => {
    expect(vaAvec(ardoise({ qte: "3470", unite: "pièces" }))!.cotes[0]).toEqual({ cle: "surface", valeur: 80, deduite: true });
    const paris = vaAvec(ardoise(), [], {}, { commune: "Versailles (78000)" })!;
    expect(paris.articles[0]!.designation).toMatch(/longueur (?:9|10) cm/);
    const neuf = vaAvec(ardoise(), [], {}, { reponses: { "param:longueur_crochet": "9" } })!;
    expect(neuf.articles[0]!.designation).toContain("longueur 9 cm");
    expect(Number(neuf.materiau.quantite)).toBeLessThan(3470);
  });

  it("sans quantité, rien n'est inventé ; un modèle de tuile inconnu laisse ses liteaux à la main", () => {
    const vide = vaAvec(ardoise({ qte: null, unite: "pièces" }))!;
    expect(vide.articles.every((a) => a.quantite === null)).toBe(true);
    const tuile = vaAvec({ designation: "Tuile mécanique à emboîtement grand moule rouge", qte: "80", unite: M2_DE_TOIT })!;
    expect(tuile.articles.find((a) => a.cle === "liteau")).toMatchObject({ quantite: null, manque: null, unite: "m" });
  });

  it("gouttière : crochets, talons ; les descentes attendent leur nombre et leur hauteur ; un dauphin ne raccourcit pas le tube", () => {
    const g = { designation: "Gouttière demi-ronde zinc dév. 25 · naturel", qte: "3", unite: "longueurs de 4 m" };
    expect(lignes(vaAvec(g))).toMatchObject({ "Crochets de gouttière dév. 25": "25 pièces", "Talons de gouttière zinc demi-ronde dév. 25": "2 pièces" });
    const d = lignes(vaAvec(g, [], { descentes: 2, hauteur: 5 }));
    expect(d).toMatchObject({ "Tubes de descente zinc Ø80, longueur 2 m": "5 tubes de 2 m", Dauphins: "2 pièces", "Colliers de descente zinc Ø80": "8 pièces" });
  });

  it("une fenêtre de toit prend le raccord de la couverture de la liste ; un article déjà là se dit", () => {
    const v = vaAvec({ designation: "Fenêtre de toit à rotation 78×98", qte: "2", unite: "pièces" }, [ardoise()])!;
    expect(lignes(v)["Raccords d'étanchéité pour ardoises (type EDL), MK04 (78 × 98)"]).toBe("2 pièces");
    const deja = vaAvec(ardoise(), [ardoise(), { designation: "Crochets d'ardoise inox à agrafe standard, longueur 9 cm" }])!;
    expect(deja.articles.find((a) => a.cle === "crochet")!.deja).toBe(true);
    expect(deja.articles.find((a) => a.cle === "liteau")!.deja).toBe(false);
  });

  it("jamais un renvoi au référentiel, ni « devis », dans l'ⓘ", () => {
    for (const d of ["Ardoise naturelle 32×22 · Espagne 1er choix", "Tuile HP 10 Huguenot, réf. 205 (Edilians)", "Ardoise fibres-ciment 40×24 · noir bleuté", "Bobine de zinc naturel · 0,65 mm · largeur 650 mm", "Bac acier nervuré 0,63 mm · galvanisé"])
      for (const a of vaAvec({ designation: d, qte: "80", unite: "m²" }, [], { longueur: 10 })!.articles) expect(a.infos.join(" "), `${d} / ${a.designation}`).not.toMatch(/§|\bdevis\b/);
  });
});

describe("la recherche rangée", () => {
  const cartes = (q: string) => rangerLesResultats(chercherDansLeCatalogue(COUVREUR, q)).map((g) => [g.titre, g.produits.map((p) => p.libelle)] as const);
  it("« crochet » : une famille par usage, une carte par article, jamais deux fois le même", () => {
    const c = Object.fromEntries(cartes("crochet"));
    expect(c["Crochets d'ardoise"]).toContain("Crochet d'ardoise inox à agrafe");
    expect(c["Crochets de gouttière"]).toEqual(["Crochet de gouttière", "Crochet de gouttière PVC"]);
    for (const p of Object.values(c)) expect(new Set(p).size).toBe(p.length);
  });
  it("abréviations, jargon, fautes et codes VELUX", () => {
    expect(cartes("gout zinc 25")[0]![0]).toBe("Gouttières et chéneaux");
    expect(cartes("jambon").flatMap((c) => c[1])).toContain("Cuvette de descente");
    expect(cartes("crochais ardoize")[0]![0]).toBe("Crochets d'ardoise");
    const mk04 = chercherDansLeCatalogue(COUVREUR, "velux mk04").map((t) => t.article.designation);
    expect(mk04[0]).toBe("Fenêtre de toit à rotation 78×98");
    expect(mk04.every((d) => d.includes("78×98"))).toBe(true);
    expect(cartes("ardoise 32x22")[0]![1][0]).toBe("Ardoise naturelle");
  });
  it("« pour ton chantier » : les crochets de l'ardoise et de la gouttière de la liste, dimensionnés ; rien sans liste", () => {
    const liste = [ardoise({ qte: "3470", unite: "pièces" }), { designation: "Gouttière demi-ronde zinc dév. 25 · naturel", qte: "3", unite: "longueurs de 4 m" }];
    expect(pourTonChantier("crochet", liste).map((a) => a.designation)).toEqual(["Crochets d'ardoise inox à agrafe standard, longueur 11 cm", "Crochets d'ardoise inox à pointe standard, longueur 11 cm", "Crochets de gouttière dév. 25"]);
    expect(pourTonChantier("crochet", [])).toEqual([]);
    expect(pourTonChantier("peinture", liste)).toEqual([]);
  });
});

describe("le catalogue par ouvrage", () => {
  it("deux niveaux ; tout article de couverture et de zinguerie y est ; les clés ne changent pas", () => {
    const vue = vueDesOuvrages(TOUT_LE_CATALOGUE);
    expect(vue.map((o) => o.libelle)).toEqual(OUVRAGES.map((o) => o.libelle));
    const cles = new Set<string>();
    const lire = (c: ChoixDeVue<{ cle: string }> | null): void => c?.options.forEach((o) => { if (o.article) cles.add(o.article.cle); lire(o.suite); });
    for (const o of vue) for (const f of o.familles) for (const p of f.produits) { if (p.article) cles.add(p.article.cle); lire(p.choix); }
    expect(COUVREUR.filter((a) => !cles.has(a.cle)).map((a) => a.cle)).toEqual([]);
    const fixations = vue[0]!.familles.find((f) => f.libelle === "Fixations")!.produits.map((p) => p.libelle);
    expect(fixations.some((p) => /gouttière|bac acier|tuile/i.test(p))).toBe(false);
  });
});

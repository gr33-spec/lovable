import { describe, expect, it } from "vitest";
import { PACKS, appliquerLeTour, ficheVide } from "../../src/packs/index.js";
import * as Packs from "../../src/packs/index.js";
import { dire, jouer, ligne } from "./support.js";


describe("socle des packs : le moteur calcule, la conversation guide", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question inutile, la liste sort", () => {
    const t = jouer(["24 m de gouttière zinc demi-ronde de 25, 2 tronçons, 2 naissances, 0 angle"]);
    expect(t.question).toBeNull();
    expect(ligne(t, /^Gouttière demi-ronde zinc, développé 25/)?.texte).toBe("6 longueurs de 4 m");
    // 24 m ÷ 0,50 = 48, + 1 en bout par tronçon (2) = 50.
    expect(ligne(t, /^Crochets/)?.quantite).toBe(50);
    expect(ligne(t, /^Naissances/)?.quantite).toBe(2);
    expect(ligne(t, /^Fonds/)?.quantite).toBe(4);
    expect(ligne(t, /^Angles/)).toBeUndefined();
  });

  it("l'artisan perdu est guidé une question à la fois, et ce qui est dit ne se redemande jamais", () => {
    let t = jouer(["j'ai une gouttière à changer"]);
    const posees: string[] = [];
    const reponses: Record<string, string> = { longueur: "12", matière: "Zinc", forme: "Demi-ronde", développé: "33", tronçons: "1", naissances: "1", angles: "0" };
    for (let i = 0; i < 10 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = Object.entries(reponses).find(([k]) => t.question!.texte.toLowerCase().includes(k))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(t.question).toBeNull();
    expect(new Set(posees).size).toBe(posees.length);
    expect(posees).toHaveLength(7);
    expect(ligne(t, /^Gouttière/)?.texte).toBe("3 longueurs de 4 m");
  });

  it("« je ne sais pas » ne bloque pas : la ligne sort à préciser avec ton négoce, jamais inventée", () => {
    let t = jouer(["2 descentes zinc de 80, 3 m de haut chacune"]);
    expect(t.question?.texte).toMatch(/dauphin/i);
    t = dire(t.fiche, "Je ne sais pas");
    expect(t.question).toBeNull();
    expect(ligne(t, /^Tuyau de descente zinc Ø 80/)?.texte).toBe("3 longueurs de 2 m");
    expect(ligne(t, /^Coudes/)?.quantite).toBe(4);
    // (3 ÷ 2 = 2, + 1) × 2 descentes.
    expect(ligne(t, /^Colliers/)?.quantite).toBe(6);
    expect(ligne(t, /^Dauphin/)).toBeUndefined();
  });

  it("une valeur changée en route se corrige et se dit", () => {
    let t = jouer(["24 m de gouttière zinc demi-ronde de 25, 2 tronçons, 2 naissances, 0 angle"]);
    t = appliquerLeTour(PACKS, t.fiche, "non finalement 28 m", { ouvrages: [{ n: 1, pack: "zinguerie", ouvrage: "gouttiere", donnees: [{ cle: "longueur", valeurs: ["28"] }] }] });
    expect(t.reponse).toMatch(/Je corrige .*24 m → 28 m/);
    expect(ligne(t, /^Gouttière/)?.texte).toBe("7 longueurs de 4 m");
  });

  it("deux valeurs contradictoires sans trancher : Mobiiz demande laquelle garder, et ne calcule pas en attendant", () => {
    let t = appliquerLeTour(PACKS, ficheVide(), "gouttière zinc demi-ronde de 25, 12 m, enfin 14 m je sais plus, 1 tronçon, 1 naissance, 0 angle", {
      ouvrages: [{ pack: "zinguerie", ouvrage: "gouttiere", donnees: [{ cle: "longueur", valeurs: ["12", "14"] }, { cle: "matiere", valeurs: ["zinc"] }, { cle: "forme", valeurs: ["demi-ronde"] }, { cle: "developpe", valeurs: ["25"] }, { cle: "troncons", valeurs: ["1"] }, { cle: "naissances", valeurs: ["1"] }, { cle: "angles", valeurs: ["0"] }] }],
    });
    expect(t.question?.texte).toMatch(/12 m et 14 m.*Je garde lequel/);
    expect(t.question?.boutons).toEqual(["12 m", "14 m"]);
    expect(t.liste.lignes).toHaveLength(0);
    t = dire(t.fiche, "14 m");
    expect(t.question).toBeNull();
    expect(ligne(t, /^Gouttière/)?.texte).toBe("4 longueurs de 4 m");
  });

  it("RIEN N'EST INVENTÉ : une valeur que l'artisan n'a pas dite est jetée, même rendue par l'IA", () => {
    const t = appliquerLeTour(PACKS, ficheVide(), "une gouttière zinc", {
      ouvrages: [{ pack: "zinguerie", ouvrage: "gouttiere", donnees: [{ cle: "longueur", valeurs: ["10"] }, { cle: "matiere", valeurs: ["zinc"] }, { cle: "forme", valeurs: ["demi-ronde"] }, { cle: "developpe", valeurs: ["25"] }] }],
      lignes: [{ mots: "colle PVC", quantite: "2" }],
    });
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ matiere: "zinc" });
    expect(t.fiche.lignes).toHaveLength(0);
    expect(t.refus).toHaveLength(4);
    expect(t.question?.texte).toMatch(/longueur/i);
  });

  it("une opération est calculée par le code, avec les nombres dits", () => {
    const t = appliquerLeTour(PACKS, ficheVide(), "deux pans de 6 mètres de gouttière zinc", { ouvrages: [{ pack: "zinguerie", ouvrage: "gouttiere", donnees: [{ cle: "longueur", valeurs: ["2*6"] }, { cle: "troncons", valeurs: ["2"] }] }] });
    expect(t.fiche.ouvrages[0]!.donnees).toMatchObject({ longueur: 12, troncons: 2 });
  });

  it("une valeur hors du vraisemblable se confirme, sans bloquer", () => {
    let t = jouer(["1200 m de gouttière zinc demi-ronde de 25, 2 tronçons, 2 naissances, 0 angle"]);
    expect(t.question?.texte).toMatch(/1200 m, c'est inhabituel/);
    t = dire(t.fiche, "Oui, je garde");
    expect(t.question).toBeNull();
    expect(ligne(t, /^Gouttière/)?.quantite).toBe(300);
  });

  it("une pièce pliée : en feuilles si l'artisan plie, en longueurs de 2 m sinon ; l'épaisseur non dite reste à préciser", () => {
    const plie = jouer(["13 m de bande de rive zinc, développé 25 cm, je plie moi-même"]);
    // Développé 25 cm : 4 bandes de 2 m par feuille, 8 m par feuille ; 13 ÷ 8 → 2 feuilles.
    expect(ligne(plie, /^Feuilles zinc 2 × 1 m/)?.texte).toBe("2 feuilles de 2 × 1 m");
    expect(ligne(plie, /^Feuilles/)?.aPreciser).toMatch(/Épaisseur : à préciser avec ton négoce/);
    const fait = jouer(["13 m de bande de rive zinc, développé 25 cm, achetée toute faite"]);
    expect(ligne(fait, /façonnée/)?.texte).toBe("7 longueurs de 2 m");
  });

  it("plusieurs ouvrages dans une seule fiche, et les mots de l'artisan gardés pour ce qu'aucun pack ne calcule", () => {
    const t = appliquerLeTour(PACKS, ficheVide(), "12 m de gouttière zinc demi-ronde de 25 en 1 tronçon avec 1 naissance 0 angle, 1 descente zinc de 80 de 3 m sans dauphin, et 3 cartouches de silicone", {
      ouvrages: [
        { pack: "zinguerie", ouvrage: "gouttiere", donnees: [{ cle: "longueur", valeurs: ["12"] }, { cle: "matiere", valeurs: ["zinc"] }, { cle: "forme", valeurs: ["demi-ronde"] }, { cle: "developpe", valeurs: ["25"] }, { cle: "troncons", valeurs: ["1"] }, { cle: "naissances", valeurs: ["1"] }, { cle: "angles", valeurs: ["0"] }] },
        { pack: "zinguerie", ouvrage: "descente", donnees: [{ cle: "nombre", valeurs: ["1"] }, { cle: "hauteur", valeurs: ["3"] }, { cle: "matiere", valeurs: ["zinc"] }, { cle: "diametre", valeurs: ["80"] }, { cle: "dauphin", valeurs: ["non"] }] },
      ],
      lignes: [{ mots: "cartouches de silicone", quantite: "3", unite: "cartouches" }],
    });
    expect(t.question).toBeNull();
    expect(t.refus).toEqual([]);
    expect(t.liste.lignes.map((l) => l.etat)).toContain("dit");
    expect(ligne(t, /silicone/)?.texte).toBe("3 cartouches");
    expect(t.liste.lignes.length).toBe(4 + 3 + 1);
  });
});

describe("le champ texte, le pourcentage et « une » lus par le code", () => {
  const pack: Packs.PackMetier = {
    id: "essai",
    nom: "Essai",
    version: 1,
    accueil: "Tu as quoi à faire ?",
    lexique: [],
    questionsTypes: [],
    ouvrages: [
      {
        id: "poutre",
        libelle: "Poutres",
        mots: ["poutre"],
        champs: [Packs.nb("nombre", "Nombre de poutres", "Combien de poutres ?", "u", { mots: ["poutre", "poutres"] }), Packs.tx("section", "Section", "Quelle section ?"), Packs.MARGE],
        besoins: [{ cle: "poutre", designation: (d) => `Poutre ${String(d.section ?? "section à préciser")}`, depend: ["nombre"], besoin: (v) => v.nombre!, detail: (v) => `${v.nombre} poutres`, unite: "pièce", perte: (d) => Packs.marge(d), vente: Packs.PIECE }],
      },
    ],
  };
  const packs = [pack];

  it("un texte n'entre que si chacun de ses mots est dit ; « 80×80 » vaut « 80x80 »", () => {
    const fiche = Packs.ficheVide();
    const r = Packs.validerLeRemplissage(packs, fiche, "3 poutres en 80x80", { ouvrages: [{ pack: "essai", ouvrage: "poutre", donnees: [{ cle: "nombre", valeurs: ["3"] }, { cle: "section", valeurs: ["80×80"] }] }] });
    expect(r.ouvrages[0]!.donnees).toEqual({ nombre: 3, section: "80×80" });
    const invente = Packs.validerLeRemplissage(packs, fiche, "3 poutres", { ouvrages: [{ pack: "essai", ouvrage: "poutre", donnees: [{ cle: "section", valeurs: ["75x225 douglas"] }] }] });
    expect(invente.ouvrages[0]!.donnees).toEqual({});
    expect(invente.refus.join(" ")).toContain("valeur non dite");
  });

  it("la réponse courte à une question de texte est gardée telle quelle ; « je ne sais pas » la laisse à préciser", () => {
    let t = Packs.appliquerLeTour(packs, Packs.ficheVide(), "une poutre", Packs.remplirParLeCode(packs, Packs.ficheVide(), "une poutre"));
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ nombre: 1 });
    expect(t.question!.texte).toBe("Quelle section ?");
    const direct = Packs.lireSansIa(packs, t.fiche, "100 x 200 lamellé")!;
    t = Packs.appliquerLeTour(packs, t.fiche, "100 x 200 lamellé", direct);
    expect(t.fiche.ouvrages[0]!.donnees.section).toBe("100 x 200 lamellé");
    expect(t.liste.lignes[0]!.designation).toBe("Poutre 100 x 200 lamellé");
  });

  it("« 10 % de chute » est lu par le code, sans IA", () => {
    const r = Packs.remplirParLeCode(packs, Packs.ficheVide(), "20 poutres avec 10 % de chute");
    expect(r.ouvrages[0]!.donnees).toEqual(expect.arrayContaining([{ cle: "nombre", valeurs: ["20"] }, { cle: "marge", valeurs: ["10"] }]));
    const t = Packs.appliquerLeTour(packs, Packs.ficheVide(), "20 poutres avec 10 % de chute", r);
    expect(t.fiche.ouvrages[0]!.donnees).toMatchObject({ nombre: 20, marge: 10 });
  });
});

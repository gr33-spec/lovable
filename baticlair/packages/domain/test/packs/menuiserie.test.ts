import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_MENUISERIE } from "../../src/packs/menuiserie/pack.js";

const P = [PACK_MENUISERIE];
type D = Record<string, number | string>;

/** Un ou plusieurs ouvrages posés d'un coup ; `inconnus` : ce à quoi l'artisan a répondu « je ne sais pas ». */
function calcs(ouvrages: { ouvrage: string; donnees: D; inconnus?: string[] }[]): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  ouvrages.forEach((o, i) => fiche.ouvrages.push({ n: i + 1, pack: PACK_MENUISERIE.id, ouvrage: o.ouvrage, donnees: o.donnees, inconnus: o.inconnus ?? [], confirmes: [] }));
  return calculerLaListe(P, fiche);
}
const calc = (ouvrage: string, donnees: D, inconnus: string[] = []): ListeDePacks => calcs([{ ouvrage, donnees, inconnus }]);
const ligne = (l: ListeDePacks, mot: RegExp): LigneDeListe | undefined => l.lignes.find((x) => mot.test(x.designation));
const dire = (fiche: FichePacks, msg: string): TourDePack => appliquerLeTour(P, fiche, msg, lireSansIa(P, fiche, msg) ?? remplirParLeCode(P, fiche, msg));
const jouer = (phrases: string[]): TourDePack => phrases.slice(1).reduce((t, p) => dire(t.fiche, p), dire(ficheVide(), phrases[0]!));

const FENETRE: D = { matiere: "pvc", ouverture: "oscillo", vantaux: 2, largeur: 120, hauteur: 135, nombre: 3 };

describe("menuiserie : fenêtres, portes-fenêtres, baies, portes (un compte, une ligne par dimension)", () => {
  it("fenêtre : la quantité est le nombre dit, la désignation porte matière, ouverture, vantaux et cotes", () => {
    const l = calc("fenetre", FENETRE);
    expect(l.enAttente).toEqual([]);
    expect(l.lignes).toHaveLength(1);
    // 3 fenêtres dites → 3 pièces.
    expect(l.lignes[0]!.designation).toBe("Fenêtre PVC oscillo-battante, 2 vantaux, 120 × 135 cm (largeur × hauteur)");
    expect(l.lignes[0]!.texte).toBe("3 pièces");
    expect(l.lignes[0]!.aPreciser).toBe("Vitrage, cotes tableau ou hors tout, type de pose, sens d'ouverture, teinte : à préciser avec ton négoce");
  });

  it("fenêtre : ce qui est dit en plus entre dans la désignation et sort de « à préciser »", () => {
    const l = calc("fenetre", { ...FENETRE, nombre: 1, vitrage: "triple", pose: "renovation", cotes: "tableau", sens: "droit" });
    // 1 fenêtre dite → 1 pièce.
    expect(l.lignes[0]!.designation).toBe("Fenêtre PVC oscillo-battante, 2 vantaux, 120 × 135 cm (largeur × hauteur), triple vitrage, pose en rénovation, cotes tableau, tirant droit");
    expect(l.lignes[0]!.texte).toBe("1 pièce");
    expect(l.lignes[0]!.aPreciser).toBe("Teinte : à préciser avec ton négoce");
  });

  it("fenêtre : même dimension = une ligne additionnée ; dimension différente = une autre ligne", () => {
    const l = calcs([{ ouvrage: "fenetre", donnees: { ...FENETRE, nombre: 2 } }, { ouvrage: "fenetre", donnees: { ...FENETRE, nombre: 1 } }, { ouvrage: "fenetre", donnees: { ...FENETRE, largeur: 80, hauteur: 95, vantaux: 1, nombre: 4 } }]);
    // 2 + 1 = 3 en 120 × 135 ; 4 en 80 × 95.
    expect(l.lignes.map((x) => [x.quantite, x.ouvrages])).toEqual([[3, [1, 2]], [4, [3]]]);
    expect(l.lignes[1]!.designation).toContain("1 vantail, 80 × 95 cm");
  });

  it("fenêtre : un châssis fixe n'a ni vantaux ni sens d'ouverture", () => {
    const l = calc("fenetre", { matiere: "alu", ouverture: "fixe", largeur: 60, hauteur: 60, nombre: 2 });
    expect(l.enAttente).toEqual([]);
    expect(l.lignes[0]!.designation).toBe("Fenêtre aluminium fixe, 60 × 60 cm (largeur × hauteur)");
    expect(l.lignes[0]!.aPreciser).not.toMatch(/sens/i);
  });

  it("fenêtre, l'artisan ne sait pas : sans le nombre, pas de quantité ; une cote inconnue reste dite « à préciser », jamais inventée", () => {
    const sansNombre = calc("fenetre", { matiere: "pvc", ouverture: "francaise", vantaux: 2, largeur: 120, hauteur: 135 }, ["nombre"]);
    expect(sansNombre.lignes[0]!.quantite).toBeNull();
    expect(sansNombre.lignes[0]!.etat).toBe("a_preciser");
    const sansCote = calc("fenetre", { matiere: "pvc", ouverture: "francaise", nombre: 2, hauteur: 135 }, ["largeur", "vantaux"]);
    expect(sansCote.lignes[0]!.designation).toBe("Fenêtre PVC à la française, nombre de vantaux à préciser, largeur à préciser, hauteur 135 cm");
    expect(sansCote.lignes[0]!.quantite).toBe(2);
  });

  it("porte-fenêtre : deux cas", () => {
    // 2 portes-fenêtres dites → 2 pièces.
    const a = calc("porte-fenetre", { matiere: "alu", ouverture: "francaise", vantaux: 2, largeur: 140, hauteur: 215, nombre: 2 });
    expect(a.lignes[0]!.designation).toBe("Porte-fenêtre aluminium à la française, 2 vantaux, 140 × 215 cm (largeur × hauteur)");
    expect(a.lignes[0]!.quantite).toBe(2);
    // 1 dite → 1 pièce.
    const b = calc("porte-fenetre", { matiere: "bois", ouverture: "coulissant", vantaux: 2, largeur: 180, hauteur: 215, nombre: 1, vitrage: "double" });
    expect(b.lignes[0]!.designation).toBe("Porte-fenêtre bois coulissante, 2 vantaux, 180 × 215 cm (largeur × hauteur), double vitrage");
    expect(b.lignes[0]!.texte).toBe("1 pièce");
    expect(calc("porte-fenetre", { matiere: "alu" }, ["ouverture", "vantaux", "largeur", "hauteur", "nombre"]).lignes[0]!.quantite).toBeNull();
  });

  it("baie coulissante : deux cas", () => {
    // 1 baie dite → 1 pièce.
    const a = calc("baie-coulissante", { matiere: "alu", vantaux: 2, largeur: 240, hauteur: 215, nombre: 1 });
    expect(a.lignes[0]!.designation).toBe("Baie coulissante aluminium, 2 vantaux, 240 × 215 cm (largeur × hauteur)");
    expect(a.lignes[0]!.texte).toBe("1 pièce");
    expect(a.lignes[0]!.aPreciser).toMatch(/nombre de rails/);
    // 2 baies dites → 2 pièces.
    const b = calc("baie-coulissante", { matiere: "pvc", vantaux: 3, largeur: 300, hauteur: 215, nombre: 2, pose: "neuf" });
    expect(b.lignes[0]!.designation).toBe("Baie coulissante PVC, 3 vantaux, 300 × 215 cm (largeur × hauteur), pose en neuf");
    expect(b.lignes[0]!.quantite).toBe(2);
    const c = calc("baie-coulissante", { matiere: "alu", nombre: 1 }, ["vantaux", "largeur", "hauteur"]);
    expect(c.lignes[0]!.designation).toBe("Baie coulissante aluminium, nombre de vantaux à préciser, largeur à préciser, hauteur à préciser");
    expect(calc("baie-coulissante", { matiere: "alu", vantaux: 2, largeur: 240, hauteur: 215 }, ["nombre"]).lignes[0]!.quantite).toBeNull();
  });

  it("porte d'entrée : deux cas", () => {
    // 1 porte dite → 1 pièce.
    const a = calc("porte-entree", { matiere: "alu", largeur: 90, hauteur: 215, sens: "poussant-droit", nombre: 1 });
    expect(a.lignes[0]!.designation).toBe("Porte d'entrée aluminium, 90 × 215 cm (largeur × hauteur), poussant droit");
    expect(a.lignes[0]!.texte).toBe("1 pièce");
    // 2 portes dites → 2 pièces.
    const b = calc("porte-entree", { matiere: "acier", largeur: 90, hauteur: 205, sens: "tirant-gauche", nombre: 2, modele: "vitree" });
    expect(b.lignes[0]!.designation).toBe("Porte d'entrée acier vitrée, 90 × 205 cm (largeur × hauteur), tirant gauche");
    expect(b.lignes[0]!.quantite).toBe(2);
    const c = calc("porte-entree", { matiere: "bois", largeur: 90, hauteur: 215, nombre: 1 }, ["sens"]);
    expect(c.lignes[0]!.designation).toMatch(/sens d'ouverture à préciser/);
    expect(calc("porte-entree", {}, ["matiere", "largeur", "hauteur", "sens", "nombre"]).lignes[0]!.quantite).toBeNull();
  });

  it("porte intérieure : bloc-porte complet (sens et cloison) ou porte seule (ni l'un ni l'autre)", () => {
    // 3 blocs-portes dits → 3 pièces.
    const a = calc("bloc-porte", { type: "bloc", largeur: "83", sens: "poussant-droit", cloison: 72, nombre: 3, hauteur: "204" });
    expect(a.lignes[0]!.designation).toBe("Bloc-porte intérieur, largeur de vantail 83 cm, hauteur 204 cm, poussant droit, huisserie pour cloison de 72 mm");
    expect(a.lignes[0]!.texte).toBe("3 pièces");
    // 2 portes seules dites → 2 pièces ; ni sens ni cloison demandés.
    const b = calc("bloc-porte", { type: "porte", largeur: "73", nombre: 2, ame: "pleine" });
    expect(b.enAttente).toEqual([]);
    expect(b.lignes[0]!.designation).toBe("Porte intérieure seule âme pleine, largeur de vantail 73 cm");
    expect(b.lignes[0]!.quantite).toBe(2);
    // Deux sens différents = deux lignes ; le même = une ligne (2 + 1 = 3).
    const c = calcs([
      { ouvrage: "bloc-porte", donnees: { type: "bloc", largeur: "83", sens: "poussant-droit", cloison: 72, nombre: 2 } },
      { ouvrage: "bloc-porte", donnees: { type: "bloc", largeur: "83", sens: "poussant-gauche", cloison: 72, nombre: 4 } },
      { ouvrage: "bloc-porte", donnees: { type: "bloc", largeur: "83", sens: "poussant-droit", cloison: 72, nombre: 1 } },
    ]);
    expect(c.lignes.map((x) => x.quantite)).toEqual([3, 4]);
  });

  it("porte intérieure, l'artisan ne sait pas : la cloison inconnue se dit, le nombre inconnu ne se devine pas", () => {
    const a = calc("bloc-porte", { type: "bloc", largeur: "83", sens: "poussant-droit", nombre: 4 }, ["cloison"]);
    expect(a.lignes[0]!.designation).toBe("Bloc-porte intérieur, largeur de vantail 83 cm, poussant droit, épaisseur de cloison à préciser");
    expect(a.lignes[0]!.quantite).toBe(4);
    const b = calc("bloc-porte", {}, ["type", "largeur", "sens", "cloison", "nombre"]);
    expect(b.lignes[0]!.quantite).toBeNull();
    expect(b.lignes[0]!.designation).not.toMatch(/undefined/);
  });
});

describe("menuiserie : plinthes et habillages (longueur dite ÷ longueur de barre dite)", () => {
  it("plinthes : arrondi à la barre au-dessus, net sans marge, et le rappel le dit", () => {
    // 40 m ÷ 2,40 m = 16,67 → 17 barres.
    const l = calc("plinthes", { longueur: 40, matiere: "mdf", barre: 2.4 });
    expect(l.lignes[0]!.designation).toBe("Plinthe MDF");
    expect(l.lignes[0]!.texte).toBe("17 barres de 2,4 m");
    expect(l.rappels[0]).toMatch(/Quantités nettes/);
    expect(l.rappels.length).toBeLessThanOrEqual(3);
  });

  it("plinthes : la marge dite s'applique une fois, la hauteur dite entre dans la désignation", () => {
    // 40 m + 10 % = 44 m ; 44 ÷ 2,44 = 18,03 → 19 barres.
    const l = calc("plinthes", { longueur: 40, matiere: "bois", barre: 2.44, hauteur: 70, marge: 10 });
    expect(l.lignes[0]!.designation).toBe("Plinthe bois massif, hauteur 70 mm");
    expect(l.lignes[0]!.texte).toBe("19 barres de 2,44 m");
    expect(l.lignes[0]!.calcul).toMatch(/\+ 10 % de perte = 44 m/);
    expect(l.rappels.join(" ")).not.toMatch(/Quantités nettes/);
  });

  it("plinthes : deux pièces de la même plinthe s'additionnent avant l'arrondi", () => {
    // 13 m + 11 m = 24 m ÷ 2,40 = 10 barres (séparément : 6 + 5 = 11).
    const l = calcs([{ ouvrage: "plinthes", donnees: { longueur: 13, matiere: "mdf", barre: 2.4 } }, { ouvrage: "plinthes", donnees: { longueur: 11, matiere: "mdf", barre: 2.4 } }]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.quantite).toBe(10);
  });

  it("plinthes, l'artisan ne sait pas : sans longueur de barre, vendu au mètre ; sans longueur, aucune quantité", () => {
    // Barre inconnue : 42,5 m → 43 m, longueur des barres à préciser. Jamais une barre supposée.
    const a = calc("plinthes", { longueur: 42.5, matiere: "pvc" }, ["barre"]);
    expect(a.lignes[0]!.texte).toBe("43 m");
    expect(a.lignes[0]!.aPreciser).toMatch(/^Longueur des barres/);
    const b = calc("plinthes", { matiere: "mdf", barre: 2.4 }, ["longueur"]);
    expect(b.lignes[0]!.quantite).toBeNull();
    expect(b.lignes[0]!.texte).toBe("Quantité à préciser avec ton négoce");
  });

  it("habillage : deux cas, et le « je ne sais pas »", () => {
    // 18 m ÷ 2,40 m = 7,5 → 8 barres.
    const a = calc("habillage", { longueur: 18, type: "couvre-joint", matiere: "bois", barre: 2.4 });
    expect(a.lignes[0]!.designation).toBe("Couvre-joint bois");
    expect(a.lignes[0]!.texte).toBe("8 barres de 2,4 m");
    // 12,6 m + 5 % = 13,23 m ; ÷ 3 m = 4,41 → 5 barres.
    const b = calc("habillage", { longueur: 12.6, type: "corniere", matiere: "pvc", barre: 3, marge: 5 });
    expect(b.lignes[0]!.designation).toBe("Cornière PVC");
    expect(b.lignes[0]!.texte).toBe("5 barres de 3 m");
    // 6 m ÷ 6 m = 1 barre (singulier).
    expect(calc("habillage", { longueur: 6, type: "tapee", matiere: "alu", barre: 6 }).lignes[0]!.texte).toBe("1 barre de 6 m");
    const c = calc("habillage", { longueur: 9 }, ["type", "matiere", "barre"]);
    expect(c.lignes[0]!.designation).toBe("Profil d'habillage à préciser matière à préciser");
    expect(c.lignes[0]!.texte).toBe("9 m");
    expect(calc("habillage", { type: "plat", matiere: "pvc", barre: 3 }, ["longueur"]).lignes[0]!.quantite).toBeNull();
  });
});

describe("menuiserie : parquet, stratifié, lambris (surface dite ÷ surface du colis dite)", () => {
  it("parquet : colis de la surface dite, sous-couche au m²", () => {
    // 35 m² ÷ 2,22 m² = 15,77 → 16 colis ; sous-couche 35 m².
    const l = calc("parquet", { surface: 35, type: "contrecolle", colis: 2.22, souscouche: "oui" });
    expect(ligne(l, /^Parquet contrecollé/)?.texte).toBe("16 colis de 2,22 m²");
    expect(ligne(l, /^Sous-couche/)?.texte).toBe("35 m²");
    expect(ligne(l, /^Sous-couche/)?.aPreciser).toBe("Taille du rouleau et épaisseur : à préciser avec ton négoce");
  });

  it("parquet : la marge dite s'applique au sol et à la sous-couche ; sans sous-couche, pas de ligne", () => {
    // 35 m² + 8 % = 37,8 m² ; ÷ 2,22 = 17,03 → 18 colis ; sous-couche 37,8 → 38 m².
    const a = calc("parquet", { surface: 35, type: "stratifie", colis: 2.22, souscouche: "oui", marge: 8 });
    expect(ligne(a, /^Sol stratifié/)?.texte).toBe("18 colis de 2,22 m²");
    expect(ligne(a, /^Sous-couche/)?.texte).toBe("38 m²");
    const b = calc("parquet", { surface: 35, type: "stratifie", colis: 2.22, souscouche: "non" });
    expect(b.lignes).toHaveLength(1);
  });

  it("parquet : deux pièces du même sol s'additionnent avant l'arrondi au colis", () => {
    // 12,4 + 9,1 = 21,5 m² ÷ 2,22 = 9,68 → 10 colis (séparément : 6 + 5 = 11).
    const l = calcs([{ ouvrage: "parquet", donnees: { surface: 12.4, type: "stratifie", colis: 2.22, souscouche: "non" } }, { ouvrage: "parquet", donnees: { surface: 9.1, type: "stratifie", colis: 2.22, souscouche: "non" } }]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.quantite).toBe(10);
  });

  it("parquet, l'artisan ne sait pas : sans colisage, vendu au m² ; sans surface, aucune quantité", () => {
    const a = calc("parquet", { surface: 35.2, type: "massif", souscouche: "non" }, ["colis"]);
    // 35,2 m² → 36 m², colisage à préciser. Jamais un colis moyen supposé.
    expect(a.lignes[0]!.texte).toBe("36 m²");
    expect(a.lignes[0]!.aPreciser).toMatch(/^Surface par colis/);
    const b = calc("parquet", { type: "massif", colis: 1.5, souscouche: "oui" }, ["surface"]);
    expect(b.lignes.map((x) => x.quantite)).toEqual([null, null]);
  });

  it("lambris : deux cas, et le « je ne sais pas »", () => {
    // 20 m² ÷ 1,5 m² = 13,33 → 14 colis.
    const a = calc("lambris", { surface: 20, matiere: "bois", colis: 1.5 });
    expect(a.lignes[0]!.designation).toBe("Lambris bois");
    expect(a.lignes[0]!.texte).toBe("14 colis de 1,5 m²");
    // 22,5 m² + 10 % = 24,75 m² ; ÷ 2 m² = 12,38 → 13 colis.
    const b = calc("lambris", { surface: 22.5, matiere: "pvc", colis: 2, marge: 10 });
    expect(b.lignes[0]!.texte).toBe("13 colis de 2 m²");
    const c = calc("lambris", { surface: 20, matiere: "mdf" }, ["colis"]);
    expect(c.lignes[0]!.designation).toBe("Lambris MDF revêtu");
    expect(c.lignes[0]!.texte).toBe("20 m²");
    expect(calc("lambris", { matiere: "bois", colis: 1.5 }, ["surface"]).lignes[0]!.quantite).toBeNull();
  });
});

describe("menuiserie : conversations sans IA", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question, la liste sort", () => {
    const t = jouer(["3 fenêtres PVC oscillo-battantes 2 vantaux de 120 cm de large et 135 cm de haut"]);
    expect(t.question).toBeNull();
    expect(t.refus).toEqual([]);
    expect(t.liste.lignes).toHaveLength(1);
    expect(t.liste.lignes[0]!.designation).toBe("Fenêtre PVC oscillo-battante, 2 vantaux, 120 × 135 cm (largeur × hauteur)");
    expect(t.liste.lignes[0]!.texte).toBe("3 pièces");
  });

  it("l'artisan pressé, à l'intérieur : blocs-portes, plinthes en barres, parquet au colis", () => {
    const portes = jouer(["3 blocs-portes de 83 poussant droit cloison de 72 mm"]);
    expect(portes.question).toBeNull();
    expect(portes.liste.lignes[0]!.texte).toBe("3 pièces");
    const p = jouer(["40 m de plinthes médium en barres de 2,40 m"]);
    expect(p.question).toBeNull();
    // 40 ÷ 2,40 = 16,67 → 17.
    expect(p.liste.lignes[0]!.texte).toBe("17 barres de 2,4 m");
    const s = jouer(["35 m² de parquet contrecollé, colis de 2,22 m², avec sous-couche"]);
    expect(s.question).toBeNull();
    expect(s.liste.lignes.map((l) => l.texte)).toEqual(["16 colis de 2,22 m²", "35 m²"]);
  });

  it("l'artisan perdu est guidé une question à la fois, et « je ne sais pas » ne bloque pas", () => {
    let t = jouer(["bonjour, j'ai de la menuiserie à faire chez un client"]);
    expect(t.question?.texte).toBe("Qu'est-ce que tu as à poser en menuiserie ?");
    expect(t.question?.boutons).toContain("Porte intérieure");
    t = dire(t.fiche, "Porte intérieure");
    const posees: string[] = [];
    const reponses: [RegExp, string][] = [[/bloc-porte complet/, "Bloc-porte complet"], [/largeur de porte/, "83"], [/Poussant droit ou/, "Poussant gauche"], [/cloison/, "Je ne sais pas"], [/Combien de portes/, "4"]];
    for (let i = 0; i < 10 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([q]) => q.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(t.question).toBeNull();
    expect(posees).toHaveLength(5);
    expect(new Set(posees).size).toBe(5);
    expect(t.liste.lignes[0]!.designation).toBe("Bloc-porte intérieur, largeur de vantail 83 cm, poussant gauche, épaisseur de cloison à préciser");
    expect(t.liste.lignes[0]!.texte).toBe("4 pièces");
  });

  it("l'artisan perdu, des fenêtres : une cote dite en mètres est convertie, un fixe ne demande pas les vantaux", () => {
    let t = jouer(["j'ai des fenêtres à changer"]);
    const posees: string[] = [];
    const reponses: [RegExp, string][] = [[/matière/, "PVC"], [/ouverture/, "Fixe"], [/largeur/, "1,20 m"], [/hauteur/, "60"], [/Combien de fenêtres/, "2"]];
    for (let i = 0; i < 10 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([q]) => q.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(posees).toHaveLength(5);
    expect(t.liste.lignes[0]!.designation).toBe("Fenêtre PVC fixe, 120 × 60 cm (largeur × hauteur)");
    expect(t.liste.lignes[0]!.texte).toBe("2 pièces");
  });

  it("« fenêtre de toit » n'est jamais prise pour une fenêtre de façade ; une porte-fenêtre n'ouvre pas aussi une fenêtre", () => {
    for (const p of ["une fenêtre de toit à changer", "2 fenêtres de toit en bois", "pose de 3 fenêtres de toit 78 par 98"]) expect(jouer([p]).fiche.ouvrages, p).toEqual([]);
    const pf = jouer(["2 portes-fenêtres alu à la française 2 vantaux, 140 cm de large, 215 cm de haut"]);
    expect(pf.fiche.ouvrages.map((o) => o.ouvrage)).toEqual(["porte-fenetre"]);
    expect(pf.liste.lignes[0]!.texte).toBe("2 pièces");
    expect(jouer(["1 pf pvc à changer"]).fiche.ouvrages.map((o) => o.ouvrage)).toEqual(["porte-fenetre"]);
    expect(jouer(["12 m d'habillage de fenêtre PVC cornière en barres de 3 m"]).fiche.ouvrages.map((o) => o.ouvrage)).toEqual(["habillage"]);
  });

  it("une cote dite sans unité n'est jamais prise pour un nombre de fenêtres", () => {
    const t = jouer(["une fenêtre pvc 120 par 135"]);
    // « 120 par 135 » : largeur et hauteur, parce que les deux tiennent dans les bornes des cotes ; jamais un nombre de fenêtres.
    expect(t.fiche.ouvrages[0]!.donnees).toMatchObject({ matiere: "pvc", largeur: 120, hauteur: 135 });
    const b = jouer(["bloc-porte 204 par 83 poussant gauche"]);
    expect(b.fiche.ouvrages[0]!.donnees).toEqual({ type: "bloc", largeur: "83", sens: "poussant-gauche", hauteur: "204" });
  });

  it("une valeur hors du vraisemblable se confirme (des millimètres donnés pour des centimètres)", () => {
    let t = jouer(["j'ai des fenêtres à changer", "PVC", "Fixe", "1200"]);
    expect(t.question?.texte).toMatch(/1200 cm, c'est inhabituel/);
    t = dire(t.fiche, "Non, je corrige");
    expect(t.question?.texte).toMatch(/largeur/);
  });
});

describe("menuiserie : le contrat commun des packs", () => {
  const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|velux|legrand|weber|lapeyre|k-?line|quick-?step|panaget|jeld-?wen|soudal|illbruck|fischer|bostik|sika|tarkett|gerflor|somfy|bubendorff)\b/i;

  it("mots sans accent, questions courtes finissant par « ? », choix avec leurs mots, 3 rappels au plus", () => {
    expect(PACK_MENUISERIE.ouvrages.length).toBeGreaterThanOrEqual(6);
    expect(PACK_MENUISERIE.ouvrages.length).toBeLessThanOrEqual(10);
    expect(PACK_MENUISERIE.lexique.length).toBeGreaterThanOrEqual(12);
    expect(PACK_MENUISERIE.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(PACK_MENUISERIE.ouvrages.map((o) => o.id)).size).toBe(PACK_MENUISERIE.ouvrages.length);
    const vus = new Map<string, string>();
    for (const o of PACK_MENUISERIE.ouvrages) {
      for (const m of o.mots) {
        expect(m, o.id).toBe(sansAccent(m));
        // « fenêtre » et « porte » seuls ne déclenchent rien (fenêtre de toit, porte de garage…).
        expect(["fenetre", "fenetres", "porte", "portes", "baie", "habillage", "corniere"], o.id).not.toContain(m);
        expect(vus.get(m) === undefined || vus.get(m) === o.id, `« ${m} » : ${vus.get(m)} et ${o.id}`).toBe(true);
        vus.set(m, o.id);
      }
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      const obligatoires = o.champs.filter((c) => !c.facultatif);
      expect(obligatoires.length, o.id).toBeGreaterThanOrEqual(3);
      expect(obligatoires.length, o.id).toBeLessThanOrEqual(6);
      for (const c of o.champs) {
        const ou = `${o.id}.${c.cle}`;
        expect(c.question.trim().endsWith("?"), `${ou} : ${c.question}`).toBe(true);
        expect(c.question.length, ou).toBeLessThanOrEqual(110);
        expect(c.question, ou).not.toMatch(/quelle quantit/i);
        for (const m of c.mots ?? []) expect(m, ou).toBe(sansAccent(m));
        if (c.type === "choix") {
          expect((c.choix ?? []).length, ou).toBeGreaterThanOrEqual(2);
          expect((c.choix ?? []).length, ou).toBeLessThanOrEqual(5);
          for (const x of c.choix ?? []) {
            expect(x.mots.length, `${ou}=${x.valeur}`).toBeGreaterThan(0);
            for (const m of x.mots) expect(m, `${ou}=${x.valeur}`).toBe(sansAccent(m));
          }
        } else expect(c.unite, ou).toBeDefined();
      }
      for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${o.id} : dépend de ${d}`).toBe("nombre");
    }
  });

  it("sans donnée : aucune quantité, ni marque, ni « undefined », ni norme citée", () => {
    for (const o of PACK_MENUISERIE.ouvrages) {
      const l = calc(o.id, {}, o.champs.map((c) => c.cle));
      expect(l.lignes.length, o.id).toBeGreaterThan(0);
      for (const x of l.lignes) {
        const texte = `${x.designation} | ${x.texte} | ${x.calcul} | ${x.aPreciser ?? ""}`;
        expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, o.id).not.toMatch(MARQUES);
        expect(x.quantite, `${o.id} : ${x.designation}`).toBeNull();
      }
      expect(l.rappels.length, o.id).toBeLessThanOrEqual(3);
      for (const r of l.rappels) expect(r, o.id).not.toMatch(/DTU|norme|obligatoire|il faut|lot|forfait/i);
    }
  });

  it("chaque choix donne une liste propre : une quantité entière positive, une unité de vente réelle", () => {
    for (const o of PACK_MENUISERIE.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      for (const v of choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })))) {
        const donnees: D = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        for (const x of calc(o.id, donnees).lignes) {
          const ou = `${o.id} ${JSON.stringify(v)} : ${x.designation}`;
          expect(`${x.designation} ${x.texte} ${x.calcul} ${x.aPreciser ?? ""}`, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(`${x.designation} ${x.texte}`, ou).not.toMatch(MARQUES);
          expect(`${x.designation} ${x.texte}`, ou).not.toMatch(/\b(?:lot|forfait|ensemble)\b/i);
          expect(Number.isInteger(x.quantite), ou).toBe(true);
          expect(x.quantite, ou).toBeGreaterThan(0);
        }
      }
    }
  });

  it("le lexique ramène les fautes et les abréviations au mot du métier, sans perdre d'information", () => {
    const t = jouer(["20 m² de frisette pin en bottes de 1,5 m²"]);
    expect(t.fiche.ouvrages[0]).toMatchObject({ ouvrage: "lambris", donnees: { matiere: "bois", surface: 20, colis: 1.5 } });
    // 20 ÷ 1,5 = 13,33 → 14.
    expect(t.liste.lignes[0]!.texte).toBe("14 colis de 1,5 m²");
    const p = jouer(["25 m de plintes en medium, la barre de 2 m"]);
    expect(p.fiche.ouvrages[0]).toMatchObject({ ouvrage: "plinthes", donnees: { matiere: "mdf", longueur: 25, barre: 2 } });
    // 25 ÷ 2 = 12,5 → 13.
    expect(p.liste.lignes[0]!.texte).toBe("13 barres de 2 m");
    for (const l of PACK_MENUISERIE.lexique) for (const f of l.formes) expect(sansAccent(f).length, f).toBeGreaterThan(1);
  });
});

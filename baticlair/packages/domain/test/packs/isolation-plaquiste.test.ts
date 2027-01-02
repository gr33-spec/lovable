import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_ISOLATION_PLAQUISTE } from "../../src/packs/isolation-plaquiste/pack.js";

const P = [PACK_ISOLATION_PLAQUISTE];
const ID = PACK_ISOLATION_PLAQUISTE.id;

function calc(ouvrage: string, donnees: Record<string, number | string>, inconnus: string[] = []): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  fiche.ouvrages.push({ n: 1, pack: ID, ouvrage, donnees, inconnus, confirmes: [] });
  return calculerLaListe(P, fiche);
}
const ligne = (l: ListeDePacks, mot: RegExp): LigneDeListe | undefined => l.lignes.find((x) => mot.test(x.designation));
const dire = (fiche: FichePacks, message: string): TourDePack => appliquerLeTour(P, fiche, message, lireSansIa(P, fiche, message) ?? remplirParLeCode(P, fiche, message));

describe("cloison sur ossature métallique", () => {
  it("10 m en 2,50 m de haut, ossature de 48, entraxe 60, 2 pans", () => {
    const l = calc("cloison", { longueur: 10, hauteur: 2.5, largeur: "48", entraxe: 60, pans: 2 });
    expect(l.enAttente).toEqual([]);
    // Plaques debout : 2 faces × 10 m ÷ 1,20 m = 16,67 → 17 plaques de 2,50 m (mur de 2,50 m).
    const plaques = ligne(l, /^Plaque de plâtre BA13, 1,20 × 2,50 m$/);
    expect(plaques?.texte).toBe("17 plaques");
    expect(plaques?.calcul).toBe("2 faces × 10 m de mur ÷ 1,20 m de large = 16,67 plaques ; → 17 plaques");
    expect(plaques?.aPreciser).toBeUndefined();
    // Rails haut et bas : 2 × 10 = 20 m ÷ 3 m = 6,67 → 7 barres.
    expect(ligne(l, /^Rail métallique de 48 mm$/)?.texte).toBe("7 barres de 3 m");
    // Montants : 10 ÷ 0,60 = 16,67 → 17, + 1 par pan (2) = 19.
    const montants = ligne(l, /^Montant métallique de 48 mm, pour une hauteur de 2,50 m$/);
    expect(montants?.quantite).toBe(19);
    expect(montants?.aPreciser).toBe("Longueur des montants : à préciser avec ton négoce");
    // Pas de laine dite : aucune ligne d'isolant, c'est rappelé.
    expect(ligne(l, /^Isolant/)).toBeUndefined();
    expect(l.lignes).toHaveLength(3);
    expect(l.rappels.join(" ")).toMatch(/Quantités nettes/);
    expect(l.rappels.join(" ")).toMatch(/Vis, bande à joint et enduit/);
    expect(l.rappels.length).toBeLessThanOrEqual(3);
  });

  it("7,20 m en 2,70 m, ossature de 70, entraxe 40, double peau, laine, 10 % de chute", () => {
    const l = calc("cloison", { longueur: 7.2, hauteur: 2.7, largeur: "70", entraxe: 40, pans: 1, isolant: "oui", parement: "double", type_plaque: "hydrofuge", marge: 10 });
    // 2 faces × 2 plaques × 7,2 ÷ 1,2 = 24 ; + 10 % = 26,4 → 27. La longueur de plaque n'est pas dite : à préciser.
    const plaques = ligne(l, /^Plaque de plâtre BA13 hydrofuge, largeur 1,20 m, pour une hauteur de 2,70 m$/);
    expect(plaques?.quantite).toBe(27);
    expect(plaques?.aPreciser).toMatch(/^Longueur des plaques : à préciser avec ton négoce$/);
    expect(plaques?.calcul).toMatch(/\+ 10 % de perte/);
    // Rails : 14,4 m + 10 % = 15,84 ÷ 3 → 6 barres.
    expect(ligne(l, /^Rail métallique de 70 mm$/)?.texte).toBe("6 barres de 3 m");
    // Montants : 7,2 ÷ 0,40 = 18, + 1 pan = 19 (un compte : pas de marge).
    expect(ligne(l, /^Montant métallique de 70 mm/)?.quantite).toBe(19);
    // Laine : 7,2 × 2,7 = 19,44 m² + 10 % = 21,38 → 22 m², conditionnement à préciser.
    const laine = ligne(l, /^Isolant en laine pour cloison sur ossature de 70 mm$/);
    expect(laine?.texte).toBe("22 m²");
    expect(laine?.aPreciser).toMatch(/conditionnement/);
    expect(l.rappels.join(" ")).not.toMatch(/Quantités nettes/);
  });

  it("la longueur de plaque dite est gardée ; un mur de plus de 3 m ne se compte pas en plaques", () => {
    // 6 m en 2,55 m avec des plaques de 2,60 m : 2 × 6 ÷ 1,2 = 10.
    const dite = calc("cloison", { longueur: 6, hauteur: 2.55, largeur: "48", entraxe: 60, pans: 1, longueur_plaque: "2.6" });
    expect(ligne(dite, /^Plaque de plâtre BA13, 1,20 × 2,60 m$/)?.quantite).toBe(10);
    // 5 m en 3,20 m : 2 × 5 × 3,2 = 32 m², format à préciser (jamais un nombre de plaques deviné).
    const haut = calc("cloison", { longueur: 5, hauteur: 3.2, largeur: "48", entraxe: 60, pans: 1 });
    const plaques = ligne(haut, /^Plaque de plâtre BA13$/);
    expect(plaques?.texte).toBe("32 m²");
    expect(plaques?.aPreciser).toMatch(/Format des plaques/);
    // Des plaques de 2,50 m dites pour un mur de 2,70 m : même prudence.
    const court = calc("cloison", { longueur: 5, hauteur: 2.7, largeur: "48", entraxe: 60, pans: 1, longueur_plaque: "2.5" });
    expect(ligne(court, /^Plaque de plâtre BA13$/)?.texte).toBe("27 m²");
  });

  it("l'artisan ne sait pas l'entraxe ni la hauteur : les lignes sortent sans quantité, rien n'est supposé", () => {
    const l = calc("cloison", { longueur: 10, largeur: "48", pans: 1 }, ["entraxe", "hauteur"]);
    expect(ligne(l, /^Montant/)?.quantite).toBeNull();
    expect(ligne(l, /^Montant/)?.designation).toBe("Montant métallique de 48 mm, hauteur à préciser");
    expect(ligne(l, /^Montant/)?.aPreciser).toMatch(/il manque : entraxe des montants/);
    expect(ligne(l, /^Plaque/)?.quantite).toBeNull();
    // Les rails ne dépendent que de la longueur : 20 m → 7 barres.
    expect(ligne(l, /^Rail/)?.texte).toBe("7 barres de 3 m");
  });
});

describe("doublage de mur", () => {
  it("collé : 12 m de mur en 2,50 m, isolant de 80 mm", () => {
    const l = calc("doublage", { pose: "colle", longueur: 12, hauteur: 2.5, epaisseur: 80 });
    expect(l.enAttente).toEqual([]);
    // 12 m ÷ 1,20 m = 10 panneaux de 2,50 m.
    const p = ligne(l, /^Complexe de doublage à coller, plaque de plâtre \+ isolant 80 mm, 1,20 × 2,50 m$/);
    expect(p?.texte).toBe("10 panneaux");
    expect(p?.aPreciser).toBe("Nature de l'isolant : à préciser avec ton négoce");
    expect(l.lignes).toHaveLength(1);
    expect(l.rappels.join(" ")).toMatch(/Mortier adhésif/);
  });

  it("collé, isolant dit : la désignation est complète", () => {
    // 5 m ÷ 1,2 = 4,17 → 5 panneaux.
    const l = calc("doublage", { pose: "colle", longueur: 5, hauteur: 2.4, epaisseur: 100, isolant_complexe: "polystyrene" });
    const p = ligne(l, /^Complexe de doublage à coller, plaque de plâtre \+ isolant polystyrène 100 mm, 1,20 × 2,50 m$/);
    expect(p?.texte).toBe("5 panneaux");
    expect(p?.aPreciser).toBeUndefined();
  });

  it("sur montants et rails : 9 m en 2,50 m, entraxe 60, 3 pans, 100 mm de laine", () => {
    const l = calc("doublage", { pose: "ossature", longueur: 9, hauteur: 2.5, ossature: "montants", entraxe: 60, pans: 3, isolant: 100 });
    expect(l.enAttente).toEqual([]);
    // Plaques, une face : 9 ÷ 1,2 = 7,5 → 8.
    expect(ligne(l, /^Plaque de plâtre BA13, 1,20 × 2,50 m$/)?.texte).toBe("8 plaques");
    // Rails : 18 m ÷ 3 = 6 barres.
    expect(ligne(l, /^Rail métallique de 48 mm$/)?.texte).toBe("6 barres de 3 m");
    // Montants : 9 ÷ 0,6 = 15, + 3 pans = 18.
    expect(ligne(l, /^Montant métallique de 48 mm, pour une hauteur de 2,50 m$/)?.quantite).toBe(18);
    // Laine : 9 × 2,5 = 22,5 → 23 m².
    expect(ligne(l, /^Isolant en laine derrière doublage, épaisseur 100 mm$/)?.texte).toBe("23 m²");
    expect(l.lignes).toHaveLength(4);
  });

  it("sur fourrures et lisses : 6 m en 2,40 m, entraxe 60, 1 pan", () => {
    const l = calc("doublage", { pose: "ossature", longueur: 6, hauteur: 2.4, ossature: "fourrures", entraxe: 60, pans: 1 });
    // Plaques : 6 ÷ 1,2 = 5 ; lisses : 12 m ÷ 3 = 4 barres ; fourrures : 6 ÷ 0,6 = 10, + 1 = 11.
    expect(ligne(l, /^Plaque de plâtre BA13, 1,20 × 2,50 m$/)?.texte).toBe("5 plaques");
    expect(ligne(l, /^Lisse métallique pour fourrures/)?.texte).toBe("4 barres de 3 m");
    expect(ligne(l, /^Fourrure métallique verticale, pour une hauteur de 2,40 m$/)?.quantite).toBe(11);
    expect(ligne(l, /^Rail|^Montant|^Isolant/)).toBeUndefined();
  });

  it("l'artisan ne sait pas : la pose inconnue donne une ligne au m² à préciser, la hauteur inconnue aucune quantité", () => {
    // 12 × 2,5 = 30 m².
    const pose = calc("doublage", { longueur: 12, hauteur: 2.5 }, ["pose"]);
    expect(pose.lignes).toHaveLength(1);
    expect(pose.lignes[0]!.texte).toBe("30 m²");
    expect(pose.lignes[0]!.aPreciser).toMatch(/Pose \(collé ou sur ossature\)/);
    const haut = calc("doublage", { pose: "colle", longueur: 12 }, ["hauteur", "epaisseur"]);
    expect(haut.lignes).toHaveLength(1);
    expect(haut.lignes[0]!.quantite).toBeNull();
    expect(haut.lignes[0]!.designation).toMatch(/isolant épaisseur à préciser/);
    const ossature = calc("doublage", { pose: "ossature", longueur: 9, hauteur: 2.5 }, ["ossature", "entraxe", "pans"]);
    // L'ossature n'est pas choisie : seule la longueur haut et bas est sûre (18 m → 6 barres), le reste à préciser.
    expect(ligne(ossature, /^Ossature métallique du doublage/)?.aPreciser).toMatch(/Type d'ossature/);
    expect(ligne(ossature, /^Montant|^Fourrure/)).toBeUndefined();
  });
});

describe("plafond sur fourrures", () => {
  it("5 m dans le sens des fourrures × 4 m, entraxe 60", () => {
    const l = calc("plafond", { longueur: 5, largeur: 4, entraxe: 60 });
    expect(l.enAttente).toEqual([]);
    // Plaques : 20 m² ÷ 3 m² = 6,67 → 7.
    expect(ligne(l, /^Plaque de plâtre BA13, 1,20 × 2,50 m$/)?.texte).toBe("7 plaques");
    // Fourrures : 4 ÷ 0,6 = 6,67 → 7, + 1 = 8 lignes de 5 m = 40 m ÷ 3 = 13,33 → 14 barres.
    const f = ligne(l, /^Fourrure métallique de plafond$/);
    expect(f?.texte).toBe("14 barres de 3 m");
    expect(f?.calcul).toMatch(/8 lignes de 5 m = 40 m ; → 14 barres de 3 m/);
    // L'écart entre suspentes n'est pas dit : la ligne est là, sans quantité.
    expect(ligne(l, /^Suspente/)?.quantite).toBeNull();
    expect(ligne(l, /^Suspente/)?.texte).toBe("Quantité à préciser avec ton négoce");
    expect(ligne(l, /^Cornière/)).toBeUndefined();
    expect(l.rappels.join(" ")).toMatch(/Cornière de rive en périphérie/);
  });

  it("suspentes tous les 120 cm et cornière de rive dites", () => {
    const l = calc("plafond", { longueur: 5, largeur: 4, entraxe: 60, suspentes: 120, rive: "oui" });
    // 8 lignes × (5 ÷ 1,2 = 4,17 → 5, + 1 = 6) = 48 suspentes.
    expect(ligne(l, /^Suspente pour fourrure de plafond$/)?.quantite).toBe(48);
    // Tour : 2 × (5 + 4) = 18 m ÷ 3 = 6 barres.
    expect(ligne(l, /^Cornière de rive pour plafond$/)?.texte).toBe("6 barres de 3 m");
  });

  it("6 × 3,60 m, entraxe 50, plaques de 3 m, 5 % de chute", () => {
    const l = calc("plafond", { longueur: 6, largeur: 3.6, entraxe: 50, longueur_plaque: "3", marge: 5 });
    // Plaques : 21,6 ÷ 3,6 = 6 ; + 5 % = 6,3 → 7.
    expect(ligne(l, /^Plaque de plâtre BA13, 1,20 × 3,00 m$/)?.texte).toBe("7 plaques");
    // Fourrures : 3,6 ÷ 0,5 = 7,2 → 8, + 1 = 9 lignes × 6 m = 54 m ; + 5 % = 56,7 ÷ 3 = 18,9 → 19 barres.
    expect(ligne(l, /^Fourrure/)?.texte).toBe("19 barres de 3 m");
  });

  it("l'artisan ne sait pas l'entraxe : les plaques sortent, les fourrures restent sans quantité", () => {
    const l = calc("plafond", { longueur: 5, largeur: 4 }, ["entraxe"]);
    expect(ligne(l, /^Plaque/)?.texte).toBe("7 plaques");
    expect(ligne(l, /^Fourrure/)?.quantite).toBeNull();
    expect(ligne(l, /^Fourrure/)?.aPreciser).toMatch(/il manque : entraxe des fourrures/);
  });
});

describe("isolation des combles perdus", () => {
  it("en rouleaux : 80 m² de laine de verre de 200 mm, au m² tant que le rouleau n'est pas dit", () => {
    const l = calc("combles-perdus", { surface: 80, technique: "rouleaux", matiere: "verre", epaisseur: 200 });
    expect(l.enAttente).toEqual([]);
    const i = ligne(l, /^Isolant laine de verre pour combles perdus, épaisseur 200 mm$/);
    expect(i?.texte).toBe("80 m²");
    expect(i?.aPreciser).toMatch(/conditionnement \(surface d'un rouleau ou d'un paquet\)/);
    expect(l.lignes).toHaveLength(1);
  });

  it("en rouleaux de 5,4 m², deux couches croisées 200 + 100", () => {
    const l = calc("combles-perdus", { surface: 80, technique: "rouleaux", matiere: "roche", epaisseur: 200, epaisseur2: 100, rouleau: 5.4 });
    // 80 ÷ 5,4 = 14,81 → 15 rouleaux, pour chaque couche.
    expect(ligne(l, /^Isolant laine de roche pour combles perdus, épaisseur 200 mm$/)?.texte).toBe("15 rouleaux ou paquets de 5,4 m²");
    expect(ligne(l, /deuxième couche, épaisseur 100 mm$/)?.texte).toBe("15 rouleaux ou paquets de 5,4 m²");
    expect(l.lignes).toHaveLength(2);
  });

  it("soufflé : 120 m² d'ouate pour R = 7, au m² ; en sacs seulement si l'artisan dit ce que couvre un sac", () => {
    const l = calc("combles-perdus", { surface: 120, technique: "souffle", matiere: "ouate", resistance: 7 });
    const i = ligne(l, /^Isolant ouate de cellulose à souffler pour combles perdus, résistance thermique R = 7$/);
    expect(i?.texte).toBe("120 m²");
    expect(i?.aPreciser).toMatch(/Nombre de sacs, selon la fiche du produit/);
    // 120 ÷ 8,5 m² par sac = 14,12 → 15 sacs.
    const sacs = calc("combles-perdus", { surface: 120, technique: "souffle", matiere: "ouate", resistance: 7, sac: 8.5 });
    expect(sacs.lignes).toHaveLength(1);
    expect(sacs.lignes[0]!.texte).toBe("15 sacs");
    expect(sacs.lignes[0]!.calcul).toBe("120 m² ÷ 8,5 m² couverts par sac = 14,12 sacs ; → 15 sacs");
  });

  it("l'artisan ne sait pas : sans technique, une ligne au m² à préciser ; sans surface, aucune quantité", () => {
    const technique = calc("combles-perdus", { surface: 60 }, ["technique", "matiere"]);
    expect(technique.lignes).toHaveLength(1);
    expect(technique.lignes[0]!.designation).toBe("Isolant matière à préciser pour combles perdus");
    expect(technique.lignes[0]!.texte).toBe("60 m²");
    const surface = calc("combles-perdus", { technique: "souffle", matiere: "verre" }, ["surface", "resistance"]);
    expect(surface.lignes).toHaveLength(1);
    expect(surface.lignes[0]!.quantite).toBeNull();
    expect(surface.lignes[0]!.designation).toMatch(/résistance thermique à préciser$/);
  });
});

describe("isolation des rampants", () => {
  it("45 m² de laine de roche de 160 mm, 10 % de chute", () => {
    const l = calc("rampants", { surface: 45, matiere: "roche", epaisseur: 160, marge: 10 });
    // 45 + 10 % = 49,5 → 50 m².
    expect(ligne(l, /^Isolant laine de roche pour rampants, épaisseur 160 mm$/)?.texte).toBe("50 m²");
    expect(l.rappels.join(" ")).toMatch(/Suspentes et fourrures sous rampants/);
  });

  it("en rouleaux de 3,24 m²", () => {
    // 45 ÷ 3,24 = 13,89 → 14.
    const l = calc("rampants", { surface: 45, matiere: "bois", epaisseur: 145, rouleau: 3.24 });
    expect(ligne(l, /^Isolant fibre de bois pour rampants, épaisseur 145 mm$/)?.texte).toBe("14 rouleaux ou paquets de 3,24 m²");
  });

  it("l'artisan ne sait pas l'épaisseur : elle reste à préciser, la surface dite est gardée ; sans surface, rien", () => {
    const l = calc("rampants", { surface: 45, matiere: "verre" }, ["epaisseur"]);
    expect(l.lignes[0]!.designation).toBe("Isolant laine de verre pour rampants, épaisseur à préciser");
    expect(l.lignes[0]!.texte).toBe("45 m²");
    expect(calc("rampants", {}, ["surface", "matiere", "epaisseur"]).lignes[0]!.quantite).toBeNull();
  });
});

describe("pare-vapeur", () => {
  it("60 m², rouleau non dit : au m², conditionnement à préciser", () => {
    const l = calc("pare-vapeur", { surface: 60 });
    expect(ligne(l, /^Membrane pare-vapeur$/)?.texte).toBe("60 m²");
    expect(ligne(l, /^Membrane/)?.aPreciser).toMatch(/Conditionnement \(surface d'un rouleau\)/);
    expect(l.rappels.join(" ")).toMatch(/Recouvrements entre lés/);
  });

  it("frein-vapeur en rouleaux de 75 m², 10 % de recouvrement", () => {
    // 100 + 10 % = 110 ÷ 75 = 1,47 → 2 rouleaux.
    const l = calc("pare-vapeur", { surface: 100, type: "frein-vapeur", rouleau: 75, marge: 10 });
    expect(ligne(l, /^Membrane frein-vapeur$/)?.texte).toBe("2 rouleaux de 75 m²");
    // 60 + 10 % = 66 → 1 rouleau.
    expect(calc("pare-vapeur", { surface: 60, rouleau: 75, marge: 10 }).lignes[0]!.texte).toBe("1 rouleau de 75 m²");
  });

  it("l'artisan ne sait pas la surface : aucune quantité", () => {
    const l = calc("pare-vapeur", {}, ["surface"]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.quantite).toBeNull();
  });
});

describe("plusieurs ouvrages sur une même fiche", () => {
  it("les mêmes plaques, rails et montants d'une cloison et d'un doublage s'additionnent avant l'arrondi", () => {
    const fiche = ficheVide();
    fiche.ouvrages.push({ n: 1, pack: ID, ouvrage: "cloison", donnees: { longueur: 3, hauteur: 2.5, largeur: "48", entraxe: 60, pans: 1 }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 2, pack: ID, ouvrage: "doublage", donnees: { pose: "ossature", longueur: 4, hauteur: 2.5, ossature: "montants", entraxe: 60, pans: 1 }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 3, pack: ID, ouvrage: "plafond", donnees: { longueur: 5, largeur: 4, entraxe: 60 }, inconnus: [], confirmes: [] });
    const l = calculerLaListe(P, fiche);
    // Plaques : cloison 2 × 3 ÷ 1,2 = 5 ; doublage 4 ÷ 1,2 = 3,33 ; plafond 20 ÷ 3 = 6,67 ; total 15 → 15 plaques.
    const plaques = l.lignes.filter((x) => /^Plaque/.test(x.designation));
    expect(plaques).toHaveLength(1);
    expect(plaques[0]!.texte).toBe("15 plaques");
    expect(plaques[0]!.ouvrages).toEqual([1, 2, 3]);
    // Rails : 6 m + 8 m = 14 m ÷ 3 = 4,67 → 5 barres (et non 2 + 3).
    expect(ligne(l, /^Rail/)?.texte).toBe("5 barres de 3 m");
    // Montants : (5 + 1) + (4 ÷ 0,6 = 6,67 → 7, + 1) = 14.
    expect(ligne(l, /^Montant/)?.quantite).toBe(14);
    expect(l.rappels.filter((r) => /Quantités nettes/.test(r))).toHaveLength(1);
  });
});

describe("conversations sans IA", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question, la liste sort", () => {
    const t = dire(ficheVide(), "cloison placo de 10 m de long, 2,50 m de haut, en 48, entraxe 60 cm, 2 pans");
    expect(t.refus).toEqual([]);
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ longueur: 10, hauteur: 2.5, largeur: "48", entraxe: 60, pans: 2 });
    expect(t.question).toBeNull();
    expect(ligne(t.liste, /^Plaque de plâtre BA13, 1,20 × 2,50 m$/)?.texte).toBe("17 plaques");
    expect(ligne(t.liste, /^Rail/)?.texte).toBe("7 barres de 3 m");
    expect(ligne(t.liste, /^Montant/)?.quantite).toBe(19);
    expect(t.reponse).toMatch(/Ta liste est prête : 3 lignes/);
  });

  it("l'artisan perdu est guidé une question à la fois pour ses combles, et « je ne sais pas » ne bloque pas", () => {
    let t = dire(ficheVide(), "j'ai des combles à isoler");
    expect(t.fiche.ouvrages[0]!.ouvrage).toBe("combles-perdus");
    const posees: string[] = [];
    const reponses: [RegExp, string][] = [[/surface de combles/, "80"], [/rouleaux à dérouler, ou en soufflé/, "Soufflé"], [/Quel isolant/, "Laine de verre"], [/résistance thermique/, "Je ne sais pas"]];
    for (let i = 0; i < 8 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([q]) => q.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(t.question).toBeNull();
    expect(posees).toHaveLength(4);
    expect(new Set(posees).size).toBe(4);
    expect(t.liste.lignes).toHaveLength(1);
    expect(t.liste.lignes[0]!.designation).toBe("Isolant laine de verre à souffler pour combles perdus, résistance thermique à préciser");
    expect(t.liste.lignes[0]!.texte).toBe("80 m²");
  });

  it("l'artisan perdu sur un doublage : la pose d'abord, puis seulement les questions de cette pose", () => {
    let t = dire(ficheVide(), "j'ai un doublage à faire");
    expect(t.question?.texte).toMatch(/tu le colles ou tu le montes sur ossature/);
    expect(t.question?.boutons).toEqual(["Collé", "Sur ossature", "Je ne sais pas"]);
    t = dire(t.fiche, "Collé");
    expect(t.question?.texte).toMatch(/longueur de mur à doubler/);
    t = dire(t.fiche, "12 m");
    expect(t.question?.texte).toMatch(/hauteur sous plafond/);
    t = dire(t.fiche, "2,50");
    expect(t.question?.texte).toMatch(/épaisseur d'isolant sur ton complexe/);
    t = dire(t.fiche, "8 cm");
    expect(t.question).toBeNull();
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ pose: "colle", longueur: 12, hauteur: 2.5, epaisseur: 80 });
    expect(t.liste.lignes[0]!.texte).toBe("10 panneaux");
  });

  it("le jargon dicté est compris : « placo », « HSP », « entre axe », « faux plafond BA 13 »", () => {
    const t = dire(ficheVide(), "faux plafond ba 13, 5 m de long, 4 m de large, entre axe 60 cm");
    expect(t.fiche.ouvrages[0]!.ouvrage).toBe("plafond");
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ longueur: 5, largeur: 4, entraxe: 60, epaisseur_plaque: "ba13" });
    expect(t.question).toBeNull();
    const u = dire(ficheVide(), "cloison en placo 72/48, 4 m de long, hsp 2,60 m, entraxe 40 cm, 1 pan");
    expect(u.fiche.ouvrages[0]!.donnees).toEqual({ longueur: 4, hauteur: 2.6, largeur: "48", entraxe: 40, pans: 1 });
  });
});

describe("le contrat commun, appliqué au pack", () => {
  const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|siniat|ursa|rockwool|velux|legrand|schneider|hager|weber|parexlanko|lafarge|vicat|geberit|grohe|nicoll|wavin|somfy|tollens|zolpan|dulux|ripolin|vmzinc|rheinzink|wurth|spit|fischer|simpson|sika|bostik|tarkett|gerflor|soprema|siplast|atlantic|thermor|wago|rehau|comap|pam|bubendorff|k-?line|lapeyre|placomix|optima|stil|prégy|pregy|placomur|doublissimo|comblissimo|f530)\b/i;
  const INTERDITS = /\b(?:lot|forfait|ensemble|obligatoire|il faut|dtu|norme)\b/i;

  it("identifiants, mots sans accent, questions courtes finissant par « ? », choix avec leurs mots", () => {
    const p = PACK_ISOLATION_PLAQUISTE;
    expect(p.ouvrages.length).toBeGreaterThanOrEqual(6);
    expect(p.lexique.length).toBeGreaterThanOrEqual(12);
    expect(p.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(p.ouvrages.map((o) => o.id)).size).toBe(p.ouvrages.length);
    const motsVus = new Set<string>();
    for (const o of p.ouvrages) {
      for (const m of o.mots) {
        expect(m, o.id).toBe(sansAccent(m));
        expect(motsVus.has(m), `« ${m} » déclenche deux ouvrages`).toBe(false);
        motsVus.add(m);
      }
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      const obligatoires = o.champs.filter((c) => !c.facultatif && !c.si);
      expect(obligatoires.length, o.id).toBeLessThanOrEqual(6);
      for (const c of o.champs) {
        const ou = `${o.id}.${c.cle}`;
        expect(c.question.trim().endsWith("?"), ou).toBe(true);
        expect(c.question.length, ou).toBeLessThanOrEqual(110);
        expect(c.question, ou).not.toMatch(/quelle quantité/i);
        expect(`${c.question} ${c.libelle}`, ou).not.toMatch(MARQUES);
        for (const m of c.mots ?? []) expect(m, ou).toBe(sansAccent(m));
        if (c.type === "choix") {
          expect((c.choix ?? []).length, ou).toBeGreaterThanOrEqual(2);
          expect((c.choix ?? []).length, ou).toBeLessThanOrEqual(5);
          for (const x of c.choix ?? []) {
            expect(x.mots.length, `${ou}=${x.valeur}`).toBeGreaterThan(0);
            expect(x.libelle, `${ou}=${x.valeur}`).not.toMatch(MARQUES);
            for (const m of x.mots) expect(m, `${ou}=${x.valeur}`).toBe(sansAccent(m));
          }
        } else expect(c.unite, ou).toBeDefined();
      }
      for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${o.id} : dépend de ${d}`).toBe("nombre");
    }
  });

  it("sans rien de dit, aucune quantité ; aucune marque, aucun « undefined », aucun mot interdit", () => {
    for (const o of PACK_ISOLATION_PLAQUISTE.ouvrages) {
      const liste = calc(o.id, {}, o.champs.map((c) => c.cle));
      expect(liste.lignes.length, o.id).toBeGreaterThan(0);
      for (const l of liste.lignes) {
        const texte = `${l.designation} | ${l.texte} | ${l.calcul} | ${l.aPreciser ?? ""}`;
        expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, o.id).not.toMatch(MARQUES);
        expect(l.quantite, `${o.id} : ${l.designation}`).toBeNull();
      }
    }
  });

  it("chaque choix donne une liste propre : quantités entières positives, unités de vente réelles, 3 rappels au plus", () => {
    for (const o of PACK_ISOLATION_PLAQUISTE.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      const variantes = choix.length === 0 ? [{}] : choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })));
      for (const sansMarge of [false, true]) for (const v of variantes) {
        const donnees: Record<string, number | string> = {};
        for (const c of o.champs) {
          if (c.cle === "marge" && sansMarge) continue;
          donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        }
        const liste = calc(o.id, donnees);
        expect(liste.lignes.length, o.id).toBeGreaterThan(0);
        expect(liste.rappels.length, `${o.id} ${JSON.stringify(v)}`).toBeLessThanOrEqual(3);
        for (const r of liste.rappels) expect(r).not.toMatch(MARQUES);
        for (const r of liste.rappels) expect(r).not.toMatch(INTERDITS);
        for (const l of liste.lignes) {
          const ou = `${o.id} ${JSON.stringify(v)} : ${l.designation}`;
          const texte = `${l.designation} ${l.texte} ${l.calcul} ${l.aPreciser ?? ""}`;
          expect(texte, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(texte, ou).not.toMatch(MARQUES);
          expect(texte, ou).not.toMatch(INTERDITS);
          if (l.quantite !== null) {
            expect(Number.isInteger(l.quantite), ou).toBe(true);
            expect(l.quantite, ou).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("le lexique ne réécrit jamais un mot en un autre mot du pack, et ses formes sont de vraies variantes", () => {
    const mots = new Set(PACK_ISOLATION_PLAQUISTE.lexique.map((l) => sansAccent(l.mot)));
    for (const l of PACK_ISOLATION_PLAQUISTE.lexique) {
      expect(l.formes.length, l.mot).toBeGreaterThan(0);
      for (const f of l.formes) {
        expect(sansAccent(f), l.mot).not.toBe(sansAccent(l.mot));
        expect(mots.has(sansAccent(f)), `la forme « ${f} » est aussi un mot du lexique`).toBe(false);
      }
    }
    const formes = PACK_ISOLATION_PLAQUISTE.lexique.flatMap((l) => l.formes.map(sansAccent));
    expect(new Set(formes).size).toBe(formes.length);
  });
});

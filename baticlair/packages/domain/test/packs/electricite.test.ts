import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_ELECTRICITE } from "../../src/packs/electricite/pack.js";

const P = [PACK_ELECTRICITE];
type D = Record<string, number | string>;

/** Un ou plusieurs ouvrages posés sur une fiche vide, puis le calcul. `inconnus` : les champs « je ne sais pas ». */
function calcs(ouvrages: [string, D, string[]?][]): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  ouvrages.forEach(([ouvrage, donnees, inconnus], i) => fiche.ouvrages.push({ n: i + 1, pack: PACK_ELECTRICITE.id, ouvrage, donnees, inconnus: inconnus ?? [], confirmes: [] }));
  return calculerLaListe(P, fiche);
}
const calc = (ouvrage: string, donnees: D, inconnus: string[] = []): ListeDePacks => calcs([[ouvrage, donnees, inconnus]]);
const ligne = (l: ListeDePacks, mot: RegExp): LigneDeListe | undefined => l.lignes.find((x) => mot.test(x.designation));
const dire = (fiche: FichePacks, message: string): TourDePack => appliquerLeTour(P, fiche, message, lireSansIa(P, fiche, message) ?? remplirParLeCode(P, fiche, message));

describe("pack électricité : ce qu'un point contient × le nombre dit", () => {
  it("prises 16 A encastrées : une prise et une boîte par prise", () => {
    const l = calc("prise", { nombre: 12, pose: "seche" });
    // 12 prises dites → 12 prises ; 1 boîte par prise × 12 = 12 boîtes pour cloison sèche.
    expect(ligne(l, /^Prise de courant 2P\+T 16 A à encastrer$/)?.texte).toBe("12 pièces");
    expect(ligne(l, /^Boîte d'encastrement Ø 67 mm, 1 poste, pour cloison sèche$/)?.texte).toBe("12 pièces");
    expect(l.lignes).toHaveLength(2);
    // Gamme et teinte : jamais devinées.
    expect(ligne(l, /^Prise/)?.aPreciser).toMatch(/Gamme et teinte.*à préciser avec ton négoce/);
  });

  it("prises 16 A en saillie : aucune boîte d'encastrement", () => {
    const l = calc("prise", { nombre: 5, pose: "saillie" });
    // 5 prises dites → 5 prises en saillie, 0 boîte.
    expect(ligne(l, /^Prise de courant 2P\+T 16 A en saillie$/)?.texte).toBe("5 pièces");
    expect(l.lignes).toHaveLength(1);
  });

  it("prise : l'artisan ne sait pas combien → sans quantité ; pose inconnue → les boîtes ne sont pas comptées", () => {
    const l = calc("prise", {}, ["nombre", "pose"]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.designation).toBe("Prise de courant 2P+T 16 A, pose à préciser");
    expect(l.lignes[0]!.quantite).toBeNull();
    expect(l.lignes[0]!.etat).toBe("a_preciser");
    expect(l.rappels.join(" ")).toMatch(/boîtes d'encastrement ne sont pas comptées/);
  });

  it("prises spécialisées : le calibre dit par l'artisan, la boîte qui va avec", () => {
    const a = calc("prise-specialisee", { nombre: 2, appareil: "20", pose: "maconnerie" });
    // 2 prises 20 A dites → 2 prises, 2 boîtes à sceller.
    expect(ligne(a, /^Prise de courant 2P\+T 20 A à encastrer$/)?.quantite).toBe(2);
    expect(ligne(a, /^Boîte d'encastrement Ø 67 mm, 1 poste, à sceller \(maçonnerie\)$/)?.quantite).toBe(2);
    const b = calc("prise-specialisee", { nombre: 1, appareil: "sortie32", pose: "seche" });
    // 1 sortie de câble 32 A → 1 sortie, 1 boîte 32 A (modèle à préciser, pas la Ø 67 courante).
    expect(ligne(b, /^Sortie de câble 32 A à encastrer$/)?.texte).toBe("1 pièce");
    expect(ligne(b, /^Boîte d'encastrement pour appareillage 32 A, pour cloison sèche$/)?.texte).toBe("1 pièce");
    expect(ligne(b, /Ø 67/)).toBeUndefined();
    expect(ligne(b, /32 A, pour/)?.aPreciser).toMatch(/Diamètre et profondeur/);
    const c = calc("prise-specialisee", { nombre: 3, appareil: "32", pose: "saillie" });
    // 3 prises 32 A en saillie → 3 prises, aucune boîte.
    expect(ligne(c, /^Prise de courant 2P\+T 32 A en saillie$/)?.quantite).toBe(3);
    expect(c.lignes).toHaveLength(1);
  });

  it("Greg : une prise réfrigérateur est une prise 16 A, additionnée aux autres prises 16 A", () => {
    const l = calcs([["prise", { nombre: 12, pose: "seche" }], ["prise-specialisee", { nombre: 1, appareil: "16", pose: "seche" }]]);
    // 12 + 1 = 13 prises 16 A ; 12 + 1 = 13 boîtes.
    expect(ligne(l, /^Prise de courant 2P\+T 16 A/)?.texte).toBe("13 pièces");
    expect(ligne(l, /^Boîte/)?.texte).toBe("13 pièces");
    expect(l.lignes).toHaveLength(2);
  });

  it("prise spécialisée : ni nombre ni calibre connus → rien d'inventé", () => {
    const l = calc("prise-specialisee", { pose: "seche" }, ["nombre", "appareil"]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.designation).toBe("Prise spécialisée à encastrer, calibre à préciser");
    expect(l.lignes[0]!.quantite).toBeNull();
    // Sans appareillage dit, on ne sait pas quelle boîte : elle n'est pas comptée, et c'est dit.
    expect(l.rappels.join(" ")).toMatch(/boîtes d'encastrement de tes prises spécialisées ne sont pas comptées/);
  });

  it("points lumineux : un interrupteur et une boîte par point, les DCL que l'artisan dit", () => {
    const a = calc("point-lumineux", { nombre: 8, pose: "seche", dcl: 6 });
    // 1 interrupteur × 8 = 8 ; 1 boîte × 8 = 8 ; 6 DCL dites → 6.
    expect(ligne(a, /^Interrupteur simple allumage à encastrer$/)?.quantite).toBe(8);
    expect(ligne(a, /^Boîte d'encastrement/)?.quantite).toBe(8);
    expect(ligne(a, /^Boîte DCL/)?.quantite).toBe(6);
    const b = calc("point-lumineux", { nombre: 4, pose: "saillie", dcl: 0 });
    // 4 interrupteurs en saillie ; pas de boîte ; 0 DCL → pas de ligne.
    expect(ligne(b, /^Interrupteur simple allumage en saillie$/)?.quantite).toBe(4);
    expect(b.lignes).toHaveLength(1);
  });

  it("point lumineux : DCL inconnues → la ligne DCL sort sans quantité", () => {
    const l = calc("point-lumineux", { nombre: 5, pose: "seche" }, ["dcl"]);
    expect(ligne(l, /^Interrupteur/)?.quantite).toBe(5);
    expect(ligne(l, /^Boîte DCL/)?.quantite).toBeNull();
    expect(ligne(l, /^Boîte DCL/)?.texte).toBe("Quantité à préciser avec ton négoce");
  });

  it("Greg : deux interrupteurs par va-et-vient", () => {
    const a = calc("va-et-vient", { nombre: 3, pose: "maconnerie", dcl: 3 });
    // 2 × 3 = 6 interrupteurs ; 2 × 3 = 6 boîtes ; 3 DCL dites.
    expect(ligne(a, /^Interrupteur va-et-vient à encastrer$/)?.texte).toBe("6 pièces");
    expect(ligne(a, /^Interrupteur/)?.calcul).toBe("2 interrupteurs par va-et-vient × 3 = 6");
    expect(ligne(a, /^Boîte d'encastrement.*à sceller/)?.quantite).toBe(6);
    expect(ligne(a, /^Boîte DCL/)?.quantite).toBe(3);
    const b = calc("va-et-vient", { nombre: 1, pose: "saillie", dcl: 2 });
    // 2 × 1 = 2 interrupteurs en saillie ; 2 DCL dites.
    expect(ligne(b, /^Interrupteur va-et-vient en saillie$/)?.quantite).toBe(2);
    expect(ligne(b, /^Boîte DCL/)?.quantite).toBe(2);
    expect(b.lignes).toHaveLength(2);
  });

  it("va-et-vient : nombre inconnu → aucune quantité", () => {
    const l = calc("va-et-vient", { pose: "seche", dcl: 0 }, ["nombre"]);
    expect(l.lignes.length).toBeGreaterThan(0);
    for (const x of l.lignes) expect(x.quantite).toBeNull();
  });

  it("les boîtes et les DCL de tout le chantier font une seule ligne chacune", () => {
    const l = calcs([
      ["prise", { nombre: 10, pose: "seche" }],
      ["point-lumineux", { nombre: 4, pose: "seche", dcl: 4 }],
      ["va-et-vient", { nombre: 2, pose: "seche", dcl: 2 }],
      ["prise-rj45", { nombre: 3, pose: "seche" }],
      ["prise-tv", { nombre: 1, pose: "maconnerie" }],
    ]);
    // Cloison sèche : 10 + 4 + 2 × 2 + 3 = 21 boîtes ; maçonnerie : 1 ; DCL : 4 + 2 = 6.
    expect(ligne(l, /^Boîte d'encastrement.*cloison sèche/)?.quantite).toBe(21);
    expect(ligne(l, /^Boîte d'encastrement.*à sceller/)?.quantite).toBe(1);
    expect(ligne(l, /^Boîte DCL/)?.quantite).toBe(6);
    expect(l.lignes.filter((x) => /^Boîte/.test(x.designation))).toHaveLength(3);
  });

  it("prises RJ45", () => {
    const a = calc("prise-rj45", { nombre: 4, pose: "seche" });
    // 4 prises, 4 boîtes.
    expect(ligne(a, /^Prise RJ45 à encastrer$/)?.quantite).toBe(4);
    expect(ligne(a, /^Prise RJ45/)?.aPreciser).toMatch(/Catégorie/);
    expect(ligne(a, /^Boîte/)?.quantite).toBe(4);
    const b = calc("prise-rj45", { nombre: 10, pose: "saillie" });
    expect(ligne(b, /^Prise RJ45 en saillie$/)?.quantite).toBe(10);
    expect(b.lignes).toHaveLength(1);
    const c = calc("prise-rj45", { pose: "seche" }, ["nombre"]);
    for (const x of c.lignes) expect(x.quantite).toBeNull();
  });

  it("prises TV", () => {
    const a = calc("prise-tv", { nombre: 2, pose: "maconnerie" });
    // 2 prises, 2 boîtes à sceller.
    expect(ligne(a, /^Prise TV coaxiale à encastrer$/)?.quantite).toBe(2);
    expect(ligne(a, /^Boîte.*à sceller/)?.quantite).toBe(2);
    const b = calc("prise-tv", { nombre: 1, pose: "seche" });
    expect(ligne(b, /^Prise TV/)?.texte).toBe("1 pièce");
    expect(ligne(b, /^Boîte.*cloison sèche/)?.texte).toBe("1 pièce");
    const c = calc("prise-tv", {}, ["nombre", "pose"]);
    expect(c.lignes).toHaveLength(1);
    expect(c.lignes[0]!.quantite).toBeNull();
  });
});

describe("pack électricité : câbles, fils et gaines, les longueurs dites en couronnes de 100 m", () => {
  it("câble : couronnes de 100 m arrondies au-dessus, sans chute ajoutée", () => {
    const a = calc("cable", { longueur: 150, section: "2.5", conducteurs: "3g" });
    // 150 m ÷ 100 m = 1,5 → 2 couronnes.
    expect(ligne(a, /^Câble électrique 3G2,5 mm²$/)?.texte).toBe("2 couronnes de 100 m");
    expect(ligne(a, /^Câble/)?.calcul).toBe("150 m dits = 150 m ; → 2 couronnes de 100 m");
    expect(ligne(a, /^Câble/)?.aPreciser).toMatch(/Rigide ou souple/);
    // 100 m pile → 1 couronne ; 101 m → 2.
    expect(calc("cable", { longueur: 100, section: "1.5", conducteurs: "3g", type: "r2v" }).lignes[0]).toMatchObject({ designation: "Câble U-1000 R2V 3G1,5 mm²", texte: "1 couronne de 100 m" });
    expect(calc("cable", { longueur: 101, section: "6", conducteurs: "3g" }).lignes[0]).toMatchObject({ designation: "Câble électrique 3G6 mm²", quantite: 2 });
    expect(calc("cable", { longueur: 40, section: "1.5", conducteurs: "2" }).lignes[0]).toMatchObject({ designation: "Câble électrique 2 conducteurs × 1,5 mm²", quantite: 1 });
  });

  it("câble : la marge n'existe que si l'artisan la dit", () => {
    // 200 m nets → 2 couronnes, et le rappel dit que c'est net.
    const net = calc("cable", { longueur: 200, section: "2.5", conducteurs: "3g" });
    expect(net.lignes[0]!.quantite).toBe(2);
    expect(net.rappels.join(" ")).toMatch(/Quantités nettes/);
    // 200 m + 10 % = 220 m → 3 couronnes.
    const avec = calc("cable", { longueur: 200, section: "2.5", conducteurs: "3g", marge: 10 });
    expect(avec.lignes[0]!.quantite).toBe(3);
    expect(avec.lignes[0]!.calcul).toContain("+ 10 % de perte = 220 m");
    expect(avec.rappels.join(" ")).not.toMatch(/Quantités nettes/);
  });

  it("deux longueurs du même câble s'additionnent avant l'arrondi ; deux sections restent deux lignes", () => {
    const l = calcs([
      ["cable", { longueur: 150, section: "2.5", conducteurs: "3g" }],
      ["cable", { longueur: 120, section: "2.5", conducteurs: "3g" }],
      ["cable", { longueur: 80, section: "1.5", conducteurs: "3g" }],
    ]);
    // 150 + 120 = 270 m → 3 couronnes (et pas 2 + 2) ; 80 m de 1,5 → 1 couronne.
    expect(ligne(l, /3G2,5/)?.quantite).toBe(3);
    expect(ligne(l, /3G1,5/)?.quantite).toBe(1);
    expect(l.lignes).toHaveLength(2);
  });

  it("fil à un conducteur : par section et par couleur", () => {
    const l = calcs([
      ["cable", { longueur: 250, section: "2.5", conducteurs: "fil", type: "rigide", couleur: "bleu" }],
      ["cable", { longueur: 90, section: "2.5", conducteurs: "fil", type: "rigide", couleur: "vert-jaune" }],
      ["cable", { longueur: 100, section: "1.5", conducteurs: "fil" }],
    ]);
    // 250 m → 3 couronnes ; 90 m → 1 ; 100 m → 1.
    expect(ligne(l, /^Fil rigide 1 conducteur 2,5 mm² bleu$/)?.quantite).toBe(3);
    expect(ligne(l, /^Fil rigide 1 conducteur 2,5 mm² vert \/ jaune$/)?.quantite).toBe(1);
    expect(ligne(l, /^Fil électrique 1 conducteur 1,5 mm²$/)?.quantite).toBe(1);
    expect(ligne(l, /^Fil électrique/)?.aPreciser).toMatch(/Rigide ou souple, couleur/);
  });

  it("câble : longueur, section ou conducteurs inconnus → jamais devinés", () => {
    const a = calc("cable", { section: "2.5", conducteurs: "3g" }, ["longueur"]);
    expect(a.lignes[0]).toMatchObject({ designation: "Câble électrique 3G2,5 mm²", quantite: null, etat: "a_preciser" });
    const b = calc("cable", { longueur: 100 }, ["section", "conducteurs"]);
    expect(b.lignes[0]).toMatchObject({ designation: "Câble électrique, section et nombre de conducteurs à préciser", quantite: 1 });
    expect(calc("cable", { longueur: 100, conducteurs: "5g" }, ["section"]).lignes[0]!.designation).toBe("Câble électrique 5G, section à préciser");
    expect(calc("cable", { longueur: 100, section: "6" }, ["conducteurs"]).lignes[0]!.designation).toBe("Câble électrique 6 mm², nombre de conducteurs à préciser");
  });

  it("gaine ICTA : couronnes de 100 m", () => {
    // 250 m ÷ 100 → 3 couronnes.
    expect(calc("gaine-icta", { longueur: 250, diametre: "20" }).lignes[0]).toMatchObject({ designation: "Gaine ICTA Ø 20 mm", texte: "3 couronnes de 100 m" });
    // 300 m pile → 3 couronnes.
    expect(calc("gaine-icta", { longueur: 300, diametre: "16" }).lignes[0]).toMatchObject({ designation: "Gaine ICTA Ø 16 mm", quantite: 3 });
    // 100 m + 5 % dits = 105 m → 2 couronnes.
    expect(calc("gaine-icta", { longueur: 100, diametre: "25", marge: 5 }).lignes[0]!.quantite).toBe(2);
    // Deux gaines du même diamètre : 60 + 60 = 120 m → 2 couronnes.
    expect(calcs([["gaine-icta", { longueur: 60, diametre: "20" }], ["gaine-icta", { longueur: 60, diametre: "20" }]]).lignes[0]!.quantite).toBe(2);
  });

  it("gaine : longueur ou diamètre inconnus", () => {
    expect(calc("gaine-icta", { diametre: "20" }, ["longueur"]).lignes[0]).toMatchObject({ designation: "Gaine ICTA Ø 20 mm", quantite: null });
    expect(calc("gaine-icta", { longueur: 100 }, ["diametre"]).lignes[0]).toMatchObject({ designation: "Gaine ICTA diamètre à préciser", quantite: 1 });
  });

  it("aucune longueur n'est déduite du nombre de points", () => {
    const l = calcs([["prise", { nombre: 40, pose: "seche" }], ["point-lumineux", { nombre: 20, pose: "seche", dcl: 20 }], ["va-et-vient", { nombre: 5, pose: "seche", dcl: 5 }]]);
    for (const x of l.lignes) expect(x.designation).not.toMatch(/câble|fil |gaine/i);
  });
});

describe("pack électricité : tableau et modules, seulement ce que l'artisan dit", () => {
  it("tableau : un coffret, désigné par ses rangées", () => {
    const a = calc("tableau", { rangees: 3, modules: "13" });
    // 1 ouvrage tableau = 1 coffret.
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]).toMatchObject({ designation: "Coffret électrique 3 rangées de 13 modules", texte: "1 pièce" });
    // Aucun disjoncteur, différentiel ni peigne n'est ajouté : seulement rappelé.
    expect(a.rappels.join(" ")).toMatch(/je ne dimensionne pas ton tableau/);
    expect(calc("tableau", { rangees: 1, modules: "18" }).lignes[0]!.designation).toBe("Coffret électrique 1 rangée de 18 modules");
    // Deux tableaux identiques sur le chantier : 1 + 1 = 2.
    expect(calcs([["tableau", { rangees: 2, modules: "13" }], ["tableau", { rangees: 2, modules: "13" }]]).lignes[0]!.quantite).toBe(2);
  });

  it("tableau : rangées inconnues → sans quantité", () => {
    const l = calc("tableau", {}, ["rangees", "modules"]);
    expect(l.lignes[0]).toMatchObject({ designation: "Coffret électrique nombre de rangées à préciser, modules par rangée à préciser", quantite: null });
  });

  it("disjoncteurs : par calibre, tels que dits", () => {
    const l = calcs([["disjoncteur", { nombre: 8, calibre: "16" }], ["disjoncteur", { nombre: 2, calibre: "20" }], ["disjoncteur", { nombre: 3, calibre: "16" }]]);
    // 16 A : 8 + 3 = 11 ; 20 A : 2.
    expect(ligne(l, /^Disjoncteur divisionnaire 16 A$/)?.quantite).toBe(11);
    expect(ligne(l, /^Disjoncteur divisionnaire 20 A$/)?.quantite).toBe(2);
    expect(l.lignes).toHaveLength(2);
    expect(calc("disjoncteur", { nombre: 1, calibre: "2" }).lignes[0]).toMatchObject({ designation: "Disjoncteur divisionnaire 2 A", texte: "1 pièce" });
  });

  it("disjoncteur : nombre ou calibre inconnu", () => {
    expect(calc("disjoncteur", { calibre: "32" }, ["nombre"]).lignes[0]).toMatchObject({ designation: "Disjoncteur divisionnaire 32 A", quantite: null });
    expect(calc("disjoncteur", { nombre: 4 }, ["calibre"]).lignes[0]).toMatchObject({ designation: "Disjoncteur divisionnaire calibre à préciser", quantite: 4 });
  });

  it("interrupteurs différentiels : calibre et type dits", () => {
    // 2 dits → 2 ; 1 dit → 1.
    expect(calc("differentiel", { nombre: 2, calibre: "40", type: "a" }).lignes[0]).toMatchObject({ designation: "Interrupteur différentiel 40 A type A", texte: "2 pièces" });
    expect(calc("differentiel", { nombre: 1, calibre: "63", type: "ac" }).lignes[0]).toMatchObject({ designation: "Interrupteur différentiel 63 A type AC", texte: "1 pièce" });
    expect(calc("differentiel", { nombre: 1, calibre: "40", type: "a" }).lignes[0]!.aPreciser).toMatch(/Sensibilité/);
  });

  it("différentiel : rien de connu → rien d'inventé", () => {
    const l = calc("differentiel", {}, ["nombre", "calibre", "type"]);
    expect(l.lignes[0]).toMatchObject({ designation: "Interrupteur différentiel calibre à préciser, type à préciser", quantite: null });
  });
});

describe("pack électricité : la conversation sans IA", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question, la liste sort", () => {
    const t = dire(ficheVide(), "12 prises de courant encastrées en placo");
    expect(t.question).toBeNull();
    expect(ligne(t.liste, /^Prise de courant 2P\+T 16 A à encastrer/)?.quantite).toBe(12);
    expect(ligne(t.liste, /^Boîte d'encastrement.*cloison sèche/)?.quantite).toBe(12);
    // Il enchaîne, toujours sans question.
    const u = dire(t.fiche, "150 m de câble 3G2,5");
    expect(u.question).toBeNull();
    expect(ligne(u.liste, /^Câble électrique 3G2,5 mm²/)?.texte).toBe("2 couronnes de 100 m");
    const v = dire(u.fiche, "3 va-et-vient en placo avec 3 dcl");
    expect(v.question).toBeNull();
    expect(ligne(v.liste, /^Interrupteur va-et-vient/)?.quantite).toBe(6);
    // Boîtes : 12 prises + 2 × 3 va-et-vient = 18.
    expect(ligne(v.liste, /^Boîte d'encastrement/)?.quantite).toBe(18);
    const w = dire(v.fiche, "8 disjoncteurs 16 A");
    expect(w.question).toBeNull();
    expect(ligne(w.liste, /^Disjoncteur divisionnaire 16 A/)?.quantite).toBe(8);
    expect(w.liste.lignes).toHaveLength(6);
  });

  it("l'artisan pressé, tout un logement en une phrase (remplissage de l'IA revalidé par le code)", () => {
    const phrase = "10 prises de courant et 1 prise frigo en placo, 4 points lumineux avec 4 dcl, 200 m de 3G2,5, 100 m de 3G1,5, 300 m de gaine icta de 20, un tableau électrique 2 rangées de 13 modules, 6 disjoncteurs 16 A, 2 disjoncteurs 10 A et 1 interrupteur différentiel 40 A type A";
    const t = appliquerLeTour(P, ficheVide(), phrase, {
      ouvrages: [
        { pack: "electricite", ouvrage: "prise", donnees: [{ cle: "nombre", valeurs: ["10"] }, { cle: "pose", valeurs: ["seche"] }] },
        { pack: "electricite", ouvrage: "prise-specialisee", donnees: [{ cle: "nombre", valeurs: ["1"] }, { cle: "appareil", valeurs: ["16"] }, { cle: "pose", valeurs: ["seche"] }] },
        { pack: "electricite", ouvrage: "point-lumineux", donnees: [{ cle: "nombre", valeurs: ["4"] }, { cle: "pose", valeurs: ["seche"] }, { cle: "dcl", valeurs: ["4"] }] },
        { pack: "electricite", ouvrage: "cable", donnees: [{ cle: "longueur", valeurs: ["200"] }, { cle: "section", valeurs: ["2.5"] }, { cle: "conducteurs", valeurs: ["3g"] }] },
        { pack: "electricite", ouvrage: "cable", donnees: [{ cle: "longueur", valeurs: ["100"] }, { cle: "section", valeurs: ["1.5"] }, { cle: "conducteurs", valeurs: ["3g"] }] },
        { pack: "electricite", ouvrage: "gaine-icta", donnees: [{ cle: "longueur", valeurs: ["300"] }, { cle: "diametre", valeurs: ["20"] }] },
        { pack: "electricite", ouvrage: "tableau", donnees: [{ cle: "rangees", valeurs: ["2"] }, { cle: "modules", valeurs: ["13"] }] },
        { pack: "electricite", ouvrage: "disjoncteur", donnees: [{ cle: "nombre", valeurs: ["6"] }, { cle: "calibre", valeurs: ["16"] }] },
        { pack: "electricite", ouvrage: "disjoncteur", donnees: [{ cle: "nombre", valeurs: ["2"] }, { cle: "calibre", valeurs: ["10"] }] },
        { pack: "electricite", ouvrage: "differentiel", donnees: [{ cle: "nombre", valeurs: ["1"] }, { cle: "calibre", valeurs: ["40"] }, { cle: "type", valeurs: ["a"] }] },
      ],
    });
    expect(t.refus).toEqual([]);
    expect(t.question).toBeNull();
    // 10 + 1 frigo = 11 prises 16 A ; boîtes : 10 + 1 + 4 = 15 ; 200 m → 2 ; 100 m → 1 ; 300 m → 3.
    expect(ligne(t.liste, /^Prise de courant 2P\+T 16 A/)?.quantite).toBe(11);
    expect(ligne(t.liste, /^Boîte d'encastrement/)?.quantite).toBe(15);
    expect(ligne(t.liste, /^Interrupteur simple/)?.quantite).toBe(4);
    expect(ligne(t.liste, /^Boîte DCL/)?.quantite).toBe(4);
    expect(ligne(t.liste, /3G2,5/)?.quantite).toBe(2);
    expect(ligne(t.liste, /3G1,5/)?.quantite).toBe(1);
    expect(ligne(t.liste, /^Gaine ICTA Ø 20 mm/)?.quantite).toBe(3);
    expect(ligne(t.liste, /^Coffret électrique 2 rangées de 13 modules/)?.quantite).toBe(1);
    expect(ligne(t.liste, /^Disjoncteur divisionnaire 16 A/)?.quantite).toBe(6);
    expect(ligne(t.liste, /^Disjoncteur divisionnaire 10 A/)?.quantite).toBe(2);
    expect(ligne(t.liste, /^Interrupteur différentiel 40 A type A/)?.quantite).toBe(1);
    expect(t.liste.lignes).toHaveLength(11);
  });

  it("RIEN N'EST INVENTÉ : une longueur de câble que l'artisan n'a pas dite est jetée, même rendue par l'IA", () => {
    const t = appliquerLeTour(P, ficheVide(), "12 prises de courant en placo", {
      ouvrages: [
        { pack: "electricite", ouvrage: "prise", donnees: [{ cle: "nombre", valeurs: ["12"] }, { cle: "pose", valeurs: ["seche"] }] },
        { pack: "electricite", ouvrage: "cable", donnees: [{ cle: "longueur", valeurs: ["96"] }, { cle: "section", valeurs: ["2.5"] }, { cle: "conducteurs", valeurs: ["3g"] }] },
      ],
    });
    expect(t.refus).toHaveLength(3);
    expect(t.fiche.ouvrages.find((o) => o.ouvrage === "cable")?.donnees).toEqual({});
    expect(ligne(t.liste, /câble/i)).toBeUndefined();
  });

  it("l'artisan perdu est guidé une question à la fois, et « je ne sais pas » ne bloque pas", () => {
    let t = dire(ficheVide(), "j'ai de l'élec à refaire dans une maison");
    expect(t.question?.texte).toBe("Qu'est-ce que tu as à poser en électricité ?");
    expect(t.question?.boutons).toContain("Prise de courant 16 A");
    const posees: string[] = [t.question!.texte];
    const suite: [RegExp, string][] = [
      [/Combien de prises de courant 16 A/, "6"],
      [/encastré en cloison sèche, encastré en maçonnerie, ou en saillie/, "Encastré en cloison sèche"],
    ];
    t = dire(t.fiche, "Prise de courant 16 A");
    for (const [attendu, reponse] of suite) {
      expect(t.question?.texte).toMatch(attendu);
      posees.push(t.question!.texte);
      t = dire(t.fiche, reponse);
    }
    expect(t.question).toBeNull();
    expect(t.reponse).toMatch(/Ta liste est prête : 2 lignes/);
    expect(ligne(t.liste, /^Prise de courant 2P\+T 16 A à encastrer/)?.quantite).toBe(6);
    expect(ligne(t.liste, /^Boîte d'encastrement/)?.quantite).toBe(6);

    // Il ajoute du câble sans connaître sa longueur : aucune longueur n'est devinée à partir de ses 6 prises.
    t = dire(t.fiche, "il me faut aussi du câble électrique");
    const cable: [RegExp, string][] = [
      [/Quelle longueur en tout pour ce câble ou ce fil, en mètres/, "Je ne sais pas"],
      [/Quelle section : 1,5, 2,5 ou 6 mm²/, "2,5"],
      [/fil \(1 conducteur\) ou du câble/, "Câble 3G"],
    ];
    for (const [attendu, reponse] of cable) {
      expect(t.question?.texte).toMatch(attendu);
      posees.push(t.question!.texte);
      t = dire(t.fiche, reponse);
    }
    expect(t.question).toBeNull();
    expect(new Set(posees).size).toBe(posees.length);
    expect(posees).toHaveLength(6);
    expect(ligne(t.liste, /^Câble électrique 3G2,5 mm²/)).toMatchObject({ quantite: null, texte: "Quantité à préciser avec ton négoce" });
    expect(t.reponse).toMatch(/3 lignes, dont 1 à préciser avec ton négoce/);
  });

  it("deux interrupteurs va-et-vient ne sont pas deux va-et-vient : Mobiiz demande", () => {
    const t = dire(ficheVide(), "2 interrupteurs va-et-vient");
    expect(t.fiche.ouvrages[0]).toMatchObject({ ouvrage: "va-et-vient", donnees: {} });
    expect(t.question?.texte).toBe("Combien de va-et-vient (2 interrupteurs chacun) ?");
  });

  it("le lexique ramène les fautes et les abréviations au mot du métier", () => {
    expect(dire(ficheVide(), "2 inters diff 40A type A").liste.lignes[0]).toMatchObject({ designation: "Interrupteur différentiel 40 A type A", quantite: 2 });
    expect(dire(ficheVide(), "5 disjonteurs de 20").liste.lignes[0]).toMatchObject({ designation: "Disjoncteur divisionnaire 20 A", quantite: 5 });
    expect(dire(ficheVide(), "200 m d'ikta de 16").liste.lignes[0]).toMatchObject({ designation: "Gaine ICTA Ø 16 mm", quantite: 2 });
    expect(dire(ficheVide(), "4 prises rj 45 en saillie").liste.lignes[0]).toMatchObject({ designation: "Prise RJ45 en saillie", quantite: 4 });
    expect(dire(ficheVide(), "1 prise frigo en placo").liste.lignes[0]).toMatchObject({ designation: "Prise de courant 2P+T 16 A à encastrer", quantite: 1 });
  });

  it("un mot d'un autre métier ne déclenche rien en électricité", () => {
    for (const phrase of ["5 sacs de ciment prise rapide", "2 prises d'air sur les fenêtres", "habillage des tableaux de fenêtre", "20 m de gaine de ventilation", "câble acier pour le garde-corps", "3 interrupteurs doubles"]) {
      expect(remplirParLeCode(P, ficheVide(), phrase).ouvrages, phrase).toEqual([]);
    }
  });
});

describe("pack électricité : le contrat commun", () => {
  const MARQUES = /\b(?:placo(?:platre)?|legrand|schneider|hager|nexans|gewiss|debflex|eur ?ohm|siemens|abb|arnould|celiane|mosaic|odace|ovalis|dooxie|niloe|profiflex|electraline|wago|blm|sib)\b/i;

  it("structure : mots sans accent, questions courtes finissant par « ? », choix avec leurs mots", () => {
    const p = PACK_ELECTRICITE;
    expect(p.id).toBe("electricite");
    expect(p.ouvrages.length).toBeGreaterThanOrEqual(6);
    expect(p.lexique.length).toBeGreaterThanOrEqual(12);
    expect(p.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(p.ouvrages.map((o) => o.id)).size).toBe(p.ouvrages.length);
    const mots = p.ouvrages.flatMap((o) => o.mots);
    expect(new Set(mots).size).toBe(mots.length);
    for (const o of p.ouvrages) {
      for (const m of o.mots) expect(m, o.id).toBe(sansAccent(m));
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      expect(o.champs.filter((c) => !c.facultatif).length, o.id).toBeLessThanOrEqual(6);
      const rappels = typeof o.rappels === "function" ? o.rappels({}) : (o.rappels ?? []);
      expect(rappels.length, o.id).toBeLessThanOrEqual(3);
      for (const c of o.champs) {
        const ou = `${o.id}.${c.cle}`;
        expect(c.question.trim().endsWith("?"), ou).toBe(true);
        expect(c.question.length, ou).toBeLessThanOrEqual(110);
        expect(c.question, ou).not.toMatch(/quelle quantité/i);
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

  it("aucune marque, aucune norme, aucun « obligatoire » dans ce que lit l'artisan ou le négoce", () => {
    const textes: string[] = [PACK_ELECTRICITE.accueil, ...PACK_ELECTRICITE.questionsTypes, ...PACK_ELECTRICITE.lexique.flatMap((l) => [l.mot, l.sens])];
    for (const o of PACK_ELECTRICITE.ouvrages) {
      textes.push(o.libelle, ...o.champs.flatMap((c) => [c.libelle, c.question, ...(c.choix ?? []).map((x) => x.libelle)]));
      textes.push(...(typeof o.rappels === "function" ? o.rappels({}) : (o.rappels ?? [])));
    }
    for (const t of textes) {
      expect(t).not.toMatch(MARQUES);
      expect(t).not.toMatch(/nf ?c|15-?100|dtu|norme|obligatoire|il faut|consuel/i);
    }
  });

  it("l'artisan ne sait rien : aucune quantité, ni « undefined » ni marque, pour chaque ouvrage", () => {
    for (const o of PACK_ELECTRICITE.ouvrages) {
      const l = calc(o.id, {}, o.champs.map((c) => c.cle));
      expect(l.lignes.length, o.id).toBeGreaterThan(0);
      for (const x of l.lignes) {
        const texte = `${x.designation} | ${x.texte} | ${x.calcul} | ${x.aPreciser ?? ""}`;
        expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, o.id).not.toMatch(MARQUES);
        expect(x.quantite, `${o.id} : ${x.designation}`).toBeNull();
      }
    }
  });

  it("chaque choix donne une liste propre, en unités de vente réelles, avec des quantités entières", () => {
    for (const o of PACK_ELECTRICITE.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      const variantes: Record<string, string>[] = choix.length === 0 ? [{}] : choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })));
      for (const v of variantes) {
        const donnees: D = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? (v[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        for (const x of calc(o.id, donnees).lignes) {
          const ou = `${o.id} ${JSON.stringify(v)} : ${x.designation}`;
          expect(`${x.designation} ${x.texte} ${x.calcul} ${x.aPreciser ?? ""}`, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(`${x.designation} ${x.texte}`, ou).not.toMatch(MARQUES);
          expect(x.unite, ou).toMatch(/^(?:pièces?|couronnes? de 100 m)$/);
          expect(Number.isInteger(x.quantite), ou).toBe(true);
          expect(x.quantite!, ou).toBeGreaterThan(0);
        }
      }
    }
  });
});

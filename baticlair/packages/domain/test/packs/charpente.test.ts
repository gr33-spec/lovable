import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_CHARPENTE } from "../../src/packs/charpente/pack.js";

const P = [PACK_CHARPENTE];

function calc(ouvrage: string, donnees: Record<string, number | string>, inconnus: string[] = []): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  fiche.ouvrages.push({ n: 1, pack: PACK_CHARPENTE.id, ouvrage, donnees, inconnus, confirmes: [] });
  return calculerLaListe(P, fiche);
}
const l = (liste: ListeDePacks, mot: RegExp): LigneDeListe | undefined => liste.lignes.find((x) => mot.test(x.designation));
const dire = (fiche: FichePacks, message: string): TourDePack => appliquerLeTour(P, fiche, message, lireSansIa(P, fiche, message) ?? remplirParLeCode(P, fiche, message));

describe("pack charpente : les calculs, à la main", () => {
  it("chevronnage : longueur ÷ entraxe dit, + 1 en bout, × versants", () => {
    // 10 m ÷ 0,50 m = 20 intervalles, + 1 = 21 par versant ; × 2 versants = 42.
    const a = calc("chevronnage", { longueur: 10, versants: 2, entraxe: 50, longueur_piece: 4.5, section: "63x75" });
    expect(a.enAttente).toEqual([]);
    expect(a.lignes).toHaveLength(1);
    expect(l(a, /^Chevron bois 63 × 75 mm, longueur 4,5 m$/)?.texte).toBe("42 pièces");
    expect(a.lignes[0]!.calcul).toMatch(/20 intervalles, \+ 1 en bout, soit 21 chevrons par versant × 2 versants = 42/);
    expect(a.lignes[0]!.aPreciser).toBe("Essence et traitement du bois : à préciser avec ton négoce");
    expect(a.rappels.join(" ")).toMatch(/Quantités nettes/);
    // 7,3 m ÷ 0,60 m = 12,17 → 13 intervalles, + 1 = 14 ; × 1 versant = 14 ; + 10 % dits = 15,4 → 16.
    const b = calc("chevronnage", { longueur: 7.3, versants: 1, entraxe: 60, longueur_piece: 5, section: "75x100", marge: 10 });
    expect(l(b, /^Chevron bois 75 × 100 mm, longueur 5 m$/)?.quantite).toBe(16);
    expect(b.lignes[0]!.calcul).toMatch(/\+ 10 % de perte/);
    expect(b.rappels.join(" ")).not.toMatch(/Quantités nettes/);
    // Sans marge : 14, net.
    expect(calc("chevronnage", { longueur: 7.3, versants: 1, entraxe: 60, longueur_piece: 5, section: "75x100" }).lignes[0]!.quantite).toBe(14);
  });

  it("chevronnage : l'artisan ne sait pas l'entraxe : aucune quantité ; il ne sait ni section ni longueur : désignation à préciser, compte gardé", () => {
    const a = calc("chevronnage", { longueur: 10, versants: 2, longueur_piece: 4.5, section: "63x75" }, ["entraxe"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
    expect(a.lignes[0]!.aPreciser).toMatch(/il manque : entraxe/);
    const b = calc("chevronnage", { longueur: 10, versants: 2, entraxe: 50 }, ["longueur_piece", "section"]);
    expect(b.lignes[0]!.designation).toBe("Chevron bois section à préciser, longueur à préciser");
    expect(b.lignes[0]!.quantite).toBe(42);
    expect(b.lignes[0]!.aPreciser).toMatch(/^Section, essence et traitement du bois/);
  });

  it("pannes : le compte de l'artisan, tel quel ; deux lots identiques s'additionnent, deux longueurs font deux lignes", () => {
    // 6 pannes dites = 6 pièces.
    const a = calc("pannes", { nombre: 6, longueur: 4.5, section: "75x225" });
    expect(l(a, /^Panne bois 75 × 225 mm, longueur 4,5 m$/)?.texte).toBe("6 pièces");
    // 1 panne, « Autre section » : 1 pièce, section laissée au négoce.
    const b = calc("pannes", { nombre: 1, longueur: 7, section: "autre" });
    expect(b.lignes[0]!.designation).toBe("Panne bois section à préciser, longueur 7 m");
    expect(b.lignes[0]!.texte).toBe("1 pièce");
    expect(b.lignes[0]!.aPreciser).toMatch(/^Section, essence/);
    // 4 + 2 pannes de même section et même longueur = 6 ; 3 pannes d'une autre longueur à part.
    const fiche = ficheVide();
    fiche.ouvrages.push({ n: 1, pack: "charpente", ouvrage: "pannes", donnees: { nombre: 4, longueur: 5, section: "75x200" }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 2, pack: "charpente", ouvrage: "pannes", donnees: { nombre: 2, longueur: 5, section: "75x200" }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 3, pack: "charpente", ouvrage: "pannes", donnees: { nombre: 3, longueur: 6, section: "75x200" }, inconnus: [], confirmes: [] });
    const c = calculerLaListe(P, fiche);
    expect(c.lignes.map((x) => [x.designation, x.quantite])).toEqual([["Panne bois 75 × 200 mm, longueur 5 m", 6], ["Panne bois 75 × 200 mm, longueur 6 m", 3]]);
  });

  it("pannes : sans le nombre, aucune quantité", () => {
    const a = calc("pannes", { longueur: 4.5, section: "75x225" }, ["nombre"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
    expect(a.lignes[0]!.texte).toBe("Quantité à préciser avec ton négoce");
  });

  it("bois à la pièce (bastaings, madriers) : le compte dit", () => {
    // 10 bastaings dits = 10.
    expect(l(calc("bois-a-la-piece", { nombre: 10, longueur: 4, section: "63x175" }), /^Bois de charpente 63 × 175 mm, longueur 4 m$/)?.quantite).toBe(10);
    // 2 pièces, longueur non sue : 2 pièces, longueur à préciser.
    const b = calc("bois-a-la-piece", { nombre: 2, section: "75x225" }, ["longueur"]);
    expect(b.lignes[0]!.designation).toBe("Bois de charpente 75 × 225 mm, longueur à préciser");
    expect(b.lignes[0]!.quantite).toBe(2);
    expect(calc("bois-a-la-piece", { longueur: 4, section: "63x175" }, ["nombre"]).lignes[0]!.quantite).toBeNull();
  });

  it("sablière ou lisse : longueur ÷ longueur de pièce dite, arrondi au-dessus", () => {
    // 36 m ÷ 4 m = 9 pièces.
    const a = calc("sabliere", { longueur: 36, longueur_piece: 4, section: "75x100" });
    expect(l(a, /^Sablière ou lisse bois 75 × 100 mm$/)?.texte).toBe("9 pièces de 4 m");
    // 27 m ÷ 4,5 m = 6 pièces ; avec 5 % dits : 28,35 ÷ 4,5 = 6,3 → 7.
    expect(calc("sabliere", { longueur: 27, longueur_piece: 4.5, section: "100x100" }).lignes[0]!.texte).toBe("6 pièces de 4,5 m");
    expect(calc("sabliere", { longueur: 27, longueur_piece: 4.5, section: "100x100", marge: 5 }).lignes[0]!.quantite).toBe(7);
    // 3 m en pièces de 4 m : 1 pièce (singulier).
    expect(calc("sabliere", { longueur: 3, longueur_piece: 4, section: "75x100" }).lignes[0]!.texte).toBe("1 pièce de 4 m");
  });

  it("sablière : sans la longueur des pièces, aucune quantité (on ne suppose pas une longueur commerciale)", () => {
    const a = calc("sabliere", { longueur: 36, section: "75x100" }, ["longueur_piece"]);
    expect(a.lignes[0]!.quantite).toBeNull();
    expect(a.lignes[0]!.aPreciser).toMatch(/il manque : longueur des pièces/);
    expect(`${a.lignes[0]!.designation} ${a.lignes[0]!.texte} ${a.lignes[0]!.unite}`).not.toMatch(/undefined|NaN/);
  });

  it("planche de rive : longueur ÷ longueur de planche dite ; largeur et épaisseur dans la désignation quand elles sont dites", () => {
    // 24 m ÷ 4 m = 6.
    const a = calc("planche-de-rive", { longueur: 24, longueur_piece: 4 });
    expect(a.enAttente).toEqual([]);
    expect(l(a, /^Planche de rive bois$/)?.texte).toBe("6 pièces de 4 m");
    expect(a.lignes[0]!.aPreciser).toMatch(/^Largeur, épaisseur, essence/);
    // 25 m ÷ 4 m = 6,25 → 7.
    const b = calc("planche-de-rive", { longueur: 25, longueur_piece: 4, largeur: 200, epaisseur: 22 });
    expect(l(b, /^Planche de rive bois, largeur 200 mm, épaisseur 22 mm$/)?.quantite).toBe(7);
    expect(b.lignes[0]!.aPreciser).toBe("Essence et traitement du bois : à préciser avec ton négoce");
    expect(calc("planche-de-rive", { longueur: 24 }, ["longueur_piece"]).lignes[0]!.quantite).toBeNull();
  });

  it("solivage : longueur ÷ entraxe dit, + 1 ; 2 sabots par solive seulement s'il pose sur sabots", () => {
    // 6 m ÷ 0,40 m = 15 intervalles, + 1 = 16 solives ; 2 × 16 = 32 sabots.
    const a = calc("solivage", { longueur: 6, entraxe: 40, longueur_piece: 4, section: "63x175", sabots: "oui" });
    expect(l(a, /^Solive bois 63 × 175 mm, longueur 4 m$/)?.quantite).toBe(16);
    expect(l(a, /^Sabot de charpente pour solive 63 × 175 mm$/)?.quantite).toBe(32);
    // 4,9 m ÷ 0,45 m = 10,89 → 11 intervalles, + 1 = 12 solives ; sans sabots : pas de ligne sabot.
    const b = calc("solivage", { longueur: 4.9, entraxe: 45, longueur_piece: 3.5, section: "75x225", sabots: "non" });
    expect(b.lignes).toHaveLength(1);
    expect(b.lignes[0]!.quantite).toBe(12);
    // La marge dite touche les solives (12 × 1,10 = 13,2 → 14), jamais les sabots (2 × 12 = 24).
    const c = calc("solivage", { longueur: 4.9, entraxe: 45, longueur_piece: 3.5, section: "75x225", sabots: "oui", marge: 10 });
    expect(l(c, /^Solive/)?.quantite).toBe(14);
    expect(l(c, /^Sabot/)?.quantite).toBe(24);
  });

  it("solivage : sans entraxe, ni solives ni sabots comptés ; sabots non sus : aucune ligne sabot", () => {
    const a = calc("solivage", { longueur: 6, longueur_piece: 4, section: "63x175", sabots: "oui" }, ["entraxe"]);
    expect(a.lignes).toHaveLength(2);
    expect(a.lignes.every((x) => x.quantite === null)).toBe(true);
    const b = calc("solivage", { longueur: 6, entraxe: 40, longueur_piece: 4, section: "63x175" }, ["sabots"]);
    expect(b.lignes).toHaveLength(1);
  });

  it("voligeage : la surface dite, au m², largeur et conditionnement laissés au négoce", () => {
    // 35 m² = 35 m².
    const a = calc("voligeage", { surface: 35, epaisseur: 18 });
    expect(l(a, /^Volige bois, épaisseur 18 mm$/)?.texte).toBe("35 m²");
    expect(a.lignes[0]!.aPreciser).toMatch(/^Largeur, longueur des voliges et conditionnement/);
    // 35 m² + 10 % dits = 38,5 → 39 m².
    const b = calc("voligeage", { surface: 35, epaisseur: 18, largeur: 150, marge: 10 });
    expect(l(b, /^Volige bois, épaisseur 18 mm, largeur 150 mm$/)?.quantite).toBe(39);
    const c = calc("voligeage", { epaisseur: 18 }, ["surface"]);
    expect(c.lignes[0]!.quantite).toBeNull();
    expect(calc("voligeage", { surface: 35 }, ["epaisseur"]).lignes[0]!.designation).toBe("Volige bois, épaisseur à préciser");
  });

  it("panneaux OSB : surface ÷ surface du format choisi ; sans format, la surface nette en m²", () => {
    // Dalle 2,50 × 0,675 = 1,6875 m² ; 30 ÷ 1,6875 = 17,78 → 18.
    const a = calc("panneaux-osb", { surface: 30, format: "250x67.5", epaisseur: 22 });
    expect(l(a, /^Panneau OSB épaisseur 22 mm, 2,50 × 0,675 m, rainuré$/)?.texte).toBe("18 dalles de 2,50 × 0,675 m");
    // Panneau 2,50 × 1,25 = 3,125 m² ; 30 ÷ 3,125 = 9,6 → 10 ; avec 8 % dits : 32,4 ÷ 3,125 = 10,37 → 11.
    const b = calc("panneaux-osb", { surface: 30, format: "250x125", epaisseur: 12 });
    expect(l(b, /^Panneau OSB épaisseur 12 mm, 2,50 × 1,25 m, bords droits$/)?.texte).toBe("10 panneaux de 2,50 × 1,25 m");
    expect(calc("panneaux-osb", { surface: 30, format: "250x125", epaisseur: 12, marge: 8 }).lignes[0]!.quantite).toBe(11);
    // 25 m² pile en panneaux de 3,125 m² = 8, pas 9.
    expect(calc("panneaux-osb", { surface: 25, format: "250x125", epaisseur: 12 }).lignes[0]!.quantite).toBe(8);
    // Format non su : on ne suppose pas un panneau.
    const c = calc("panneaux-osb", { surface: 30, epaisseur: 18 }, ["format"]);
    expect(c.lignes[0]!.designation).toBe("Panneau OSB épaisseur 18 mm, format à préciser");
    expect(c.lignes[0]!.texte).toBe("30 m²");
    expect(c.lignes[0]!.aPreciser).toMatch(/^Format des panneaux/);
    expect(calc("panneaux-osb", { format: "250x125", epaisseur: 18 }, ["surface"]).lignes[0]!.quantite).toBeNull();
  });

  it("mur à ossature bois : montants = longueur ÷ entraxe dit, + 1", () => {
    // 8 m ÷ 0,60 m = 13,33 → 14 intervalles, + 1 = 15.
    const a = calc("ossature-bois", { longueur: 8, entraxe: 60, longueur_piece: 2.5, section: "45x145" });
    expect(l(a, /^Montant d'ossature bois 45 × 145 mm, longueur 2,5 m$/)?.quantite).toBe(15);
    expect(a.rappels.join(" ")).toMatch(/angles et des ouvertures/);
    // 6 m ÷ 0,40 m = 15 intervalles, + 1 = 16.
    expect(calc("ossature-bois", { longueur: 6, entraxe: 40, longueur_piece: 2.7, section: "45x120" }).lignes[0]!.quantite).toBe(16);
    expect(calc("ossature-bois", { longueur: 6, longueur_piece: 2.7, section: "45x120" }, ["entraxe"]).lignes[0]!.quantite).toBeNull();
  });
});

describe("pack charpente : la conversation sans IA", () => {
  it("l'artisan pressé dit tout d'un coup, avec son jargon : aucune question, la liste sort", () => {
    const t = dire(ficheVide(), "chevronage 2 pans de 10 m de long tous les 50 cm en 6/8, chevrons de 4,5 m");
    expect(t.question).toBeNull();
    expect(t.refus).toEqual([]);
    expect(t.liste.lignes).toHaveLength(1);
    expect(t.liste.lignes[0]!.designation).toBe("Chevron bois 63 × 75 mm, longueur 4,5 m");
    expect(t.liste.lignes[0]!.texte).toBe("42 pièces");
    // Et il enchaîne dans la même fiche.
    const u = dire(t.fiche, "6 pannes de 5 m en 75x225");
    expect(u.question).toBeNull();
    expect(l(u.liste, /^Panne bois 75 × 225 mm, longueur 5 m$/)?.quantite).toBe(6);
    const v = dire(u.fiche, "30 m² de plancher osb en dalles rainurées, épaisseur 22 mm");
    expect(v.question).toBeNull();
    expect(l(v.liste, /^Panneau OSB/)?.texte).toBe("18 dalles de 2,50 × 0,675 m");
    expect(v.liste.lignes).toHaveLength(3);
  });

  it("l'artisan perdu est guidé une question à la fois ; « je ne sais pas » ne bloque pas et n'invente rien", () => {
    let t = dire(ficheVide(), "j'ai une charpente à refaire");
    expect(t.question?.texte).toBe(PACK_CHARPENTE.accueil);
    expect(t.question?.boutons).toContain("Solivage");
    t = dire(t.fiche, "Solivage");
    const reponses: [RegExp, string][] = [
      [/quelle longueur tu répartis/, "6 m"],
      [/entraxe/, "40"],
      [/tu les prends en quelle longueur/, "Je ne sais pas"],
      [/section/, "63 × 175 mm"],
      [/sabots/, "Oui, sur sabots"],
    ];
    const posees: string[] = [];
    for (let i = 0; i < 10 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([k]) => k.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(t.question).toBeNull();
    expect(posees).toHaveLength(5);
    expect(new Set(posees).size).toBe(5);
    // 6 m ÷ 0,40 m = 15, + 1 = 16 solives ; 32 sabots ; la longueur non sue reste à préciser.
    expect(l(t.liste, /^Solive bois 63 × 175 mm, longueur à préciser$/)?.quantite).toBe(16);
    expect(l(t.liste, /^Sabot/)?.quantite).toBe(32);
    expect(t.reponse).toMatch(/Ta liste est prête : 2 lignes/);
  });

  it("l'artisan brouillon : deux entraxes dits, Mobiiz demande lequel garder ; une valeur invraisemblable se confirme", () => {
    let t = appliquerLeTour(P, ficheVide(), "ossature bois 8 m de long, montants de 2,5 m en 45x145, entraxe 40 cm, non 60 cm", {
      ouvrages: [{ pack: "charpente", ouvrage: "ossature-bois", donnees: [{ cle: "longueur", valeurs: ["8"] }, { cle: "longueur_piece", valeurs: ["2.5"] }, { cle: "section", valeurs: ["45x145"] }, { cle: "entraxe", valeurs: ["40", "60"] }] }],
    });
    expect(t.question?.texte).toMatch(/40 cm et 60 cm.*Je garde lequel/);
    expect(t.liste.lignes).toHaveLength(0);
    t = dire(t.fiche, "60 cm");
    expect(t.question).toBeNull();
    expect(t.liste.lignes[0]!.quantite).toBe(15);
    let u = dire(ficheVide(), "36 m de sablière en 75x100, pièces de 40 m");
    expect(u.question?.texte).toMatch(/40 m, c'est inhabituel/);
    u = dire(u.fiche, "Non, je corrige");
    expect(u.question?.texte).toMatch(/tu les prends en quelle longueur/);
    u = dire(u.fiche, "4");
    expect(u.liste.lignes[0]!.texte).toBe("9 pièces de 4 m");
  });

  it("RIEN N'EST INVENTÉ : une section ou un entraxe que l'artisan n'a pas dits sont jetés, même rendus par l'IA", () => {
    const t = appliquerLeTour(P, ficheVide(), "un chevronnage de 10 m de long", {
      ouvrages: [{ pack: "charpente", ouvrage: "chevronnage", donnees: [{ cle: "longueur", valeurs: ["10"] }, { cle: "entraxe", valeurs: ["60"] }, { cle: "section", valeurs: ["63x75"] }, { cle: "longueur_piece", valeurs: ["4"] }] }],
    });
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ longueur: 10 });
    expect(t.refus).toHaveLength(3);
    expect(t.liste.lignes).toHaveLength(0);
  });

  it("« bastaing » et « madrier » ne disent pas une section : elle se demande", () => {
    const t = dire(ficheVide(), "10 bastaings de 4 m");
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ nombre: 10, longueur: 4 });
    expect(t.question?.texte).toMatch(/section/);
  });
});

/** Marques : la même liste que le contrat commun. */
const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|siniat|ursa|rockwool|velux|legrand|schneider|hager|weber|parexlanko|lafarge|vicat|geberit|grohe|nicoll|wavin|somfy|tollens|zolpan|dulux|ripolin|vmzinc|rheinzink|wurth|spit|fischer|simpson|sika|bostik|tarkett|gerflor|soprema|siplast|atlantic|thermor|wago|rehau|comap|pam|bubendorff|k-?line|lapeyre|placomix|optima|stil|prégy|pregy|spax|rocket|xilix|kronospan|egger)\b/i;
const INTERDITS = /\b(?:dtu|norme|obligatoire|il faut|lot|forfait|ensemble)\b/i;

describe("pack charpente : le contrat commun", () => {
  const p = PACK_CHARPENTE;

  it("forme : mots sans accent, questions courtes finissant par « ? », choix avec leurs mots, 3 rappels au plus", () => {
    expect(p.ouvrages.length).toBeGreaterThanOrEqual(6);
    expect(p.ouvrages.length).toBeLessThanOrEqual(10);
    expect(p.lexique.length).toBeGreaterThanOrEqual(12);
    expect(p.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(p.ouvrages.map((o) => o.id)).size).toBe(p.ouvrages.length);
    const mots = p.ouvrages.flatMap((o) => o.mots);
    expect(new Set(mots).size).toBe(mots.length);
    for (const o of p.ouvrages) {
      for (const m of o.mots) expect(m, o.id).toBe(sansAccent(m));
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      const obligatoires = o.champs.filter((c) => !c.facultatif);
      expect(obligatoires.length, o.id).toBeLessThanOrEqual(6);
      for (const c of o.champs) {
        expect(c.question.trim().endsWith("?"), `${o.id}.${c.cle}`).toBe(true);
        expect(c.question.length, `${o.id}.${c.cle}`).toBeLessThanOrEqual(110);
        expect(c.question, `${o.id}.${c.cle}`).not.toMatch(/quelle quantité/i);
        for (const m of c.mots ?? []) expect(m, `${o.id}.${c.cle}`).toBe(sansAccent(m));
        if (c.type === "choix") {
          expect(c.choix!.length, `${o.id}.${c.cle}`).toBeGreaterThanOrEqual(2);
          expect(c.choix!.length, `${o.id}.${c.cle}`).toBeLessThanOrEqual(5);
          for (const x of c.choix!) {
            expect(x.mots.length).toBeGreaterThan(0);
            for (const m of x.mots) expect(m, `${o.id}.${c.cle}=${x.valeur}`).toBe(sansAccent(m));
          }
        } else expect(c.unite, `${o.id}.${c.cle}`).toBeDefined();
      }
      for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${o.id} : dépend de ${d}`).toBe("nombre");
      const rappels = typeof o.rappels === "function" ? o.rappels({}) : (o.rappels ?? []);
      expect(rappels.length, o.id).toBeLessThanOrEqual(3);
    }
    for (const x of p.lexique) for (const f of x.formes) expect(mots.includes(sansAccent(f)) && sansAccent(f) !== sansAccent(x.mot), `forme « ${f} »`).toBe(false);
  });

  it("l'artisan ne sait rien : aucune quantité, ni marque, ni « undefined »", () => {
    for (const o of p.ouvrages) {
      const liste = calc(o.id, {}, o.champs.map((c) => c.cle));
      expect(liste.lignes.length, o.id).toBeGreaterThan(0);
      for (const x of liste.lignes) {
        const texte = `${x.designation} | ${x.texte} | ${x.unite} | ${x.calcul} | ${x.aPreciser ?? ""}`;
        expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, o.id).not.toMatch(MARQUES);
        expect(x.quantite, `${o.id} : ${x.designation}`).toBeNull();
      }
    }
  });

  it("chaque choix donne une liste propre : quantité entière positive, ni marque, ni norme, ni « lot »", () => {
    for (const o of p.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      const variantes = choix.length === 0 ? [{}] : choix.flatMap((c) => c.choix!.map((x) => ({ [c.cle]: x.valeur })));
      for (const v of variantes) {
        const donnees: Record<string, number | string> = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        const liste = calc(o.id, donnees);
        expect(liste.enAttente, o.id).toEqual([]);
        for (const x of liste.lignes) {
          const texte = `${x.designation} ${x.texte} ${x.calcul} ${x.aPreciser ?? ""}`;
          expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(texte, o.id).not.toMatch(MARQUES);
          expect(texte, o.id).not.toMatch(INTERDITS);
          expect(Number.isInteger(x.quantite), `${o.id} ${x.designation}`).toBe(true);
          expect(x.quantite!, o.id).toBeGreaterThan(0);
        }
        for (const r of liste.rappels) {
          expect(r).not.toMatch(MARQUES);
          expect(r).not.toMatch(INTERDITS);
        }
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_PEINTURE } from "../../src/packs/peinture/pack.js";

const P = [PACK_PEINTURE];

function calc(ouvrage: string, donnees: Record<string, number | string>, inconnus: string[] = []): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  fiche.ouvrages.push({ n: 1, pack: PACK_PEINTURE.id, ouvrage, donnees, inconnus, confirmes: [] });
  return calculerLaListe(P, fiche);
}
const une = (l: ListeDePacks): LigneDeListe => {
  expect(l.lignes).toHaveLength(1);
  return l.lignes[0]!;
};
const dire = (fiche: FichePacks, message: string): TourDePack => appliquerLeTour(P, fiche, message, lireSansIa(P, fiche, message) ?? remplirParLeCode(P, fiche, message));
const jouer = (phrases: string[]): TourDePack => phrases.reduce<TourDePack>((t, p) => dire(t.fiche, p), { fiche: ficheVide(), reponse: "", question: null, liste: calculerLaListe(P, ficheVide()), refus: [] });

describe("pack peinture : surface × couches ÷ rendement du pot, rien de supposé", () => {
  it("murs : litres, puis pots quand la contenance est dite", () => {
    // 40 m² × 2 couches ÷ 10 m²/L = 8 L.
    const a = une(calc("peinture-murs", { surface: 40, couches: 2, rendement: 10, finition: "mat", teinte: "blanc" }));
    expect(a.designation).toBe("Peinture murs intérieurs, mat, blanc");
    expect(a.texte).toBe("8 litres");
    expect(a.calcul).toBe("40 m² × 2 couches ÷ 10 m² par litre = 8 L");
    expect(a.aPreciser).toBe("Contenance des pots : à préciser avec ton négoce");
    // 8 L ÷ 5 L = 1,6 → 2 pots de 5 L. Teinté : la teinte reste à préciser.
    const b = une(calc("peinture-murs", { surface: 40, couches: 2, rendement: 10, finition: "satin", teinte: "teinte", pot: "5L" }));
    expect(b.designation).toBe("Peinture murs intérieurs, satin, teinté");
    expect(b.texte).toBe("2 pots de 5 L");
    expect(b.aPreciser).toBe("Teinte (référence du nuancier) : à préciser avec ton négoce");
    // Pièce de 4 × 3 m, 2,50 m de haut : 2 × (4 + 3) × 2,5 = 35 m² ; 35 × 2 ÷ 12 = 5,83 L → 3 pots de 2,5 L (2,33).
    const c = une(calc("peinture-murs", { surface: 2 * (4 + 3) * 2.5, couches: 2, rendement: 12, finition: "velours", teinte: "blanc", pot: "2.5L" }));
    expect(c.texte).toBe("3 pots de 2,5 L");
  });

  it("murs : la marge n'existe que dite, et deux pièces de la même peinture s'additionnent avant l'arrondi", () => {
    // 8 L + 10 % = 8,8 L → 9 litres.
    const m = calc("peinture-murs", { surface: 40, couches: 2, rendement: 10, finition: "mat", teinte: "blanc", marge: 10 });
    expect(une(m).texte).toBe("9 litres");
    expect(m.rappels.join(" ")).not.toMatch(/Quantités nettes/);
    expect(calc("peinture-murs", { surface: 40, couches: 2, rendement: 10, finition: "mat", teinte: "blanc" }).rappels.join(" ")).toMatch(/Quantités nettes/);
    // 40 × 2 ÷ 10 = 8 L et 22 × 2 ÷ 10 = 4,4 L : 12,4 L → 13 litres (et non 8 + 5).
    const fiche = ficheVide();
    fiche.ouvrages.push({ n: 1, pack: "peinture", ouvrage: "peinture-murs", donnees: { surface: 40, couches: 2, rendement: 10, finition: "mat", teinte: "blanc" }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 2, pack: "peinture", ouvrage: "peinture-murs", donnees: { surface: 22, couches: 2, rendement: 10, finition: "mat", teinte: "blanc" }, inconnus: [], confirmes: [] });
    // Une autre finition reste une autre ligne.
    fiche.ouvrages.push({ n: 3, pack: "peinture", ouvrage: "peinture-murs", donnees: { surface: 10, couches: 1, rendement: 10, finition: "satin", teinte: "blanc" }, inconnus: [], confirmes: [] });
    const l = calculerLaListe(P, fiche).lignes;
    expect(l.map((x) => x.texte)).toEqual(["13 litres", "1 litre"]);
  });

  it("plafond", () => {
    // 12 × 2 ÷ 8 = 3 L → 3 pots de 1 L.
    expect(une(calc("peinture-plafond", { surface: 12, couches: 2, rendement: 8, finition: "mat", teinte: "blanc", pot: "1L" })).texte).toBe("3 pots de 1 L");
    // 25 × 1 ÷ 10 = 2,5 L → 1 seau de 15 L ; sans contenance dite : 3 litres.
    const a = une(calc("peinture-plafond", { surface: 25, couches: 1, rendement: 10, finition: "mat", teinte: "blanc", pot: "15L" }));
    expect(a.designation).toBe("Peinture plafond, mat, blanc");
    expect(a.texte).toBe("1 seau de 15 L");
    expect(a.aPreciser).toBeUndefined();
    expect(une(calc("peinture-plafond", { surface: 25, couches: 1, rendement: 10, finition: "mat", teinte: "blanc" })).texte).toBe("3 litres");
  });

  it("boiseries", () => {
    // 18 × 2 ÷ 12 = 3 L.
    const a = une(calc("peinture-boiseries", { surface: 18, couches: 2, rendement: 12, finition: "satin", teinte: "blanc", pot: "1L" }));
    expect(a.designation).toBe("Peinture laque pour boiseries, satin, blanc");
    expect(a.texte).toBe("3 pots de 1 L");
    expect(a.aPreciser).toBe("Acrylique ou glycéro : à préciser avec ton négoce");
    // 10 × 3 ÷ 14 = 2,14 L → 3 litres.
    expect(une(calc("peinture-boiseries", { surface: 10, couches: 3, rendement: 14, finition: "brillant", teinte: "teinte" })).texte).toBe("3 litres");
  });

  it("impression (sous-couche)", () => {
    // 170 × 1 ÷ 9 = 18,89 L → 2 seaux de 15 L.
    const a = une(calc("impression", { surface: 170, couches: 1, rendement: 9, support: "plaque", pot: "15L" }));
    expect(a.designation).toBe("Impression (sous-couche) pour plaques de plâtre");
    expect(a.texte).toBe("2 seaux de 15 L");
    expect(a.aPreciser).toBeUndefined();
    // 30 × 1 ÷ 10 = 3 L ; support non dit : le type reste à préciser.
    const b = une(calc("impression", { surface: 30, couches: 1, rendement: 10 }));
    expect(b.designation).toBe("Impression (sous-couche)");
    expect(b.texte).toBe("3 litres");
    expect(b.aPreciser).toMatch(/^Type d'impression selon ton support, contenance des pots/);
  });

  it("enduit de lissage : surface × passes × consommation du sac, vendu au kg", () => {
    // 120 × 2 × 0,4 = 96 kg.
    const a = une(calc("enduit-lissage", { surface: 120, passes: 2, consommation: 0.4, forme: "poudre" }));
    expect(a.designation).toBe("Enduit de lissage en poudre");
    expect(a.texte).toBe("96 kg");
    expect(a.calcul).toBe("120 m² × 2 passes × 0,4 kg par m² = 96 kg");
    expect(a.aPreciser).toBe("Poids des sacs : à préciser avec ton négoce");
    // 60 × 1 × 0,3 = 18 kg.
    const b = une(calc("enduit-lissage", { surface: 60, passes: 1, consommation: 0.3, forme: "pate" }));
    expect(b.designation).toBe("Enduit de lissage en pâte prêt à l'emploi");
    expect(b.texte).toBe("18 kg");
  });

  it("toile de verre : surface ÷ rouleau dit", () => {
    // 30 m² ÷ 50 = 0,6 → 1 rouleau.
    const a = une(calc("toile-de-verre", { surface: 30, rouleau: "r50" }));
    expect(a.designation).toBe("Toile de verre à peindre, rouleau de 50 m²");
    expect(a.texte).toBe("1 rouleau de 50 m²");
    // 60 ÷ 25 = 2,4 → 3 rouleaux.
    expect(une(calc("toile-de-verre", { surface: 60, rouleau: "r25" })).texte).toBe("3 rouleaux de 25 m²");
    // 50 ÷ 25 = 2 tout juste ; avec 10 % dits : 55 ÷ 25 = 2,2 → 3.
    expect(une(calc("toile-de-verre", { surface: 50, rouleau: "r25" })).texte).toBe("2 rouleaux de 25 m²");
    expect(une(calc("toile-de-verre", { surface: 50, rouleau: "r25", marge: 10 })).texte).toBe("3 rouleaux de 25 m²");
  });

  it("papier peint : compté en lés, sans raccord supposé", () => {
    // 12 m ÷ 0,53 = 22,6 → 23 lés ; 10,05 ÷ 2,5 = 4 lés par rouleau ; 23 ÷ 4 = 5,75 → 6 rouleaux.
    const a = une(calc("papier-peint", { longueur: 12, hauteur: 2.5, rouleau: "standard" }));
    expect(a.designation).toBe("Papier peint, rouleau de 10,05 × 0,53 m");
    expect(a.texte).toBe("6 rouleaux");
    expect(a.calcul).toBe("12 m de murs ÷ 0,53 m = 23 lés de 2,5 m ; 4 lés par rouleau de 10,05 m ; soit 6 rouleaux");
    // Hauteur 2,60 m : 3 lés par rouleau seulement ; 23 ÷ 3 = 7,67 → 8 rouleaux.
    expect(une(calc("papier-peint", { longueur: 12, hauteur: 2.6, rouleau: "standard" })).texte).toBe("8 rouleaux");
    // Grande largeur : 12 ÷ 1,06 = 11,3 → 12 lés ; 4 par rouleau → 3 rouleaux.
    expect(une(calc("papier-peint", { longueur: 12, hauteur: 2.5, rouleau: "large" })).texte).toBe("3 rouleaux");
    // 8 rouleaux + 10 % dits = 8,8 → 9.
    expect(une(calc("papier-peint", { longueur: 12, hauteur: 2.6, rouleau: "standard", marge: 10 })).texte).toBe("9 rouleaux");
    expect(calc("papier-peint", { longueur: 12, hauteur: 2.5, rouleau: "standard" }).rappels.join(" ")).toMatch(/sans raccord de motif/);
  });

  it("façade, lasure, vernis", () => {
    // 150 × 2 ÷ 6 = 50 L → 4 seaux de 15 L (3,33).
    const f = une(calc("peinture-facade", { surface: 150, couches: 2, rendement: 6, teinte: "teinte", pot: "15L" }));
    expect(f.designation).toBe("Peinture de façade, teinté");
    expect(f.texte).toBe("4 seaux de 15 L");
    // 80 × 2 ÷ 8 = 20 L.
    expect(une(calc("peinture-facade", { surface: 80, couches: 2, rendement: 8, teinte: "blanc" })).texte).toBe("20 litres");
    // 30 × 2 ÷ 12 = 5 L.
    const l = une(calc("lasure", { surface: 30, couches: 2, rendement: 12, aspect: "incolore", pot: "5L" }));
    expect(l.designation).toBe("Lasure bois, incolore");
    expect(l.texte).toBe("1 pot de 5 L");
    // 45 × 3 ÷ 15 = 9 L.
    expect(une(calc("lasure", { surface: 45, couches: 3, rendement: 15, aspect: "teinte" })).texte).toBe("9 litres");
    // 20 × 3 ÷ 10 = 6 L → 3 pots de 2,5 L (2,4).
    const v = une(calc("vernis", { surface: 20, couches: 3, rendement: 10, finition: "satin", pot: "2.5L" }));
    expect(v.designation).toBe("Vernis bois, satin");
    expect(v.texte).toBe("3 pots de 2,5 L");
    // 8 × 2 ÷ 12 = 1,33 L → 2 litres.
    expect(une(calc("vernis", { surface: 8, couches: 2, rendement: 12, finition: "mat" })).texte).toBe("2 litres");
  });

  it("l'artisan ne sait pas : la ligne sort sans quantité, jamais inventée (aucun rendement supposé)", () => {
    for (const id of ["peinture-murs", "peinture-plafond", "peinture-boiseries", "impression", "peinture-facade", "lasure", "vernis"]) {
      const l = une(calc(id, { surface: 40, couches: 2 }, ["rendement", "finition", "teinte", "aspect"]));
      expect(l.quantite, id).toBeNull();
      expect(l.texte, id).toBe("Quantité à préciser avec ton négoce");
      expect(l.aPreciser, id).toMatch(/il manque : rendement du pot/);
      expect(`${l.designation} ${l.aPreciser}`, id).not.toMatch(/undefined|NaN/);
    }
    expect(une(calc("peinture-murs", { surface: 40, couches: 2 }, ["rendement", "finition", "teinte"])).designation).toBe("Peinture murs intérieurs, finition à préciser, teinte à préciser");
    const e = une(calc("enduit-lissage", { surface: 60, passes: 2 }, ["consommation", "forme"]));
    expect(e.quantite).toBeNull();
    expect(e.designation).toBe("Enduit de lissage (poudre ou pâte à préciser)");
    // Format de rouleau inconnu : la surface nette en m², le négoce donne le rouleau.
    const t = une(calc("toile-de-verre", { surface: 30 }, ["rouleau"]));
    expect(t.texte).toBe("30 m²");
    expect(t.aPreciser).toMatch(/^Format des rouleaux/);
    expect(une(calc("toile-de-verre", {}, ["surface", "rouleau"])).quantite).toBeNull();
    // 12 × 2,5 = 30 m².
    const p = une(calc("papier-peint", { longueur: 12, hauteur: 2.5 }, ["rouleau"]));
    expect(p.texte).toBe("30 m²");
    expect(p.aPreciser).toMatch(/^Format des rouleaux/);
    expect(une(calc("papier-peint", { longueur: 12, rouleau: "standard" }, ["hauteur"])).quantite).toBeNull();
  });
});

describe("pack peinture : conversations sans IA", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question, la liste sort", () => {
    const t = jouer(["peinture murs 40 m2, 2 couches, rendement 10 m2 au litre, mat blanc, en pots de 5 l"]);
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ surface: 40, couches: 2, rendement: 10, finition: "mat", teinte: "blanc", pot: "5L" });
    expect(t.question).toBeNull();
    expect(t.liste.lignes).toHaveLength(1);
    expect(t.liste.lignes[0]!.designation).toBe("Peinture murs intérieurs, mat, blanc");
    // 40 × 2 ÷ 10 = 8 L → 2 pots de 5 L.
    expect(t.liste.lignes[0]!.texte).toBe("2 pots de 5 L");
  });

  it("l'artisan pressé, deux ouvrages : la toile de verre puis le plafond", () => {
    const t = jouer(["toile de verre 30 m2 en rouleaux de 50, et peinture plafond 15 m2 2 couches satin blanc rendement 10 m2 au litre"]);
    expect(t.question).toBeNull();
    expect(t.liste.lignes.map((l) => l.texte)).toEqual(["1 rouleau de 50 m²", "3 litres"]);
  });

  it("l'artisan perdu est guidé une question à la fois ; « je ne sais pas » au rendement ne donne aucun litre", () => {
    let t = jouer(["j'ai de la peinture à faire"]);
    expect(t.question?.texte).toBe(PACK_PEINTURE.accueil);
    expect(t.question?.boutons).toContain("Peinture des murs");
    t = dire(t.fiche, "Peinture des murs");
    const posees: string[] = [];
    const reponses: [RegExp, string][] = [[/surface/i, "35"], [/couches/i, "2"], [/rendement/i, "Je ne sais pas"], [/finition/i, "Satin"], [/Blanc ou teinté/i, "Teinté"]];
    for (let i = 0; i < 10 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([k]) => k.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(posees).toEqual(["Quelle surface de murs à peindre, en m² ?", "Combien de couches ?", "Quel rendement sur ton pot, en m² par litre ?", "Quelle finition : mat, velours, satin ou brillant ?", "Blanc ou teinté ?"]);
    expect(t.question).toBeNull();
    expect(t.liste.lignes).toHaveLength(1);
    expect(t.liste.lignes[0]!.designation).toBe("Peinture murs intérieurs, satin, teinté");
    expect(t.liste.lignes[0]!.quantite).toBeNull();
    expect(t.reponse).toMatch(/à préciser avec ton négoce/);
  });

  it("l'artisan perdu, papier peint : trois questions, puis les rouleaux", () => {
    let t = jouer(["je dois poser du papier peint dans une chambre"]);
    expect(t.question?.texte).toBe("Quelle longueur de murs à tapisser en tout, en mètres ?");
    t = dire(t.fiche, "12");
    expect(t.question?.texte).toBe("Quelle hauteur à tapisser, en mètres ?");
    t = dire(t.fiche, "2,5 m");
    expect(t.question?.boutons).toEqual(["10,05 × 0,53 m", "10,05 × 1,06 m", "Je ne sais pas"]);
    t = dire(t.fiche, "10,05 × 0,53 m");
    expect(t.question).toBeNull();
    expect(t.liste.lignes[0]!.texte).toBe("6 rouleaux");
  });

  it("un rendement invraisemblable se confirme, et une opération dite est calculée par le code", () => {
    let t = jouer(["peinture murs 40 m2, 2 couches, rendement 40 m2 au litre, mat blanc"]);
    expect(t.question?.texte).toMatch(/c'est inhabituel/);
    t = dire(t.fiche, "Non, je corrige");
    expect(t.question?.texte).toBe("Quel rendement sur ton pot, en m² par litre ?");
    t = dire(t.fiche, "10");
    expect(t.liste.lignes[0]!.texte).toBe("8 litres");
    // Pièce de 4 × 3 m en 2,50 m de haut : l'IA écrit l'opération, le moteur calcule 35 m².
    const u = appliquerLeTour(P, ficheVide(), "les murs d'une chambre de 4 par 3, 2,50 de haut, 2 couches", { ouvrages: [{ pack: "peinture", ouvrage: "peinture-murs", donnees: [{ cle: "surface", valeurs: ["2*(4+3)*2.5"] }, { cle: "couches", valeurs: ["2"] }, { cle: "rendement", valeurs: ["10"] }] }] });
    expect(u.fiche.ouvrages[0]!.donnees).toEqual({ surface: 35, couches: 2 });
    expect(u.refus).toEqual(["valeur non dite : peinture-murs.rendement = 10"]);
  });
});

describe("pack peinture : le contrat commun", () => {
  const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|siniat|velux|weber|toupret|seigneurie|zolpan|tollens|dulux|ripolin|levis|sikkens|v33|guittet|gauthier|unikalo|quelyd|semin|pliolite|sika|bostik)\b/i;

  it("mots sans accent, questions courtes finissant par « ? », choix avec leurs mots, dépendances numériques", () => {
    expect(PACK_PEINTURE.ouvrages.length).toBeGreaterThanOrEqual(6);
    expect(PACK_PEINTURE.ouvrages.length).toBeLessThanOrEqual(10);
    expect(PACK_PEINTURE.lexique.length).toBeGreaterThanOrEqual(12);
    expect(PACK_PEINTURE.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(PACK_PEINTURE.ouvrages.map((o) => o.id)).size).toBe(PACK_PEINTURE.ouvrages.length);
    const mots = PACK_PEINTURE.ouvrages.flatMap((o) => o.mots);
    expect(new Set(mots).size).toBe(mots.length);
    for (const o of PACK_PEINTURE.ouvrages) {
      for (const m of o.mots) expect(m, o.id).toBe(sansAccent(m));
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      const obligatoires = o.champs.filter((c) => !c.facultatif);
      expect(obligatoires.length, o.id).toBeGreaterThanOrEqual(2);
      expect(obligatoires.length, o.id).toBeLessThanOrEqual(6);
      for (const c of o.champs) {
        expect(c.question.trim().endsWith("?"), `${o.id}.${c.cle}`).toBe(true);
        expect(c.question.length, `${o.id}.${c.cle}`).toBeLessThanOrEqual(110);
        for (const m of c.mots ?? []) expect(m, `${o.id}.${c.cle}`).toBe(sansAccent(m));
        if (c.type === "choix") {
          expect((c.choix ?? []).length).toBeGreaterThanOrEqual(2);
          for (const x of c.choix ?? []) {
            expect(x.mots.length, `${o.id}.${c.cle}=${x.valeur}`).toBeGreaterThan(0);
            for (const m of x.mots) expect(m, `${o.id}.${c.cle}=${x.valeur}`).toBe(sansAccent(m));
          }
        } else expect(c.unite).toBeDefined();
      }
      for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${o.id} : ${d}`).toBe("nombre");
    }
  });

  it("aucune marque, aucun trou, aucune quantité sur du vide ; chaque choix donne une quantité entière", () => {
    const texte = JSON.stringify(PACK_PEINTURE, (_k, v: unknown) => (typeof v === "function" ? undefined : v));
    expect(texte).not.toMatch(MARQUES);
    expect(texte).not.toMatch(/\bDTU\b|\bnorme\b|obligatoire|il faut/i);
    for (const o of PACK_PEINTURE.ouvrages) {
      const vide = calc(o.id, {}, o.champs.map((c) => c.cle));
      for (const l of vide.lignes) {
        expect(`${l.designation} | ${l.texte} | ${l.calcul} | ${l.aPreciser ?? ""}`, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(l.quantite, o.id).toBeNull();
      }
      for (const r of vide.rappels) expect(r).not.toMatch(MARQUES);
      expect(vide.rappels.length, o.id).toBeLessThanOrEqual(3);
      const choix = o.champs.filter((c) => c.type === "choix");
      for (const v of choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })))) {
        const donnees: Record<string, number | string> = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        for (const l of calc(o.id, donnees).lignes) {
          const ou = `${o.id} ${JSON.stringify(v)} : ${l.designation}`;
          expect(`${l.designation} ${l.texte} ${l.calcul} ${l.aPreciser ?? ""}`, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity|\b(?:lot|forfait|ensemble)\b/);
          expect(`${l.designation} ${l.texte}`, ou).not.toMatch(MARQUES);
          expect(Number.isInteger(l.quantite), ou).toBe(true);
          expect(l.quantite, ou).toBeGreaterThan(0);
        }
      }
    }
  });
});

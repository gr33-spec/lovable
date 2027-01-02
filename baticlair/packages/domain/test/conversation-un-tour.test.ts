import { describe, expect, it } from "vitest";
import { ETAPE_OUBLIS, oublisProposes, poserLaQuestion, reponseSansModele, appliquerLesGestes, calculerLaFiche, ficheVide, gesteLu, prochaineQuestion, refermer, ROOFING_REFERENTIAL as REF, tableauDuChantier, type FicheDeChantier } from "../src/index.js";

/**
 * CHAQUE DÉFAUT VU AU BANC, REJOUÉ SANS IA (Greg, 27 décembre 2026 : « plus jamais un défaut déjà signalé ne doit revenir »). Les gestes
 * sont ceux que le cerveau a vraiment rendus ; la liste est celle du tableau, pendant puis une fois la conversation refermée.
 */
type Article = [article: string, quantite?: string, unite?: string, longueur?: string];
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true }) as never;
function tour(dit: string, articles: Article[]) {
  const gestes = articles.map(([article, quantite, unite, longueur]) => gesteLu({ g: "ajoute", article, quantite, unite, longueur })!);
  const { fiche } = appliquerLesGestes(REF, ficheVide("roofing"), gestes, { dit, calculer });
  const ecran = calculer(fiche);
  const lignes = (f: FicheDeChantier) => tableauDuChantier(REF, f, calculer(f)).map((l) => `${l.nom} = ${(l.quantite ?? "?").replace(/\s/g, " ")}`);
  return { pendant: lignes(fiche), fermee: lignes(refermer(REF, fiche, ecran)), question: prochaineQuestion(REF, fiche, ecran, calculer)?.texte ?? null };
}

const CAS: { nom: string; dit: string; articles: Article[]; attendu: RegExp[]; /** Une fois les questions fermées seulement. */ ferme?: RegExp[]; jamais?: RegExp[]; question?: RegExp }[] = [
  { nom: "le modèle de la gouttière laissé de côté garde ses longueurs", dit: "60 m² d'ardoise 32 22 à Paimpol, 12 m de gouttière zinc, deux descentes de 3 m", articles: [["Couverture ardoise 32x22", "60", "m²"], ["Gouttière zinc", "12", "m"], ["Descente zinc", "2", "pièces", "3"]], attendu: [/^Gouttière zinc.* = 4 longueurs de 4 m/, /^Tubes de descente zinc.* = 3 tubes/] },
  { nom: "« les pointes » : celles de tout le bois", dit: "tuiles HP10 100 m2, liteaux 27x40, contre-liteaux 27x40 et les pointes", articles: [["Couverture tuiles HP10", "100", "m²"], ["Liteaux 27x40"], ["Contre-liteaux 27x40"], ["Pointes"]], attendu: [/^Pointes 70 mm pour liteaux.* = 3 boîtes/, /^Pointes 70 mm pour contre-liteaux.* = 3 boîtes/] },
  { nom: "chevrons tous les 45", dit: "ardoise 32 22 60 m2 liteaux 18x38 chevrons tous les 45 cm et les pointes", articles: [["Couverture ardoise 32x22", "60", "m²"], ["Liteaux 18x38"], ["Chevrons entraxe 45 cm"], ["Pointes"]], attendu: [/^Pointes 50 mm pour liteaux.* = 3 boîtes/], jamais: [/chevron/i] },
  { nom: "pointes de la volige et des pattes", dit: "zinc joint debout 50 m2 rampant 5 m je façonne 0,65 volige 18x200 les pointes", articles: [["Couverture zinc joint debout 0,65", "50", "m²"], ["Rampant 5 m"], ["Je façonne"], ["Volige 18x200"], ["Pointes"]], attendu: [/^Pointes 50 mm pour voliges.* = 2 boîtes/, /pattes de joint debout = 600/] },
  { nom: "une gouttière sans longueur : la seule question", dit: "la gouttière zinc demi-ronde de 25", articles: [["Gouttière zinc demi-ronde dév. 25"]], attendu: [/^Gouttière zinc demi-ronde dév\. 25 = \?/], question: /^Combien de mètres de gouttière \?$/ },
  { nom: "sur volige : elle couvre le toit", dit: "toit ardoise 32 22 de 90 m2 sur volige sapin de 18", articles: [["Couverture ardoise 32x22", "90", "m²"], ["Volige sapin 18 mm"]], attendu: [/^Voliges sapin 18 mm = 95 m²/] },
  { nom: "deux pans d'ardoise, la terrasse en zinc garde les siens", dit: "les deux pans 120 m² en ardoise 30 20 et la terrasse en zinc joint debout 3 m de rampant par 4 m, bobine de 650, je façonne", articles: [["Couverture ardoise 30x20", "120", "m²"], ["Deux pans"], ["Couverture zinc joint debout", "12", "m²"], ["Rampant 3 m"], ["Je façonne"]], attendu: [/^Bobine zinc.* = 23 m/] },
  { nom: "le feutre est celui du bac", dit: "20 m de long deux pans de 6 m bac acier avec le feutre", articles: [["Couverture bac acier gris anthracite", "240", "m²"], ["Rampant 6 m"], ["Longueur du toit 20 m"], ["Deux pans"], ["Feutre anti-condensation pour bac acier", "240", "m²"]], attendu: [/^Plaques bac acier.*feutre.* = 40 pièces/] },
  { nom: "les jouées suivent l'ardoise du toit", dit: "ardoise 30 20 85 m² toit compliqué, jouées en ardoise 3 m²", articles: [["Couverture ardoise 30x20, toit compliqué", "85", "m²"], ["Jouées de chien-assis en ardoise", "3", "m²"]], attendu: [/^Ardoises naturelles 30×20 = [45] \d{3} pièces/], jamais: [/ = 3 m²/] },
  { nom: "ce qui est déjà en place ne se commande pas", dit: "le tour de la cheminée en zinc, le toit est en ardoise déjà en place, je façonne", articles: [["Abergement de cheminée zinc"], ["Couverture ardoise déjà en place"], ["Je façonne"]], attendu: [], ferme: [/^Feuilles zinc naturel 2 × 1 m, 0,65 mm = 1 pièce/], jamais: [/ardoise/i], question: /^Souche de cheminée/ },
  { nom: "rives des deux côtés : un rampant chacune", dit: "ardoise 32x22, 50 m², longueur 10 m, rampant 5 m, rives zinc des deux côtés, je façonne", articles: [["Couverture ardoise 32x22", "50", "m²"], ["Longueur du toit 10 m"], ["Rampant 5 m"], ["Rives zinc des deux côtés"], ["Je façonne"]], attendu: [/^Feuilles zinc.* = 2 pièces/] },
  { nom: "« 3 m de tuyau de descente », « crochets standard », « un jeu de coudes »", dit: "ardoise 32x22 50 m², crochets inox 11 cm, crochets standard, descente zinc, 3 m de tuyau de descente, un jeu de coudes", articles: [["Couverture ardoise 32x22", "50", "m²"], ["Crochets inox 11 cm"], ["Crochets standard"], ["Descente zinc", "1", "pièces"], ["Tuyau de descente", "3", "m"], ["Jeu de coudes", "1", "pièces"]], attendu: [/^Tubes de descente zinc.* = 2 tubes/, /^Coudes de descente.* = 2/], jamais: [/^Crochets standard/, /^Jeu/, /^Tubes.*\?/] },
  { nom: "deux Velux côte à côte : un raccord combiné", dit: "60 m² d'ardoise 30 20 et deux Velux SK06 côte à côte", articles: [["Couverture ardoise 30x20", "60", "m²"], ["Velux SK06", "2", "pièces"]], attendu: [/^Raccords combinés.* = 1 pièce/] },
  { nom: "rampant 6 m, 60 m² par côté, une gouttière : 10 m, sans question", dit: "HP10, deux pans, rampant de 6 mètres, 60 m² par côté, une gouttière", articles: [["Couverture tuiles HP10", "120", "m²"], ["Deux pans"], ["Rampant 6 m"], ["Gouttière", "10", "m"]], attendu: [/^Tuiles HP10 = 1 386 pièces/, /^Gouttière.* = 3 longueurs/], question: /^Je t'ajoute aussi/ },
  { nom: "ses crochets et ses feuilles, comptés par lui, sans question", dit: "ardoise 32 22 60 m2 trois boîtes de crochets à agrafe, une boîte à pointe, deux feuilles de zinc pour la cheminée", articles: [["Couverture ardoise 32x22", "60", "m²"], ["Crochets d'ardoise à agrafe", "3", "boîtes"], ["Crochets d'ardoise à pointe", "1", "boîtes"], ["Feuilles de zinc pour abergement de cheminée", "2", "pièces"]], attendu: [/agrafe = 3 boîtes/, /pointe = 1 boîte/, /^Feuilles de zinc pour cheminée = 2/], question: /^Je t'ajoute aussi(?!.*crochets d'ardoise)/ },
  { nom: "« toit compliqué » dit à part", dit: "toit compliqué ardoise 30 20 85 m² je façonne", articles: [["Couverture ardoise 30x20", "85", "m²"], ["Toit compliqué"], ["Je façonne"]], attendu: [/^Ardoises naturelles 30×20 = 4 [56]\d{2}/], jamais: [/compliqu/i] },
  { nom: "« 4 rampants » de rive", dit: "ardoise 32 22 deux pans rampant 5 m, rives zinc de chaque côté toutes faites", articles: [["Couverture ardoise 32x22", "100", "m²"], ["Rampant 5 m"], ["Deux pans"], ["Rive zinc toute faite", "4", "rampants"], ["Je commande façonné"]], attendu: [/^Rive zinc.* = 10 longueurs de 2 m/] },
  { nom: "« 2 rives de 5 m »", dit: "zinc joint debout 17 m par 5 m je façonne habillage de rive à gauche et à droite", articles: [["Couverture zinc joint debout 0,65", "85", "m²"], ["Rampant 5 m"], ["Je façonne"], ["Habillage de rive zinc 0,65", "2", "rives de 5 m"]], attendu: [/^Feuilles zinc.* = 2 pièces/] },
  { nom: "une surface au sol se demande en rampant", dit: "la maison fait 100 mètres carrés au sol en ardoise 32 22", articles: [["Couverture ardoise 32x22"], ["Surface au sol 100 m²", "100", "m²"]], attendu: [/^Couverture ardoise 32x22/], jamais: [/^Surface/], question: /^Longueur du rampant/ },
  { nom: "« au sol » oublié par le cerveau", dit: "un garage en tuiles HP10, 40 mètres carrés au sol", articles: [["Couverture tuiles HP10", "40", "m²"]], attendu: [/^Tuiles/], question: /^Longueur du rampant/ },
  { nom: "trois boîtes de vis : le contenant est l'unité", dit: "mets trois boîtes de vis en plus", articles: [["Boîtes de vis", "3", "boîtes"]], attendu: [/^Vis = 3 boîtes/], jamais: [/^Boîtes de/] },
  { nom: "la gouttière d'un toit coté se déduit", dit: "Couverture ardoise 32x22, 50 m², longueur 10 m, rampant 5 m\nGouttière dév. 25 sur bandeau zinc\nRives zinc des deux côtés", articles: [["Couverture ardoise 32x22", "50", "m²"], ["Longueur du toit 10 m"], ["Rampant 5 m"], ["Gouttière dév. 25 sur bandeau zinc"], ["Rive zinc", "10", "m de chaque côté"], ["Je façonne"]], attendu: [/^Gouttière.* = 3 longueurs de 4 m/, /^Feuilles zinc.* = 2 pièces/] },
];
it("deux toits dits en données : les pans au grand, le rampant et la longueur à celui dont ils font la surface", () => {
  const g = (o: object) => gesteLu(o)!;
  const { fiche } = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Couverture ardoise 30x20", quantite: "120", unite: "m²" }), g({ g: "ajoute", article: "Couverture zinc joint debout bobine 650", quantite: "12", unite: "m²" }), g({ g: "donnee", cle: "nb_pans", valeur: "2" }), g({ g: "donnee", cle: "longueur_rampant", valeur: "3" }), g({ g: "ajoute", article: "Je façonne" })], { dit: "les deux pans 120 m² en ardoise 30 20 et la terrasse en zinc joint debout 3 m de rampant par 4 m, bobine de 650, je façonne", calculer });
  expect(tableauDuChantier(REF, fiche, calculer(fiche)).map((l) => `${l.nom} = ${l.quantite}`).join("\n")).toMatch(/^Bobine zinc.* = 23 m/m);
});
describe("un tour de conversation : la liste, juste et entière", () => {
  for (const c of CAS)
    it(c.nom, () => {
      const r = tour(c.dit, c.articles);
      for (const a of c.attendu) {
        expect(r.pendant.join("\n")).toMatch(new RegExp(a.source, `${a.flags}m`));
        expect(r.fermee.join("\n")).toMatch(new RegExp(a.source, `${a.flags}m`));
      }
      for (const a of c.ferme ?? []) expect(r.fermee.join("\n")).toMatch(new RegExp(a.source, `${a.flags}m`));
      for (const j of c.jamais ?? []) expect(r.fermee.join("\n")).not.toMatch(new RegExp(j.source, `${j.flags}m`));
      if (c.question) expect(r.question).toMatch(c.question);
    });
});

describe("ses mots vont au bon endroit (rejeu du 27 décembre 2026)", () => {
  const angles = { cle: "param:nb_angles@gouttiere", texte: "Combien d'angles sur cette gouttière ?", boutons: ["0", "1", "2", "3"].map((v) => ({ label: v, valeur: v })), unite: null, libre: false };
  it("« Les descentes font trois mètres » ne répond pas à « Combien d'angles ? »", () => {
    expect(reponseSansModele(angles, "Les descentes font trois mètres.")).toBeNull();
    expect(reponseSansModele(angles, "Trois.")).toEqual([{ g: "donnee", cle: angles.cle, valeur: "3" }]);
    expect(reponseSansModele(angles, "Trois angles.")).toEqual([{ g: "donnee", cle: angles.cle, valeur: "3" }]);
  });
  it("« mets-les » ne prend que les oublis dits ; un autre n'entre que s'il l'a nommé", () => {
    const g = (o: object) => gesteLu(o)!;
    const dit = "une gouttière zinc demi-ronde dév. 25 de 20 mètres et deux descentes de 3 m";
    const depart = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Gouttière zinc demi-ronde dév. 25", quantite: "20", unite: "m" }), g({ g: "ajoute", article: "Descente zinc", quantite: "2", unite: "pièces", longueur: "3" })], { dit, calculer }).fiche;
    const proposes = oublisProposes(calculer(depart), depart.donnees);
    const offerts = proposes.slice(0, 3).map((s) => s.key);
    expect(proposes.length).toBeGreaterThan(4);
    const posee = poserLaQuestion(depart, { cle: ETAPE_OUBLIS, texte: "Je t'ajoute aussi : … ?", boutons: [], unite: null, libre: false, offerts });
    const restent = (prend: string[], phrase: string) => {
      const f = appliquerLesGestes(REF, posee, [g({ g: "suggestions", prend, laisse: [] })], { dit: `${dit}\n${phrase}`, calculer }).fiche;
      return oublisProposes(calculer(f), f.donnees).map((s) => s.key);
    };
    expect(restent(["*"], "vas-y mets-les").filter((k) => offerts.includes(k))).toEqual([]);
    const autre = proposes.at(-1)!;
    expect(restent(proposes.map((s) => s.key), "vas-y mets-les")).toContain(autre.key);
    expect(restent([autre.key], `et mets ${autre.label}`)).not.toContain(autre.key);
  });
  it("« une rive à gauche » sur un toit en zinc : une bande de rive d'un rampant, à la place des deux des oublis", () => {
    const g = (o: object) => gesteLu(o)!;
    const dit = "une terrasse en zinc joint debout 17 mètres de long cinq mètres de rampant";
    const depart = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Couverture zinc joint debout", quantite: "85", unite: "m²" }), g({ g: "ajoute", article: "Rampant 5 m" }), g({ g: "ajoute", article: "Longueur du toit 17 m" }), g({ g: "ajoute", article: "Je façonne" })], { dit, calculer }).fiche;
    const avec = appliquerLesGestes(REF, depart, [g({ g: "suggestions", prend: ["*"], laisse: [] })], { dit: `${dit}\nmets-les`, calculer }).fiche;
    for (const [article, quantite, unite] of [["Une seule rive à gauche, 5 m"], ["Rive à gauche", "1", "rive"], ["Une rive à gauche", "5", "m"]] as const) {
      const f = appliquerLesGestes(REF, avec, [g({ g: "ajoute", article, quantite, unite })], { dit: `${dit}\nmets-les\nune rive à gauche`, calculer }).fiche;
      const l = tableauDuChantier(REF, f, calculer(f)).map((x) => `${x.nom} = ${x.quantite}`).join("\n");
      expect(l).not.toMatch(/gauche|6 longueurs/);
      expect(l).toMatch(/^Feuilles zinc.* = 7 pièces/m);
    }
  });
  it("des naissances sans nombre ne montrent jamais les mètres de la gouttière (vidéo du 27 décembre 2026)", () => {
    const g = (o: object) => gesteLu(o)!;
    const depart = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Gouttière zinc demi-ronde dév. 25", quantite: "10", unite: "m" })], { dit: "10 m de gouttière zinc demi-ronde de 25", calculer }).fiche;
    const f = appliquerLesGestes(REF, depart, [g({ g: "suggestions", prend: ["*"], laisse: [] })], { dit: "10 m de gouttière zinc demi-ronde de 25\nmets-les", calculer }).fiche;
    const l = tableauDuChantier(REF, f, calculer(f)).filter((x) => /naissance/i.test(x.nom));
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ quantite: null, manque: "nombre" });
  });
  it("« deux Velux » et « deux fenêtres de toit Velux » : le même nom", () => {
    const g = (o: object) => gesteLu(o)!;
    const noms = ["Velux MK04", "Fenêtre de toit Velux MK04"].map((article) => {
      const f = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Couverture tuiles HP10", quantite: "120", unite: "m²" }), g({ g: "ajoute", article, quantite: "2", unite: "pièces" })], { dit: "120 m² en HP10 et deux velux MK04", calculer }).fiche;
      return tableauDuChantier(REF, f, calculer(f)).map((x) => `${x.nom} = ${x.quantite}`);
    });
    expect(noms[0]).toEqual(noms[1]);
  });
  it("« les pointes pour la volige » : celles de la volige, jamais collées aux pointes des pattes ; « solin » garde les bandes porte-solin", () => {
    const g = (o: object) => gesteLu(o)!;
    const lignes = (f: FicheDeChantier) => tableauDuChantier(REF, f, calculer(f)).map((x) => `${x.nom} = ${x.quantite}`).join("\n");
    const dit = "une terrasse en zinc joint debout 85 m² rampant cinq mètres, volige 18 par 200 et les pointes";
    const zinc = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Couverture zinc joint debout", quantite: "85", unite: "m²" }), g({ g: "ajoute", article: "Rampant 5 m" }), g({ g: "ajoute", article: "Volige 18 x 200" })], { dit, calculer }).fiche;
    for (const article of ["Pointes pour voliges", "Pointes pour la volige"]) {
      const l = lignes(appliquerLesGestes(REF, zinc, [g({ g: "ajoute", article })], { dit, calculer }).fiche);
      expect(l).toMatch(/^Pointes 50 mm pour voliges/m);
      expect(l).not.toMatch(/debout voliges/);
    }
    const dit2 = "un tour de cheminée en zinc, je façonne, dix mètres de solin";
    const chem = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Abergement de cheminée zinc" }), g({ g: "ajoute", article: "Je façonne" })], { dit: dit2, calculer }).fiche;
    const oui = appliquerLesGestes(REF, chem, [g({ g: "suggestions", prend: ["*"], laisse: [] })], { dit: dit2, calculer }).fiche;
    expect(lignes(oui)).toMatch(/^Bandes porte-solin/m);
    const l = lignes(appliquerLesGestes(REF, oui, [g({ g: "ajoute", article: "Solin", quantite: "10", unite: "m" })], { dit: dit2, calculer }).fiche);
    expect(l).toMatch(/^Bandes porte-solin/m);
    expect(l).not.toMatch(/^Solin = /m);
  });
  it("« je façonne », puis « mets-les » : le faîtage, l'égout et les rives du joint debout en feuilles ; commandé façonné, en longueurs", () => {
    const g = (o: object) => gesteLu(o)!;
    const liste = (facon: string) => {
      const dit = `une terrasse en zinc joint debout 17 mètres de long cinq mètres de rampant, ${facon}`;
      const f = appliquerLesGestes(REF, ficheVide("roofing"), [g({ g: "ajoute", article: "Couverture zinc joint debout", quantite: "85", unite: "m²" }), g({ g: "ajoute", article: "Rampant 5 m" }), g({ g: "ajoute", article: "Longueur du toit 17 m" }), g({ g: "ajoute", article: facon })], { dit, calculer }).fiche;
      const m = appliquerLesGestes(REF, f, [g({ g: "suggestions", prend: ["*"], laisse: [] })], { dit, calculer }).fiche;
      return tableauDuChantier(REF, m, calculer(m)).map((x) => `${x.nom} = ${x.quantite}`).join("\n");
    };
    expect(liste("Je façonne")).toMatch(/^Feuilles zinc.* = 8 pièces/m);
    expect(liste("Je façonne")).not.toMatch(/longueurs de 2 m/);
    expect(liste("Je commande façonné")).toMatch(/^Faîtage zinc.* = 9 longueurs de 2 m/m);
  });
});

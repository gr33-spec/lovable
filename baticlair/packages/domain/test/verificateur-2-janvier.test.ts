import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appliquerLesGestes, calculerLaFiche, ficheVide, gesteLu, laisserLaCase, lectureDeDevisPropre, lectureRecaleeSurLesLignes, modelePasChoisi, poserLaQuestion, prochaineQuestion, refermer, ROOFING_REFERENTIAL as REF, sansLesMetiersFermes, tableauDuChantier, toutLaisser, type FicheDeChantier, type Geste, type LectureDevis } from "../src/index.js";

/**
 * VÉRIFICATEUR INDÉPENDANT (2 janvier 2027) : chaque erreur réelle relevée sur le banc est figée ici, sur les vraies lectures de
 * devis gardées (`vraie-ia/verificateur-devis.jsonl`) et sur les gestes que le cerveau a écrits. Aucun attendu du banc n'est touché.
 */
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { options: { acceptDraft: true }, demanderLaCommune: true } as never) as never;
const CAS = new Map(
  readFileSync(new URL("./vraie-ia/verificateur-devis.jsonl", import.meta.url), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { cas: string; lines: { ref: string; designation: string }[]; lecture: LectureDevis })
    .map((c) => [c.cas, c] as const),
);
function finir(depart: FicheDeChantier) {
  let fiche = depart;
  const questions: string[] = [];
  for (let k = 0; k < 12; k += 1) {
    const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer);
    if (!q) break;
    questions.push(`${q.cle} · ${q.texte}`);
    fiche = laisserLaCase(poserLaQuestion(fiche, q), q.cle);
  }
  fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
  const tableau = tableauDuChantier(REF, fiche, calculer(fiche));
  return { questions, tableau, liste: tableau.map((l) => `${l.nom} = ${l.quantite ?? "?"}${l.unite ? ` ${l.unite}` : ""}`.replace(/[\u202f\u00a0]/g, " ")) };
}
function devis(cas: string) {
  const c = CAS.get(cas)!;
  const propre = (l: LectureDevis) => lectureDeDevisPropre(sansLesMetiersFermes(l, ["roofing"]), ["roofing"]);
  const lecture = propre(lectureRecaleeSurLesLignes(propre(c.lecture), c.lines as never) as LectureDevis);
  return finir({ ...ficheVide("roofing"), lecture } as FicheDeChantier);
}
type Tour = { dit: string; gestes: object[]; refuseLesOublis?: true };
function conversation(tours: readonly Tour[]) {
  let fiche = ficheVide("roofing");
  let dit = "";
  for (const t of tours) {
    dit += ` \n ${t.dit}`;
    // La question des oublis est posée, puis refusée : comme dans l'appli.
    if (t.refuseLesOublis) fiche = poserLaQuestion(fiche, prochaineQuestion(REF, fiche, calculer(fiche), calculer));
    fiche = appliquerLesGestes(REF, fiche, t.gestes.map((g) => gesteLu(g)).filter(Boolean) as Geste[], { dit, calculer, phrase: t.dit, structure: true }).fiche;
  }
  return finir(fiche);
}
const pose = (id: string, x: object = {}) => ({ g: "pose", id, ...x });
const ligne = (liste: readonly string[], motif: RegExp) => liste.filter((l) => motif.test(l));

describe("vérificateur indépendant (2 janvier 2027)", () => {
  it("(1) D01, D11 : « crochet inox 316 de 10 cm », « crochet inox 10 » écrits au devis sont pris", () => {
    const d01 = devis("D01").liste;
    expect(ligne(d01, /^Ardoises/)[0]).toMatch(/= 5 271 pièces/);
    expect(ligne(d01, /^Crochets d'ardoise/).every((l) => /longueur 10 cm/.test(l))).toBe(true);
    const d11 = devis("D11").liste;
    expect(ligne(d11, /^Ardoises/)[0]).toMatch(/= 2 482 pièces/);
    expect(ligne(d11, /^Crochets d'ardoise.*agrafe/)[0]).toMatch(/longueur 10 cm = 4 boîtes de 500/);
    expect(ligne(d11, /^Crochets d'ardoise.*pointe/)[0]).toMatch(/longueur 10 cm = 1 boîte de 500/);
  });

  it("(2) D13 : « soudure etain 2 bag » : 2 baguettes, la quantité écrite est finale, sans question", () => {
    const r = devis("D13");
    expect(ligne(r.liste, /tain/)).toEqual(["Étain à souder = 2 baguettes"]);
    expect(r.questions.filter((q) => !/^oublis/.test(q))).toEqual([]);
  });

  it("(3) D03 : le faîtage écrit en terre cuite ne sort pas en fibres-ciment ; « anthracite » reste « anthracite »", () => {
    const { liste } = devis("D03");
    expect(ligne(liste, /^Faîtières/)).toEqual(["Faîtières = 30 pièces"]);
    expect(liste.some((l) => /Faîtières fibres/.test(l))).toBe(false);
    expect(ligne(liste, /^Ardoises fibres-ciment/)).toEqual(["Ardoises fibres-ciment anthracite 40×24 = 1 030 pièces"]);
  });

  it("(4) B05 : format d'ardoise jamais dit : ni ardoises ni crochets en m², aucun nombre inventé", () => {
    const { tableau } = conversation([
      { dit: "C'est de l'ardoise.", gestes: [pose("toit_ardoise")] },
      { dit: "Soixante mètres carrés à peu près.", gestes: [pose("toit_ardoise", { quantite: "60", unite: "m²" })] },
    ]);
    expect(tableau.some((l) => /^Ardoises/.test(l.nom))).toBe(true);
    expect(tableau.some((l) => /^Crochets/.test(l.nom))).toBe(true);
    for (const l of tableau) expect(`${l.nom} ${l.quantite ?? ""} ${l.unite ?? ""}`).not.toMatch(/m²|m2/);
    for (const l of tableau.filter((x) => /^(?:Ardoises|Crochets)/.test(x.nom))) expect(l.quantite ?? null).toBeNull();
  });

  it("(5) D12 : tuiles au modèle illisible : « à préciser », sans la surface du toit à la place d'un nombre", () => {
    const { tableau, liste } = devis("D12");
    const tuiles = tableau.find((l) => /^Tuiles\b/.test(l.nom))!;
    expect(tuiles.quantite ?? null).toBeNull();
    expect(liste.some((l) => /88/.test(l))).toBe(false);
    expect(ligne(liste, /^Écran/)[0]).toMatch(/= 2 rouleaux/);
  });

  it("(6) D11, D12 : la gouttière sans longueur lisible ne sort qu'une fois", () => {
    for (const cas of ["D11", "D12"]) expect(ligne(devis(cas).liste, /^Gouttière/)).toHaveLength(1);
  });

  it("(7) D05, D06 : naissances, colliers et coudes écrits « y compris » restent dans la liste, sans nombre inventé", () => {
    const d05 = devis("D05").liste;
    for (const motif of [/^Naissances/, /^Colliers/, /^Coudes/]) expect(ligne(d05, motif)).toHaveLength(1);
    expect(ligne(d05, /^Naissances/)[0]).toMatch(/= \?/);
    const d06 = devis("D06").liste;
    expect(ligne(d06, /^Naissances/)).toHaveLength(1);
    expect(ligne(d06, /^Coudes/)).toEqual(["Coudes de descente zinc Ø80 = 4 pièces"]);
  });

  it("(7) B12 : « dauphins en fonte » garde « fonte » ; les coudes et les cuvettes annoncés après les oublis refusés entrent", () => {
    const { liste } = conversation([
      { dit: "Remplacement de gouttière, vingt-quatre mètres en zinc développé trente-trois.", gestes: [pose("gouttiere", { matiere: "zinc", developpe: "33", quantite: "24", unite: "m", etat: "dit" })] },
      { dit: "non c'est bon", gestes: [{ g: "suggestions", prend: [], laisse: ["*"] }], refuseLesOublis: true },
      { dit: "Avec quatre descentes de six mètres, diamètre cent.", gestes: [pose("descente", { diametre: "100", quantite: "4", unite: "pièces", longueur: "6", etat: "dit" })] },
      { dit: "Mets des dauphins en fonte.", gestes: [pose("dauphin", { quantite: "4", unite: "pièces", etat: "deduit" })] },
      { dit: "Je prends tout.", gestes: [{ g: "suggestions", prend: ["descente/coude", "descente/cuvette"], laisse: [] }] },
    ]);
    expect(ligne(liste, /^Dauphins/)).toEqual(["Dauphins fonte = 4 pièces"]);
    expect(ligne(liste, /^Coudes/)[0]).toMatch(/= 8 pièces/);
    expect(ligne(liste, /^Cuvettes/)[0]).toMatch(/= 4 pièces/);
    // Refusés, ils ne reviennent pas : les oublis dits puis refusés restent dehors.
    expect(liste.some((l) => /^(?:Talons|Naissances|Crochets de gouttière)/.test(l))).toBe(false);
  });

  it("« mets-les » pendant que la question des oublis est ouverte ne prend toujours que ce qui a été dit (règle du 27 décembre)", () => {
    const { liste } = conversation([
      { dit: "24 m de gouttière zinc de 33, quatre descentes de 6 m", gestes: [pose("gouttiere", { matiere: "zinc", developpe: "33", quantite: "24", unite: "m" }), pose("descente", { quantite: "4", unite: "pièces", longueur: "6" })] },
      { dit: "mets-les", gestes: [{ g: "suggestions", prend: ["*", "descente/cuvette", "descente/dauphin"], laisse: [] }], refuseLesOublis: true },
    ]);
    expect(liste.some((l) => /^Dauphins/.test(l))).toBe(false);
  });

  it("(8) B20 : « zinc prépatiné » dit : aucune ligne en « zinc naturel »", () => {
    const { liste } = conversation([
      { dit: "Terrasse zinc à tasseaux, quarante mètres carrés, bacs de quatre mètres.", gestes: [{ g: "chantier", rampant: "4" }, pose("toit_zinc_tasseaux", { quantite: "40", unite: "m²", etat: "dit" })] },
      { dit: "Zinc prépatiné.", gestes: [pose("toit_zinc_tasseaux", { aspect: "prépatiné" })] },
      { dit: "Dix mètres de bande de rive.", gestes: [pose("rive_zinc", { quantite: "10", unite: "m", etat: "dit" })] },
      { dit: "Je façonne.", gestes: [{ g: "chantier", faconnage: "je_faconne" }] },
    ]);
    expect(liste.some((l) => /zinc naturel/.test(l))).toBe(false);
    expect(ligne(liste, /^Bobine/)[0]).toMatch(/^Bobine zinc prépatiné .* = 71 m/);
    expect(ligne(liste, /^Feuilles/)[0]).toMatch(/^Feuilles zinc prépatiné .* = 2 pièces/);
    // Rien de dit : le zinc naturel reste la valeur par défaut.
    const sans = conversation([{ dit: "zinc à tasseaux 40 m², bacs de 4 m", gestes: [{ g: "chantier", rampant: "4" }, pose("toit_zinc_tasseaux", { quantite: "40", unite: "m²" })] }]);
    expect(ligne(sans.liste, /^Bobine/)[0]).toMatch(/zinc naturel/);
  });

  it("(9) E03 : « j'ai pas encore choisi la marque ni le modèle » : le modèle de tuile n'est pas demandé", () => {
    expect(modelePasChoisi("Je veux des tuiles mécaniques terre cuite, mais j'ai pas encore choisi la marque ni le modèle.")).toBe(true);
    expect(modelePasChoisi("Le modèle n'est pas encore choisi.")).toBe(true);
    expect(modelePasChoisi("Des tuiles HP10, j'ai choisi le modèle hier.")).toBe(false);
    const dit = "Couverture en tuiles mécaniques, dix mètres de long, deux rampants de cinq mètres cinquante. J'ai pas encore choisi la marque ni le modèle.";
    const gestes = [{ g: "chantier", longueur: "10", rampant: "5.5", pans: "2" }, pose("toit_tuile", { quantite: "110", unite: "m²" })];
    const r = conversation([{ dit, gestes }]);
    expect(r.questions.some((q) => /^product:tuile/.test(q))).toBe(false);
    expect(r.tableau.find((l) => /^Tuiles\b/.test(l.nom))!.quantite ?? null).toBeNull();
    // Sans cette phrase, la question reste posée.
    expect(conversation([{ dit: "Couverture en tuiles mécaniques, 110 m².", gestes }]).questions.some((q) => /^product:tuile/.test(q))).toBe(true);
  });

  it("D09 : les crochets « 1 lot » sont comptés sur la gouttière ; un nombre calculé n'est jamais dit « quantité » à préciser", () => {
    const c = devis("D09").tableau.find((l) => /^Crochets/.test(l.nom))!;
    expect(c.quantite).toBe("29 pièces");
    expect(c.manque).not.toBe("quantité");
  });
  it("B20 : les tasseaux comptés avec le toit disent pourquoi", () => {
    const { tableau } = conversation([{ dit: "Terrasse zinc à tasseaux, 40 m², bacs de 4 m", gestes: [pose("toit_zinc_tasseaux", { quantite: "40", unite: "m²" }), { g: "chantier", rampant: "4" }] }]);
    const t = tableau.find((l) => /^Tasseaux/.test(l.nom))!;
    expect(t.quantite).toBe("72 m");
    expect(t.infos.map((i) => i.texte).join(" ")).toContain("compté avec ta couverture à tasseaux");
  });
  it("(9) D09 : un solin au mortier « au lot » ne fait pas demander la longueur de bande porte-solin", () => {
    const r = devis("D09");
    expect(r.questions.some((q) => /longueur_bande|porte-solin/.test(q))).toBe(false);
    expect(ligne(r.liste, /^Mortier/)).toEqual(["Mortier pour solins = ?"]);
    expect(ligne(r.liste, /^Gouttière/)[0]).toMatch(/= 4 longueurs de 4 m/);
  });
});

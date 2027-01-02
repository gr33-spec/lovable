import { describe, expect, it } from "vitest";
import { choixDuConflit, douteDesProposees, NON_RIEN, appliquerLesGestes, calculerLaFiche, ficheVide, gesteLu, laisserLaCase, prochaineQuestion, refermer, toutLaisser, ROOFING_REFERENTIAL as REF, tableauDuChantier, type FicheDeChantier, type Geste } from "../src/index.js";

/**
 * PASSE « PEUT-ON FAIRE MIEUX ? » (31 décembre 2026) : chaque faiblesse mesurée au banc est figée ici, avec les gestes structurés
 * que le cerveau a vraiment écrits. Le moteur calcule ; ces tests ne dépendent d'aucun appel à l'IA.
 */
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: false }) as never;
type Tour = { dit: string; gestes: object[] };
function jouer(tours: readonly Tour[], o: { finir?: boolean } = {}) {
  let fiche = ficheVide("roofing");
  let dit = "";
  for (const t of tours) {
    dit += ` \n ${t.dit}`;
    fiche = appliquerLesGestes(REF, fiche, t.gestes.map((g) => gesteLu(g)).filter(Boolean) as Geste[], { dit, calculer, phrase: t.dit, structure: true }).fiche;
  }
  const questions: string[] = [];
  if (o.finir !== false) {
    for (let k = 0; k < 12; k += 1) {
      const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer);
      if (!q) break;
      questions.push(q.cle);
      fiche = laisserLaCase(fiche, q.cle);
    }
    fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
  }
  const liste = tableauDuChantier(REF, fiche, calculer(fiche)).map((l) => `${l.nom} = ${l.quantite ?? "?"}`);
  return { liste, questions, fiche };
}
const ligne = (liste: readonly string[], motif: RegExp) => liste.find((l) => motif.test(l)) ?? "";

describe("passe « peut-on faire mieux ? » (31 décembre 2026)", () => {
  it("T14 : « je plie moi-même », puis « finalement toutes faites » : les pièces façonnées, plus aucune feuille", () => {
    const { liste } = jouer([
      { dit: "deux noues zinc développé 50 de 4 mètres et dix mètres de rive zinc je plie moi même c'est à Plouha", gestes: [{ g: "pose", id: "noue", quantite: "8", unite: "m", etat: "deduit" }, { g: "pose", id: "rive_zinc", quantite: "10", unite: "m", etat: "dit" }, { g: "chantier", commune: "Plouha", faconnage: "je_faconne" }] },
      { dit: "non en fait j'ai pas le temps je vais les prendre toutes faites", gestes: [{ g: "chantier", faconnage: "tout_fait" }] },
    ]);
    expect(liste.some((l) => /^Feuilles zinc/.test(l))).toBe(false);
    expect(ligne(liste, /^Bande de rive zinc/)).toMatch(/= 5 longueurs de 2 m/);
    expect(ligne(liste, /^Noues zinc/)).toMatch(/longueurs de 2 m/);
  });

  it("L19 : « 100 m² au sol » n'est jamais la surface du toit : le rampant se demande, la surface jamais", () => {
    const { questions, fiche } = jouer([{ dit: "je refais ma couverture en ardoise 32 22 à Loudéac, la maison fait 100 mètres carrés au sol, deux pans", gestes: [{ g: "pose", id: "toit_ardoise", format: "32x22", etat: "dit" }, { g: "chantier", pans: "2", commune: "Loudéac" }] }]);
    expect(fiche.donnees["param:surface_au_sol"]).toEqual({ value: "100", unit: "m2" });
    expect(questions).toContain("param:longueur_rampant");
    expect(questions.filter((q) => /surface/.test(q))).toEqual([]);
  });

  it("L19 : la case « surface_sol » du geste chantier, quand le cerveau la remplit", () => {
    const { fiche } = jouer([{ dit: "90 m² au sol en ardoise", gestes: [{ g: "pose", id: "toit_ardoise", etat: "dit" }, { g: "chantier", surface_sol: "90" }] }], { finir: false });
    expect(fiche.donnees["param:surface_au_sol"]).toEqual({ value: "90", unit: "m2" });
  });

  it("C15 : deux toits, le rampant dit va au toit en zinc (ses bacs en dépendent), jamais redemandé", () => {
    const { liste, questions } = jouer([{ dit: "90 mètres carrés de HP10 sur la maison, et un appentis en zinc joint debout de 15 mètres carrés, 3 mètres de rampant, que je façonne", gestes: [{ g: "pose", id: "toit_tuile", modele: "HP10", quantite: "90", unite: "m²", etat: "dit" }, { g: "pose", id: "toit_zinc_joint_debout", quantite: "15", unite: "m²", etat: "dit" }, { g: "chantier", rampant: "3", faconnage: "je_faconne" }] }]);
    expect(questions).not.toContain("param:longueur_rampant");
    expect(ligne(liste, /^Bobine zinc/)).toMatch(/= \d+ m$/);
    expect(ligne(liste, /^Tuiles HP10/)).toMatch(/= 1 040 pièces/);
  });

  it("E02 : « je sais pas » au modèle de la gouttière : les longueurs de 4 m restent comptées", () => {
    const { liste } = jouer([
      { dit: "34 mètres de gouttière des deux côtés 17 m et deux descentes", gestes: [{ g: "pose", id: "gouttiere", quantite: "17", unite: "m de chaque côté", etat: "dit" }, { g: "pose", id: "descente", quantite: "2", unite: "pièces", etat: "dit" }] },
      { dit: "je sais pas", gestes: [{ g: "laisse", cle: "param:modele_gouttiere" }] },
    ]);
    expect(ligne(liste, /^Gouttière/)).toMatch(/= 10 longueurs de 4 m/);
  });

  const TASSEAUX: Tour = {
    dit: "toiture zinc à tasseaux 8,40 m de long, rampant 4,20 m, un pan, zinc naturel 0,65, avec le zinc, les tasseaux, les couvre-joints, les pattes et les fixations des tasseaux",
    gestes: [
      { g: "pose", id: "toit_zinc_tasseaux", aspect: "naturel", epaisseur: "0,65", quantite: "35.28", unite: "m²", etat: "deduit" },
      { g: "chantier", longueur: "8.4", rampant: "4.2", pans: "1" },
      { g: "pose", id: "feuilles_zinc", etat: "dit" },
      { g: "pose", id: "tasseaux", etat: "dit" },
      { g: "pose", id: "couvre_joints", etat: "dit" },
      { g: "pose", id: "pattes_zinc", etat: "dit" },
      { g: "pose", id: "fixations_tasseaux", etat: "dit" },
    ],
  };
  it("E05 : sur un toit à tasseaux, « le zinc » est la bobine et les pattes se font dans les chutes : aucune ligne vide", () => {
    const { liste } = jouer([TASSEAUX, { dit: "deux rives", gestes: [{ g: "donnee", cle: "param:nb_rives_tasseau", valeur: "2" }] }]);
    expect(liste.some((l) => /^Feuilles de zinc|^Pattes de fixation zinc/.test(l))).toBe(false);
    expect(ligne(liste, /^Bobine zinc/)).toMatch(/= 61 m$/);
    expect(ligne(liste, /^Tasseaux/)).toMatch(/= 63 m$/);
    // VMZINC : une fixation tous les 50 cm sur chaque rang, plus une en bout : 15 rangs × (9 + 1).
    expect(ligne(liste, /^Fixations des tasseaux/)).toMatch(/= 150 pièces/);
  });
  it("E05 : des feuilles de zinc dites AVEC leur nombre restent une ligne", () => {
    const { liste } = jouer([{ ...TASSEAUX, dit: `${TASSEAUX.dit} et 3 feuilles de zinc`, gestes: [...TASSEAUX.gestes.filter((g) => (g as { id?: string }).id !== "feuilles_zinc"), { g: "pose", id: "feuilles_zinc", quantite: "3", unite: "feuilles", etat: "dit" }] }], { finir: false });
    expect(liste.some((l) => /^Feuilles/.test(l) && /3/.test(l))).toBe(true);
  });

  it("T21, T07, A08 : rang d'égout, solin au mortier et closoir se posent ; le closoir ne double pas le faîtage", () => {
    const { liste } = jouer([
      {
        dit: "reprise du rang d'égout sur 14 mètres en ardoise 32 22 et 3 mètres de solin au mortier et 10 mètres de faîtage terre cuite sur closoir sur 90 m2 de HP10",
        gestes: [
          { g: "pose", id: "rang_egout", format: "32x22", quantite: "14", unite: "m", etat: "dit" },
          { g: "pose", id: "solin_mortier", quantite: "3", unite: "m", etat: "dit" },
          { g: "pose", id: "toit_tuile", modele: "HP10", quantite: "90", unite: "m²", etat: "dit" },
          { g: "pose", id: "faitage", matiere: "terre cuite", quantite: "10", unite: "m", etat: "dit" },
          { g: "pose", id: "closoir", quantite: "10", unite: "m", etat: "dit" },
        ],
      },
    ]);
    // 14 m × 2 rangs ÷ 22 cm.
    expect(ligne(liste, /^Ardoises 32×22/)).toMatch(/= 128 pièces/);
    expect(ligne(liste, /^Mortier pour solin/)).toMatch(/= 1 sac de 25 kg/);
    // HP 10 : 2,5 faîtières au mètre (Edilians) ; avant, 50 (la longueur du closoir comptée en plus).
    expect(ligne(liste, /^Faîtières/)).toMatch(/= 25 pièces/);
    expect(ligne(liste, /^Closoir/)).toMatch(/= 2 rouleaux de 5 m/);
    expect(liste.some((l) => /^Solin zinc/.test(l))).toBe(false);
  });

  it("L12 : « je sais pas » à « Sur ta photo, je vois… je les ajoute ? » ferme la question, rien n'est ajouté", () => {
    const d = douteDesProposees([{ type: "element", mots: "Fenêtres de toit" } as never, { type: "element", mots: "Chatières" } as never]);
    for (const dit of ["je sais pas", "laisse tomber", "on verra", "passe"]) expect(choixDuConflit(d, dit)?.label).toBe(NON_RIEN);
    expect(choixDuConflit(d, "oui")?.label).not.toBe(NON_RIEN);
  });

  it("T11 : sur un hangar en bac acier, « les rives » sont celles du bac, jamais des bandes de rive zinc", () => {
    const { liste } = jouer([{ dit: "un hangar à Rostrenen vingt mètres de long deux pans de 6 mètres de rampant bac acier gris anthracite la faîtière et les rives de chaque côté", gestes: [{ g: "pose", id: "toit_bac_acier", modele: "gris anthracite", quantite: "240", unite: "m²", etat: "deduit" }, { g: "pose", id: "faitage", quantite: "20", unite: "m", etat: "deduit" }, { g: "pose", id: "rive_zinc", quantite: "24", unite: "m", etat: "deduit" }, { g: "chantier", longueur: "20", rampant: "6", pans: "2", commune: "Rostrenen" }] }]);
    expect(ligne(liste, /^Rives bac acier/)).toMatch(/= 12 pièces/);
    expect(liste.some((l) => /^Bande de rive zinc/.test(l))).toBe(false);
  });

  it("G01, G06 : le Ø 125 d'une sortie de ventilation ne va pas à la descente ; un closoir seul n'ajoute pas de faîtières", () => {
    const { liste } = jouer([{ dit: "zingue joint debout 40 m2 rampant 4 m, je façonne, 0,65, 8 m de closoire, une sortie de toit Ø 125, une descente de 3 m, gouttière zinc demi-ronde de 25 10 m", gestes: [{ g: "pose", id: "toit_zinc_joint_debout", epaisseur: "0,65", quantite: "40", unite: "m²", etat: "dit" }, { g: "pose", id: "closoir", quantite: "8", unite: "m", etat: "dit" }, { g: "pose", id: "sortie_ventilation", diametre: "125", quantite: "1", unite: "pièces", etat: "dit" }, { g: "pose", id: "gouttiere", matiere: "zinc", modele: "demi-ronde", developpe: "25", quantite: "10", unite: "m", etat: "dit" }, { g: "pose", id: "descente", quantite: "1", unite: "pièces", longueur: "3", etat: "dit" }, { g: "chantier", rampant: "4", faconnage: "je_faconne" }] }]);
    expect(ligne(liste, /^Tubes de descente/)).not.toMatch(/125/);
    expect(ligne(liste, /^Sortie de ventilation/)).toMatch(/Ø125/);
    expect(liste.some((l) => /^Faîtières/.test(l))).toBe(false);
    expect(ligne(liste, /^Closoir/)).toMatch(/8 m/);
  });

  it("E04 : « laisse tomber le faîtage » ne fait pas de ligne ; « mets la noue en attente » en garde une ; les pointes des pattes se posent", () => {
    const { liste } = jouer([{ dit: "joint debout 85 m2 rampant 5 m, je façonne, les pattes et les pointes, et le faîtage… non, laisse tomber le faîtage pour l'instant ; la noue, mets-la en attente", gestes: [{ g: "pose", id: "toit_zinc_joint_debout", quantite: "85", unite: "m²", etat: "dit" }, { g: "pose", id: "pointes_pattes", etat: "dit" }, { g: "pose", id: "faitage_zinc", etat: "attente" }, { g: "pose", id: "noue", etat: "attente" }, { g: "chantier", rampant: "5", faconnage: "je_faconne" }] }]);
    expect(liste.some((l) => /^Faîtage/.test(l))).toBe(false);
    expect(liste.some((l) => /^Noue/.test(l))).toBe(true);
    expect(ligne(liste, /^Pointes annelées/)).toMatch(/= \d/);
  });
});

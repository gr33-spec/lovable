import { describe, expect, it } from "vitest";
import {
  appliquerLesGestes,
  calculerLaFiche,
  ficheVide,
  gesteLu,
  poserLaQuestion,
  prochaineQuestion,
  questionEnCours,
  refermer,
  reponseSansModele,
  ROOFING_REFERENTIAL as REF,
  sansInventionDeTranscription,
  tableauDuChantier,
  toutLaisser,
  type FicheDeChantier,
  type Geste,
} from "../src/index.js";

/**
 * BANC VOCAL (B01 à B40, 1er janvier 2027) : chaque écart du banc rejoué, figé avec les gestes que le cerveau a vraiment écrits.
 * La conversation est jouée comme par l'appli : les gestes du tour, puis les questions de Mobiiz (réponse `sinon`), la liste
 * refermée dès qu'il n'y a plus rien à demander.
 */
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { options: { acceptDraft: true }, demanderLaCommune: true } as never) as never;
type Tour = { dit: string; gestes: object[]; sinon?: string };
function converser(tours: readonly Tour[]) {
  let fiche = ficheVide("roofing");
  let dit = "";
  const questions: { cle: string; texte: string }[] = [];
  const doutes: { question: string; boutons: string[] }[] = [];
  for (const t of tours) {
    dit += ` \n ${t.dit}`;
    const r = appliquerLesGestes(REF, fiche, t.gestes.map((g) => gesteLu(g)).filter(Boolean) as Geste[], { dit, calculer, phrase: t.dit, structure: true });
    fiche = r.fiche;
    if (r.doute) doutes.push({ question: r.doute.question, boutons: r.doute.boutons.map((b) => b.label) });
    for (let k = 0; k < 12 && !r.doute; k += 1) {
      const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer);
      if (!q) {
        if (fiche.lecture.lignes.length) fiche = refermer(REF, fiche, calculer(fiche));
        fiche = poserLaQuestion(fiche, null);
        break;
      }
      fiche = poserLaQuestion(fiche, q);
      questions.push({ cle: q.cle, texte: q.texte });
      if (t.sinon === undefined) break;
      fiche = appliquerLesGestes(REF, fiche, reponseSansModele(questionEnCours(fiche.donnees), t.sinon) ?? [], { dit, calculer, phrase: t.sinon }).fiche;
    }
  }
  fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
  const tableau = tableauDuChantier(REF, fiche, calculer(fiche));
  return { fiche, questions, doutes, tableau, liste: tableau.map((l) => `${l.nom} = ${l.quantite ?? "?"}`) };
}
const pose = (id: string, x: object = {}) => ({ g: "pose", id, ...x });
const ligne = (liste: string[], re: RegExp) => liste.filter((l) => re.test(l));

describe("banc vocal : les écarts rejoués avec les gestes du cerveau", () => {
  it("B08 « tuiles Volnay » : c'est la Volnay PV, comptée, sans question de modèle ; les rives ont leur nombre", () => {
    const { liste, questions } = converser([
      { dit: "J'ai cent quarante mètres carrés de tuiles Volnay à poser, à Saint-Brieuc.", gestes: [pose("toit_tuile", { modele: "Volnay", quantite: "140", unite: "m²", etat: "dit" }), { g: "chantier", commune: "Saint-Brieuc" }], sinon: "je sais pas" },
      { dit: "Le rampant fait sept mètres.", gestes: [{ g: "chantier", rampant: "7" }] },
      { dit: "Des rives des deux côtés.", gestes: [pose("tuiles_de_rive", { quantite: "28", unite: "m", etat: "deduit" })] },
    ]);
    expect(questions.map((q) => q.texte).join(" | ")).not.toMatch(/mod[èe]le de tuile|quel produit/i);
    const tuiles = ligne(liste, /^Tuiles Volnay PV/);
    expect(tuiles).toHaveLength(1);
    expect(tuiles[0]).toMatch(/= 1 \d{3} pièces/);
    for (const rive of ligne(liste, /^Tuiles de rive/)) expect(rive).toMatch(/= \d+ pièces/);
    expect(ligne(liste, /^Tuiles de rive/).length).toBeGreaterThan(0);
  });

  it("B15 « deux boîtes de crochets » avec 50 ardoises à la pièce : une seule ligne de crochets, 2 boîtes, rien de calculé en plus", () => {
    const { liste } = converser([{ dit: "Juste des crochets d'ardoise, deux boîtes, et cinquante ardoises trente-deux vingt-deux.", gestes: [pose("crochets_ardoise", { quantite: "2", unite: "boîtes", etat: "dit" }), pose("ardoises_piece", { format: "32x22", quantite: "50", unite: "pièces", etat: "dit" })] }]);
    const crochets = ligne(liste, /^crochets?/i);
    expect(crochets).toHaveLength(1);
    expect(crochets[0]).toMatch(/= 2 boîtes/);
    expect(ligne(liste, /^Ardoises.*= 50 pièces/)).toHaveLength(1);
  });

  it("B18 « 18 m de rive », puis « la rive, je la plie moi-même » : une pièce, une ligne, en feuilles de zinc ; aucune question de longueur", () => {
    const { liste, questions } = converser([
      { dit: "Ardoise fibres-ciment quarante vingt-quatre, cent mètres carrés.", gestes: [pose("toit_ardoise_fibro", { format: "40x24", quantite: "100", unite: "m²", etat: "dit" })], sinon: "non c'est bon" },
      { dit: "Et dix-huit mètres de rive.", gestes: [pose("autre", { nom: "rive", quantite: "18", unite: "m", etat: "dit" })], sinon: "je sais pas" },
      { dit: "La rive, je la plie moi-même.", gestes: [pose("rive_zinc", { facon: "je_faconne", etat: "dit" })], sinon: "je sais pas" },
    ]);
    expect(ligne(liste, /^rive\b|^Bandes? de rive/i)).toHaveLength(0);
    expect(ligne(liste, /^Feuilles zinc.*= 3 pièces/)).toHaveLength(1);
    expect(questions.map((q) => q.texte).join(" | ")).not.toMatch(/combien de m[èe]tres/i);
  });

  it("B11 le toit noté avec ses mots (« couverture zinc (appentis) »), puis nommé « joint debout » : un seul toit, sa surface gardée", () => {
    const { liste } = converser([
      { dit: "Je refais un appentis en zinc, quatre mètres de long, trois mètres de rampant.", gestes: [{ g: "chantier", longueur: "4", rampant: "3", pans: "1" }, pose("autre", { nom: "Couverture zinc (appentis)", quantite: "12", unite: "m²", etat: "deduit" })], sinon: "Je façonne tout." },
      { dit: "Joint debout, je façonne tout.", gestes: [{ g: "chantier", faconnage: "je_faconne" }, pose("toit_zinc_joint_debout", { etat: "dit" })], sinon: "non c'est bon" },
    ]);
    expect(ligne(liste, /^Couverture zinc/)).toHaveLength(0);
    expect(ligne(liste, /^Bobine zinc.*= 2\d m/)).toHaveLength(1);
  });

  it("B28 « je sais pas » à tout : la surface d'abord, chaque case une seule fois, quatre questions au plus, et la liste sort", () => {
    const { questions, liste, fiche } = converser([
      { dit: "Couverture en zinc joint debout sur un appentis, avec un solin contre le mur et une descente.", gestes: [pose("toit_zinc_joint_debout", { etat: "dit" }), pose("solin", { etat: "dit" }), pose("descente", { quantite: "1", unite: "pièces", etat: "dit" })], sinon: "je sais pas" },
    ]);
    const textes = questions.filter((q) => q.cle !== "oublis").map((q) => q.texte);
    expect(textes[0]).toMatch(/surface/i);
    expect(new Set(textes).size).toBe(textes.length);
    expect(textes.filter((t) => /solin/i.test(t))).toHaveLength(1);
    expect(textes.length).toBeLessThanOrEqual(4);
    expect(textes.join(" | ")).not.toMatch(/rampant|pliage/i);
    expect(liste.length).toBe(3);
    // Plus rien à demander : aucune case du tableau n'attend encore une réponse.
    expect(prochaineQuestion(REF, fiche, calculer(fiche), calculer)).toBeNull();
  });

  const b39: Tour[] = [
    { dit: "Il me faut la gouttière zinc demi-ronde de vingt-cinq des deux côtés, avec les crochets.", gestes: [pose("gouttiere", { matiere: "zinc", modele: "demi-ronde", developpe: "25", unite: "m de chaque côté", etat: "dit" }), pose("crochets_gouttiere", { etat: "dit" })], sinon: "je sais pas" },
    { dit: "Et un faîtage zinc que j'achète tout fait.", gestes: [pose("faitage_zinc", { facon: "tout_fait", etat: "dit" })], sinon: "je sais pas" },
    { dit: "Le toit c'est de l'ardoise trente-deux vingt-deux, cent dix mètres carrés, à Paimpol.", gestes: [{ g: "chantier", commune: "Paimpol" }, pose("toit_ardoise", { format: "32x22", quantite: "110", unite: "m²", etat: "dit" })], sinon: "non c'est bon" },
    { dit: "Non attends, c'est pas cent dix, c'est quatre-vingt-seize mètres carrés.", gestes: [{ g: "change", id: "ia4:1", quantite: "96", unite: "m²" }] },
    { dit: "Deux pans, huit mètres de long.", gestes: [{ g: "chantier", longueur: "8", pans: "2" }, { g: "change", id: "ia1:1", quantite: "8", unite: "m de chaque côté" }, { g: "change", id: "ia3:1", quantite: "8", unite: "m" }] },
    { dit: "Et laisse tomber le faîtage, je le garde.", gestes: [{ g: "retire", id: "ia3:1" }] },
  ];
  it("B39 « 8 m de chaque côté » changé après coup : 16 m en 6 longueurs, les crochets de gouttière comptés, jamais « 8 m de chaqu »", () => {
    const { liste, questions } = converser(b39);
    expect(ligne(liste, /^Gouttière zinc demi-ronde dév\. 25 = 6 longueurs de 4 m/)).toHaveLength(1);
    expect(ligne(liste, /^Crochets de gouttière.*= 34 pièces/)).toHaveLength(1);
    expect(liste.join(" | ")).not.toMatch(/chaqu|fa[iî]t/i);
    // La longueur du faîtage laissée une fois ne revient pas sous un autre nom (« Ton faîtage fait combien de mètres ? »).
    expect(questions.filter((q) => /fa[iî]tage/i.test(q.texte) && q.cle !== "oublis")).toHaveLength(1);
  });

  it("B17 des arêtiers en ardoise dont la longueur est laissée : ce n'est pas un article, aucune ligne « Arêtier ardoise »", () => {
    const { liste } = converser([
      { dit: "Toit ardoise soixante mètres carrés, à Paimpol, une croupe.", gestes: [{ g: "chantier", commune: "Paimpol" }, pose("toit_ardoise", { quantite: "60", unite: "m²", etat: "dit" })], sinon: "je sais pas" },
      { dit: "Les arêtiers en ardoise.", gestes: [pose("aretier", { matiere: "ardoise", etat: "dit" })], sinon: "je sais pas" },
    ]);
    expect(ligne(liste, /ar[êe]tier/i)).toHaveLength(0);
    expect(ligne(liste, /^Ardoises/)).toHaveLength(1);
  });

  it.each([
    ["B37 : le cerveau corrige de lui-même (80 m², « déduit »)", "Toit en ardoise trente-deux vingt-deux, deux pans de dix mètres de long et quatre mètres de rampant, ça fait quatre mètres carrés.", [pose("toit_ardoise", { format: "32x22", quantite: "80", unite: "m²", etat: "deduit" }), { g: "chantier", longueur: "10", rampant: "4", pans: "2" }], "Ton toit fait 80 ou 4 m² ?", ["80 m²", "4 m²"]],
    ["B38 : le cerveau pose sa propre phrase", "Vingt mètres carrés de tuiles HP dix, deux pans de douze mètres de long, rampant cinq mètres.", [{ g: "chantier", longueur: "12", rampant: "5", pans: "2" }, pose("toit_tuile", { modele: "HP10", etat: "dit" }), { g: "doute", question: "20 m², mais 2 pans de 12 m sur 5 m font 120 m² : ton toit fait combien ?", choix: ["120 m²", "20 m²"] }], "Ton toit fait 120 ou 20 m² ?", ["120 m²", "20 m²"]],
  ])("un nombre incohérent, %s : la même confirmation du code, courte, à deux boutons, et la surface attend", (_nom, dit, gestes, question, boutons) => {
    const { doutes, tableau } = converser([{ dit, gestes }]);
    expect(doutes).toEqual([{ question, boutons }]);
    expect(tableau.filter((l) => /ardoise|tuile/i.test(l.nom)).every((l) => !/\d{3}/.test(l.quantite ?? ""))).toBe(true);
  });

  it("une surface cohérente avec les cotes ne demande rien (« deux pans de 10 par 4, ça fait 80 m² »)", () => {
    const { doutes } = converser([{ dit: "Toit en ardoise 32x22, deux pans de dix mètres de long et quatre mètres de rampant, ça fait 80 m².", gestes: [pose("toit_ardoise", { format: "32x22", quantite: "80", unite: "m²", etat: "dit" }), { g: "chantier", longueur: "10", rampant: "4", pans: "2" }] }]);
    expect(doutes).toEqual([]);
  });
});

describe("banc historique rejoué avec d'autres réponses du cerveau : le code fait le calcul", () => {
  it("M06 les cotes du toit arrivent après ses pièces, le cerveau ne note que les cotes : surface, gouttière des deux côtés et rives se calculent", () => {
    const { liste } = converser([
      { dit: "il me faut la gouttière en zinc demi-ronde de vingt-cinq, des deux côtés, avec les crochets", gestes: [pose("gouttiere", { matiere: "zinc", modele: "demi-ronde", developpe: "25", unite: "m de chaque côté", etat: "dit" }), pose("crochets_gouttiere", { etat: "dit" })] },
      { dit: "et des rives zinc des deux côtés, celles-là je les achète toutes faites", gestes: [pose("rive_zinc", { facon: "tout_fait", etat: "dit" })] },
      { dit: "le toit c'est de l'ardoise trente-deux vingt-deux, Espagne premier choix, avec des crochets inox de onze, à Paimpol", gestes: [{ g: "chantier", commune: "Paimpol" }, pose("toit_ardoise", { format: "32x22", etat: "dit" }), pose("crochets_ardoise", { matiere: "inox", taille: "11", etat: "dit" })] },
      { dit: "neuf mètres de long, cinq mètres de rampant, et deux pans", gestes: [{ g: "chantier", longueur: 9, rampant: 5, pans: 2 }], sinon: "non c'est bon" },
    ]);
    expect(ligne(liste, /^Ardoises naturelles 32×22 = 3 989 pièces/)).toHaveLength(1);
    expect(ligne(liste, /^Gouttière zinc demi-ronde dév\. 25 = 6 longueurs de 4 m/)).toHaveLength(1);
    expect(ligne(liste, /^Crochets de gouttière.*= 38 pièces/)).toHaveLength(1);
    expect(ligne(liste, /^Bande de rive zinc.*= 10 longueurs de 2 m/)).toHaveLength(1);
    expect(liste.join(" | ")).not.toMatch(/= \?/);
  });

  it("M01 la question de la surface de la volige ne ferme pas celle du toit ; les cotes dites ensuite remplissent le toit et la volige", () => {
    const { liste, questions } = converser([
      { dit: "en dessous du zinc je mets de la volige de dix-huit", gestes: [pose("volige", { section: "18", etat: "dit" })] },
      { dit: "le zinc c'est du naturel, zéro soixante-cinq, en bobine de six cent cinquante, je profile mes bacs", gestes: [pose("toit_zinc_joint_debout", { aspect: "naturel", epaisseur: "0,65", largeur: "650", facon: "je_faconne", etat: "dit" }), pose("bobine", { facon: "je_faconne", etat: "dit" })] },
      { dit: "et le toit, ah oui, c'est du joint debout, douze mètres de long, quatre mètres de rampant, un seul pan, à Guingamp", gestes: [{ g: "chantier", longueur: 12, rampant: 4, pans: 1, commune: "Guingamp" }], sinon: "non c'est bon" },
    ]);
    expect(questions.map((q) => q.texte)).toContain("Surface du toit ?");
    expect(ligne(liste, /^Bobine zinc naturel 0,65 mm, largeur 650 mm = 8\d m/)).toHaveLength(1);
    expect(ligne(liste, /^Voliges?.*= 5\d m²/)).toHaveLength(1);
    expect(ligne(liste, /^Couverture zinc/)).toHaveLength(0);
  });

  it("M05 le pliage laissé sans réponse (« tout fait » supposé), puis « tout ça je le façonne moi-même, les bacs aussi » : ce qu'il dit passe devant", () => {
    const { liste } = converser([
      { dit: "à Bégard, zinc joint debout, dix mètres de long sur cinq mètres de rampant, un seul pan, naturel zéro soixante-cinq en six cent cinquante de large", gestes: [{ g: "chantier", longueur: "10", rampant: "5", pans: "1", commune: "Bégard" }, pose("toit_zinc_joint_debout", { aspect: "naturel", epaisseur: "0,65", largeur: "650", quantite: "50", unite: "m²", etat: "deduit" })], sinon: "je sais pas" },
      { dit: "et six mètres de bande porte-solin", gestes: [pose("porte_solin", { quantite: "6", unite: "m", etat: "dit" })], sinon: "je sais pas" },
      { dit: "voilà, et tout ça je le façonne moi-même, les bacs aussi", gestes: [{ g: "chantier", faconnage: "je_faconne" }, pose("bobine", { etat: "dit" })] },
    ]);
    expect(ligne(liste, /^Bacs joint debout/)).toHaveLength(0);
    expect(ligne(liste, /^Bobine zinc.*= \d+ m/)).toHaveLength(1);
    expect(ligne(liste, /^Feuilles zinc.*= \d+ pièces?/)).toHaveLength(1);
  });
});

describe("ce que la transcription invente n'a été dit par personne (B26)", () => {
  it.each([
    ["Sous-titres réalisés par la communauté d'Amara.org", ""],
    ["Merci d'avoir regardé cette vidéo.", ""],
    ["Sous-titrage ST' 501", ""],
    ["Dix mètres de faîtage zinc, je le prends tout fait, merci d'avoir regardé cette vidéo, n'oubliez pas de vous abonner.", "Dix mètres de faîtage zinc, je le prends tout fait."],
    ["80 m² d'ardoise. Merci d'avoir regardé cette vidéo !", "80 m² d'ardoise."],
  ])("« %s » → « %s »", (entendu, reste) => expect(sansInventionDeTranscription(entendu)).toBe(reste));
  it.each(["J'ai vu une vidéo sur le joint debout, 12 m² de zinc.", "80 m² d'ardoise 32x22 à Lannion, 12 m de gouttière.", "Merci, c'est bon."])("une vraie phrase n'est pas touchée : « %s »", (t) => expect(sansInventionDeTranscription(t)).toBe(t));
});

import { describe, expect, it } from "vitest";
import { appliquerLesGestes, calculerLaFiche, CATALOGUE_COUVERTURE, champsDeLaLigne, ligneDesChamps, ficheVide, gesteLu, laisserLaCase, premiereQuestion, prochaineQuestion, QUESTION_DU_TOIT, QUESTION_DU_ZINC, refermer, reponseDuDebutant, ROOFING_REFERENTIAL as REF, tableauDuChantier, toutLaisser, type FicheDeChantier, type Geste, type MessageDeLaConversation } from "../src/index.js";

/** PASSE « 10 SUR 10 » (Greg, 1er janvier 2027) : chaque cause commune corrigée est figée ici, avec des gestes que le cerveau a écrits. */
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { options: { acceptDraft: true }, demanderLaCommune: true } as never) as never;
type Tour = { dit: string; gestes: object[] };
function jouer(tours: readonly Tour[]) {
  let fiche = ficheVide("roofing");
  let dit = "";
  for (const t of tours) {
    dit += ` \n ${t.dit}`;
    fiche = appliquerLesGestes(REF, fiche, t.gestes.map((g) => gesteLu(g)).filter(Boolean) as Geste[], { dit, calculer, phrase: t.dit, structure: true }).fiche;
  }
  const questions: string[] = [];
  for (let k = 0; k < 12; k += 1) {
    const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer);
    if (!q) break;
    questions.push(q.cle);
    fiche = laisserLaCase(fiche, q.cle);
  }
  fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
  const tableau = tableauDuChantier(REF, fiche, calculer(fiche));
  return { fiche, questions, tableau, liste: tableau.map((l) => `${l.nom} = ${l.quantite ?? "?"}`) };
}
const pose = (id: string, x: object = {}) => ({ g: "pose", id, ...x });

describe("passe « 10 sur 10 » (1er janvier 2027)", () => {
  it("gouttière sans matière dite : zinc par défaut, ⓘ modifiable, jamais demandée ; dite, elle l'emporte", () => {
    const sans = jouer([{ dit: "bac acier 60 m², rampant 5 m, 10 m de gouttière", gestes: [pose("toit_bac_acier", { quantite: "60", unite: "m²" }), pose("gouttiere", { quantite: "10", unite: "m" }), { g: "chantier", rampant: "5" }] }]);
    const g = sans.tableau.find((l) => /^Gouttière/.test(l.nom))!;
    expect(g.nom).toBe("Gouttière zinc dév. 25");
    expect(g.infos.map((i) => i.texte)).toContain("Zinc par défaut, modifiable");
    expect(sans.questions.some((q) => /matiere/.test(q))).toBe(false);
    for (const [matiere, motif] of [["PVC", /^Gouttière PVC/], ["cuivre", /cuivre/]] as const) {
      const l = jouer([{ dit: `10 m de gouttière ${matiere}`, gestes: [pose("gouttiere", { matiere, quantite: "10", unite: "m" })] }]).liste.find((x) => /^Gouttière/.test(x))!;
      expect(l).toMatch(motif);
      expect(l).not.toMatch(/zinc/);
    }
  });

  it("sortie de toit Ø 125 sur zinc (joint debout et tasseaux) : platine et chapeau d'office, le Ø 125 ne va pas à la descente", () => {
    for (const toit of ["toit_zinc_joint_debout", "toit_zinc_tasseaux"]) {
      const r = jouer([{ dit: "zinc 50 m² rampant 5 m, sortie de toit Ø 125, une descente de 3 m, 10 m de gouttière de 25", gestes: [pose(toit, { quantite: "50", unite: "m²" }), { g: "chantier", rampant: "5" }, pose("sortie_toit", { diametre: "125", quantite: "1", unite: "pièces" }), pose("gouttiere", { developpe: "25", quantite: "10", unite: "m" }), pose("descente", { quantite: "1", unite: "pièces", longueur: "3" })] }]);
      expect(r.liste).toContain("Platine zinc de sortie de toit Ø 125 = 1 pièce");
      expect(r.liste).toContain("Chapeau de sortie de toit Ø 125 = 1 pièce");
      expect(r.liste.find((l) => /^Tubes de descente/.test(l))).toMatch(/Ø80.*2 tubes de 2 m/);
      expect(r.tableau.find((l) => /^Platine/.test(l.nom))!.infos.length).toBeGreaterThan(0);
    }
  });

  it("session de Greg du 26 décembre : deux habillages, « les pointes » pour la volige et les pattes", () => {
    const { liste } = jouer([{ dit: "Couverture zinc joint debout, longueur 17 m, rampant 5 m, Volige 200×18 mm, Pointes, 6 m de bandes porte-solin, Habillage de rive sur la partie faîtage, Habillage de rive gauche, je façonne", gestes: [pose("toit_zinc_joint_debout", { quantite: "85", unite: "m²", etat: "deduit" }), pose("volige", { section: "18x200" }), pose("pointes_volige"), pose("porte_solin", { quantite: "6", unite: "m" }), pose("habillage", { partie: "côté faîtage", quantite: "17", unite: "m" }), pose("habillage", { partie: "rive gauche", quantite: "5", unite: "m" }), { g: "chantier", longueur: "17", rampant: "5", faconnage: "je_faconne" }] }]);
    expect(liste.find((l) => /^Feuilles zinc/.test(l))).toMatch(/= 5 pièces/);
    expect(liste.find((l) => /^Pointes annelées.*pattes/.test(l))?.replace(/[\u202f\u00a0 ]/g, "")).toMatch(/1020pièces/);
    expect(liste.find((l) => /^Pointes 50 mm pour voliges/.test(l))).toMatch(/3 boîtes/);
  });

  it("« calcule-moi les bobines » n'est pas « je façonne » : le porte-solin reste en pièces", () => {
    const { liste } = jouer([{ dit: "joint debout 85 m², rampant 5 m, calcule-moi les bobines, 6 m de porte-solin", gestes: [pose("toit_zinc_joint_debout", { quantite: "85", unite: "m²" }), pose("bobine"), { g: "chantier", rampant: "5", faconnage: "je_faconne" }, pose("porte_solin", { quantite: "6", unite: "m" })] }]);
    expect(liste.some((l) => /^Bobine zinc/.test(l))).toBe(true);
    expect(liste.find((l) => /porte-solin/i.test(l))).toMatch(/^Bandes porte-solin.*= 3 pièces/);
  });

  it("dictée par morceaux : le toit redit avec d'autres champs complète sa ligne ; deux pans, pas un ; 8 m devant et 8 derrière", () => {
    const morceaux: Tour[] = [
      { dit: "un joint debout de 9 m par 4,50", gestes: [pose("toit_zinc_joint_debout", { quantite: "40.5", unite: "m²", etat: "deduit" }), { g: "chantier", longueur: "9", rampant: "4.5" }] },
      { dit: "zinc naturel en 650, 0,65, deux pans, pas un", gestes: [pose("toit_zinc_joint_debout", { aspect: "naturel", largeur: "650", epaisseur: "0,65", quantite: "81", unite: "m²", etat: "deduit" }), { g: "chantier", pans: "2" }] },
      { dit: "la gouttière 8 m devant", gestes: [pose("gouttiere", { quantite: "8", unite: "m", cote: "avant" })] },
      { dit: "et 8 derrière, de la demi-ronde de 25", gestes: [pose("gouttiere", { modele: "demi-ronde", developpe: "25", quantite: "8", unite: "m", cote: "arrière" })] },
    ];
    const { fiche, liste } = jouer(morceaux);
    expect(fiche.lecture.lignes.filter((l) => /^Couverture/.test(l.designation)).map((l) => [l.designation, l.quantite])).toEqual([["Couverture zinc joint debout naturel bobine 650 ép. 0,65", "81"]]);
    expect(liste.find((l) => /^Gouttière/.test(l))).toBe("Gouttière zinc demi-ronde dév. 25 = 6 longueurs de 4 m");
  });

  it("« devant et autant derrière » d'un trait : deux côtés, une longueur de chute chacun ; côtés inégaux aussi", () => {
    const g = (a: string, b: string) => jouer([{ dit: `gouttière zinc nantaise de 40, ${a} mètres devant et ${b} derrière`, gestes: [pose("gouttiere", { matiere: "zinc", modele: "nantaise", developpe: "40", quantite: a, unite: "m", cote: "avant" }), pose("gouttiere", { matiere: "zinc", modele: "nantaise", developpe: "40", quantite: b, unite: "m", cote: "arrière" })] }]).tableau.find((l) => /^Gouttière/.test(l.nom))!;
    expect(g("8", "8").quantite).toBe("6 longueurs de 4 m");
    expect(g("8", "11").quantite).toBe("6 longueurs de 4 m");
    expect(g("8", "11").infos.map((i) => i.texte).join(" | ")).toMatch(/(?:8 m \+ 11 m|11 m \+ 8 m) = 19 m/);
  });

  it("le faîtage « je le prends tout fait », les bacs « je les profile » : chacun sa réponse ; un bandeau n'est pas un habillage", () => {
    const { liste, questions } = jouer([
      { dit: "joint debout naturel de 9 m par 4,50, deux pans, en 650", gestes: [pose("toit_zinc_joint_debout", { aspect: "naturel", largeur: "650", quantite: "81", unite: "m²", etat: "deduit" }), { g: "chantier", longueur: "9", rampant: "4.5", pans: "2" }, pose("bobine"), { g: "donnee", cle: "param:faconnage", valeur: "1" }] },
      { dit: "le faîtage zinc, celui-là je le prends tout fait, les bacs par contre je les profile moi-même", gestes: [pose("faitage_zinc", { quantite: "9", unite: "m", facon: "tout_fait" }), pose("habillage", { partie: "bandeau", quantite: "9", unite: "m" })] },
    ]);
    expect(liste.find((l) => /^Faîtage zinc/.test(l))).toMatch(/= 5 longueurs de 2 m/);
    expect(liste.some((l) => /^Bobine zinc/.test(l))).toBe(true);
    expect(liste.some((l) => /^(?:Feuilles|Habillage)/.test(l))).toBe(false);
    expect(questions.some((q) => /faconnage/.test(q))).toBe(false);
  });

  it("le format corrigé remplace l'ancien ; le même matériau sur la cuisine s'ajoute", () => {
    const { fiche } = jouer([
      { dit: "ardoise 32x22 90 m²", gestes: [pose("toit_ardoise", { format: "32x22", quantite: "90", unite: "m²" })] },
      { dit: "non attends, c'est de la 30x20", gestes: [pose("toit_ardoise", { format: "30x20" })] },
      { dit: "et 20 m² d'ardoise sur la cuisine", gestes: [pose("toit_ardoise", { format: "30x20", quantite: "20", unite: "m²" })] },
    ]);
    expect(fiche.lecture.lignes.map((l) => [l.designation, l.quantite])).toEqual([["Couverture ardoise naturelle 30x20", "110"]]);
  });

  it("T23 : « entourage de cheminée 80 par 60 », deux cheminées : sa taille est dite, ses feuilles se comptent (avant : 0, ou « dimensions à préciser »)", () => {
    for (const dimensions of ["80x60", "0,80 m x 0,60 m"]) {
      const { liste } = jouer([{ dit: "entourage de cheminée en zinc 80 par 60 que je façonne, 0,80 m par 0,60", gestes: [pose("abergement", { dimensions, quantite: "1", unite: "pièces" }), { g: "chantier", faconnage: "je_faconne" }] }]);
      expect(liste).toEqual([expect.stringMatching(/^Feuilles zinc naturel 2 × 1 m, 0,65 mm = [12] pièces?$/)]);
    }
    expect(jouer([{ dit: "un entourage de cheminée, je façonne", gestes: [pose("abergement", { quantite: "1", unite: "pièces" })] }]).liste).toEqual(["1 abergement de cheminée, dimensions à préciser = ?"]);
  });

  it("W02 : la noue déjà notée, « mets-la en attente, je te confirmerai » : une seule ligne « à confirmer », plus jamais demandée", () => {
    for (const geste of [{ g: "laisse", cle: "mesure:REF" }, pose("noue", { etat: "attente" })]) {
      const premier = jouer([{ dit: "et il y a une noue, en ardoise 32x22 100 m²", gestes: [pose("toit_ardoise", { format: "32x22", quantite: "100", unite: "m²" }), pose("noue")] }]);
      const ref = premier.fiche.lecture.lignes.find((l) => /^Noue/.test(l.designation))!.ref;
      const { liste, questions } = jouer([
        { dit: "et il y a une noue, en ardoise 32x22 100 m²", gestes: [pose("toit_ardoise", { format: "32x22", quantite: "100", unite: "m²" }), pose("noue")] },
        { dit: "je sais plus si elle fait quatre ou cinq mètres. Mets-la en attente, je te confirmerai", gestes: [JSON.parse(JSON.stringify(geste).replace("REF", ref))] },
      ]);
      expect(liste.filter((l) => /noue/i.test(l))).toEqual(["Noue zinc (à confirmer) = ?"]);
      expect(questions.some((q) => /noue|mesure/.test(q))).toBe(false);
    }
  });

  it("chaque ligne du catalogue se relit avec les champs qui l'ont écrite (M02 : « bobine 650 » pris pour l'aspect)", () => {
    const valeurs: Record<string, string> = { aspect: "quartz", largeur: "650", epaisseur: "0,70", format: "32x22", modele: "demi-ronde", developpe: "25", matiere: "zinc", diametre: "80", section: "18x200", essence: "sapin", taille: "11", type: "à agrafe", dimensions: "80x60", partie: "rive gauche", usage: "ventilation" };
    for (const [id, e] of Object.entries(CATALOGUE_COUVERTURE)) {
      if (id === "autre") continue;
      const champs = [...e.ligne.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
      for (let masque = 0; masque < 2 ** champs.length; masque += 1) {
        const mis = Object.fromEntries(champs.filter((_, i) => masque & (1 << i)).map((k) => [k, valeurs[k] ?? "x1"]));
        const ligne = ligneDesChamps(id, mis);
        const lus = champsDeLaLigne(id, ligne);
        // Deux champs sans repère (matière, modèle) ne se départagent pas seuls : la ligne réécrite, elle, reste la même.
        expect([ligne, lus && ligneDesChamps(id, lus)]).toEqual([ligne, ligne]);
        if (id.startsWith("toit_zinc")) expect(lus).toEqual(mis);
      }
    }
  });

  it("E04 : la volige d'un toit en zinc, recalculée par le cerveau ou non, fait la même ligne", () => {
    const toit = pose("toit_zinc_joint_debout", { quantite: "85", unite: "m²", etat: "deduit" });
    const listes = [{}, { quantite: "85", unite: "m²", etat: "deduit" }].map((q) => jouer([{ dit: "joint debout sur volige sapin 18 par 200, 14 m de long, 6,10 de rampant, un pan", gestes: [{ g: "chantier", longueur: "14", rampant: "6.10", pans: "1" }, toit, pose("volige", { essence: "sapin", section: "18x200", ...q })] }]).liste);
    expect(listes[0]!.filter((l) => /volige/i.test(l))).toHaveLength(1);
    expect(listes[1]).toEqual(listes[0]);
  });

  it("T23 : « entourage de cheminée 80 par 60 », la taille oubliée par le cerveau est reprise des mots de l'artisan", () => {
    const { liste } = jouer([{ dit: "j'ai un entourage de cheminée 80 par 60 en zinc, je le façonne", gestes: [pose("abergement", { quantite: "1", unite: "pièces" }), { g: "chantier", faconnage: "je_faconne" }] }]);
    expect(liste.some((l) => /^Feuilles? .*zinc.* = [1-9]/i.test(l))).toBe(true);
    expect(liste.some((l) => /dimensions à préciser/.test(l))).toBe(false);
  });

  it("le débutant : des réponses toutes prêtes, posées une fois, touchées ou dites", () => {
    expect(premiereQuestion([], "je dois refaire un toit")).toBe(QUESTION_DU_TOIT);
    expect(QUESTION_DU_TOIT.boutons.map((b) => b.label)).toEqual(["Ardoise", "Tuile", "Zinc", "Bac acier", "Autre"]);
    const fil: MessageDeLaConversation[] = [{ de: "artisan", texte: "je dois refaire un toit de 80 m²" }, { de: "mobiiz", texte: `Ok, on y va. ${QUESTION_DU_TOIT.texte}` }];
    expect(premiereQuestion(fil, "un toit, je t'ai dit")).toBeNull();
    for (const r of [reponseDuDebutant(fil, "en ardoise"), reponseDuDebutant(fil, "Ardoise", { cle: "toit:matiere", valeur: "toit_ardoise" })]) expect((r as { gestes: { ligne: string }[] }).gestes[0]!.ligne).toMatch(/^Couverture ardoise naturelle.*80/);
    expect(reponseDuDebutant(fil, "Zinc", { cle: "toit:matiere", valeur: "zinc" })).toEqual({ question: QUESTION_DU_ZINC });
    expect(reponseDuDebutant(fil, "je sais pas")).toHaveProperty("dire");
    expect(reponseDuDebutant(fil, "de l'ardoise 32x22, 60 m² et une gouttière")).toBeNull();
    expect(reponseDuDebutant([], "en ardoise")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { appliquerLesGestes, calculerLaFiche, ficheDeLaDictee, ficheVide, gesteLu, laisserLaCase, prochaineQuestion, refermer, reponseSansModele, reponsesDuRectangle, ROOFING_REFERENTIAL as REF, tableauDuChantier, toutLaisser, type FicheDeChantier, type Geste } from "../src/index.js";

/**
 * UNE VALEUR TECHNIQUE SE CHERCHE, UN DOUTE SE DEMANDE (Greg, 1er janvier 2027).
 * RÈGLE CHANGÉE : avant (28 décembre 2026), l'entourage de cheminée que l'artisan façonne, dit sans dimensions, restait
 * « N abergements de cheminée, dimensions à préciser », sans question → UNE question à boutons pour toutes les cheminées
 * (« Souche de cheminée : quelles dimensions ? », cotes de la fiche Edilians, « Autre », « Je ne sais pas ») ; une taille donnée
 * est comptée par la règle des feuilles ; « Je ne sais pas » ou question passée : une feuille par cheminée, dite et modifiable.
 * Le même comportement par le devis ou la dictée (`lecture/`) et par la conversation (`conversation/`).
 */
const CLE = "param:souche_cheminee";
const ecran = (texte: string, donnees: Record<string, unknown> = {}) => {
  const f = ficheDeLaDictee(REF, texte);
  return calculerLaFiche(REF, { ...f, donnees: { ...f.donnees, ...donnees } } as FicheDeChantier, { demanderLaCommune: true });
};
const lignes = (e: ReturnType<typeof ecran>) => e.purchase.toBuy.map((b) => `${b.label} = ${b.quantity ?? "?"}`);
const questions = (e: ReturnType<typeof ecran>) => e.purchase.questions.flatMap((q) => (q.question ? [q.question] : []));
const FACONNE = "Entourage de cheminée zinc\nJe façonne\nChantier à Paimpol";
const FEUILLES = "Feuilles zinc naturel 2 × 1 m, 0,65 mm";
const cotes = (valeur: string) => Object.fromEntries(Object.entries(reponsesDuRectangle(REF.workItems.flatMap((w) => w.params).find((p) => p.key === "souche_cheminee"), valeur)!).map(([k, v]) => [`param:${k}`, { value: v, unit: "m" }]));

describe("la fiche : la question, ses boutons, sa source", () => {
  const def = REF.workItems.find((w) => w.id === "abergement-cheminee")!.params.find((p) => p.key === "souche_cheminee")!;
  it("une question de 8 mots au plus, des boutons tirés de la fiche du fabricant, « Autre »", () => {
    expect(def.question.replace(/[:?]/g, " ").trim().split(/\s+/).length).toBeLessThanOrEqual(8);
    expect(def.choices!.map((c) => c.label)).toEqual(["30 × 30 cm", "40 × 40 cm", "45 × 45 cm", "60 × 40 cm"]);
    expect(def.autre).toBe("Autre");
    const source = REF.sources.find((s) => s.id === "edilians-abergements-cheminee-2024")!;
    expect(source.url).toMatch(/^https:\/\/edilians\.eu\//);
    // Chaque bouton est une cote extérieure écrite dans la fiche.
    for (const c of def.choices!) expect(source.note).toContain(c.label.replace(" cm", ""));
  });
  it("la valeur par défaut est une constante sourcée de la fiche, jamais un nombre dans le code", () => {
    const regle = REF.workItems.find((w) => w.id === "abergement-cheminee")!.constants!.feuilles_par_cheminee!;
    expect(regle.value).toBe("1");
    expect(regle.source).toBe("edilians-abergements-cheminee-2024");
  });
  it("un bouton vaut ses deux cotes ; « 80 par 60 » écrit aussi ; autre chose ne donne rien", () => {
    expect(reponsesDuRectangle(def, "2")).toEqual({ souche_cheminee: "2", largeur_cheminee: "0.6", profondeur_cheminee: "0.4" });
    expect(reponsesDuRectangle(def, "80 par 60")).toEqual({ souche_cheminee: "2.8", largeur_cheminee: "0.8", profondeur_cheminee: "0.6" });
    expect(reponsesDuRectangle(def, "du MK04")).toBeNull();
  });
});

describe("par le devis ou la dictée (lecture)", () => {
  it("façonné, sans dimensions : UNE question à boutons, et la liste n'attend pas (« dimensions à préciser »)", () => {
    const e = ecran(FACONNE);
    expect(questions(e).map((q) => q.key)).toEqual([CLE]);
    expect(questions(e)[0]!.text).toBe("Souche de cheminée : quelles dimensions ?");
    expect(questions(e)[0]!.options!.map((o) => o.label)).toEqual(["30 × 30 cm", "40 × 40 cm", "45 × 45 cm", "60 × 40 cm"]);
    expect(lignes(e)).toEqual(["1 abergement de cheminée, dimensions à préciser = ?"]);
  });
  it("une seule question pour toutes les cheminées", () => {
    expect(questions(ecran("2 entourages de cheminée zinc\nJe façonne\nChantier à Paimpol")).map((q) => q.key)).toEqual([CLE]);
  });
  it("« Je ne sais pas » ou question passée : une feuille par cheminée, dite sur la ligne et modifiable, plus jamais demandée", () => {
    for (const donnees of [{ [CLE]: null }, { "conversation:laissees": JSON.stringify([CLE]) }, { "conversation:laissees": JSON.stringify([`engine:${CLE}`]) }]) {
      const e = ecran(FACONNE, donnees);
      expect(questions(e)).toEqual([]);
      expect(lignes(e)).toEqual([`${FEUILLES} = 1 pièce`]);
      const f = e.purchase.toBuy[0]!;
      expect(f.hypotheses).toContain("1 feuille par cheminée, par défaut : ajuste selon la taille de la souche");
      expect(f.hypotheseVisible).toBe(true);
      expect(f.defautsModifiables!.find((d) => d.cle === CLE)!.choix).toHaveLength(4);
    }
    expect(lignes(ecran("2 entourages de cheminée zinc\nJe façonne\nChantier à Paimpol", { [CLE]: null }))).toEqual([`${FEUILLES} = 2 pièces`]);
  });
  it("une taille donnée (bouton ou « Autre ») : comptée par la règle des feuilles, plus de question, plus de « à préciser »", () => {
    for (const valeur of ["1.6", "2", "80 par 60"]) {
      const e = ecran(FACONNE, cotes(valeur));
      expect(questions(e), valeur).toEqual([]);
      expect(lignes(e).join(" | "), valeur).toMatch(/^Feuilles zinc naturel 2 × 1 m, 0,65 mm = \d pièces?$/);
      expect(e.purchase.toBuy[0]!.hypotheses!.join(" ")).toMatch(/Compté pour 1 cheminée de/);
    }
  });
  it("ce qui est dit passe devant : des feuilles ou une taille dites ne demandent rien", () => {
    expect(questions(ecran("Entourage de cheminée zinc 3 feuilles\nJe façonne\nChantier à Paimpol"))).toEqual([]);
    expect(questions(ecran("Entourage de cheminée zinc 80 par 60\nJe façonne\nChantier à Paimpol"))).toEqual([]);
  });
  it("inchangé : le pliage pas encore dit se demande d'abord ; commandé tout fait, la question du 5 décembre reste", () => {
    expect(questions(ecran("Entourage de cheminée zinc\nChantier à Paimpol")).map((q) => q.key)).toEqual(["param:faconnage@pieces-pliees"]);
    expect(questions(ecran("Entourage de cheminée zinc\nJ'achète tout fait\nChantier à Paimpol")).map((q) => q.key)).toEqual(["param:perimetre_cheminee"]);
  });
  it("les autres pièces pliées gardent leur compte : la feuille de la cheminée s'ajoute aux leurs", () => {
    const t = "Entourage de cheminée zinc\nNoue zinc 6 m\nJe façonne\nChantier à Paimpol";
    const avant = ecran(t);
    expect(questions(avant).map((q) => q.key)).toContain(CLE);
    const apres = ecran(t, { [CLE]: null });
    const n = (e: ReturnType<typeof ecran>) => Number(/= (\d+)/.exec(lignes(e).find((l) => l.startsWith("Feuilles"))!)![1]);
    expect(n(apres)).toBe(n(avant) + 1);
  });
});

describe("par la conversation", () => {
  const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { options: { acceptDraft: true }, demanderLaCommune: true } as never) as never;
  const depart = () => appliquerLesGestes(REF, ficheVide("roofing"), [{ g: "pose", id: "abergement", quantite: "1", unite: "pièces" }, { g: "chantier", faconnage: "je_faconne" }].map((g) => gesteLu(g)) as Geste[], { dit: "un entourage de cheminée en zinc, je le façonne", calculer, phrase: "un entourage de cheminée en zinc, je le façonne", structure: true }).fiche;
  const liste = (f: FicheDeChantier) => tableauDuChantier(REF, f, calculer(f)).map((l) => `${l.nom} = ${l.quantite ?? "?"}`);

  it("la même question, une seule fois, avec ses boutons", () => {
    const fiche = depart();
    const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer)!;
    expect(q.cle).toBe(CLE);
    expect(q.texte.replace(/[:?]/g, " ").trim().split(/\s+/).length).toBeLessThanOrEqual(8);
    expect(q.boutons.map((b) => b.label)).toEqual(["30 × 30 cm", "40 × 40 cm", "45 × 45 cm", "60 × 40 cm"]);
    expect(liste(fiche)).toEqual(["1 abergement de cheminée, dimensions à préciser = ?"]);
  });
  it("« je sais pas » : la case est laissée pour toujours, une feuille, jamais redemandée", () => {
    let fiche = depart();
    const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer)!;
    expect(reponseSansModele(q, "je sais pas")).toEqual([{ g: "laisse", cle: CLE }]);
    fiche = laisserLaCase(fiche, q.cle);
    expect(prochaineQuestion(REF, fiche, calculer(fiche), calculer)?.cle).not.toBe(CLE);
    expect(liste(fiche)).toEqual([`${FEUILLES} = 1 pièce`]);
  });
  it("« sors-moi la liste » sans répondre : une feuille aussi, la liste n'est jamais bloquée", () => {
    let fiche = depart();
    fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
    expect(liste(fiche)).toEqual([`${FEUILLES} = 1 pièce`]);
  });
  it("un bouton touché, ou « 80 par 60 » dit : les feuilles se comptent d'après la taille", () => {
    for (const valeur of ["1.6", "60 × 40 cm", "80 par 60"]) {
      let fiche = depart();
      const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer)!;
      fiche = appliquerLesGestes(REF, fiche, [{ g: "donnee", cle: q.cle, valeur }] as Geste[], { dit: `un entourage de cheminée en zinc, je le façonne \n ${valeur}`, calculer, phrase: valeur, structure: true }).fiche;
      expect(fiche.donnees["param:largeur_cheminee"], valeur).toBeDefined();
      expect(prochaineQuestion(REF, fiche, calculer(fiche), calculer)?.cle, valeur).not.toBe(CLE);
      expect(liste(fiche).join(" | "), valeur).toMatch(/^Feuilles zinc naturel 2 × 1 m, 0,65 mm = \d pièces?$/);
    }
  });
});

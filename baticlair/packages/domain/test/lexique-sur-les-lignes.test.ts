import { describe, expect, it } from "vitest";
import { dicteePropreValide } from "../src/ia/prompts/dictee.js";
import { ROOFING_REFERENTIAL, appliquerALaFiche, calculerLaFiche, ecranDeLecture, lectureDeLaDictee, type FicheDeChantier } from "../src/index.js";
import { questionsDuMoteur } from "../src/cerveau/cerveau.js";

/**
 * LE LEXIQUE SUR LA LISTE (Greg, 12 décembre 2026) : la même résolution par poste pour la dictée et le devis. Avec un indice
 * (descente, gouttière, zinc, EP…) dans le même poste, « jambon » est appliqué directement (cuvette de descente, ⓘ, aucun
 * bouton) ; sans indice, une question courte à boutons ; « sandwich », « porc » : rien ; « jambonneau » reste distinct.
 */
const ref = ROOFING_REFERENTIAL;
function liste(texte: string, donnees: FicheDeChantier["donnees"] = {}) {
  let fiche: FicheDeChantier = { lecture: { ...lectureDeLaDictee(ref, "x"), lignes: [] }, donnees: {} };
  fiche = appliquerALaFiche(ref, fiche, [{ type: "ajouter", texte }]);
  fiche = { ...fiche, donnees: { ...fiche.donnees, ...donnees } };
  return calculerLaFiche(ref, fiche, { demanderLaCommune: false });
}
const cuvettes = (e: ReturnType<typeof liste>) => e.purchase.toBuy.filter((b) => /cuvette|jambon/i.test(b.label));
const questions = (e: ReturnType<typeof liste>) => questionsDuMoteur(e.purchase).map((q) => `${q.id} ${q.texte}`);

describe("le lexique sur la liste", () => {
  it("« deux jambons pour la descente zinc » : cuvettes de descente, ⓘ « jambon » = cuvette de descente, aucune question sur le jambon", () => {
    const e = liste("1 descente zinc 3 m avec deux jambons");
    const [c] = cuvettes(e);
    expect(c, JSON.stringify(e.purchase.toBuy.map((b) => b.label))).toBeDefined();
    expect(c!.hypotheses ?? []).toContain("« jambon » = cuvette de descente");
    expect(questions(e).join(" | ")).not.toMatch(/jambon/i);
  });

  it("« deux jambons » sans indice : la question courte « Jambon : une cuvette de descente ? », Oui / Non ; rien de rangé avant", () => {
    const e = liste("deux jambons");
    expect(cuvettes(e).filter((b) => /^Cuvettes de descente/.test(b.label))).toEqual([]);
    const q = e.purchase.questions.find((d) => d.key.startsWith("lexique:"));
    expect(q?.question?.text).toBe("Jambon : une cuvette de descente ?");
    expect(q?.question?.options?.map((o) => o.value)).toEqual(["oui", "non"]);
  });

  it("« deux sandwichs au jambon » et « jambon de porc » : aucune cuvette, aucune question", () => {
    for (const t of ["deux sandwichs au jambon pour les couvreurs", "jambon de porc pour le casse-croûte"]) {
      const e = liste(t);
      expect(cuvettes(e).filter((b) => /^Cuvettes de descente/.test(b.label))).toEqual([]);
      expect(e.purchase.questions.some((d) => d.key.startsWith("lexique:"))).toBe(false);
    }
  });

  it("« deux jambonneaux pour la descente zinc » : jamais une cuvette (terme à part, à revoir)", () => {
    const e = liste("1 descente zinc 3 m, deux jambonneaux");
    expect(e.purchase.toBuy.filter((b) => /^Cuvettes de descente/.test(b.label))).toEqual([]);
  });

  it("la remise au propre de Z-Greg-1 garde le jambon ; jambon devenu dauphin : refusé", () => {
    const brut =
      "j'ai un seul jeu de descente avec un jambon Descente d'environ 3 m il y a aucun jeu de coude prévois également une sortie diamètre 125";
    expect(dicteePropreValide(brut, "1 descente zinc 3 m avec jambon, sans coude\nSortie de toit Ø 125, que je façonne")).toBe(true);
    expect(dicteePropreValide(brut, "1 descente zinc 3 m avec dauphin, sans coude\nSortie de toit Ø 125, que je façonne")).toBe(false);
  });
});

/**
 * LES 32 CAS DE RECETTE DU LEXIQUE, PASSÉS DANS LA VRAIE CHAÎNE (dictée → fiche → code → lexique → moteur), sans IA. Chaque
 * cas garde ses mots, ses quantités et ses corrections ; aucun ne crée de cuvette ni de question en dehors de ce qu'il dit.
 */
const libelles = (e: ReturnType<typeof liste>) => [...e.purchase.toBuy, ...e.purchase.toQuote].map((b) => `${b.label}=${"quantity" in b ? (b.quantity ?? "") : ""}`).join(" ; ");
describe("les 32 cas de recette dans la chaîne de la dictée", () => {
  const cas = (texte: string) => liste(texte);
  it("oral_jambon : deux cuvettes de descente zinc, ⓘ, aucune question", () => {
    const e = cas("Pour la descente zinc, deux jambons diamètre 80.");
    expect(libelles(e)).toMatch(/Cuvette de descente zinc=2/);
    expect(e.purchase.questions.some((q) => q.key.startsWith("lexique:"))).toBe(false);
  });
  it("jambon_repas, jambonneau_repas, cuvette_wc, chatiere_animal : jamais une cuvette ni une chatière de toit", () => {
    for (const t of ["Deux sandwichs au jambon pour les couvreurs.", "Jambonneau et porc en charcuterie.", "Remplacement cuvette WC suspendu.", "Installer une chatière pour le chat."]) {
      const e = cas(t);
      expect(libelles(e), t).not.toMatch(/Cuvette de descente|Chatières? (?:pour ardoise|de toit)/i);
      expect(e.purchase.questions.some((q) => q.key.startsWith("lexique:")), t).toBe(false);
    }
  });
  it("jambonneau_moignon : le jambonneau reste distinct (jamais un tube ni une cuvette)", () => {
    const e = cas("Deux jambonneaux pour la descente zinc.");
    expect(libelles(e)).toMatch(/Jambonneaux/);
    expect(libelles(e)).not.toMatch(/Tubes|Cuvette/);
  });
  it("mention_double : deux mentions, deux lignes (la cuvette, puis le jambonneau tel que dit)", () => {
    const e = cas("Une cuvette de descente et un jambonneau pour l’autre descente.");
    expect(libelles(e)).toMatch(/Cuvette de descente=1/);
    expect(libelles(e)).toMatch(/Jambonneau pour l’autre descente/);
  });
  it("crochet_conflit : 10 et 12, chaque quantité sur son poste", () => {
    const e = cas("Dix crochets de gouttière et douze crochets d’ardoise.");
    expect(libelles(e)).toMatch(/Crochets de gouttière=10/);
    expect(libelles(e)).toMatch(/Crochets d’ardoise=1 boîte de 500/);
  });
  it("noue_paysage : une noue paysagère n'est jamais une noue zinc", () => {
    expect(libelles(cas("Créer une noue paysagère pour infiltration."))).not.toMatch(/Noues zinc/);
  });
  it("double_mention : 10 m + 8 m de gouttière = 18 m, jamais la seconde perdue", () => {
    expect(libelles(cas("10 m de gouttière zinc et 8 m de gouttière zinc."))).toMatch(/Gouttière zinc=5 longueurs de 4 m/);
  });
  it("correction_orale : « finalement 8 m » remplace 10 m, jamais une ligne « Finalement »", () => {
    const l = libelles(cas("10 m de gouttière zinc, finalement 8 m."));
    expect(l).toMatch(/Gouttière zinc=3 longueurs de 4 m/);
    expect(l).not.toMatch(/Finalement/);
  });
  it("zero_prix : un terme sous négation ne crée ni matériau ni chiffre", () => {
    expect(libelles(cas("Aucun remplacement de faire du faîtage en lignolet."))).toBe("");
  });
  it("unite_produit : 33 reste le développé de la gouttière, 80 le Ø de la descente", () => {
    const l = libelles(cas("Gouttière demi-ronde développé 33, descente EP Ø 80."));
    expect(l).toMatch(/dév\. 33/);
    expect(l).toMatch(/Ø 80/);
    expect(l).not.toMatch(/Ø ?33|=80\b/);
  });
  it("pureau_eau : « je veux » n'est jamais lu « Velux »", () => {
    expect(libelles(cas("Pour ce filtre je veux de la pure eau."))).not.toMatch(/velux/i);
  });
});

/** LA MÊME RÉSOLUTION POUR UN DEVIS IMPORTÉ : la lecture (jouée ici comme le modèle l'aurait rendue) passe par le lexique. */
describe("le lexique sur un devis importé", () => {
  const fourniture = (nom: string, quantite: string | null, ouvrage: string | null = null, emplacement: string | null = null) => ({ nom, quantite, unite: quantite ? "u" : null, ouvrage, emplacement, donnees: {}, attend: [], aPreciser: [], precision: null });
  const devis = (designation: string, f: ReturnType<typeof fourniture>) =>
    ecranDeLecture({ ref, preferences: {}, lecture: { ...lectureDeLaDictee(ref, "x"), source: "devis" as never, lignes: [{ ref: "1:001", role: "fourniture_et_pose", designation, quantite: null, unite: null, fournitures: [f] }] } });
  it("« Fourniture et pose de 2 jambons sur descente zinc Ø80 » : cuvettes, ⓘ, aucune question", () => {
    const e = devis("Fourniture et pose de 2 jambons sur descente zinc Ø80", fourniture("Jambons", "2"));
    const c = e.purchase.toBuy.find((b) => /cuvette/i.test(b.label));
    expect(c, JSON.stringify(e.purchase.toBuy.map((b) => b.label))).toBeDefined();
    expect(c!.hypotheses ?? []).toContain("« jambon » = cuvette de descente");
    expect(e.purchase.questions.some((q) => q.key.startsWith("lexique:"))).toBe(false);
  });
  it("« 2 jambonneaux pour la descente » rangés par le modèle en tubes : détachés, tels qu'écrits", () => {
    const e = devis("2 jambonneaux pour la descente zinc", fourniture("Tubes de descente zinc", "2", "descente", "tube"));
    const tout = [...e.purchase.toBuy, ...e.purchase.toQuote].map((b) => b.label).join(" | ");
    expect(tout).not.toMatch(/Tubes/);
    expect(tout).toMatch(/jambonneaux/i);
  });
});

describe("rejeu à la vraie IA du 12 décembre 2026 (J1, J4)", () => {
  it("J4 : « jambonneaux » récrit en « jambons » par la remise au propre est refusé (le code seul répond)", () => {
    expect(dicteePropreValide("Deux jambonneaux pour la descente zinc.", "Deux jambons pour la descente zinc")).toBe(false);
    expect(dicteePropreValide("Deux jambonneaux pour la descente zinc.", "2 jambonneaux pour la descente zinc")).toBe(true);
  });
  it("J1 : « 2 jambons pour la descente zinc » part chez le négoce sous le nom « Cuvette de descente zinc »", () => {
    const e = liste("2 jambons pour la descente zinc");
    expect(libelles(e)).toMatch(/Cuvette de descente zinc=2/);
    expect(libelles(e)).not.toMatch(/Jambons/);
  });
});

describe("rejeu J1 : la quantité dite reste", () => {
  it("« Jambon zinc pour descente, 2 » (texte de l'IA) : 2 cuvettes, jamais 1", () => {
    expect(libelles(liste("Jambon zinc pour descente, 2"))).toMatch(/Cuvette de descente zinc=2/);
  });
  it("« 1 descente zinc 3 m avec deux jambons » : 2 cuvettes (ce qui est dit), 1 descente", () => {
    expect(libelles(liste("1 descente zinc 3 m avec deux jambons"))).toMatch(/Cuvettes?[^=;]*=2/);
  });
});

describe("rejeu J1 (bis) : « Jambon zinc pour la descente : 2 »", () => {
  it("la quantité en fin de ligne après « : » est lue en tête : 2 cuvettes, jamais une ligne « 2 »", () => {
    const l = libelles(liste("Jambon zinc pour la descente : 2"));
    expect(l).toMatch(/Cuvette de descente zinc=2/);
    expect(l).not.toMatch(/(?:^|; )2=/);
  });
});

describe("rejeu Z-Greg-1 : « 1 descente zinc 3 m avec 1 jambon »", () => {
  it("la cuvette reste calculée sur la descente, avec sa matière", () => {
    const l = libelles(liste("1 descente zinc 3 m avec 1 jambon, sans coude"));
    expect(l).toMatch(/Cuvettes de descente \(jambons\) zinc=1/);
  });
});

describe("rejeu Z-Greg-1 (bis) : « 1 jambon zinc » sur sa propre ligne", () => {
  it("la descente garde ses tubes, la cuvette est une mention à part", () => {
    // Le texte de l'IA, une ligne par article (chemin « Ce que j'ai compris »), tel que rendu au rejeu.
    const e = ecranDeLecture({ ref, preferences: {}, lecture: lectureDeLaDictee(ref, "1 descente zinc 3 m, sans coude\n1 jambon zinc") });
    const l = libelles(e as ReturnType<typeof liste>);
    expect(l).toMatch(/Tubes de descente zinc/);
    expect(l).toMatch(/Cuvettes? de descente[^=;]*zinc[^=;]*=1/);
  });
});

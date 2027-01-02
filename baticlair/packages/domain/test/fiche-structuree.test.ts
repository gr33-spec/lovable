import { describe, expect, it } from "vitest";
import {
  ROOFING_REFERENTIAL,
  PLAN_PAR_DEFAUT,
  appliquerALaFiche,
  calculerLaFiche,
  champDeLaFiche,
  comprendreEnCode,
  ficheDeLaDictee,
  ficheStructuree,
  modificationDuChamp,
  originesApres,
  phraseALaMain,
  planDeFiche,
  unTour,
  validerModifications,
  vueDeLaFiche,
  type FicheDeChantier,
  type OriginesDeFiche,
} from "../src/index.js";

/**
 * LA FICHE CHANTIER, RUBRIQUE PAR RUBRIQUE, AVEC L'ORIGINE DE CHAQUE DONNÉE (Greg, 24 décembre 2026 : « une discussion = un
 * chantier = une fiche chantier = un quantitatif »). Un toit d'ardoise à deux pans dicté : la fiche montre ses pans, son
 * matériau, sa gouttière et son faîtage, avec d'où vient chaque donnée ; une correction dite (« le rampant fait 8 m, pas
 * 10 ») ou un champ modifié à la main passent par le MÊME chemin, et la liste suit, calculée par le moteur.
 */
const ref = ROOFING_REFERENTIAL;
const DICTEE = "Couverture ardoise 32x22, 120 m², deux pans, rampant 10 m, 12 m de gouttière zinc, 12 m de faîtage";
const quantite = (f: FicheDeChantier, debut: RegExp) => calculerLaFiche(ref, f).purchase.toBuy.find((b) => debut.test(b.label))?.quantity;
const dire = (f: FicheDeChantier, phrase: string) => unTour(ref, f, phrase, (vue) => comprendreEnCode(ref, vue, phrase), vueDeLaFiche(ref, f));
const J1 = "2026-12-24T20:00:00.000Z";
const J2 = "2026-12-25T08:00:00.000Z";

describe("la fiche chantier structurée", () => {
  it("un toit d'ardoise à deux pans dicté : pans, matériau, zinguerie et faîtage, chacun dans sa rubrique, rien d'inventé", () => {
    const fiche = ficheDeLaDictee(ref, DICTEE);
    const origines = originesApres({}, null, fiche, "voix", J1);
    const s = ficheStructuree(ref, fiche, { origines });
    expect(s.metier).toBe("roofing");
    expect(s.rubriques.map((r) => r.titre)).toEqual(["Toit", "Matériau", "Faîtage", "Zinguerie"]);
    const toit = s.rubriques.find((r) => r.cle === "toit")!;
    expect(toit.champs.map((c) => [c.libelle, c.valeur, c.unite ?? null, c.origine])).toEqual([
      ["Surface", "120", "m²", "voix"],
      ["Longueur du rampant", "10", "m", "voix"],
      ["Pans", "2", null, "voix"],
    ]);
    expect(champDeLaFiche(s, "param:nb_pans")).toMatchObject({ affichee: "Deux pans", modifiable: true });
    expect(champDeLaFiche(s, "param:nb_pans")!.choix!.length).toBeGreaterThan(1);
    // Le matériau : ses mots (type et format), puis les valeurs que le moteur prend par défaut, dites comme telles.
    const materiau = s.rubriques.find((r) => r.cle === "materiau")!;
    expect(materiau.champs[0]).toMatchObject({ cle: "mots:voix:1", libelle: "Matériau et format", valeur: "Couverture ardoise 32x22", origine: "voix" });
    expect(materiau.champs.filter((c) => c.origine === "defaut").map((c) => c.libelle)).toEqual(expect.arrayContaining(["Pureau", "Taille des crochets"]));
    expect(s.rubriques.find((r) => r.cle === "zinguerie")!.champs.map((c) => [c.libelle, c.valeur, c.unite])).toEqual(expect.arrayContaining([["Désignation", "Gouttière zinc", undefined], ["Longueur", "12", "m"]]));
    expect(s.rubriques.find((r) => r.cle === "faitage")!.champs.map((c) => c.cle)).toEqual(["mots:voix:3", "mesure:voix:3"]);
    // Jamais la pente ni la zone tant que l'artisan ne les dit pas ; jamais une donnée de travail du moteur.
    const tous = s.rubriques.flatMap((r) => r.champs.map((c) => c.cle));
    expect(tous.join(" ")).not.toMatch(/pente|zone|monopente|toit:pans|conversation/);
    // Ce qui manque au calcul : les questions ouvertes du moteur, et elles seules.
    const ouvertes = calculerLaFiche(ref, fiche).purchase.questions.flatMap((q) => (q.question ? [q.question.key] : []));
    expect(s.manques.map((m) => m.cle)).toEqual(ouvertes);
    expect(s.manques.length).toBeGreaterThan(0);
    expect(s.manques.every((m) => m.libelle.length > 0)).toBe(true);
  });

  it("« le rampant fait 8 m, pas 10 » : le champ change, la liste suit, l'origine devient celle de la correction", () => {
    // Sans longueur dite, le faîtage se tire du toit (surface ÷ pans ÷ rampant) : il suit le rampant.
    const avant = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 120 m², deux pans, rampant 10 m, gouttière zinc, faîtage");
    const o1 = originesApres({}, null, avant, "voix", J1);
    const tour = dire(avant, "le rampant fait 8 m, pas 10");
    expect(tour.modifications).toEqual([{ type: "donnee", cle: "param:longueur_rampant", valeur: "8", unite: "m" }]);
    const o2 = originesApres(o1, avant, tour.fiche, "texte", J2);
    const s = ficheStructuree(ref, tour.fiche, { origines: o2 });
    expect(champDeLaFiche(s, "param:longueur_rampant")).toMatchObject({ valeur: "8", unite: "m", origine: "texte" });
    // Ce qui n'a pas bougé garde son origine et sa date.
    expect(champDeLaFiche(s, "mesure:voix:1")).toMatchObject({ valeur: "120", origine: "voix" });
    expect(o2["element:voix:1"]).toEqual({ source: "voix", date: J1 });
    expect(o2["param:longueur_rampant"]).toEqual({ source: "texte", date: J2 });
    // Le moteur recalcule : 120 m² ÷ 2 pans ÷ 10 m = 6 m de faîtage, puis ÷ 8 m = 7,5 m ; les faîtières suivent.
    expect(quantite(avant, /^Faîtières/)).toBe("18 pièces");
    expect(quantite(tour.fiche, /^Faîtières/)).toBe("23 pièces");
    // Une longueur qui se déduit n'est jamais un champ de la fiche (rien d'inventé) : le faîtage n'a que ses mots.
    expect(s.rubriques.find((r) => r.cle === "faitage")!.champs.filter((c) => c.origine !== "defaut").map((c) => c.cle)).toEqual(["mots:voix:3"]);
  });

  it("un champ modifié à la main passe par le même chemin qu'une correction dite, et donne la même liste", () => {
    const avant = ficheDeLaDictee(ref, DICTEE);
    const dite = dire(avant, "la couverture fait 100 m², pas 120").fiche;
    const mod = modificationDuChamp("mesure:voix:1", "100")!;
    const { valides, refusees } = validerModifications(ref, vueDeLaFiche(ref, avant), [mod]);
    expect(refusees).toEqual([]);
    const main = appliquerALaFiche(ref, avant, valides);
    expect(calculerLaFiche(ref, main).purchase.toBuy.map((b) => [b.label, b.quantity])).toEqual(calculerLaFiche(ref, dite).purchase.toBuy.map((b) => [b.label, b.quantity]));
    expect(quantite(main, /^Ardoises/)).not.toBe(quantite(avant, /^Ardoises/));
    const origines = originesApres(originesApres({}, null, avant, "voix", J1), avant, main, "main", J2);
    const sAvant = ficheStructuree(ref, avant);
    const sApres = ficheStructuree(ref, main, { origines });
    expect(champDeLaFiche(sApres, "mesure:voix:1")).toMatchObject({ valeur: "100", origine: "main" });
    expect(champDeLaFiche(sApres, "mots:voix:1")!.origine).toBe("voix");
    expect(phraseALaMain(champDeLaFiche(sAvant, "mesure:voix:1"), champDeLaFiche(sApres, "mesure:voix:1"))).toBe("Modifié à la main : Surface 120 m² → 100 m²");
  });

  it("le code relit un champ modifié à la main comme une phrase : une valeur fausse est refusée, rien n'est touché", () => {
    const fiche = ficheDeLaDictee(ref, DICTEE);
    const vue = vueDeLaFiche(ref, fiche);
    for (const [cle, valeur] of [["mesure:voix:1", "beaucoup"], ["mesure:voix:1", "0"], ["param:longueur_rampant", "long"], ["mesure:inconnu", "12"], ["param:n_existe_pas", "3"]] as const) {
      const mod = modificationDuChamp(cle, valeur);
      expect(mod === null ? [] : validerModifications(ref, vue, [mod]).valides, `${cle} = ${valeur}`).toEqual([]);
    }
    // Une clé qui n'est pas un champ de fiche ne devient jamais une modification (une quantité d'article, le fil).
    expect(modificationDuChamp("quantite:product:Ardoises", "3")).toBeNull();
    expect(modificationDuChamp("conversation:fil", "x")).toBeNull();
    // Retirer un élément : ses mots à `null`.
    expect(modificationDuChamp("mots:voix:2", null)).toEqual({ type: "retirer", element: "voix:2" });
    const sans = appliquerALaFiche(ref, fiche, validerModifications(ref, vue, [modificationDuChamp("mots:voix:2", null)!]).valides);
    expect(ficheStructuree(ref, sans).rubriques.map((r) => r.cle)).not.toContain("zinguerie");
    expect(calculerLaFiche(ref, sans).purchase.toBuy.map((b) => b.label).join(" | ")).not.toMatch(/Gouttière/);
  });

  it("les origines : un élément ajouté le lendemain par une photo, une donnée retirée, la conversation jamais", () => {
    const j1 = ficheDeLaDictee(ref, DICTEE);
    const o1 = originesApres({}, null, j1, "voix", J1);
    const vue = vueDeLaFiche(ref, j1);
    const j2 = appliquerALaFiche(ref, j1, validerModifications(ref, vue, [{ type: "element", mots: "Noue zinc", quantite: "6", unite: "ml" }]).valides);
    const avecFil: FicheDeChantier = { ...j2, donnees: { ...j2.donnees, "conversation:fil": "[]" } };
    const o2 = originesApres(o1, j1, avecFil, "photo", J2);
    expect(o2["conversation:fil"]).toBeUndefined();
    const s = ficheStructuree(ref, avecFil, { origines: o2 });
    const noues = s.rubriques.find((r) => r.cle === "noues")!;
    expect(noues.champs.map((c) => [c.libelle, c.valeur, c.origine])).toEqual([["Désignation", "Noue zinc", "photo"], ["Longueur", "6", "photo"]]);
    expect(champDeLaFiche(s, "mesure:voix:1")!.origine).toBe("voix");
    // Une donnée et un élément qui quittent la fiche perdent leur origine.
    const donnees = { ...avecFil.donnees };
    delete donnees["param:longueur_rampant"];
    const j3: FicheDeChantier = { lecture: { ...avecFil.lecture, lignes: avecFil.lecture.lignes.filter((l) => l.ref !== "voix:3") }, donnees };
    const o3: OriginesDeFiche = originesApres(o2, avecFil, j3, "main", J2);
    expect(Object.keys(o3).filter((k) => /rampant|voix:3/.test(k))).toEqual([]);
    expect(o3["element:voix:1"]).toEqual({ source: "voix", date: J1 });
  });

  it("sans origine gardée (un quantitatif d'avant) : dit = écrit, lu sur un devis = devis", () => {
    const fiche = ficheDeLaDictee(ref, DICTEE);
    expect(champDeLaFiche(ficheStructuree(ref, fiche), "mesure:voix:1")!.origine).toBe("texte");
    const lue: FicheDeChantier = { ...fiche, lecture: { ...fiche.lecture, lignes: fiche.lecture.lignes.map(({ dite: _dite, ...l }) => l) } };
    expect(champDeLaFiche(ficheStructuree(ref, lue), "mesure:voix:1")!.origine).toBe("devis");
    expect(champDeLaFiche(ficheStructuree(ref, lue, { origineDesElementsLus: "texte" }), "mesure:voix:1")!.origine).toBe("texte");
    expect(champDeLaFiche(ficheStructuree(ref, lue), "param:longueur_rampant")!.origine).toBe("texte");
  });

  it("multimétier : le rangement est une donnée du métier ; sans déclaration, celui des sections de la fiche, sans mot de couvreur", () => {
    expect(planDeFiche("roofing")).not.toBe(PLAN_PAR_DEFAUT);
    expect(planDeFiche("electrical")).toBe(PLAN_PAR_DEFAUT);
    expect(JSON.stringify(PLAN_PAR_DEFAUT)).not.toMatch(/toit|ardoise|tuile|zinc|goutti|fa[iî]tage|noue|rive|pan/i);
    // La même fiche rangée par défaut : mêmes champs, mêmes clés, d'autres rubriques.
    const fiche = ficheDeLaDictee(ref, DICTEE);
    const couvreur = ficheStructuree(ref, fiche);
    const defaut = ficheStructuree(ref, fiche, { plan: PLAN_PAR_DEFAUT });
    expect(defaut.rubriques.map((r) => r.cle)).toEqual(["principal", "evacuation", "autres"]);
    const cles = (s: typeof couvreur) => s.rubriques.flatMap((r) => r.champs.map((c) => c.cle)).sort();
    // La pente et la zone par défaut ne sont cachées que par la déclaration du couvreur.
    expect(cles(defaut)).toEqual(expect.arrayContaining(cles(couvreur)));
    expect(defaut.manques).toEqual(couvreur.manques);
  });

  it("« quatre pans » : la fiche dit le nombre dit, pas la borne du calcul", () => {
    const fiche = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 120 m², quatre pans, rampant 6 m");
    const c = champDeLaFiche(ficheStructuree(ref, fiche), "param:nb_pans")!;
    expect(c.valeur).toBe("2");
    expect(c.affichee).toBe("4 pans");
  });
});

import { describe, expect, it } from "vitest";
import { executerOutil, nouveauTour, dossierDuCerveau, CERVEAU_PROMPT, OUTILS_CERVEAU } from "../src/cerveau/cerveau.js";
import { comprendreEnCode } from "../src/fiche-chantier/comprendre.js";
import { appliquerALaFiche, boutonChoisi, calculerLaFiche, douteEnAttente, ficheDeLaDictee, unTour, validerModifications, vueDeLaFiche, type FicheDeChantier, type Modification } from "../src/fiche-chantier/fiche-de-chantier.js";
import { champDeLaFiche, ficheStructuree, modificationDuChamp, originesApres } from "../src/fiche-chantier/fiche-structuree.js";
import { cleDePartieLue, partiesDeLaFiche, surfaceDesParties } from "../src/fiche-chantier/parties.js";
import { lesPansDits } from "../src/lecture/toit-dit.js";
import { referentialFor } from "../src/referential/index.js";
import { partiesDuMetier } from "../src/referential/parties-d-ouvrage.js";

/**
 * LES PANS DANS LA FICHE (Greg, 24 décembre 2026 : la fiche tient « pans (longueur, rampant, surface) » ; l'artisan dit « le
 * pan nord fait 8 m, pas 10 » ou modifie le champ à la main, et la liste suit). Cas A03 à la vraie IA : après un toit à deux
 * pans de 10 × 5 m, « le pan nord fait 8 mètres de long, pas 10 » ne changeait rien (4 337 ardoises au lieu de 3 903) et
 * Mobiiz demandait « Et le pan sud, il fait combien ? ».
 *
 * Le modèle : chaque pan a un nom (facultatif), une longueur, un rampant, une surface (longueur × rampant, ou dite). La
 * surface du toit EST la somme des pans dès que chacun a la sienne (jamais comptée en plus) ; une surface dite pour tout le
 * toit qui contredit la somme est une QUESTION, jamais un choix en silence. Une fiche sans pans se calcule comme avant.
 */
const ref = referentialFor("roofing")!;
const QUALITE = { "param:qualite_ardoise": { value: "1", unit: "u" } };
const avec = (f: FicheDeChantier, plus: Record<string, unknown>): FicheDeChantier => ({ ...f, donnees: { ...f.donnees, ...plus } as FicheDeChantier["donnees"] });
const liste = (f: FicheDeChantier) => calculerLaFiche(ref, f, { demanderLaCommune: true }).purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`);
const nombre = (f: FicheDeChantier, re: RegExp) => Number((/· ([\d\s  ]+)/.exec(liste(f).find((l) => re.test(l)) ?? "")?.[1] ?? "").replace(/\D/g, ""));
const surface = (f: FicheDeChantier) => f.lecture.lignes[0]?.quantite;
const pans = (f: FicheDeChantier) => partiesDeLaFiche(f.donnees).map((p) => `${p.nom ?? "-"}:${p.longueur ?? "?"}x${p.largeur ?? "?"}=${p.surface ?? "?"}`);
const dire = (f: FicheDeChantier, phrase: string) => unTour(ref, f, phrase, (vue) => comprendreEnCode(ref, vue, phrase));

/** A03, mot pour mot : la remise au propre de l'IA au premier message, puis la réponse à la question de l'ardoise. */
const A03 = () => avec(ficheDeLaDictee(ref, "Couverture ardoise 32×22, deux pans, longueur 10 m, rampant 5 m\nChantier à Tréguier"), QUALITE);

describe("la dictée : les pans dits avec leurs dimensions vont à la fiche", () => {
  it.each([
    ["Couverture ardoise 32×22, deux pans de 10 par 6", ["-:10x6=60", "-:10x6=60"], "120"],
    ["toit ardoise 32 22 deux pans de 10 mètres de long par 5 de rampant à Tréguier", ["-:10x5=50", "-:10x5=50"], "100"],
    ["Couverture ardoise 32×22, deux pans, longueur 10 m, rampant 5 m", ["-:10x5=50", "-:10x5=50"], "100"],
    ["toit ardoise 32x22, un pan de 8 par 5 et un de 10 par 5", ["-:8x5=40", "-:10x5=50"], "90"],
    ["ardoise 32x22, pan nord 10 m de long, rampant 6", ["nord:10x6=60"], "60"],
    ["2 pans 8 par 6, ardoise 32 22 crochet inox", ["-:8x6=48", "-:8x6=48"], "96"],
    ["Réfection ardoise 32×22, 2 pans de 60 m²", ["-:?x?=60", "-:?x?=60"], "120"],
  ])("« %s »", (texte, attendus, m2) => {
    const f = ficheDeLaDictee(ref, texte);
    expect(pans(f)).toEqual(attendus);
    expect(surface(f)).toBe(m2);
    expect(f.lecture.lignes.some((l) => /\bpans?\b/i.test(l.designation))).toBe(false);
  });
  it("le rampant commun et le nombre de pans vont aux données du moteur, jamais redemandés", () => {
    const f = ficheDeLaDictee(ref, "toit ardoise 32x22, un pan de 8 par 5 et un de 10 par 5");
    expect(f.donnees["param:longueur_rampant"]).toEqual({ value: "5", unit: "m" });
    expect(f.donnees["param:nb_pans"]).toEqual({ value: "2", unit: "u" });
    expect(calculerLaFiche(ref, f).questions.some((q) => /rampant|surface|pans/i.test(q.text))).toBe(false);
  });
  it("un seul pan nommé ne dit pas que le toit n'a qu'un pan", () => {
    expect(ficheDeLaDictee(ref, "ardoise 32x22, pan nord 10 m de long, rampant 6").donnees["param:nb_pans"]).toBeUndefined();
  });
  it("un format n'est jamais un pan ; sans le mot « pan », rien n'est lu", () => {
    expect(lesPansDits("ardoise 32 22, 80 m²").pans).toEqual([]);
    expect(lesPansDits("Couverture ardoise 32×22, deux pans, 120 m²").pans).toEqual([]);
    expect(lesPansDits("gouttière 12 par côté").pans).toEqual([]);
    expect(partiesDeLaFiche(ficheDeLaDictee(ref, "Couverture ardoise 32×22, deux pans, 120 m²").donnees)).toEqual([]);
  });
  it("rien de propre au couvreur dans le code commun : un métier sans déclaration n'a pas de parties", () => {
    expect(partiesDuMetier("roofing")?.mot).toBe("pan");
    expect(partiesDuMetier("painting")).toBeNull();
  });
});

describe("A03 : « le pan nord fait 8 mètres de long, pas 10 »", () => {
  it("avant la correction : 100 m², 4 337 ardoises", () => {
    expect(surface(A03())).toBe("100");
    expect(nombre(A03(), /^Ardoises/)).toBe(4337);
  });
  it("par le code seul : le pan nord passe à 8 m, l'autre reste à 10 ; 90 m², 3 903 ardoises ; aucune question", () => {
    const t = dire(A03(), "le pan nord fait 8 mètres de long, pas 10");
    expect(t.doute).toBeNull();
    expect(pans(t.fiche)).toEqual(["nord:8x5=40", "-:10x5=50"]);
    expect(surface(t.fiche)).toBe("90");
    expect(nombre(t.fiche, /^Ardoises/)).toBe(3903);
    expect(t.message).toBe("Compris : pan nord : longueur 8 m au lieu de 10 m. Je recalcule.");
  });
  it("par le cerveau : `donnee` avec `partie`, relue par le code ; aucune question sur l'autre pan", () => {
    const calculer = (f: FicheDeChantier) => calculerLaFiche(ref, f, { demanderLaCommune: true });
    const tour = nouveauTour(A03(), "le pan nord fait 8 mètres de long, pas 10");
    const r = executerOutil(ref, tour, "modifier_fiche", { modifications: [{ type: "donnee", cle: "longueur", valeur: "8", unite: "m", partie: "nord" }] }, calculer);
    expect(r.erreur).toBe(false);
    expect(r.tour.question).toBeNull();
    expect(r.resultat).toMatch(/pan nord : longueur 8 m au lieu de 10 m/);
    expect(surface(r.tour.fiche)).toBe("90");
    expect(nombre(r.tour.fiche, /^Ardoises/)).toBe(3903);
  });
  it("le dossier du cerveau liste les pans ; l'outil garde son ordre et gagne seulement `partie`", () => {
    const f = A03();
    const e = calculerLaFiche(ref, f);
    const dossier = dossierDuCerveau(ref, vueDeLaFiche(ref, f, e), e.purchase);
    expect(dossier).toMatch(/PANS \(numéro · nom · mesures/);
    expect(dossier).toMatch(/- 1 · sans nom · longueur 10 m · rampant 5 m · 50 m²/);
    expect(OUTILS_CERVEAU.map((o) => o.name)).toEqual(["modifier_fiche", "calculer", "repondre_question", "ouvrage_inconnu", "poser_question", "expliquer"]);
    expect(Object.keys(OUTILS_CERVEAU[0].input_schema.properties.modifications.items.properties).at(-1)).toBe("partie");
    expect(CERVEAU_PROMPT.version).toBeGreaterThanOrEqual(22);
  });
  it("une fiche d'avant (deux pans, 100 m², rampant 5 m, aucun pan écrit) : les pans se déduisent à la correction", () => {
    const ancienne = A03();
    for (const k of Object.keys(ancienne.donnees)) if (cleDePartieLue(k)) delete ancienne.donnees[k];
    expect(partiesDeLaFiche(ancienne.donnees)).toEqual([]);
    const t = dire(ancienne, "le pan nord fait 8 mètres de long, pas 10");
    expect(pans(t.fiche)).toEqual(["nord:8x5=40", "-:10x5=50"]);
    expect(nombre(t.fiche, /^Ardoises/)).toBe(3903);
  });
  it("puis « le pan sud fait 9 m » : l'autre pan prend son nom, lui seul change", () => {
    const t = dire(dire(A03(), "le pan nord fait 8 mètres de long, pas 10").fiche, "le pan sud fait 9 m");
    expect(pans(t.fiche)).toEqual(["nord:8x5=40", "sud:9x5=45"]);
    expect(surface(t.fiche)).toBe("85");
  });
});

describe("une correction sans nom", () => {
  it("des pans égaux : « les pans font 8 m, pas 10 » les change tous", () => {
    const t = dire(A03(), "les pans font 8 m, pas 10");
    expect(t.doute).toBeNull();
    expect(pans(t.fiche)).toEqual(["-:8x5=40", "-:8x5=40"]);
    expect(surface(t.fiche)).toBe("80");
    expect(t.message).toBe("Compris : les pans : longueur 8 m au lieu de 10 m. Je recalcule.");
  });
  it("le rampant aussi : « le rampant des pans fait 6 m »", () => {
    const t = dire(A03(), "le rampant des pans fait 6 m");
    expect(pans(t.fiche)).toEqual(["-:10x6=60", "-:10x6=60"]);
    expect(t.fiche.donnees["param:longueur_rampant"]).toEqual({ value: "6", unit: "m" });
  });
  const inegaux = () => avec(ficheDeLaDictee(ref, "toit ardoise 32x22, un pan de 8 par 5 et un de 10 par 5"), QUALITE);
  it("deux pans différents, aucun nommé : UNE question courte, les pans en boutons, rien n'est changé", () => {
    const t = dire(inegaux(), "le pan fait 9 m");
    expect(t.doute?.question).toBe("Quel pan : longueur 9 m ?");
    expect(t.doute?.boutons.map((b) => b.label)).toEqual(["Pan 1 (8 × 5 m)", "Pan 2 (10 × 5 m)", "Tous les pans"]);
    expect(surface(t.fiche)).toBe("90");
    const suite = dire(t.fiche, "Pan 2 (10 × 5 m)");
    expect(boutonChoisi(douteEnAttente(t.fiche), "Pan 2 (10 × 5 m)")).toBeDefined();
    expect(pans(suite.fiche)).toEqual(["-:8x5=40", "-:9x5=45"]);
    expect(surface(suite.fiche)).toBe("85");
  });
  it("« pas 10 » désigne le pan qui valait 10 : aucune question", () => {
    const t = dire(inegaux(), "le pan fait 9 m, pas 10");
    expect(t.doute).toBeNull();
    expect(pans(t.fiche)).toEqual(["-:8x5=40", "-:9x5=45"]);
  });
  it("un pan nommé pour la première fois, des pans différents : « c'est lequel ? »", () => {
    const t = dire(inegaux(), "le pan nord fait 9 m");
    expect(t.doute?.question).toBe("Le pan nord, c'est lequel ?");
    expect(t.doute?.boutons).toHaveLength(2);
  });
  it("« les deux pans font 140 m² » reste la surface du toit, jamais celle de chaque pan", () => {
    const f = avec(ficheDeLaDictee(ref, "Couverture ardoise 32×22, deux pans, 120 m²"), QUALITE);
    const t = dire(f, "les deux pans font 140 m²");
    expect(partiesDeLaFiche(t.fiche.donnees)).toEqual([]);
    expect(surface(t.fiche)).toBe("140");
  });
});

describe("la surface du toit et la somme des pans : jamais deux vérités", () => {
  it("une surface dite qui contredit la somme des pans est une question à deux boutons", () => {
    const t = dire(A03(), "la toiture fait 120 m²");
    expect(t.doute?.question).toBe("Tes pans font 100 m² en tout, et tu dis 120 m². Je garde quoi ?");
    expect(t.doute?.boutons.map((b) => b.label)).toEqual(["120 m²", "100 m², mes pans"]);
    expect(surface(t.fiche)).toBe("100");
    const garde = dire(t.fiche, "120 m²");
    expect(surface(garde.fiche)).toBe("120");
    expect(partiesDeLaFiche(garde.fiche.donnees)).toEqual([]);
    expect(surface(dire(t.fiche, "100 m², mes pans").fiche)).toBe("100");
  });
  it("sans passer par la question, la mesure contraire est refusée par le code (jamais appliquée en silence)", () => {
    const f = A03();
    const mesure: Modification = { type: "mesure", element: f.lecture.lignes[0]!.ref, quantite: "120", unite: "m²" };
    const { valides, refusees } = validerModifications(ref, vueDeLaFiche(ref, f), [mesure]);
    expect(valides).toEqual([]);
    expect(refusees).toEqual([mesure]);
  });
  it("la même surface redite ne pose aucune question", () => {
    expect(dire(A03(), "la toiture fait 100 m²").doute).toBeNull();
  });
  it("des pans incomplets ne changent pas la surface dite", () => {
    const f = avec(ficheDeLaDictee(ref, "Couverture ardoise 32×22, 80 m²"), QUALITE);
    const t = dire(f, "le pan nord fait 8 m");
    expect(pans(t.fiche)).toEqual(["nord:8x?=?"]);
    expect(surface(t.fiche)).toBe("80");
    expect(surfaceDesParties(partiesDeLaFiche(t.fiche.donnees))).toBeNull();
  });
});

describe("la fiche structurée : une rubrique « Pans », un groupe de champs par pan, modifiable à la main", () => {
  it("les champs, à des clés stables, avec leur origine", () => {
    const f = dire(A03(), "le pan nord fait 8 mètres de long, pas 10").fiche;
    const r = ficheStructuree(ref, f, { origines: { "param:partie_longueur@p1": { source: "voix", date: "2026-12-24" } } }).rubriques.find((x) => x.cle === "pans")!;
    expect(r.titre).toBe("Pans");
    expect(r.champs.map((c) => `${c.cle} | ${c.libelle} | ${c.valeur}${c.unite ? ` ${c.unite}` : ""} | ${c.origine} | ${c.modifiable}`)).toEqual([
      "param:partie_nom@p1 | Pan nord · Nom | nord | texte | true",
      "param:partie_longueur@p1 | Pan nord · Longueur | 8 m | voix | true",
      "param:partie_largeur@p1 | Pan nord · Rampant | 5 m | texte | true",
      "param:partie_surface@p1 | Pan nord · Surface | 40 m² | voix | false",
      "param:partie_longueur@p2 | Pan 2 · Longueur | 10 m | texte | true",
      "param:partie_largeur@p2 | Pan 2 · Rampant | 5 m | texte | true",
      "param:partie_surface@p2 | Pan 2 · Surface | 50 m² | texte | false",
    ]);
    expect(new Set(r.champs.map((c) => c.element))).toEqual(new Set(["Pan nord", "Pan 2"]));
  });
  it("la surface du toit se lit (somme des pans) et se change par ses pans", () => {
    const f = A03();
    const s = ficheStructuree(ref, f);
    const mesure = s.rubriques.flatMap((r) => r.champs).find((c) => c.cle.startsWith("mesure:"))!;
    expect(mesure.valeur).toBe("100");
    expect(mesure.modifiable).toBe(false);
  });
  it("un champ de pan modifié à la main passe par le chemin d'une correction dite, et la liste suit", () => {
    const f = A03();
    const cle = "param:partie_longueur@p1";
    expect(champDeLaFiche(ficheStructuree(ref, f), cle)?.valeur).toBe("10");
    const m = modificationDuChamp(cle, "8")!;
    const { valides, refusees } = validerModifications(ref, vueDeLaFiche(ref, f), [m]);
    expect(refusees).toEqual([]);
    const apres = appliquerALaFiche(ref, f, valides);
    expect(surface(apres)).toBe("90");
    expect(nombre(apres, /^Ardoises/)).toBe(3903);
    expect(champDeLaFiche(ficheStructuree(ref, apres), cle)?.valeur).toBe("8");
    const origines = originesApres({}, f, apres, "main", "2026-12-24");
    expect(origines[cle]?.source).toBe("main");
    expect(champDeLaFiche(ficheStructuree(ref, apres, { origines }), cle)?.origine).toBe("main");
    // Une valeur qui n'est pas un nombre est refusée ; une partie inconnue aussi.
    expect(validerModifications(ref, vueDeLaFiche(ref, f), [modificationDuChamp(cle, "long")!]).valides).toEqual([]);
    expect(validerModifications(ref, vueDeLaFiche(ref, f), [modificationDuChamp("param:partie_longueur@p7", "8")!]).valides).toEqual([]);
  });
  it("le rampant d'un seul pan modifié : le rampant commun du moteur n'est plus dit", () => {
    const f = A03();
    const apres = appliquerALaFiche(ref, f, validerModifications(ref, vueDeLaFiche(ref, f), [modificationDuChamp("param:partie_largeur@p2", "6")!]).valides);
    expect(surface(apres)).toBe("110");
    expect(apres.donnees["param:longueur_rampant"]).toBeUndefined();
  });
});

describe("faîtage, rives, gouttière tirés des pans : ils suivent", () => {
  const toit = () => avec(ficheDeLaDictee(ref, "Couverture ardoise 32×22, deux pans de 10 par 5, en haut un faîtage, une rive de chaque côté, gouttière zinc demi-ronde de 25"), QUALITE);
  const mesures = (f: FicheDeChantier) => Object.fromEntries(f.lecture.lignes.map((l) => [l.designation.split(" ")[0]!.toLowerCase(), l.quantite]));
  it("à la dictée : faîtage 10 m, rives 20 m (2 côtés × 2 pans × 5 m), gouttière sur les deux égouts", () => {
    const f = toit();
    expect(mesures(f)).toMatchObject({ couverture: "100", faîtage: "10", rives: "20" });
    expect(liste(f).find((l) => /^Gouttière/.test(l))).toMatch(/· 6 longueurs/);
  });
  it("« les pans font 8 m, pas 10 » : le faîtage passe à 8 m, la gouttière à 2 × 8 m, les rives ne bougent pas", () => {
    const f = dire(toit(), "les pans font 8 m, pas 10").fiche;
    expect(mesures(f)).toMatchObject({ couverture: "80", faîtage: "8", rives: "20" });
    expect(liste(f).find((l) => /^Gouttière/.test(l))).toMatch(/· 6 longueurs|· 5 longueurs/);
  });
  it("« le rampant des pans fait 6 m » : les rives suivent (2 × 2 × 6 = 24 m)", () => {
    expect(mesures(dire(toit(), "le rampant des pans fait 6 m").fiche)).toMatchObject({ couverture: "120", faîtage: "10", rives: "24" });
  });
  it("un faîtage dont l'artisan a DIT la longueur ne suit jamais", () => {
    const f = avec(ficheDeLaDictee(ref, "Couverture ardoise 32×22, deux pans de 10 par 5\nFaîtage 9 m"), QUALITE);
    expect(mesures(dire(f, "les pans font 8 m, pas 10").fiche)).toMatchObject({ couverture: "80", faîtage: "9" });
  });
});

describe("une fiche sans pans se calcule comme avant", () => {
  it.each(["Couverture ardoise 32×22, 120 m², deux pans, rampant 6 m\nGouttière zinc demi-ronde dév. 25\nFaîtage", "Couverture tuile HP10, 100 m²\nLiteaux", "Couverture zinc joint debout, un pan, longueur 8 m, rampant 4 m"])("« %s » : aucune partie, la même liste avec ou sans le nouveau code", (texte) => {
    const f = ficheDeLaDictee(ref, texte);
    const sans = { ...f, donnees: Object.fromEntries(Object.entries(f.donnees).filter(([k]) => !cleDePartieLue(k))) } as FicheDeChantier;
    expect(liste(f)).toEqual(liste(sans));
    expect(ficheStructuree(ref, sans).rubriques.some((r) => r.cle === "pans")).toBe(false);
  });
});

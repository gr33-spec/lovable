import { describe, expect, it } from "vitest";
import { checkReferential, computeWorkItem, ROOFING_REFERENTIAL, type Referential, type WorkItemInput } from "../src/index.js";
import { sansHypotheses } from "./support/sans-hypotheses.js";
import { REFERENTIEL_COMPLET } from "./support/complet.js";

/**
 * LA RÈGLE PRODUIT (2026-10-03) : l'artisan dépose son devis, BatiClair sort la
 * liste d'achats. Une donnée que le devis ne dit pas prend l'hypothèse par
 * défaut du référentiel du fondateur, DITE et modifiable ; une question n'est
 * posée que si rien ne permet de calculer et que la réponse change la commande.
 */
const need = (r: ReturnType<typeof computeWorkItem>, id: string) => r.needs.find((n) => n.needId === id)!;
const ARDOISE_SANS_REPONSE: WorkItemInput = {
  workItemId: "couverture-ardoises-crochet",
  // La qualité d'ardoise (question du comptoir, §47.8) est une habitude de l'entreprise, pas une hypothèse.
  params: {
    surface: { value: "200", unit: "m2", origin: "devis", evidence: "Devis, ligne 2" },
    qualite_ardoise: { value: "1", unit: "u", origin: "artisan", evidence: "Habitude de votre entreprise" },
    // Les clous d'ardoise (A-INTEGRER §3, 22 novembre 2026), calculés ici avec tous les articles : la longueur des rives
    // est lue au devis (sinon elle se demande, case cochée).
    longueur_rives: { value: "20", unit: "m", origin: "devis", evidence: "Devis, ligne 3" },
  },
  products: { ardoise: { productId: "ardoise-30x22", origin: "devis" } },
  mentioned: ["ardoise", "liteau"],
};
// Règle changée (Greg, 21 novembre 2026) : avant, aucune question → l'égout se demande quand aucune gouttière n'est écrite.
// Répondu « Oui » (les m² comprennent déjà l'égout et les coupes) : rien n'est ajouté, les quantités d'avant restent.
// Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : aucune question, un
// crochet par ardoise). Répondu « À agrafe ».
// Règle changée (Greg, 8 décembre 2026, check UX point 9) : le rampant n'est plus supposé à 5,5 m ; il se demande. Répondu
// « Jusqu'à 5,5 m ».
const ARDOISE: WorkItemInput = { ...ARDOISE_SANS_REPONSE, params: { ...ARDOISE_SANS_REPONSE.params, egout_compris: { value: "1", unit: "u", origin: "artisan" }, type_crochet: { value: "1", unit: "u", origin: "artisan" }, longueur_rampant: { value: "5.5", unit: "m", origin: "artisan" } } };

describe("hypothèses par défaut : utilisées sans question, dites, modifiables", () => {
  it("zone littorale, entraxe 60 cm : le devis ne dit rien, tout se calcule quand même", () => {
    // Règle changée (Greg, 21 novembre 2026) : avant, aucune question → l'égout se demande quand aucune gouttière n'est écrite.
    const ouverture = computeWorkItem(REFERENTIEL_COMPLET, ARDOISE_SANS_REPONSE);
    expect(ouverture.needs.find((n) => n.question?.key === "param:egout_compris")!.question).toMatchObject({ text: "Tes m² d'ardoise comprennent déjà l'égout et les coupes ?", options: [{ label: "Oui", value: "1" }, { label: "Non", value: "2" }] });
    // Trois questions : tout ce qui attend, attend l'une d'elles. Règle changée (Greg, 22 novembre 2026) : sans type de
    // crochet écrit, « Agrafe ou pointe ? » (avant : aucune question, un crochet par ardoise). Règle changée (Greg, 8 décembre
    // 2026) : le rampant se demande (avant : 5,5 m supposés).
    expect([...new Set(ouverture.needs.filter((n) => n.status !== "calculated").map((n) => n.question?.key))].sort()).toEqual(["param:egout_compris", "param:type_crochet"]);
    expect(ouverture.needs.find((n) => n.question?.key === "param:type_crochet")!.question).toMatchObject({ options: [{ label: "À agrafe", value: "1" }, { label: "À pointe", value: "2" }] });
    // « Oui » et « À agrafe » : tout se calcule.
    const r = computeWorkItem(REFERENTIEL_COMPLET, ARDOISE);
    expect(r.nextQuestion).toBeNull();
    for (const n of r.needs) expect(n.status).toBe("calculated");
    // Chaque hypothèse est tracée comme telle, jamais confondue avec une donnée lue ou répondue.
    const ardoises = need(r, "ardoises");
    expect(ardoises.trace.filter((t) => t.origin === "assumption").map((t) => [t.label, t.value, t.unit])).toEqual([
      // Greg, 21 novembre 2026 : les ouvrages au mètre (arêtier, noue, faîtage, gouttière) se lisent au devis ; il n'en
      // parle pas : zéro, dit.
      // Pour l'ardoise, la région ardoise (DTU 40.11), pas la zone climatique des tuiles.
      ["Région ardoise", "3", "u"],
      // Le rampant (il choisit la table du DTU) n'est plus une hypothèse : répondu (Greg, 8 décembre 2026).
      // Situation normale par défaut ; exposée quand la commune du chantier est au bord de mer (fiche couverture).
      ["Situation du chantier", "1", "u"],
      // RÈGLE CHANGÉE (Greg, 14 décembre 2026) : NF DTU 40.11 (45°, région III → recouvrement 89 mm) donne la taille du
      // crochet, 89 + 3 mm arrondi au cm = 10 cm ; la table Cupa donne le recouvrement posé pour 30×22 au crochet de 10 :
      // 97 mm → pureau (300 − 97) / 2 = 10,15 cm (avant : (300 − 89) / 2 = 10,55, sans le crochet).
      ["Taille des crochets", "10", "cm"],
      ["Pureau", "10,15", "cm"],
      // Formule Cupa (§34) : crochet courant 1 mm sans département littoral connu.
      ["Crochets", "1", "mm"],
    ]);
    expect(ardoises.trace.find((t) => t.label === "Région ardoise")).toMatchObject({ value: "3", shown: "III" });
    expect(ardoises.assumptions.map((a) => a.key)).toEqual(["param:zone", "param:situation", "param:longueur_crochet", "param:pureau", "param:diametre_crochet"]);
    // Les hypothèses à boutons gardent leurs réponses proposées (l'artisan ne tape rien).
    expect(JSON.stringify(ardoises)).not.toMatch(/pente/i); // RÈGLE CHANGÉE (Greg, 25 décembre 2026)
    expect(need(r, "contre-liteaux-ardoise").assumptions.map((a) => a.key)).toEqual(["product:contre_liteau", "param:entraxe_supports"]);
  });

  it("une réponse de l'artisan remplace l'hypothèse, et seulement elle ; une ancienne pente répondue ne change rien", () => {
    const r = computeWorkItem(REFERENTIEL_COMPLET, { ...ARDOISE, params: { ...ARDOISE.params, zone: { value: "1", unit: "u", origin: "artisan" } } });
    const ardoises = need(r, "ardoises");
    // Zone 1 : crochet de 9 cm ; table Cupa 30×22 au crochet de 9 : 42,1/m² × 200 = 8 420 + 5 % = 8 841.
    expect(ardoises.quantity).toEqual({ value: "8841", unit: "u" });
    expect(ardoises.assumptions.map((a) => a.key)).toEqual(["param:longueur_crochet", "param:pureau", "param:diametre_crochet"]);
    const ancienne = computeWorkItem(REFERENTIEL_COMPLET, { ...ARDOISE, params: { ...ARDOISE.params, zone: { value: "1", unit: "u", origin: "artisan" }, pente: { value: "20", unit: "°", origin: "artisan" } } });
    expect(need(ancienne, "ardoises").quantity).toEqual(ardoises.quantity);
  });

  it("un crochet ou un pureau dit : la table Cupa suit, aucune alerte", () => {
    const ecrit = computeWorkItem(REFERENTIEL_COMPLET, { ...ARDOISE, params: { ...ARDOISE.params, longueur_crochet: { value: "11", unit: "cm", origin: "devis" } } });
    expect(need(ecrit, "ardoises").hypothese).toBeUndefined();
    expect(need(ecrit, "ardoises").quantity).toEqual({ value: "9408", unit: "u" });
    const dit = computeWorkItem(REFERENTIEL_COMPLET, { ...ARDOISE, params: { ...ARDOISE.params, pureau: { value: "9", unit: "cm", origin: "artisan" } } });
    expect(need(dit, "ardoises").status).toBe("calculated");
    expect(dit.needs.filter((n) => (n.toConfirm ?? []).some((r) => r.alerte))).toHaveLength(0);
  });

  it("produit par défaut (liteaux 18×40, crochets, écran) : dit comme hypothèse ; « aucun de ces modèles » → le générique compte, « modèle à préciser »", () => {
    const r = computeWorkItem(REFERENTIEL_COMPLET, ARDOISE);
    expect(need(r, "liteaux-ardoise")).toMatchObject({ label: "Liteaux 18×40", productOrigin: "default" });
    expect(need(r, "liteaux-ardoise").assumptions).toContainEqual(expect.objectContaining({ key: "product:liteau", value: "Liteaux 18×40" }));
    const declined = computeWorkItem(REFERENTIEL_COMPLET, { ...ARDOISE, declined: ["ecran"] });
    // Écran refusé : le moteur calcule quand même avec le générique (le fournisseur met sa marque), sans re-poser l'hypothèse.
    expect(need(declined, "ecran-ardoise")).toMatchObject({ status: "calculated", productOrigin: "declined", label: "Écran HPV, rouleau 1,50 × 50 m (modèle à préciser)" });
    expect(need(declined, "ecran-ardoise").assumptions.some((a) => a.key === "product:ecran")).toBe(false);
  });

  it("un besoin qui exige une donnée absente (tuiles de rive sans longueur de rives) n'existe pas : ni chiffre, ni question", () => {
    const tuiles: WorkItemInput = {
      workItemId: "couverture-tuiles-emboitement",
      // Le rampant écrit au devis (Greg, 8 décembre 2026 : jamais supposé).
      params: { surface: { value: "120", unit: "m2", origin: "devis" }, longueur_rampant: { value: "5.5", unit: "m", origin: "devis" } },
      products: { tuile: { productId: "edilians-hp10-huguenot", origin: "artisan" } },
      mentioned: ["tuile"],
    };
    // Les chatières (A-INTEGRER §1, 22 novembre 2026) : elles ont leurs données (surface, pente, modèle) ; seules les rives manquent.
    expect(computeWorkItem(REFERENTIEL_COMPLET, tuiles).needs.map((n) => n.needId)).toEqual(["tuiles", "liteaux", "pointes-liteaux", "chatieres", "fixation-tuiles", "contre-liteaux", "ecran", "adhesif-ecran"]);
    const withRives = computeWorkItem(REFERENTIEL_COMPLET, { ...tuiles, params: { ...tuiles.params, longueur_rives: { value: "24", unit: "m", origin: "devis" } } });
    // Greg, 12 décembre 2026 : pureau = milieu de la fiche HP 10 (9,9 à 12 au m² → 11 au m², 0,3392 m), le rampant n'y change
    // plus rien (avant : 15 rangs entiers au pureau maxi, 0,3667 m, 33 de chaque côté). 12 m / 0,3392 m = 35,4 → 36 de chaque.
    expect(need(withRives, "tuiles-de-rive-gauches")).toMatchObject({ status: "calculated", purchase: { order: { count: "36" } } });
    expect(need(withRives, "tuiles-de-rive-droites")).toMatchObject({ status: "calculated", purchase: { order: { count: "36" } } });
  });

  it("pertes du référentiel du fondateur : ardoise 5 %, crochets 0 % (un par ardoise), tuile 3 %, liteaux 10 %, dites dans le calcul", () => {
    const r = computeWorkItem(REFERENTIEL_COMPLET, { ...ARDOISE, params: { ...ARDOISE.params, pureau: { value: "10", unit: "cm", origin: "artisan" } } });
    // Pureau 100 mm sur 30×22 = recouvrement 100 mm : la table Cupa fait foi (44,8/m²) → 8 960 ardoises.
    expect(need(r, "ardoises").trace.find((t) => t.label === "Besoin calculé")!.value).toBe("8 960");
    expect(need(r, "ardoises")).toMatchObject({ quantity: { value: "9408" }, purchase: { order: { count: "9408" } } });
    expect(need(r, "ardoises").trace.find((t) => t.label === "Marge recommandée")).toMatchObject({ value: "5", unit: "%" });
    // Crochets = un par ardoise commandée, 9 408 (fiche couverture, 2026-11-19 ; avant × 1,02 = 9 597).
    // Greg, 21 novembre 2026 : les crochets se commandent en boîtes de 500, le nombre de pièces reste écrit (9 408 → 19 boîtes).
    // Règle changée (Greg, 22 novembre 2026), pose à agrafe : 9 408 × 0,8 = 7 526,4 → 7 527 agrafes, 7 527 / 500 = 15,05 → 16
    // boîtes de 500 ; 9 408 × 0,2 = 1 881,6 → 1 882 pointes, en boîtes de 500 : 4 boîtes (Greg, 14 décembre 2026 ; avant : 1 900 crochets, et avant encore 3 boîtes de 700).
    // Toujours un crochet au moins par ardoise : 7 527 + 1 882 = 9 409 ≥ 9 408.
    expect(need(r, "crochets-ardoise")).toMatchObject({ quantity: { value: "7527" }, purchase: { order: { count: "16" } } });
    expect(need(r, "crochets-ardoise-pointe")).toMatchObject({ quantity: { value: "1882" }, purchase: { order: { count: "4" } } });
    // Règle changée (Greg, 22 novembre 2026) : 10 % de chute au total sur les liteaux, contre-liteaux 5 % ; avant (hier) 2 310 → 2 200 ml
    // (200 ÷ 0,10 = 2 000 ml × 1,10 = 2 200).
    expect(need(r, "liteaux-ardoise")).toMatchObject({ quantity: { value: "2200" } });
    expect(need(r, "liteaux-ardoise").trace.find((t) => t.label === "Marge recommandée")).toMatchObject({ value: "10", unit: "%" });
  });

  it("sans ces hypothèses, le moteur redemande : la règle produit tient aux données, pas à un contournement", () => {
    const bare = sansHypotheses(REFERENTIEL_COMPLET);
    // Les longueurs des ouvrages au mètre (Greg, 21 novembre 2026) se lisent au devis, zéro quand il n'en parle pas : ce devis
    // n'en écrit aucun. Ce ne sont pas des hypothèses de calcul ; celle qui manque ici est le pureau.
    const aucun = { value: "0", unit: "m", origin: "devis" as const };
    // L'arêtier fermé ou en zinc (Greg, 22 novembre 2026) se lit aussi sur la ligne de l'arêtier : donnée du devis, pas une hypothèse.
    const enZinc = { value: "0", unit: "u", origin: "devis" as const };
    const r = computeWorkItem(bare, { ...ARDOISE, params: { ...ARDOISE.params, longueur_aretier: aucun, longueur_noue: aucun, longueur_faitage: aucun, longueur_gouttiere: aucun, aretier_ferme: enZinc } });
    expect(need(r, "ardoises").status).toBe("question");
    expect(r.nextQuestion?.key).toBe("param:pureau");
  });

  it("le contrôle d'intégrité refuse une hypothèse ou une table mal formée", () => {
    const broken: Referential = structuredClone(REFERENTIEL_COMPLET);
    const ardoise = broken.workItems.find((w) => w.id === "couverture-ardoises-crochet")!;
    ardoise.params.find((p) => p.key === "zone")!.default = { value: "3", formula: "1", source: "fondateur-referentiel-2026-10-03", verification: { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "test" }, version: 1 };
    const errors = checkReferential(broken);
    expect(errors.some((e) => e.includes("zone (hypothèse)") && e.includes("une valeur OU une formule"))).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { calculerAvecLeRampant } from "./support/rampant.js";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, type TourDuCerveau } from "../src/cerveau/cerveau.js";
import { RATIO } from "../src/trust/purchase-view.js";
import { COMMUNE_KEY, EXPOSITION_KEY, SUGGESTIONS_KEY } from "../src/lecture/lecture.js";
import { CERVEAU_SYSTEME, RECENTRAGE, reponseConforme } from "../src/cerveau/cerveau.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";
import { readFileSync } from "node:fs";

/**
 * FAUX COUVREUR, lot r3 (30 novembre 2026) : chaque défaut relevé par le juge sur une vraie conversation devient un test
 * permanent (Greg : « Chaque échec devient un test permanent »).
 */
const ref = referentialFor("roofing")!;
const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const calc = (f: FicheDeChantier) => calculerAvecLeRampant(ref, f, { validated: new Set(), demanderLaCommune: true });
function jouer(appels: [string, unknown][], tour: TourDuCerveau = nouveauTour(vide())): TourDuCerveau {
  for (const [nom, entree] of appels) tour = executerOutil(ref, tour, nom, entree, calc).tour;
  return tour;
}
/** La dictée ardoise de Greg (r3-G2), pente corrigée, crochets à agrafe, Espagne 1er choix. */
const dicteeArdoise = (): TourDuCerveau =>
  jouer([
    ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 30°, gouttière bandeau de 25 sur 12 m avec les crochets, 2 chatières" }] }],
    ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:pente", valeur: "45" }] }],
    ["repondre_question", { question: "param:type_crochet@crochets-ardoise", valeur: "1" }],
    ["repondre_question", { question: "param:qualite_ardoise", valeur: "1" }],
    ["repondre_question", { question: "param:longueur_crochet", valeur: "11" }],
  ]);

describe("faux couvreur r3 : les défauts du juge, en tests permanents", () => {
  // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : « Valeur par défaut à confirmer : crochets standard » n'existe plus : une ⓘ sur la
  // ligne (« Crochets standard, par défaut »), modifiable.
  it("Greg, 9 décembre : plus de « Valeur par défaut à confirmer » ; les crochets standard sont une ⓘ sur la ligne", () => {
    const p = calc(dicteeArdoise().fiche).purchase;
    expect(p.toBuy.flatMap((b) => (b.toConfirm ?? []).map((r) => r.text)).join(" ")).not.toMatch(/Valeur par défaut à confirmer/);
    expect(p.toBuy.find((b) => /^Crochets d'ardoise/.test(b.label))!.hypotheses).toContain("Crochets standard, par défaut");
  });

  /** La dictée zinc de Greg (r3-G1) : deux pans de 17 m sur 6 m de rampant, il façonne lui-même. */
  const dicteeZinc = (): TourDuCerveau =>
    jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }],
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }, { type: "donnee", cle: "param:largeur_bobine", valeur: "500" }, { type: "donnee", cle: "param:epaisseur_zinc", valeur: "0.65" }] }],
    ]);

  it("r3-G1 puis Greg (30 novembre) : les pointes des pattes ne sont proposées qu'avec des pattes, et cochées elles se calculent (jamais « Calcul impossible »)", () => {
    const f = dicteeZinc().fiche;
    expect(calc(f).suggestions.map((x) => x.key).filter((k) => k.includes("fixation_patte"))).toHaveLength(1);
    const coche = calc({ ...f, donnees: { ...f.donnees, [SUGGESTIONS_KEY]: "couverture-zinc-joint-debout/fixation_patte" } }).purchase;
    expect(coche.toQuote.filter((q) => /Pointes annelées/.test(q.label))).toEqual([]);
    const pointes = coche.toBuy.find((b) => /Pointes annelées/.test(b.label))!;
    expect(pointes.quantity).toMatch(/\d/);
    // G1-r21 : la phrase dit d'où vient le nombre.
    expect(pointes.hypotheses?.[0]).toMatch(/^2 pointes par patte, pour [\d ]+ pattes$/);
  });

  it("r3-G1 : « enlève-la » sur une ligne « à chiffrer » la retire vraiment de la liste", () => {
    const t = jouer([["modifier_fiche", { modifications: [{ type: "element", mots: "natte de structure sous zinc", quantite: "204", unite: "m²" }] }]], dicteeZinc());
    const avant = calc(t.fiche).purchase.toQuote.find((q) => /Natte/.test(q.label));
    expect(avant).toBeDefined();
    const retire = jouer([["modifier_fiche", { modifications: [{ type: "retirer_article", article: avant!.key }] }]], nouveauTour(t.fiche));
    expect(calc(retire.fiche).purchase.toQuote.filter((q) => /Natte/.test(q.label))).toEqual([]);
  });

  it("G1 : « rive zinc joint debout, 24 ml » n'est jamais une seconde couverture à joint debout (la bobine comptée deux fois)", () => {
    const tour = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }],
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "element", mots: "rive zinc joint debout", quantite: "24", unite: "ml" }] }],
    ]);
    const lu = lectureParLeCode(ref, tour.fiche.lecture);
    const couvertures = lu.lignes.filter((l) => l.fournitures.some((f) => f.ouvrage === "couverture-zinc-joint-debout" && f.emplacement === "couverture"));
    expect(couvertures.map((l) => l.designation)).toEqual(["Couverture zinc naturel joint debout"]);
  });

  /** Le devis ardoises et zinguerie du faux couvreur D46 (lecture réelle enregistrée). */
  const devisD46 = () => {
    const d = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
    // « Je ne sais pas » à la taille des crochets (Greg, 30 novembre 2026) : la règle du DTU calcule, comme avant.
    return ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, { "param:pente": { value: "35", unit: "°" }, "param:longueur_crochet": null });
  };

  it("D46 : « Ardoises pour jouées de lucarnes, 6 u » ne bloque plus le calcul des 200 m² d'ardoises (elles partent en pièces)", { timeout: 180_000 }, () => {
    const p = calc(devisD46()).purchase;
    expect(p.toQuote.map((q) => q.label)).toEqual([]);
    expect(p.toBuy.find((b) => /^Ardoises naturelles .*30×22/.test(b.label))?.quantity).toMatch(/pièces$/);
    expect(p.toBuy.find((b) => b.label === "Ardoises pour jouées de lucarnes")?.quantity).toBe("6 pièces");
  });

  it("D46 : « finalement c'est du 32x22 pas du 30x22 » change l'article lu et recalcule ardoises et liteaux", { timeout: 180_000 }, () => {
    const f0 = devisD46();
    const avant = calc(f0).purchase.toBuy;
    const apres = calc(jouer([["modifier_fiche", { modifications: [{ type: "mots", element: "ligne 2", mots: "ardoise naturelle 32x22" }] }]], nouveauTour(f0)).fiche).purchase.toBuy;
    expect(apres.some((b) => /^Ardoises naturelles .*32×22/.test(b.label))).toBe(true);
    expect(apres.some((b) => /30×22/.test(b.label))).toBe(false);
    const liteaux = (l: typeof avant) => l.find((b) => /^Liteaux/.test(b.label))?.quantity;
    expect(liteaux(apres)).not.toBe(liteaux(avant));
  });

  /** La dictée zinc de Greg, mesurée, façonnée par lui, avec ce que le cerveau a ajouté (natte, rive, faîtage). */
  const zincComplet = (donnees: Record<string, unknown> = {}): FicheDeChantier => {
    const t = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }],
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }, { type: "element", mots: "natte de structure sous zinc", quantite: "204", unite: "m²" }, { type: "element", mots: "rive zinc joint debout", quantite: "24", unite: "ml" }, { type: "element", mots: "faîtage zinc joint debout", quantite: "17", unite: "ml" }, { type: "donnee", cle: "param:largeur_bobine", valeur: "650" }, { type: "donnee", cle: "param:epaisseur_zinc", valeur: "0.65" }] }],
    ]);
    return { ...t.fiche, donnees: { ...t.fiche.donnees, ...(donnees as FicheDeChantier["donnees"]) } };
  };

  it("Greg, 30 novembre : joint debout, les pattes fixes et coulissantes sortent d'office (tableau VMZINC), dit sur la ligne (G1-r22 : plus de « C'est bon »)", () => {
    const p = calc(zincComplet({ [COMMUNE_KEY]: "Rostrenen" })).purchase;
    for (const nom of ["Pattes coulissantes", "Pattes fixes"]) {
      const b = p.toBuy.find((x) => x.label.startsWith(nom))!;
      expect(b.quantity).toMatch(/pièces$/);
      expect(b.hypotheses?.join(" ")).toMatch(/^Compté d'après le tableau du fabricant : bobine/);
    }
  });

  // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : la commune donne la ZONE (ⓘ « Zone 2, d'après … ») ; la largeur des bacs n'est
  // plus demandée (650 mm, 500 en zone 3, ⓘ). Avant : la commune ne servait qu'à la livraison, la bobine se demandait.
  it("Greg, 9 décembre : la commune donne la zone, et la zone la largeur des bacs ; la commune se demande en dernier, une fois", () => {
    const seul = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }], ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }] }]]).fiche;
    const cles = () => calc(seul).purchase.questions.filter((q) => q.question).map((q) => q.question!.key);
    expect(cles()).not.toContain("param:largeur_bobine");
    const bobine = (f: FicheDeChantier) => calc(f).purchase.toBuy.find((b) => /^Bobine/.test(b.label))!;
    // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : 650 tant que la commune n'est pas dite, 500 seulement en zone 3 (avant : 500 par prudence).
    expect(bobine(seul).label).toMatch(/largeur 650 mm/);
    expect(bobine({ ...seul, donnees: { ...seul.donnees, [COMMUNE_KEY]: "Paimpol" } }).label).toMatch(/largeur 500 mm/);
    const rostrenen = { ...seul, donnees: { ...seul.donnees, [COMMUNE_KEY]: "Rostrenen", [EXPOSITION_KEY]: "normale" } };
    expect(bobine(rostrenen).label).toMatch(/largeur 650 mm/);
    expect(calc(rostrenen).purchase.livraison?.question?.key).not.toBe(COMMUNE_KEY);
  });

  it("Greg, 30 novembre : la commune dite dans la dictée (« … à Rostrenen ») n'est jamais redemandée", () => {
    const t = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout de 204 m² à Rostrenen" }] }]]);
    const f = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:longueur_rampant": { value: "6", unit: "m" }, "param:faconnage": { value: "1", unit: "u" } } };
    expect(calc(f).purchase.livraison).toBeUndefined();
  });

  it("Greg, 30 novembre : faîtage et rives en zinc posent leur question (développé) ; la natte, la taille d'un rouleau, puis se compte en rouleaux", () => {
    const e = calc(zincComplet({ [COMMUNE_KEY]: "Rostrenen" }));
    const textes = e.purchase.questions.map((q) => q.text).join(" | ");
    // RÈGLE CHANGÉE (Greg, 11 décembre 2026) : le développé du faîtage zinc ne se demande plus : 33 cm par défaut, ⓘ.
    expect(textes).not.toMatch(/Faîtage en bande zinc : développé/);
    const faitage = e.purchase.toBuy.find((b) => /^(Faîtage|Feuilles)/.test(b.label) && (b.hypotheses ?? []).some((h: string) => /Faîtage en bande de 33 cm, celle des catalogues, modifiable/.test(h)));
    expect(faitage, JSON.stringify(e.purchase.toBuy.map((b) => [b.label, b.hypotheses]))).toBeTruthy();
    // Une question restante a toujours ses boutons (comme l'arêtier 25 / 33).
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir) : le développé des rives zinc ne se demande plus : 33 cm, ⓘ modifiable.
    expect(textes).not.toMatch(/Rive zinc joint debout : développé/);
    expect(JSON.stringify(e.purchase.toBuy)).toContain("Calculé avec un développé de 33 cm");
    const natte = e.purchase.toQuote.find((q) => /Natte/.test(q.label))!;
    expect(textes).toMatch(/Natte de structure sous zinc : un rouleau fait combien de m²/);
    const apres = calc(zincComplet({ [COMMUNE_KEY]: "Rostrenen", [`rouleau:${natte.lineIds[0]}`]: "25" })).purchase;
    expect(apres.toBuy.find((b) => /Natte/.test(b.label))?.quantity).toBe("9 rouleaux de 25 m²");
  });

  it("Greg, 30 novembre : une phrase de Mobiiz qui ne correspond pas à la liste (« 984 ml », « affiche encore ») est remplacée par une phrase juste", () => {
    const t = nouveauTour(zincComplet({ [COMMUNE_KEY]: "Rostrenen" }));
    const fait = { ...t, modifications: [{ type: "donnee" as const, cle: "param:pente", valeur: "45", unite: "°" }] };
    const p = calc(t.fiche).purchase;
    expect(reponseConforme("J'ai 984 ml de bobine en 650.", fait, p, "")).not.toMatch(/984/);
    expect(reponseConforme("La ligne affiche encore 30×22.", fait, p, "")).toMatch(/^C'est fait, ta liste est à jour/);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : un « Compris : » sans changement est un écho, retiré ; la phrase juste dit la liste.
    const juste = `Dans ta liste : ${p.toBuy.find((b) => /^Bobine/.test(b.label))!.quantity} de bobine.`;
    expect(reponseConforme(juste, fait, p, "")).toBe(juste);
  });

  /** Une couverture en ardoises dictée, tout répondu sauf l'exposition. */
  const ardoise = (donnees: Record<string, unknown> = {}): FicheDeChantier => {
    const t = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }],
      ["repondre_question", { question: "param:type_crochet@crochets-ardoise", valeur: "1" }],
      ["repondre_question", { question: "param:qualite_ardoise", valeur: "1" }],
      ["repondre_question", { question: "param:egout_compris", valeur: "1" }],
    ]);
    // « Je ne sais pas » à la taille des crochets : c'est alors seulement que l'exposition se demande (Greg, 30 novembre 2026).
    return { ...t.fiche, donnees: { ...t.fiche.donnees, [COMMUNE_KEY]: "Rostrenen", "param:longueur_crochet": null, ...(donnees as FicheDeChantier["donnees"]) } };
  };
  const exposition = (f: FicheDeChantier) => calc(f).purchase.questions.find((q) => q.question?.key === EXPOSITION_KEY)?.question;

  // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : la zone vient de la commune (ⓘ « Zone 2, d'après … ») ; seule l'EXPOSITION reste
  // une question, en trois boutons ; « Je ne sais pas » = site exposé. Avant : « Zone 1 / 2 / 3 / Site exposé ».
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, « 4 questions au plus ») : avant (9 décembre), l'exposition se demandait en trois
  // boutons et bloquait l'envoi → jamais demandée : site exposé par défaut (le plus prudent), ⓘ sur les ardoises, « Modifier »
  // rouvre les trois choix ; la zone vient toujours de la commune.
  it("Greg, 13 décembre : l'exposition ne se demande plus ; bord de mer ou intérieur des terres d'après la commune (ⓘ modifiable)", () => {
    expect(exposition(ardoise())).toBeUndefined();
    const p = calc(ardoise()).purchase;
    expect(p.canValidate).toBe(true);
    const ardoises = p.toBuy.find((b) => /^Ardoises/.test(b.label))!;
    expect(ardoises.hypotheses?.join(" ")).toMatch(/Intérieur des terres, d'après Rostrenen/); // RÈGLE CHANGÉE (Greg, 27 décembre 2026) : déduite de la commune
    expect(ardoises.defautsModifiables?.find((d) => d.cle === EXPOSITION_KEY)?.choix.map((c) => c.value)).toEqual(["protegee", "normale", "exposee"]);
    const regles = calc(ardoise({ [EXPOSITION_KEY]: "normale" })).purchase.toBuy.flatMap((b) => [...(b.rules ?? []).map((r) => r.text), ...(b.hypotheses ?? [])]).join(" ");
    expect(regles).toMatch(/d.après Rostrenen/);
  }, 20_000);

  it("Greg, 9 décembre : chaque réponse règle le calcul ; « Je ne sais pas » prend le site exposé, « À vérifier » ; protégé = normal (NF DTU 40.11)", () => {
    const ardoises = (r: unknown) => calc(ardoise({ [EXPOSITION_KEY]: r })).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!;
    const normal = ardoises("normale").quantity, protege = ardoises("protegee").quantity, expose = ardoises("exposee").quantity, nsp = ardoises(null);
    expect(protege).toBe(normal);
    expect(nsp.quantity).toBe(expose);
    expect(nsp.rules?.map((r) => r.text).join(" ")).toMatch(/Exposition non dite : calcul en site exposé, le plus prudent : à vérifier/);
    for (const r of ["protegee", "exposee", null, "3"]) {
      expect(exposition(ardoise({ [EXPOSITION_KEY]: r }))).toBeUndefined();
      expect(calc(ardoise({ [EXPOSITION_KEY]: r })).purchase.canValidate).toBe(true);
    }
  }, 90_000); // quinze calculs complets

  it("Greg, 13 décembre : sans exposition dite, la liste prend le site exposé et part", () => {
    const attente = calc(ardoise()).purchase;
    const ardoises = attente.toBuy.find((b) => /^Ardoises/.test(b.label))!;
    expect(ardoises.quantity).toBe(calc(ardoise({ [EXPOSITION_KEY]: "exposee" })).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!.quantity);
    expect(attente.canValidate).toBe(true);
  }, 20_000);

  // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant (30 novembre), la taille des crochets se demandait en boutons et, choisie,
  // l'exposition ne se demandait jamais → la taille ne se demande plus : le pureau vient du recouvrement du NF DTU 40.11
  // (pente et zone), les crochets en découlent (ⓘ). La zone se dit donc par le lieu (« Ton chantier est où ? »), une fois.
  it("Greg, 6 décembre : ardoise, le choix de l'ardoise, puis le lieu ; jamais la taille des crochets", () => {
    const t = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }],
      ["repondre_question", { question: "param:type_crochet@crochets-ardoise", valeur: "1" }],
      ["repondre_question", { question: "param:egout_compris", valeur: "1" }],
    ]);
    const cles = (f: FicheDeChantier) => calc(f).purchase.questions.filter((q) => q.question).map((q) => q.question!.key);
    expect(cles(t.fiche)[0]).toBe("param:qualite_ardoise");
    const avecChoix = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:qualite_ardoise": "1" } };
    expect(cles(avecChoix)).not.toContain("param:longueur_crochet");
    // L'exposition ne se demande plus (13 décembre 2026) : site exposé par défaut, ⓘ.
    expect(cles(avecChoix)).toEqual([]);
    const dit = { ...avecChoix, donnees: { ...avecChoix.donnees, [EXPOSITION_KEY]: "1" } };
    expect(cles(dit)).toEqual([]);
    expect(calc(dit).purchase.canValidate).toBe(true);
    // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : plus de pente, le crochet courant hors zone 3 (avant 8 cm).
    expect(calc(dit).purchase.toBuy.find((b) => /^Crochets d'ardoise inox à agrafe/.test(b.label))!.label).toMatch(/longueur 9 cm/);
  });

  it("Greg, 9 décembre : joint debout, la largeur des bacs est une ⓘ ; dite par l'artisan, elle l'emporte", () => {
    const base = (donnees: Record<string, unknown> = {}) => {
      const t = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }], ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }] }]]);
      return { ...t.fiche, donnees: { ...t.fiche.donnees, [EXPOSITION_KEY]: "normale", [COMMUNE_KEY]: "Rostrenen", ...(donnees as FicheDeChantier["donnees"]) } };
    };
    const bobine = (f: FicheDeChantier) => calc(f).purchase.toBuy.find((b) => /^Bobine/.test(b.label))!;
    expect(bobine(base()).hypotheses?.join(" ")).toMatch(/Bacs de \d+ mm, par défaut/);
    const dite = bobine(base({ "param:largeur_bobine": { value: "500", unit: "mm" } }));
    expect(dite.label).toMatch(/largeur 500 mm/);
    expect(dite.hypotheses?.join(" ") ?? "").not.toMatch(/par défaut/);
  });

  it("Greg, 30 novembre (soir) : dite par l'artisan (« site exposé ») ou au devis, l'exposition n'est jamais redemandée", () => {
    expect(exposition(ardoise({ "param:zone": { value: "3", unit: "u" }, "param:situation": { value: "2", unit: "u" } }))).toBeUndefined();
  });

  it("Greg, 30 novembre (soir) : le cadre ; hors sujet, l'IA recentre en une phrase, mot pour mot", () => {
    expect(RECENTRAGE).toBe("Je suis là pour ta liste de matériaux. On reprend ?");
    expect(CERVEAU_SYSTEME).toContain(`réponds exactement : « ${RECENTRAGE} »`);
    expect(CERVEAU_SYSTEME).toMatch(/L'exposition du chantier .* jamais devinée, ni par la commune/);
  });
});

describe("faux couvreur r4 (30 novembre 2026)", () => {
  it("G2 : une explication qui annonce un total absent de la liste (« 2 380 ardoises ») est remplacée ; celle qui retombe sur la liste (« d'où 4 longueurs ») reste", () => {
    const t = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°, gouttière zinc demi-ronde de 25 sur 12 m" }] }]]);
    const p = calculerLaFiche(ref, t.fiche, { validated: new Set(), demanderLaCommune: true }).purchase;
    // « zinc demi-ronde » dit dans la dictée : le modèle de la gouttière ne se demande pas, et la ligne du négoce le dit,
    // comme s'il était écrit au devis (Greg, 5 décembre 2026).
    expect(p.questions.map((q) => q.key)).not.toContain("engine:param:modele_gouttiere");
    const gouttiere = p.toBuy.find((b) => /^Gouttière/.test(b.label))!.quantity!;
    const n = gouttiere.match(/\d+/)![0];
    const bonne = `Je compte 12 m à couvrir en longueurs de 4 m, soit 3 longueurs plus une pour les recouvrements, d'où ${n} longueurs.`;
    // Règle changée (faux couvreur G2-r10, 4 décembre 2026) : même juste, l'explication est celle du code (la règle écrite).
    expect(reponseConforme(bonne, { ...t, explique: true, modifications: [] }, p, "pourquoi autant de longueurs ?")).toMatch(new RegExp(`^Gouttière zinc demi-ronde dév\\. 25 : ${n} longueurs de 4 m\\. .*le compte tombe juste, donc une longueur de plus`));
    expect(reponseConforme("Ça fait 2 111 ardoises 32x22 à 45°.", { ...t, explique: true }, p, "pourquoi autant d'ardoises ?")).not.toMatch(/2 111/);
  });
});

describe("faux couvreur r4 : ce que l'artisan ajoute sans mesure", () => {
  it("G2 : « écran sous toiture » et « liteaux » dits seuls sur 54 m² d'ardoise : calculés sur la couverture, jamais « à chiffrer »", () => {
    let t = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }]]);
    t = jouer([["modifier_fiche", { modifications: [{ type: "element", mots: "écran sous toiture" }, { type: "element", mots: "liteaux" }] }]], t);
    const p = calc(t.fiche).purchase;
    expect(p.toQuote.map((q) => q.label)).toEqual([]);
    expect(p.toBuy.find((b) => /^Écran/.test(b.label))?.quantity).toMatch(/rouleau/);
    expect(p.toBuy.find((b) => /^Liteaux/.test(b.label))?.quantity).toMatch(/\d/);
  });
});

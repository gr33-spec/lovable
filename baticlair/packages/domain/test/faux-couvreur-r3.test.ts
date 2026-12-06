import { describe, expect, it } from "vitest";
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
const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f, { validated: new Set(), demanderLaCommune: true });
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
  it("r3-G2 : « Valeur par défaut à confirmer » se pose UNE fois, même portée par trois lignes (ardoises, crochets à agrafe, crochets à pointe)", () => {
    const tour = dicteeArdoise();
    const avant = calc(tour.fiche).purchase.toBuy.filter((b) => (b.toConfirm ?? []).some((r) => r.key.startsWith("defaut:")));
    expect(avant.length).toBeGreaterThanOrEqual(2);
    // La même phrase, les valeurs dans le même ordre, sur chaque ligne.
    expect(new Set(avant.map((b) => b.toConfirm!.map((r) => r.text).join("|"))).size).toBe(1);
    // La zone dite (Greg, 30 novembre 2026 : tant qu'elle ne l'est pas, les lignes qui en dépendent restent « À vérifier »).
    const apres = calc({ ...tour.fiche, donnees: { ...tour.fiche.donnees, [EXPOSITION_KEY]: "3", [`${RATIO}${avant[0]!.key}`]: "ok" } }).purchase;
    // La gouttière reste « À vérifier » : ses longueurs suivent la règle de Greg du 4 décembre 2026 (une de plus si le compte tombe juste).
    expect(apres.toBuy.filter((b) => (b.toConfirm ?? []).length > 0).map((b) => b.label)).toEqual(["Gouttière dév. 25"]);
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

  it("D46 : « Ardoises pour jouées de lucarnes, 6 u » ne bloque plus le calcul des 200 m² d'ardoises (elles partent en pièces)", { timeout: 60000 }, () => {
    const p = calc(devisD46()).purchase;
    expect(p.toQuote.map((q) => q.label)).toEqual([]);
    expect(p.toBuy.find((b) => /^Ardoises naturelles .*30×22/.test(b.label))?.quantity).toMatch(/pièces$/);
    expect(p.toBuy.find((b) => b.label === "Ardoises pour jouées de lucarnes")?.quantity).toBe("6 pièces");
  });

  it("D46 : « finalement c'est du 32x22 pas du 30x22 » change l'article lu et recalcule ardoises et liteaux", { timeout: 60000 }, () => {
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

  it("Greg, 30 novembre (soir) : la commune ne sert qu'à la livraison : demandée en DERNIER, une fois, jamais pour la zone", () => {
    const question = (f: FicheDeChantier) => (calc(f).purchase.livraison?.question?.key === COMMUNE_KEY ? 1 : 0);
    // D'autres questions restent (développés, rouleau de natte) : pas encore la commune.
    expect(question(zincComplet())).toBe(0);
    // Plus rien d'autre à demander : la commune, une fois.
    const seul = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }], ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }] }]]).fiche;
    // Le couvreur choisit (Greg, 30 novembre 2026) : la bobine, puis l'épaisseur ; jamais l'exposition quand il a choisi.
    const cles = () => calc(seul).purchase.questions.filter((q) => q.question).map((q) => q.question!.key);
    expect(cles()[0]).toBe("param:largeur_bobine");
    seul.donnees["param:largeur_bobine"] = { value: "650", unit: "mm" };
    expect(cles()).toEqual(["param:epaisseur_zinc"]);
    seul.donnees["param:epaisseur_zinc"] = { value: "0.65", unit: "mm" };
    expect(calc(seul).purchase.questions.filter((q) => q.question)).toEqual([]);
    // Pas avant l'étape « Suggestions » (une case cochée pose encore ses questions) : la commune vient après.
    expect(calc(seul).purchase.livraison).toBeUndefined();
    seul.donnees[SUGGESTIONS_KEY] = "aucune";
    expect(calc(seul).purchase.livraison?.question?.key).toBe(COMMUNE_KEY);
    expect(calc(seul).purchase.canValidate).toBe(true); // elle ne bloque jamais l'envoi
    // Répondue (ou « Je ne sais pas ») : plus jamais demandée ; la bobine ne change pas (la commune ne règle pas la zone).
    const bobine = (f: FicheDeChantier) => calc(f).purchase.toBuy.find((b) => /^Bobine/.test(b.label))!.label;
    for (const r of ["Rostrenen", null]) {
      const f = { ...seul, donnees: { ...seul.donnees, [COMMUNE_KEY]: r } };
      expect(question(f)).toBe(0);
      expect(bobine(f)).toBe(bobine(seul));
    }
  });

  it("Greg, 30 novembre : la commune dite dans la dictée (« … à Rostrenen ») n'est jamais redemandée", () => {
    const t = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout de 204 m² à Rostrenen" }] }]]);
    const f = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:longueur_rampant": { value: "6", unit: "m" }, "param:faconnage": { value: "1", unit: "u" } } };
    expect(calc(f).purchase.livraison).toBeUndefined();
  });

  it("Greg, 30 novembre : faîtage et rives en zinc posent leur question (développé) ; la natte, la taille d'un rouleau, puis se compte en rouleaux", () => {
    const e = calc(zincComplet({ [COMMUNE_KEY]: "Rostrenen" }));
    const textes = e.purchase.questions.map((q) => q.text).join(" | ");
    expect(textes).toMatch(/Faîtage en bande zinc : développé/);
    expect(textes).toMatch(/Rive zinc joint debout : développé/);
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

  it("Greg, 30 novembre (soir) : l'exposition se demande, en boutons du DTU 40.11, et bloque l'envoi jusqu'à sa réponse ; jamais devinée", () => {
    const q = exposition(ardoise())!;
    expect(q.options!.map((o) => o.label)).toEqual([
      "Zone 1 (intérieur, sous 200 m d'altitude)",
      "Zone 2 (de 20 à 40 km environ de la côte, ou de 200 à 500 m d'altitude)",
      "Zone 3 (moins de 20 km de la Manche ou de l'Atlantique jusqu'à Lorient)",
      "Site exposé (moins de 5 km de la mer, île, presqu'île, estuaire)",
    ]);
    expect(calc(ardoise()).purchase.canValidate).toBe(false);
    expect(calc(ardoise()).purchase.toBuy.flatMap((b) => (b.rules ?? []).map((r) => r.text)).join(" ")).not.toMatch(/supposé/);
  });

  it("Greg, 30 novembre (soir) : chaque réponse règle le calcul ; « Je ne sais pas » prend le plus prudent (zone 3, site exposé), « À vérifier »", () => {
    const crochets = (r: unknown) => calc(ardoise({ [EXPOSITION_KEY]: r })).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!;
    const zone1 = crochets("1").quantity, zone3 = crochets("3").quantity, expose = crochets("4").quantity, nsp = crochets(null);
    expect(new Set([zone1, zone3, expose]).size).toBe(3); // la zone change le recouvrement, donc le nombre d'ardoises
    expect(nsp.quantity).toBe(expose);
    expect(nsp.rules?.map((r) => r.text).join(" ")).toMatch(/Exposition non dite : calcul en zone 3, site exposé \(le plus prudent\) : à vérifier/);
    for (const r of ["1", "4", null]) {
      expect(exposition(ardoise({ [EXPOSITION_KEY]: r }))).toBeUndefined();
      expect(calc(ardoise({ [EXPOSITION_KEY]: r })).purchase.canValidate).toBe(true);
    }
  });

  it("Greg, 30 novembre (soir) : tant que la zone n'est pas dite, la liste montrée en attendant prend le plus prudent (comme « Je ne sais pas »), « À vérifier », et ne part pas", () => {
    const attente = calc(ardoise()).purchase;
    const ardoises = attente.toBuy.find((b) => /^Ardoises/.test(b.label))!;
    expect(ardoises.quantity).toBe(calc(ardoise({ [EXPOSITION_KEY]: null })).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!.quantity);
    expect(ardoises.rules?.map((r) => r.text).join(" ")).toMatch(/Exposition pas encore dite : calcul en zone 3, site exposé \(le plus prudent\) : à vérifier/);
    expect(attente.canValidate).toBe(false);
    // Jamais un défaut moins prudent en attendant : la zone 1 donne moins d'ardoises.
    const n = (q: string | null | undefined) => Number(String(q ?? "").replace(/\D/g, ""));
    expect(n(ardoises.quantity)).toBeGreaterThan(n(calc(ardoise({ [EXPOSITION_KEY]: "1" })).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!.quantity));
  });

  it("Greg, 30 novembre (le couvreur choisit) : ardoise, le choix puis la taille des crochets en boutons ; choisie, jamais l'exposition", () => {
    const t = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }],
      ["repondre_question", { question: "param:type_crochet@crochets-ardoise", valeur: "1" }],
      ["repondre_question", { question: "param:egout_compris", valeur: "1" }],
    ]);
    const cles = (f: FicheDeChantier) => calc(f).purchase.questions.filter((q) => q.question).map((q) => q.question!.key);
    // Une question à la fois : le choix, puis la taille des crochets.
    expect(cles(t.fiche)[0]).toBe("param:qualite_ardoise");
    const avecChoix = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:qualite_ardoise": "1" } };
    expect(cles(avecChoix)[0]).toBe("param:longueur_crochet");
    const crochet = calc(avecChoix).purchase.questions.find((q) => q.question?.key === "param:longueur_crochet")!.question!;
    expect(crochet.text).toBe("Tes crochets d'ardoise font quelle taille ?");
    expect(crochet.options!.map((o) => o.label)).toEqual(["8 cm", "9 cm", "10 cm", "11 cm", "13 cm"]);
    const choisi = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:qualite_ardoise": "1", "param:longueur_crochet": { value: "11", unit: "cm" } } };
    expect(cles(choisi)).not.toContain(EXPOSITION_KEY);
    expect(calc(choisi).purchase.canValidate).toBe(true);
    // Format + crochet → pureau → ardoises au m² (règle du 17 novembre) : 32 × 22, crochet de 11 → (320 − 105) ÷ 2 = 107,5 mm.
    expect(calc(choisi).purchase.toBuy.find((b) => /^Crochets d'ardoise inox à agrafe/.test(b.label))!.label).toMatch(/longueur 11 cm/);
    // Le couvreur choisit : une zone dite ne change pas des crochets choisis.
    const zone1 = { ...choisi, donnees: { ...choisi.donnees, [EXPOSITION_KEY]: "1" } };
    expect(calc(zone1).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!.quantity).toBe(calc(choisi).purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!.quantity);
  });

  it("Greg, 30 novembre (le couvreur choisit) : zinc à joint debout, « Bobine de 500 ou de 650 ? » s'il façonne, la largeur des bacs s'il les fait faire ; « Je ne sais pas » seulement fait demander la zone", () => {
    const base = (faconnage: string, donnees: Record<string, unknown> = {}) => {
      const t = jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }], ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: faconnage }] }]]);
      return { ...t.fiche, donnees: { ...t.fiche.donnees, ...(donnees as FicheDeChantier["donnees"]) } };
    };
    const texte = (f: FicheDeChantier, cle: string) => calc(f).purchase.questions.find((q) => q.question?.key === cle)?.question?.text;
    expect(texte(base("1"), "param:largeur_bobine")).toBe("Bobine de 500 ou de 650 ?");
    expect(texte(base("2"), "param:largeur_bobine")).toBe("Tes bacs font quelle largeur : 500 ou 650 ?");
    expect(texte(base("1", { "param:largeur_bobine": { value: "500", unit: "mm" } }), "param:epaisseur_zinc")).toBe("Épaisseur du zinc : 0,65 ou 0,80 ?");
    // Les pattes suivent la bobine choisie (tableau VMZINC), « À vérifier ».
    const pattes = (l: string) => calc(base("1", { "param:largeur_bobine": { value: l, unit: "mm" }, "param:epaisseur_zinc": { value: "0.65", unit: "mm" } })).purchase.toBuy.find((b) => /^Pattes coulissantes/.test(b.label))!;
    expect(pattes("500").quantity).not.toBe(pattes("650").quantity);
    expect(pattes("650").hypotheses?.join(" ")).toMatch(/bobine 650 mm/);
    // Choisie : jamais l'exposition ; « Je ne sais pas » : l'exposition, puis la règle (500 dès la zone 3).
    expect(calc(base("1", { "param:largeur_bobine": { value: "650", unit: "mm" }, "param:epaisseur_zinc": { value: "0.65", unit: "mm" } })).purchase.questions.map((q) => q.question?.key)).not.toContain(EXPOSITION_KEY);
    const nsp = base("1", { "param:largeur_bobine": null, "param:epaisseur_zinc": { value: "0.65", unit: "mm" } });
    expect(calc(nsp).purchase.questions.map((q) => q.question?.key)).toContain(EXPOSITION_KEY);
    expect(calc({ ...nsp, donnees: { ...nsp.donnees, [EXPOSITION_KEY]: "1" } }).purchase.toBuy.find((b) => /^Bobine/.test(b.label))!.label).toMatch(/largeur 650 mm/);
    expect(calc({ ...nsp, donnees: { ...nsp.donnees, [EXPOSITION_KEY]: null } }).purchase.toBuy.find((b) => /^Bobine/.test(b.label))!.label).toMatch(/largeur 500 mm/);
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

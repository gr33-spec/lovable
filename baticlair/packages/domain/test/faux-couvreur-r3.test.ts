import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, type TourDuCerveau } from "../src/cerveau/cerveau.js";
import { RATIO } from "../src/trust/purchase-view.js";
import { SUGGESTIONS_KEY } from "../src/lecture/lecture.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";
import { readFileSync } from "node:fs";

/**
 * FAUX COUVREUR, lot r3 (30 novembre 2026) : chaque défaut relevé par le juge sur une vraie conversation devient un test
 * permanent (Greg : « Chaque échec devient un test permanent »).
 */
const ref = referentialFor("roofing")!;
const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f, { validated: new Set() });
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
  ]);

describe("faux couvreur r3 : les défauts du juge, en tests permanents", () => {
  it("r3-G2 : « Valeur par défaut à confirmer » se pose UNE fois, même portée par trois lignes (ardoises, crochets à agrafe, crochets à pointe)", () => {
    const tour = dicteeArdoise();
    const avant = calc(tour.fiche).purchase.toBuy.filter((b) => (b.toConfirm ?? []).some((r) => r.key.startsWith("defaut:")));
    expect(avant.length).toBeGreaterThanOrEqual(2);
    // La même phrase, les valeurs dans le même ordre, sur chaque ligne.
    expect(new Set(avant.map((b) => b.toConfirm!.map((r) => r.text).join("|"))).size).toBe(1);
    const apres = calc({ ...tour.fiche, donnees: { ...tour.fiche.donnees, [`${RATIO}${avant[0]!.key}`]: "ok" } }).purchase;
    expect(apres.toBuy.filter((b) => (b.toConfirm ?? []).length > 0).map((b) => b.label)).toEqual([]);
  });

  /** La dictée zinc de Greg (r3-G1) : deux pans de 17 m sur 6 m de rampant, il façonne lui-même. */
  const dicteeZinc = (): TourDuCerveau =>
    jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }],
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }] }],
    ]);

  it("r3-G1 : les pointes des pattes ne sont jamais proposées sans patte dans la liste (cochées, elles ne se calculaient pas)", () => {
    const e = calc(dicteeZinc().fiche);
    expect(e.suggestions.map((x) => x.key).filter((k) => k.includes("fixation_patte"))).toEqual([]);
  });

  it("r3-G1 : « enlève-les » sur une ligne « à chiffrer » la retire vraiment de la liste", () => {
    const tour = dicteeZinc();
    // Les pointes cochées sur une ancienne liste (avant la correction) : « à chiffrer », faute de pattes.
    const coche = { ...tour.fiche, donnees: { ...tour.fiche.donnees, [SUGGESTIONS_KEY]: "couverture-zinc-joint-debout/fixation_patte" } };
    const avant = calc(coche).purchase.toQuote.find((q) => /Pointes annelées/.test(q.label));
    expect(avant).toBeDefined();
    const retire = jouer([["modifier_fiche", { modifications: [{ type: "retirer_article", article: avant!.key }] }]], nouveauTour(coche));
    expect(calc(retire.fiche).purchase.toQuote.filter((q) => /Pointes annelées/.test(q.label))).toEqual([]);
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
    return ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, { "param:pente": { value: "35", unit: "°" } });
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
});

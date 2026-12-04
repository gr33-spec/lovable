import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, phraseDeCompris, vueDeLaFiche, type FicheDeChantier, type VueDeFiche } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, reponseConforme, type TourDuCerveau } from "../src/cerveau/cerveau.js";
import { applyPurchaseOverrides } from "../src/trust/purchase-view.js";

/**
 * Faux couvreur G2, passage 8 (4 décembre 2026) : les défauts relevés par le juge, chacun tenu par le code.
 */
const ref = referentialFor("roofing")!;
const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f);
function jouer(tour: TourDuCerveau, appels: [string, unknown][]) {
  const resultats: string[] = [];
  for (const [nom, entree] of appels) {
    const r = executerOutil(ref, tour, nom, entree, calc);
    tour = r.tour;
    resultats.push(r.resultat);
  }
  return { tour, resultats };
}

describe("faux couvreur G2, passage 8", () => {
  it("un élément ajouté puis renommé dans le même tour se dit une fois, sous son nom final, jamais « «  » »", () => {
    const vue = { elements: [], donnees: [], articles: [] } as unknown as VueDeFiche;
    const p = phraseDeCompris(vue, [
      { type: "ajouter", texte: "faîtage et crochets de rive" },
      { type: "mots", element: "dit2:1", mots: "faîtage" },
    ]);
    expect(p).toBe("Compris : j'ajoute « faîtage ». Je recalcule.");
  });

  it("des crochets dits en mètres sont refusés par le code : le modèle doit demander le nombre de pièces", () => {
    const { tour, resultats } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "crochets de rive", quantite: "11", unite: "ml" }] }]]);
    expect(resultats[0]).toMatch(/REFUSÉ :.*en pièces, jamais au mètre/);
    expect(tour.fiche.lecture.lignes).toHaveLength(0);
  });

  it("une quantité fixée par l'artisan fait tomber le « À vérifier » du calcul (gouttière : 3 longueurs, dit par toi)", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p = calc(tour.fiche).purchase;
    const g = p.toBuy.find((b) => /Gouttière/.test(b.label))!;
    expect(g.rules?.some((r) => r.key.startsWith("averifier:"))).toBe(true);
    const apres = applyPurchaseOverrides(p, { [`quantite:${g.key}`]: { value: "3", unit: "longueurs" } });
    const g2 = apres.toBuy.find((b) => b.key === g.key)!;
    expect(g2.quantity).toBe("3 longueurs");
    expect(g2.rules?.some((r) => r.key.startsWith("averifier:")) ?? false).toBe(false);
  });

  it("un calcul faux écrit dans la réponse (« 54 m² × 40 = 2 172 ») est remplacé par l'explication du code", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p = calc(tour.fiche).purchase;
    const sansModif = { ...tour, modifications: [] };
    const r = reponseConforme("Pour la gouttière : 12 m × 3 = 40, d'où 4 longueurs.", sansModif, p, "pourquoi autant de gouttière ?");
    expect(r).not.toMatch(/12 m × 3 = 40/);
    expect(r).toMatch(/^Gouttière/);
  });

  it("G2-r9 : « pourquoi autant d'ardoises ? » pendant qu'une question attend : la méthode, jamais un total qui bougera", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "ardoise 32x22", quantite: "54", unite: "m²" }] }]]);
    const p = calc(tour.fiche).purchase;
    expect(p.questions.some((q) => q.question)).toBe(true);
    const sansModif = { ...tour, modifications: [], explique: true };
    const r = reponseConforme("Compris : j'ajoute les faîtières. Pour les ardoises : 54 m² × 42,09 = 2272,97, plus 54,55 pour l'égout et 5 % de perte (116,38).", sansModif, p, "pourquoi autant d'ardoises pour 54 mètres");
    expect(r).not.toMatch(/2272|116,38/);
    expect(r).toMatch(/^Compris : j'ajoute les faîtières\. Ardoise/);
    expect(r).toMatch(/Le compte exact arrive dans ta liste/);
  });

  it("G2-r10 : ce que la réponse dit déjà (« 4 longueurs ») ne se redit pas dans « Dans ta liste »", () => {
    const avant = nouveauTour(vide());
    const vue = vueDeLaFiche(ref, avant.fiche);
    const { tour } = jouer(avant, [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p = calc(tour.fiche).purchase;
    const g = p.toBuy.find((b) => /^Gouttière/.test(b.label))!;
    const r = reponseConforme(`Bien vu, j'ajoute ta gouttière : ${g.quantity}.`, tour, p, "ajoute la gouttière de 12 m", { vue, purchase: calc(avant.fiche).purchase });
    expect(r).not.toMatch(/Dans ta liste/);
  });

  it("G2-r10 : « pourquoi quatre longueurs ? » s'explique par la règle du code, jamais par un motif du modèle", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p = calc(tour.fiche).purchase;
    const r = reponseConforme("J'en prévois une de plus pour les recouvrements et les coupes : 4 longueurs de 4 m.", { ...tour, modifications: [], explique: true }, p, "pourquoi quatre longueurs de quatre ça fait seize non");
    expect(r).not.toMatch(/recouvrements et les coupes/);
    expect(r).toMatch(/une de plus si le compte tombe juste/);
  });
});

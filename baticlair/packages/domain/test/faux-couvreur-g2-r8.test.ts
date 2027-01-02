import { describe, expect, it } from "vitest";
import { calculerAvecLeRampant, RAMPANT_REPONDU } from "./support/rampant.js";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, phraseDeCompris, validerModifications, vueDeLaFiche, type FicheDeChantier, type VueDeFiche } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, reponseConforme, type TourDuCerveau } from "../src/cerveau/cerveau.js";
import { applyPurchaseOverrides } from "../src/trust/purchase-view.js";
import { ficheChantier, ficheDocument } from "../src/referential/fiche.js";
import { briefTexte } from "../src/trust/site-brief.js";

/**
 * Faux couvreur G2, passage 8 (4 décembre 2026) : les défauts relevés par le juge, chacun tenu par le code.
 */
const ref = referentialFor("roofing")!;
const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const calc = (f: FicheDeChantier) => calculerAvecLeRampant(ref, f);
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
    // Greg, 12 décembre 2026 : la gouttière calculée n'a plus de « À vérifier » (ⓘ seule).
    expect(g.rules?.some((r) => r.key.startsWith("averifier:")) ?? false).toBe(false);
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

  it("grand test du 8 décembre 2026 : « Ta liste est prête » seule, pendant qu'une question attend, est retirée", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "ardoise 32x22", quantite: "54", unite: "m²" }] }]]);
    const p = calc(tour.fiche).purchase;
    expect(p.questions.some((q) => q.question)).toBe(true);
    const r = reponseConforme("C'est retiré. Ta liste est prête.", { ...tour, modifications: [] }, p, "retire les chatières");
    expect(r).not.toMatch(/Ta liste est prête/);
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
    expect(r).toMatch(/12 m ÷ 4 m = 3 longueurs pile : le compte tombe juste, donc une longueur de plus : 4 longueurs/);
    // G2-r13 (5 décembre 2026) : l'explication propose le geste, jamais deux fois la même invitation.
    expect(r).toMatch(/dis « mets 3 »/);
    expect(r).not.toMatch(/Si tu en veux un autre nombre/);
  });

  it("D46-r9 : 30x22 changé en 32x22 se dit en mots simples, avec le nouveau nombre d'ardoises (avant → après)", () => {
    const { tour: avant } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "Ardoises naturelles 30x22", quantite: "54", unite: "m²" }] }]]);
    const vue = vueDeLaFiche(ref, avant.fiche);
    const id = vue.elements[0]!.id;
    const { tour } = jouer({ ...avant, modifications: [] }, [["modifier_fiche", { modifications: [{ type: "mots", element: id, mots: "ardoises naturelles 32x22" }] }]]);
    const p = calc(tour.fiche).purchase;
    const r = reponseConforme("Compris : ardoises en 32x22 au lieu de 30x22.", tour, p, "change les ardoises je prends du 32x22", { vue, purchase: calc(avant.fiche).purchase });
    expect(r).toMatch(/^Compris : ardoises naturelles 32x22 au lieu de 30x22\./);
    expect(r).not.toMatch(/30×22 : retiré/);
    // La liste une fois tout répondu (comme au tour de D46-r9) : l'ardoise changée de format se dit avant → après.
    const article = (key: string, label: string, quantity: string) => ({ key, label, quantity, approx: null, kind: "computed", needIds: [], lineIds: [], state: "ready", assumptionKeys: [], order: null });
    const liste = (items: ReturnType<typeof article>[]) => ({ ...p, toBuy: items, toQuote: [], questions: [] }) as unknown as typeof p;
    const avantListe = liste([article("a30", "Ardoises naturelles Espagne 1er choix 30×22", "9 175 pièces"), article("ct", "Crochets d'ardoise inox à pointe", "4 boîtes de 100")]);
    const apresListe = liste([article("a32", "Ardoises naturelles Espagne 1er choix 32×22", "8 609 pièces"), article("ct", "Crochets d'ardoise inox à pointe", "3 boîtes de 100")]);
    const r2 = reponseConforme("Compris : 32x22 au lieu de 30x22.", tour, apresListe, "change les ardoises je prends du 32x22", { vue, purchase: avantListe });
    expect(r2).toContain("Ardoises : 8 609 pièces au lieu de 9 175.");
    expect(r2).toMatch(/Le nouveau pureau fait suivre : crochets : \d+ → \d+ boîtes de 100\./);
    expect(r2).not.toMatch(/retiré/);
    // D46-r10 : « C'est corrigé : … » redit la correction (le « \\b » après « é » ne coupait pas) ; jamais deux fois.
    const r3 = reponseConforme("C'est corrigé : ardoises en 32x22, soit 8 609 ardoises. Ta liste est prête.", tour, apresListe, "change les ardoises je prends du 32x22", { vue, purchase: avantListe });
    expect(r3).not.toMatch(/C'est corrigé/);
    expect(r3.match(/8 609/g)).toHaveLength(1);
  });

  it("D46-r10 : « je vois pas les faîtières ? » n'est pas une contestation de chiffre : la réponse du modèle reste", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p = calc(tour.fiche).purchase;
    const texte = "Ton faîtage est en bande zinc de 330 mm, il est dans tes feuilles de zinc et tes pattes : pas de faîtières à part.";
    expect(reponseConforme(texte, { ...tour, modifications: [], explique: true }, p, "Et les faîtières, je les vois pas dans la liste ?")).toBe(texte);
  });

  it("D46-r10 : la vraie réponse du modèle sur le faîtage en bande zinc reste, même quand l'artisan a dit « 32x22 » avant", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p0 = calc(tour.fiche).purchase;
    const article = (key: string, label: string, quantity: string) => ({ key, label, quantity, approx: null, kind: "computed", needIds: [], lineIds: [], state: "ready", assumptionKeys: [], order: null });
    const p = { ...p0, questions: [], toQuote: [], toBuy: [article("a", "Ardoises naturelles Espagne 1er choix 32×22", "8 609 pièces"), article("f", "Feuilles zinc naturel 2 × 1 m, 0,65 mm", "5 pièces"), article("pt", "Pattes de fixation pour bande zinc", "51 pièces")] } as unknown as typeof p0;
    const texte = "Ton faîtage est en bande zinc sur 17 m, donc pas de faîtières : tu le plies dans tes 5 feuilles de zinc, avec 51 pattes. Si tu veux des faîtières à la place, dis-le-moi.";
    expect(reponseConforme(texte, { ...tour, modifications: [], explique: true }, p, "Ok pour le 32x22. Et les faîtières, je les vois pas dans la liste ?")).toBe(texte);
  });

  it("G1-r9 : « Tes 17 m, c'est le rampant ou la largeur ? » départage un chiffre dit : la question passe, même si le moteur demande le rampant", () => {
    const { tour: t0 } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "204", unite: "m²" }] }]]);
    const { tour, resultats } = jouer({ ...t0, phrase: "un chantier en zingue naturel joint debout environ 17 m" }, [["poser_question", { question: "Tes 17 m, c'est la longueur du rampant ou la largeur du toit ?", boutons: ["Longueur du rampant", "Largeur du toit"], donnee: "param:longueur_rampant" }]]);
    expect(resultats[0]).toMatch(/^FAIT/);
    expect(tour.question?.boutons.map((b) => b.label)).toEqual(["Longueur du rampant", "Largeur du toit"]);
    // Sans chiffre dit, la question du moteur reste à l'écran.
    const q = calc(t0.fiche).purchase.questions.find((x) => x.question)!.question!;
    const { resultats: r2 } = jouer(nouveauTour(t0.fiche, "un chantier en zinc joint debout"), [["poser_question", { question: q.text, boutons: ["A", "B"], donnee: q.key }]]);
    expect(r2[0]).toMatch(/REFUSÉ/);
  });

  it("G1-r9 : « deux pans », jamais « pans Deux pans » ; la mesure sans guillemets, la surface de l'écran dite une fois (204 m² au lieu de 200 m²)", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout" }] }]]);
    // La surface répondue à l'écran (« Surface du toit ? → 200 m² ») est une donnée de la vue, comme dans le serveur.
    const base = vueDeLaFiche(ref, tour.fiche, calc(tour.fiche));
    const vue = { ...base, donnees: [...base.donnees.filter((d) => d.nom !== "surface"), { cle: "param:surface", nom: "surface", libelle: "Surface de toiture", brute: "200", valeur: "200 m²", unite: "m2", choix: [], origine: "dite", def: {} }] } as unknown as VueDeFiche;
    const id = vue.elements[0]!.id;
    const p = phraseDeCompris(vue, [
      { type: "donnee", cle: "param:nb_pans", valeur: "2" },
      { type: "donnee", cle: "param:longueur_rampant", valeur: "6" },
      { type: "mesure", element: id, quantite: "204", unite: "m²" },
      { type: "donnee", cle: "param:surface", valeur: "204" },
    ]);
    expect(p).not.toMatch(/pans Deux pans|«/);
    expect(p).toMatch(/deux pans/);
    expect(p, p).toMatch(/couverture zinc naturel joint debout : 204 m² au lieu de 200 m²/);
    expect(p.match(/204 m²/g)).toHaveLength(1);
  });

  it("G1-r9 : les bacs d'un joint debout se comptent pan par pan (2 pans de 17 m : 2 × 30, jamais 59)", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "204", unite: "m²" }] }], ["modifier_fiche", { modifications: [
      { type: "donnee", cle: "param:nb_pans", valeur: "2" },
      { type: "donnee", cle: "param:longueur_rampant", valeur: "6" },
      { type: "donnee", cle: "param:faconnage", valeur: "2" },
      { type: "donnee", cle: "param:largeur_bobine", valeur: "650" },
    ] }]]);
    const p = calc(tour.fiche).purchase;
    const bacs = p.toBuy.find((b) => /bacs?\b/i.test(b.quantity ?? ""));
    expect(bacs?.quantity, JSON.stringify(p.toBuy.map((b) => [b.label, b.quantity]))).toBe("60 bacs");
  });

  it("G1-r10 : « 1163 pattes, pourquoi autant ? » pendant que la gouttière attend ses réponses : le calcul du code, jamais les chiffres d'un autre article", () => {
    const { tour: t0 } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "204", unite: "m²" }] }]]);
    const { tour: t1 } = jouer(t0, [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }, { type: "donnee", cle: "param:largeur_bobine", valeur: "500" }, { type: "donnee", cle: "param:epaisseur_zinc", valeur: "0.65" }] }]]);
    const { tour, resultats } = jouer({ ...t1, modifications: [] }, [["modifier_fiche", { modifications: [{ type: "ajouter", texte: "gouttière zinc" }] }]]);
    const p = calc(tour.fiche).purchase;
    expect(p.questions.some((q) => q.question), resultats.join(" / ") + JSON.stringify(p.questions) + JSON.stringify(p.toBuy.map((b) => b.label))).toBe(true);
    const r = reponseConforme("Les 1 163 pattes coulissantes viennent du tableau VMZINC, plus 388 pattes fixes. J'ai ajouté la gouttière. Tes rives font combien de mètres au total ?", { ...tour, explique: true }, p, "euh dis donc 1163 pattes ca fait beaucoup non pourquoi autant et tu mas pas mis la gouttiere");
    expect(r).not.toMatch(/388/);
    expect(r).toMatch(/Pattes coulissantes joint debout : 1 163 pièces\. 204 m² × 5,7 au m² \(tableau VMZINC : bobine 500 mm, rampant 6 m\)\./);
    expect(r).toMatch(/Les questions qui restent ne changent pas ce compte\./);
    expect(r).toMatch(/Tes rives font combien de mètres au total \?$/);
  });

  it("G1-r12 : largeur × rampant sans les pans : aucune surface écrite, la question « un pan ou deux pans ? » passe", () => {
    const { tour: t0 } = jouer(nouveauTour(vide(), "un chantier en zingue naturel joint debout environ 17 m"), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout" }] }]]);
    const phrase = "euh ouais les dix sept metres cest la largeur du toit hein pas le rampant le rampant il fait six metres environ";
    const id = vueDeLaFiche(ref, t0.fiche, calc(t0.fiche)).elements[0]!.id;
    const { tour: t1, resultats } = jouer(nouveauTour(t0.fiche, phrase), [["modifier_fiche", { modifications: [{ type: "mesure", element: id, quantite: "102", unite: "m²" }] }]]);
    expect(resultats[0]).toMatch(/REFUSÉ.*un pan ou deux pans/);
    expect(t1.modifications).toHaveLength(0);
    const { tour: t2, resultats: r2 } = jouer(t1, [["poser_question", { question: "Ton toit, c'est un pan ou deux pans ?", boutons: ["Un pan", "Deux pans"], donnee: "param:nb_pans" }]]);
    expect(r2[0]).toMatch(/^FAIT/);
    expect(t2.question?.boutons.map((b) => b.label)).toEqual(["Un pan", "Deux pans"]);
    // Les pans dits, ou des m² dits : la surface s'écrit.
    for (const dit of ["Deux pans", "c'est 204 m2 en tout"]) {
      const { resultats: r3 } = jouer(nouveauTour(t0.fiche, dit), [["modifier_fiche", { modifications: [{ type: "mesure", element: id, quantite: "204", unite: "m²" }] }]]);
      expect(r3[0], dit).toMatch(/^FAIT/);
    }
  });

  it("G1-r12 : « deux pans au lieu d'un pan », jamais « au lieu de Un pan (monopente) »", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "102", unite: "m²" }] }]]);
    // L'hypothèse du serveur (« Un pan (monopente) ») : la donnée de la vue, comme à l'écran.
    const base = vueDeLaFiche(ref, tour.fiche, calc(tour.fiche));
    const vue = { ...base, donnees: base.donnees.map((d) => (d.nom === "nb_pans" ? { ...d, brute: "1", valeur: "Un pan (monopente)", origine: "hypothese" } : d)) } as VueDeFiche;
    expect(vue.donnees.some((d) => d.nom === "nb_pans")).toBe(true);
    const p = phraseDeCompris(vue, [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }]);
    expect(p, p).toMatch(/deux pans au lieu d'un pan/);
    expect(p).not.toMatch(/Un pan|monopente/);
  });

  it("G1-r12 : pas de « Dans ta liste » tant qu'une ligne attend encore à l'écran", () => {
    const { tour: t0 } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "102", unite: "m²" }] }]]);
    const { tour: t1 } = jouer(t0, [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }, { type: "donnee", cle: "param:largeur_bobine", valeur: "650" }, { type: "donnee", cle: "param:epaisseur_zinc", valeur: "0.65" }] }]]);
    const avantP = calc(t1.fiche).purchase;
    const avant = { vue: vueDeLaFiche(ref, t1.fiche, calc(t1.fiche)), purchase: avantP };
    const id = avant.vue.elements[0]!.id;
    const { tour } = jouer(nouveauTour(t1.fiche, "deux pans"), [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "mesure", element: id, quantite: "204", unite: "m²" }] }]]);
    const p = calc(tour.fiche).purchase;
    const r = reponseConforme("C'est noté.", tour, p, "deux pans", avant);
    if (p.questions.length > 0) expect(r, r).not.toMatch(/Dans ta liste/);
    else expect((r.match(/ ; /g) ?? []).length, r).toBeLessThanOrEqual(2);
    expect(r).toMatch(/deux pans au lieu d'un pan/);
  });

  it("G1-r23 : ce qui bouge se dit « Faîtage : 9 longueurs de 2 m au lieu de 18 », nom court, sans flèche, et le reste ne bouge pas", () => {
    const { tour: t0 } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "102", unite: "m²" }] }]]);
    const { tour: t1 } = jouer(t0, [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }, { type: "donnee", cle: "param:largeur_bobine", valeur: "650" }, { type: "donnee", cle: "param:epaisseur_zinc", valeur: "0.65" }] }]]);
    const avant = { vue: vueDeLaFiche(ref, t1.fiche, calc(t1.fiche)), purchase: calc(t1.fiche).purchase };
    const id = avant.vue.elements[0]!.id;
    const { tour } = jouer(nouveauTour(t1.fiche, "deux pans"), [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "mesure", element: id, quantite: "204", unite: "m²" }] }]]);
    const p = calc(tour.fiche).purchase;
    const r = reponseConforme("C'est noté.", tour, p, "deux pans", avant);
    if (/Dans ta liste/.test(r)) {
      expect(r, r).not.toMatch(/→/);
      expect(r, r).toMatch(/: [\d\s  ]+\S.* au lieu de [\d\s  ]+/);
      expect(r, r).not.toMatch(/Dans ta liste : [^;]*0,65 mm/);
    }
  });

  it("G1-r19 : « longueur environ 17 m » sur lequel l'artisan hésite n'est jamais une ligne « Longueur »", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout, longueur environ 17 m" }] }]]);
    const els = vueDeLaFiche(ref, tour.fiche, calc(tour.fiche)).elements;
    expect(els.map((e) => e.mots)).toEqual(["Couverture zinc naturel joint debout"]);
  });

  it("G2-r17 : « mets trois » : la phrase du code dit le changement, « C'est changé : 3 longueurs… » ne le redit pas", () => {
    const { tour: t0 } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "gouttière zinc dév. 25", quantite: "12", unite: "ml" }] }]]);
    const p0 = calc(t0.fiche).purchase;
    const g = p0.toBuy.find((b) => /^Gouttière/.test(b.label))!;
    const avant = { vue: vueDeLaFiche(ref, t0.fiche, calc(t0.fiche)), purchase: p0 };
    const { tour } = jouer(nouveauTour(t0.fiche, "mets trois"), [["modifier_fiche", { modifications: [{ type: "quantite_article", article: g.key, quantite: "3", unite: "longueurs" }] }]]);
    const r = reponseConforme("C'est changé : 3 longueurs de 4 m pour tes 12 m de gouttière. Ta liste est prête.", tour, calc(tour.fiche).purchase, "mets trois", avant);
    expect(r, r).toMatch(/au lieu de/);
    expect(r, r).not.toMatch(/C'est changé/);
  });

  it("G1-r13 : le bref d'une liste dictée dit l'ouvrage et sa surface (« Couverture … joint debout, 204 m² »)", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "204", unite: "m²" }] }], ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }] }]]);
    const e = calc(tour.fiche);
    const f = ficheChantier({ ref, ai: { donnees: [] }, plan: e.plan, answers: tour.fiche.donnees as never, questions: [] });
    const t = briefTexte(ficheDocument(f), false);
    expect(t, t).toMatch(/^Couverture[^.]*joint debout[^.]*, 204 m²\./i);
  });

  it("G1-r16 : le façonnage du bref est celui du joint debout (« en bobines »), jamais celui des pièces pliées (« en feuilles »)", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "204", unite: "m²" }] }], ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }] }]]);
    const e = calc(tour.fiche);
    const t = briefTexte(ficheDocument(ficheChantier({ ref, ai: { donnees: [] }, plan: e.plan, answers: tour.fiche.donnees as never, questions: [] })), false);
    expect(t, t).toMatch(/sur place, en bobines/);
    expect(t).not.toMatch(/feuilles|je façonne/i);
  });

  it("Greg, réponse B : un joint debout dicté sans eux propose faîtage, rives, égout et natte, décochés ; cochés, ils se calculent", () => {
    const base = [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout", quantite: "204", unite: "m²" }] }], ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }, { type: "donnee", cle: "param:largeur_bobine", valeur: "650" }, { type: "donnee", cle: "param:epaisseur_zinc", valeur: "0.65" }] }]] as [string, unknown][];
    const { tour } = jouer(nouveauTour(vide()), base);
    const e = calc(tour.fiche);
    const cles = e.suggestions.map((x) => x.key);
    for (const k of ["egout", "faitage", "rive", "natte"]) expect(cles, JSON.stringify(e.suggestions)).toContain(`couverture-zinc-joint-debout/${k}`);
    expect(e.suggestions.find((x) => x.key.endsWith("/rive"))?.categorie).toBe("Zinguerie");
    expect(e.suggestions.find((x) => x.key.endsWith("/egout"))?.categorie).toBe("Zinguerie");
    // Rien coché : rien de plus dans la liste.
    expect(e.purchase.toBuy.some((b) => /égout|faîtage|rive|natte/i.test(b.label))).toBe(false);
    // Tout coché : chaque article se calcule ; la rive demande d'abord ses côtés, puis son développé.
    const coche = { ...tour.fiche, donnees: { ...tour.fiche.donnees, "suggestions:choisies": ["egout", "faitage", "rive", "natte"].map((k) => `couverture-zinc-joint-debout/${k}`).join(",") } } as FicheDeChantier;
    const e2 = calc(coche);
    const textes = e2.purchase.questions.flatMap((q) => (q.question ? [q.question.text] : []));
    expect(textes, JSON.stringify(textes)).toContain("Tes pans finissent comment, de chaque côté ?");
    const fin = { ...coche, donnees: { ...coche.donnees, "param:nb_rives_jd": { value: "2", unit: "u" } } } as FicheDeChantier;
    const p = calc(fin).purchase;
    const ligne = (re: RegExp) => p.toBuy.find((b) => re.test(b.label));
    expect(ligne(/rive/i)?.quantity, JSON.stringify(p.toBuy.map((b) => [b.label, b.quantity]))).toBe("13 longueurs de 2 m"); // 2 pans × 2 rives × 6 m = 24 m ÷ 1,95 m
    expect(ligne(/rive/i)?.label).toMatch(/dév\. 33 cm/);
    expect(ligne(/natte/i)?.quantity).toMatch(/^219 m²/); // 204 × 2 / 1,87
    expect(ligne(/égout/i)?.quantity).toBeTruthy();
    expect(ligne(/faîtage/i)?.quantity).toBeTruthy();
    expect(p.questions.filter((q) => q.question)).toEqual([]);
  });

  it("G2-r11, réponse B : une ardoise dictée sans écran ni faîtage les propose en cases ; cochées, le faîtage demande sa longueur", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "ardoise 32x22", quantite: "54", unite: "m²" }, { type: "donnee", cle: "param:pente", valeur: "45" }] }]]);
    const e = calc(tour.fiche);
    const cles = e.suggestions.map((x) => x.key);
    expect(cles).toContain("couverture-ardoises-crochet/ecran");
    expect(cles).toContain("couverture-ardoises-crochet/faitiere");
    expect(e.purchase.toBuy.some((b) => /écran|faîtière/i.test(b.label))).toBe(false);
    const coche = { ...tour.fiche, donnees: { ...tour.fiche.donnees, "suggestions:choisies": "couverture-ardoises-crochet/ecran,couverture-ardoises-crochet/faitiere" } } as FicheDeChantier;
    expect(calc(coche).purchase.questions.flatMap((q) => (q.question ? [q.question.text] : []))).toContain("Ton faîtage fait combien de mètres ?");
    const fin = calc({ ...coche, donnees: { ...coche.donnees, "param:longueur_faitiere": { value: "12", unit: "m" } } } as FicheDeChantier).purchase.toBuy;
    expect(fin.find((b) => /^Faîtières/.test(b.label))?.quantity).toBe("36 pièces"); // 12 m × 3 au mètre
    expect(fin.some((b) => /^Écran/.test(b.label))).toBe(true);
  });

  it("G2-r13 : « clous à liteaux au kg » ne renomme pas la ligne : l'unité dite n'entre jamais dans ses mots", () => {
    const { tour } = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "clous à liteaux" }] }]]);
    const vue = vueDeLaFiche(ref, tour.fiche);
    const e = vue.elements.find((x) => x.mots === "clous à liteaux")!;
    expect(validerModifications(ref, vue, [{ type: "mots", element: e.id, mots: "clous à liteaux au kg" }]).valides).toEqual([]);
    expect(validerModifications(ref, vue, [{ type: "mots", element: e.id, mots: "clous à liteaux galva en kilos" }]).valides).toEqual([{ type: "mots", element: e.id, mots: "clous à liteaux galva" }]);
    expect(phraseDeCompris(vue, [{ type: "mots", element: e.id, mots: "clous à liteaux galva" }])).toMatch(/clous à liteaux galva/);
    expect(phraseDeCompris(vue, [{ type: "mots", element: e.id, mots: "clous à liteaux galva" }])).not.toMatch(/au lieu de liteaux/);
  });

  it("G2-r14 : « rajoute les liteaux, les contre-liteaux, l'écran, le faîtage et les clous » coche les cases, jamais une ligne « Liteaux contre-liteaux écran »", () => {
    const { tour } = jouer(nouveauTour(vide()), [
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }],
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "liteaux, contre-liteaux, écran sous toiture, faîtage et clous" }] }],
    ]);
    expect(vueDeLaFiche(ref, tour.fiche).elements.map((e) => e.mots).join(" | ")).not.toMatch(/liteaux|écran|clous/i);
    const coches = String(tour.fiche.donnees["suggestions:dites"]).split(",");
    expect(coches).toEqual(expect.arrayContaining(["couverture-ardoises-crochet/liteau", "couverture-ardoises-crochet/contre_liteau", "couverture-ardoises-crochet/ecran", "couverture-ardoises-crochet/faitiere", "couverture-ardoises-crochet/clou"]));
    const noms = calc(tour.fiche).purchase.toBuy.map((b) => b.label);
    expect(noms).toEqual(expect.arrayContaining([expect.stringMatching(/^Liteaux 18×40/), "Contre-liteaux 27×40", expect.stringMatching(/^Écran/)]));
  });

  it("G2-r14 : « enlève les crochets à pointe, j'en veux qu'à agrafe » : tout à agrafe, un crochet par ardoise", () => {
    // Le rampant répondu (Greg, 8 décembre 2026 : jamais supposé).
    const pret = { "param:egout_compris": { value: "1", unit: "u" }, "param:qualite_ardoise": "Espagne 1er choix", "param:longueur_crochet": { value: "11", unit: "cm" }, ...RAMPANT_REPONDU };
    const t0 = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }], ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:type_crochet", valeur: "1" }] }]]).tour;
    const tour = { ...t0, fiche: { ...t0.fiche, donnees: { ...t0.fiche.donnees, ...pret } } } as TourDuCerveau;
    const avant = calc(tour.fiche).purchase.toBuy;
    const ardoises = Number(avant.find((b) => /^Ardoises/.test(b.label))!.order!.count);
    const pointe = vueDeLaFiche(ref, tour.fiche).articles.find((a) => /à pointe/.test(a.libelle))!;
    const apres = jouer(tour, [["modifier_fiche", { modifications: [{ type: "retirer_article", article: pointe.cle }] }]]).tour;
    const liste = calc(apres.fiche).purchase.toBuy;
    expect(liste.some((b) => /à pointe/.test(b.label))).toBe(false);
    const agrafe = liste.find((b) => /à agrafe/.test(b.label))!;
    expect(agrafe.quantity).toBe(`${Math.ceil(ardoises / 500)} boîtes de 500`);
    // Dit aussi en mots : « que à agrafe ».
    const dit = jouer(tour, [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:type_crochet", valeur: "que à agrafe" }] }]]).tour;
    expect(calc(dit.fiche).purchase.toBuy.some((b) => /à pointe/.test(b.label))).toBe(false);
  });
});

describe("faux couvreur G2-r15", () => {
  it("le retrait des pointes se dit en mots : jamais « type de crochet 1,5 »", () => {
    const t0 = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 45°" }] }], ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:type_crochet", valeur: "1" }] }]]).tour;
    const tour = { ...t0, fiche: { ...t0.fiche, donnees: { ...t0.fiche.donnees, "param:egout_compris": { value: "1", unit: "u" }, "param:qualite_ardoise": "Espagne 1er choix", "param:longueur_crochet": { value: "11", unit: "cm" }, ...RAMPANT_REPONDU } } } as TourDuCerveau;
    const vue = vueDeLaFiche(ref, tour.fiche);
    const pointe = vue.articles.find((a) => /à pointe/.test(a.libelle))!;
    const { valides } = validerModifications(ref, vue, [{ type: "retirer_article", article: pointe.cle }]);
    const p = phraseDeCompris(vue, valides);
    expect(p).not.toMatch(/1,5/);
    expect(p).toMatch(/donc tout à agrafe \(plus de 1 sur 5 à pointe\) : un crochet à agrafe par ardoise/);
  });
});

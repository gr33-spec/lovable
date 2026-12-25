import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, finDuTour, nouveauTour, OUTILS_CERVEAU, CERVEAU_SYSTEME, type TourDuCerveau } from "../src/cerveau/cerveau.js";

/**
 * LE CERVEAU DE MOBIIZ (Greg, 29 novembre 2026) : « L'IA comprend, le moteur calcule, le code vérifie. » Ici, le code : les
 * outils exécutés sur la fiche, et les garde-fous qui refusent ce qui ne suit pas les règles absolues de Greg. Les appels
 * sont ceux qu'un modèle ferait (aucun appel IA réel).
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
const liste = (f: FicheDeChantier) => calc(f).purchase.toBuy.map((b) => `${b.label} = ${b.quantity ?? ""}`);

describe("le cerveau : ses outils et les garde-fous du code", () => {
  it("six outils, dans un ordre fixe (le cache du prompt en dépend), et une consigne qui dit les règles de Greg", () => {
    expect(OUTILS_CERVEAU.map((o) => o.name)).toEqual(["modifier_fiche", "calculer", "repondre_question", "ouvrage_inconnu", "poser_question", "expliquer"]);
    expect(CERVEAU_SYSTEME).toMatch(/juin debout » = joint debout/);
    expect(CERVEAU_SYSTEME).toMatch(/ne devient jamais une ligne/);
  });

  it("la dictée zinc de Greg : jamais la phrase en ligne ; le joint debout dans la fiche ; « 17 m : longueur ou largeur ? »", () => {
    const { tour, resultats } = jouer(nouveauTour(vide()), [
      // Ce qu'un modèle paresseux ferait : la phrase telle quelle. Refusé.
      ["modifier_fiche", { modifications: [{ type: "element", mots: "Coup j'ai un chantier à faire un chantier en juin debout c'est un chantier en zingue naturel", quantite: "17", unite: "m" }] }],
      // Ce qu'il faut : les mots du comptoir, sans mesure (17 m n'est pas encore une mesure sûre).
      ["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout" }] }],
      ["calculer", {}],
      ["poser_question", { question: "17 m, c'est la longueur de tes rampants, ou la largeur totale du toit ?", boutons: ["Longueur des rampants", "Largeur du toit"] }],
    ]);
    expect(resultats[0]).toMatch(/^FAIT : rien\nREFUSÉ :.*pas une phrase/);
    expect(tour.fiche.lecture.lignes.map((l) => l.designation)).toEqual(["couverture zinc naturel joint debout"]);
    expect(resultats[2]).toMatch(/Couverture zinc à joint debout/);
    expect(tour.question?.boutons.map((b) => b.label)).toEqual(["Longueur des rampants", "Largeur du toit"]);
    expect(JSON.parse(finDuTour(tour).donnees["conversation:doute"] as string).cerveau).toBe(true);
  });

  it("une info déjà donnée n'est jamais redemandée : le rampant dit, la surface dite ; une question du moteur n'est jamais reposée", () => {
    const { tour, resultats } = jouer(nouveauTour(vide()), [
      ["modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "54", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6", unite: "m" }] }],
      ["poser_question", { question: "Quelle est la longueur du rampant ?", boutons: [], donnee: "param:longueur_rampant" }],
      ["poser_question", { question: "Quelle surface fait ton toit ?", boutons: [] }],
      ["poser_question", { question: "Tes m² d'ardoise comprennent déjà l'égout et les coupes ?", boutons: ["Oui", "Non"] }],
    ]);
    expect(resultats[1]).toMatch(/REFUSÉ : « Longueur du rampant » est déjà dit : 6/);
    expect(resultats[2]).toMatch(/REFUSÉ : une surface est déjà donnée/);
    expect(resultats[3]).toMatch(/REFUSÉ : c'est une question du moteur/);
    expect(tour.question).toBeNull();
  });

  it("banc vraie IA P3 : « mets 50000 m2 » sur 60 m² ne s'applique pas sans confirmation ; « Oui, 50 000 m² » l'applique", () => {
    const debut = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "60", unite: "m²" }] }]]).tour;
    const vueId = /\[([^\]]+)\]/.exec(jouer(nouveauTour(debut.fiche), [["calculer", {}]]).resultats[0]!)?.[1];
    const mesure = { modifications: [{ type: "mesure", element: vueId, quantite: "50000", unite: "m²" }] };
    const sans = jouer(nouveauTour(debut.fiche, "mets 50000 m2"), [["modifier_fiche", mesure]]);
    expect(sans.resultats[0]).toMatch(/REFUSÉ : 50\s000 m² est très loin de la fiche \(avant : 60 m²\)/);
    expect(liste(sans.tour.fiche)).toEqual(liste(debut.fiche));
    // La question de confirmation est posée par le code, avec ses boutons (exécution 7 : sans boutons, « Tu voulais dire ? ») ;
    // « Oui » porte la surface dite.
    expect(sans.tour.question?.question).toMatch(/^Tu as dit 50\s000 m² \(avant : 60 m²\)\. C'est bien ça \?$/);
    expect(sans.tour.question?.boutons.map((b) => b.label)).toEqual(["Oui, 50\u202f000 m²", "Non, je corrige"]);
    expect(sans.tour.question?.boutons[0]!.modifications).toHaveLength(1);
    const oui = jouer(nouveauTour(debut.fiche, "Oui, 50 000 m²"), [["modifier_fiche", mesure]]);
    expect(oui.resultats[0]).toMatch(/^FAIT/);
  });

  it("une pente écrite par l'IA est refusée : elle n'existe plus, la liste ne bouge pas ; un rampant corrigé change la donnée", () => {
    const debut = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "54", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6", unite: "m" }] }]]).tour;
    const pente = jouer(nouveauTour(debut.fiche), [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:pente", valeur: "45", unite: "°" }] }]]);
    expect(pente.resultats[0]).toMatch(/REFUSÉ/);
    expect(liste(pente.tour.fiche)).toEqual(liste(debut.fiche));
    const apres = jouer(nouveauTour(debut.fiche), [["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:longueur_rampant", valeur: "7", unite: "m" }] }]]);
    expect(apres.resultats[0]).toMatch(/^FAIT : .*7 m au lieu de 6 m/);
    expect(apres.tour.fiche.lecture.lignes).toHaveLength(1);
  });

  it("un ouvrage inconnu : des articles proposés, « À vérifier » avec leur calcul ; jamais un lot, jamais des pièces en m²", () => {
    const { tour, resultats } = jouer(nouveauTour(vide()), [
      ["ouvrage_inconnu", { nom: "couronnement de cheminée en pierre", articles: [
        { libelle: "Pierre de couronnement 60x60", quantite: "2", unite: "pièces", calcul: "1 couronnement par cheminée, 2 cheminées" },
        { libelle: "Divers", quantite: "1", unite: "lot", calcul: "au cas où" },
        { libelle: "Ardoise 32x22", quantite: "4", unite: "m²", calcul: "reprise" },
      ] }],
    ]);
    expect(resultats[0]).toMatch(/1 article\(s\) proposé/);
    expect(resultats[0]).toMatch(/REFUSÉ : Divers/);
    expect(resultats[0]).toMatch(/REFUSÉ : Ardoise 32x22/);
    const b = calc(tour.fiche).purchase.toBuy.find((x) => x.label === "Pierre de couronnement 60x60")!;
    expect(b.state).toBe("to_confirm");
    expect(b.rules?.map((r) => r.text)).toEqual(["Proposé par Mobiiz, à vérifier : 1 couronnement par cheminée, 2 cheminées"]);
  });

  it("répondre à une question du moteur déjà réglée par la conversation ; une réponse hors des boutons est refusée", () => {
    const debut = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "54", unite: "m²" }] }]]).tour;
    const q = calc(debut.fiche).purchase.questions.find((x) => /égout et les coupes/.test(x.question?.text ?? ""))!.question!;
    const { tour, resultats } = jouer(debut, [
      ["repondre_question", { question: q.key, valeur: "peut-être" }],
      ["repondre_question", { question: q.key, valeur: q.options![0]!.value }],
    ]);
    expect(resultats[0]).toMatch(/^REFUSÉ/);
    expect(resultats[1]).toMatch(/^FAIT/);
    expect(calc(tour.fiche).purchase.questions.some((x) => x.question?.key === q.key)).toBe(false);
  });

  it("faux couvreur r3-G2 : la qualité choisie par son bouton (« 1 ») donne « Espagne 1er choix » dans la ligne, jamais « Ardoises naturelles 1 »", () => {
    const debut = jouer(nouveauTour(vide()), [["modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "54", unite: "m²" }, { type: "donnee", cle: "param:pente", valeur: "45", unite: "°" }] }]]).tour;
    let { tour, resultats } = jouer(debut, [["repondre_question", { question: "param:qualite_ardoise", valeur: "1" }]]);
    expect(resultats[0]).toMatch(/^FAIT .*Espagne 1er choix/);
    // Le reste des questions, d'un toucher sur le premier bouton (« Je ne sais pas » quand il n'y en a pas).
    for (let i = 0; i < 12; i++) {
      const q = calc(tour.fiche).purchase.questions.find((x) => x.question)?.question;
      if (!q) break;
      tour = jouer(tour, [["repondre_question", { question: q.key, valeur: q.options?.[0]?.value ?? "6" }]]).tour;
    }
    const ardoises = calc(tour.fiche).purchase.toBuy.find((b) => /^Ardoises naturelles/.test(b.label))!;
    expect(ardoises.label).toMatch(/Espagne 1er choix/);
    expect(ardoises.label).not.toMatch(/naturelles 1 /);
  });

  it("un outil inconnu ou une entrée illisible : un refus avec sa raison, jamais une erreur", () => {
    const { resultats } = jouer(nouveauTour(vide()), [["ecrire_ligne", { texte: "x" }], ["modifier_fiche", { pas: "ça" }], ["expliquer", { article: "rien" }]]);
    expect(resultats.every((r) => r.startsWith("REFUSÉ"))).toBe(true);
  });
});

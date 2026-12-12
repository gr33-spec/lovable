import { describe, expect, it } from "vitest";
import { dicteeAuPropre, ecranDeLecture, lectureDeLaDictee, ROOFING_REFERENTIAL as ref, type EngineAnswer } from "../src/index.js";
import { calculerLaFiche, ficheDe, vueDeLaFiche, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { confirmationOubliee, executerOutil, nouveauTour } from "../src/cerveau/cerveau.js";

/**
 * DÉCISIONS DE GREG DU 11 DÉCEMBRE 2026 (« éviter les questions, valeurs par défaut avec ⓘ ») :
 * 1) un joint debout dicté sans faîtage, rives ni égout : les cases « Suggestions » disent leur quantité déjà calculée,
 *    rien n'est ajouté sans coche ;
 * 2) un toit en tuiles dicté sans rampant : jamais « Longueur du rampant ? », la pente par défaut de la région et le pureau
 *    du fabricant, dits en ⓘ sur la ligne ;
 * 3) toute question de confirmation a ses boutons, même quand le modèle l'écrit sans eux.
 */
function jusquAuxSuggestions(brut: string, commune: string) {
  const lecture = lectureDeLaDictee(ref, dicteeAuPropre(ref, brut).texte);
  const answers: Record<string, EngineAnswer> = {};
  const posees: string[] = [];
  for (let i = 0; i < 20; i++) {
    const q = ecranDeLecture({ ref, lecture, answers, demanderLaCommune: true }).questions[0];
    if (!q) break;
    posees.push(q.key);
    answers[q.key] = /commune/.test(q.key) ? commune : q.key.startsWith("product:") ? q.options![0]!.value : q.options?.length ? { value: q.options[0]!.value, unit: q.unit ?? "u" } : null;
  }
  const e = ecranDeLecture({ ref, lecture, answers, demanderLaCommune: true });
  return { lecture, answers, posees, e };
}

describe("décisions de Greg du 11 décembre 2026", () => {
  it("joint debout dicté sans faîtage, rives ni égout : les cases disent leur quantité, rien n'est ajouté sans coche", () => {
    const { lecture, answers, e } = jusquAuxSuggestions("couverture zinc à joint debout 204 m² deux pans de 17 m de large rampant 6 m à Paimpol", "Paimpol");
    const parCle = Object.fromEntries((e.suggestions ?? []).map((s) => [s.key.split("/")[1], s.quantite ?? null]));
    // Égout : 2 pans × 17 m ; faîtage : un seul, de la largeur d'un pan ; rives : 2 pans × 2 rives × 6 m (2 rives par pan, par défaut).
    expect(parCle).toMatchObject({ egout: "18 longueurs de 2 m", faitage: "9 longueurs de 2 m", rive: "13 longueurs de 2 m" });
    expect(parCle.fixation_patte).toBe("3 102 pièces");
    // Sans coche : la liste n'a ni égout, ni faîtage, ni rive.
    const aucune = ecranDeLecture({ ref, lecture, answers: { ...answers, "suggestions:choisies": "aucune" }, demanderLaCommune: true });
    expect(aucune.purchase.toBuy.map((b) => b.label).filter((l) => /égout|Faîtage|rive/i.test(l))).toEqual([]);
    // Cochées : la liste a exactement ces quantités, la rive avec son ⓘ.
    const cochees = ecranDeLecture({ ref, lecture, answers: { ...answers, "suggestions:choisies": "couverture-zinc-joint-debout/egout,couverture-zinc-joint-debout/faitage,couverture-zinc-joint-debout/rive" }, demanderLaCommune: true });
    const ligne = (re: RegExp) => cochees.purchase.toBuy.find((b) => re.test(b.label));
    expect(ligne(/^Bandes d'égout/)?.quantity).toBe("18 longueurs de 2 m");
    expect(ligne(/^Faîtage/)?.quantity).toBe("9 longueurs de 2 m");
    expect(ligne(/^Bandes de rive/)?.quantity).toBe("13 longueurs de 2 m");
    expect(ligne(/^Bandes de rive/)?.hypotheses).toContain("2 rives par pan, par défaut");
  });

  it("tuiles dictées sans rampant : jamais « Longueur du rampant ? », pente par défaut et pureau du fabricant en ⓘ", () => {
    const { posees, e } = jusquAuxSuggestions("toiture en tuiles mécaniques de 90 m2 avec 10 m de faitage chantier a guingamp", "Guingamp");
    expect(posees).not.toContain("param:longueur_rampant");
    // Greg, 12 décembre 2026 : le modèle n'est pas dit, la valeur moyenne de la famille (avant : « Quel produit ? », HP10 au bouton).
    const tuiles = e.purchase.toBuy.find((b) => /^Tuiles\b/.test(b.label))!;
    expect(tuiles.quantity).toBe("1 087 pièces"); // milieu de la table, 11,5 au m² (Greg, 12 décembre 2026) : 90 × 11,5 × 1,05
    expect(tuiles.hypotheses).toContain("Valeur moyenne, modèle non reconnu ; Moyenne des fiches (de 10,8 à 12,2 au m²). Ajuste selon ton pureau.");
    expect(tuiles.hypotheses).toContain("Pente 45° par défaut");
  });

  it("tuiles avec le rampant dit : même liste, sans ⓘ de pente (Greg, 12 décembre 2026 : le rampant ne change plus le pureau)", () => {
    const { posees, e } = jusquAuxSuggestions("toiture en tuiles mécaniques de 90 m2 rampant de 6 m avec 10 m de faitage chantier a guingamp", "Guingamp");
    expect(posees).not.toContain("param:longueur_rampant");
    const tuiles = e.purchase.toBuy.find((b) => /^Tuiles\b/.test(b.label))!;
    expect(tuiles.hypotheses ?? []).not.toContain("Pente 45° par défaut");
    expect(tuiles.quantity).toBe("1 087 pièces");
  });

  it("P3 : « mets 50000 m2 » que le modèle redemande à l'écrit sans rien tenter : le code pose la question, avec ses boutons", () => {
    const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
    const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f);
    const debut = executerOutil(ref, nouveauTour(vide()), "modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "60", unite: "m²" }] }, calc).tour;
    // Le modèle n'appelle aucun outil : le tour finit sans question ni modification.
    const tour = nouveauTour(debut.fiche, "mets 50000 m2");
    const repris = confirmationOubliee(ref, tour, vueDeLaFiche(ref, debut.fiche))!;
    expect(repris.question?.question).toMatch(/^Tu as dit 50\s000 m² \(avant : 60 m²\)\. C'est bien ça \?$/);
    expect(repris.question?.boutons.map((b) => b.label)).toEqual(["Oui, 50 000 m²", "Non, je corrige"]);
    expect(repris.question?.boutons[0]!.modifications).toEqual([expect.objectContaining({ type: "mesure", quantite: "50000", unite: "m²" })]);
    // Une surface plausible, ou une confirmation, ne pose rien.
    expect(confirmationOubliee(ref, nouveauTour(debut.fiche, "mets 70 m2"), vueDeLaFiche(ref, debut.fiche))).toBeNull();
    expect(confirmationOubliee(ref, nouveauTour(debut.fiche, "oui, 50000 m2"), vueDeLaFiche(ref, debut.fiche))).toBeNull();
  });

  it("banc vraie IA P3 : les boutons du modèle qui ne changent rien sont remplacés ; « -5 ardoises » demande d'abord", () => {
    const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
    const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f);
    const debut = executerOutil(ref, nouveauTour(vide()), "modifier_fiche", { modifications: [{ type: "element", mots: "couverture ardoise 32x22", quantite: "60", unite: "m²" }] }, calc).tour;
    // Ce que le modèle a fait en vrai : une question à boutons « 50 m² », « 500 m² », « 50 000 m² », sans modification.
    const posee = executerOutil(ref, nouveauTour(debut.fiche, "mets 50000 m2"), "poser_question", { donnee: "", question: "50 000 m², c'est bien ça ?", boutons: ["50 m²", "500 m²", "50 000 m²"] }, calc).tour;
    const repris = confirmationOubliee(ref, posee, vueDeLaFiche(ref, debut.fiche))!;
    expect(repris.question?.boutons.map((b) => b.label.replace(/\s/g, " "))).toEqual(["Oui, 50 000 m²", "Non, je corrige"]);
    // « -5 ardoises » appliqué par le modèle : la fiche d'avant revient, la question a ses boutons, le « Oui » porte le retrait.
    const fait = executerOutil(ref, nouveauTour(debut.fiche, "-5 ardoises"), "modifier_fiche", { modifications: [{ type: "quantite_article", article: calc(debut.fiche).purchase.toBuy[0]!.key, quantite: "2440", unite: "u" }] }, calc).tour;
    const mod = fait.modifications;
    expect(fait.refus).toEqual([]);
    const neg = confirmationOubliee(ref, fait, vueDeLaFiche(ref, debut.fiche), debut.fiche);
    if (mod.length > 0) {
      expect(neg?.question?.question).toBe("Une quantité ne peut pas être négative. Tu veux en retirer 5 ?");
      expect(neg?.question?.boutons.map((b) => b.label)).toEqual(["Oui, en retirer 5", "Non, je corrige"]);
      expect(neg?.question?.boutons[0]!.modifications).toEqual(mod);
      expect(neg?.modifications).toEqual([]);
      expect(neg?.fiche).toBe(debut.fiche);
    }
    expect(mod.length).toBeGreaterThan(0);
  });
});

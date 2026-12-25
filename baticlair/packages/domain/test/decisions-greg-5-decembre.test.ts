import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour } from "../src/cerveau/cerveau.js";
import { COMMUNE_KEY, EXPOSITION_KEY, ROULEAU_KEY } from "../src/lecture/lecture.js";

/** DÉCISIONS DE GREG (5 décembre 2026) : bobine prudente « À vérifier », pattes VMZINC « À vérifier », commune en dernier. */
const fiche = (metier: string) => ficheDe({ source: "dictee", metier, lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const jouer = (metier: string, appels: [string, unknown][]) => {
  const ref = referentialFor(metier)!;
  const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f, { validated: new Set(), demanderLaCommune: true });
  let t = nouveauTour(fiche(metier));
  for (const [n, e] of appels) t = executerOutil(ref, t, n, e, calc).tour;
  return { fiche: t.fiche, calc };
};

describe("Décisions de Greg du 5 décembre 2026", () => {
  const zinc = () => jouer("roofing", [["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout" }] }], ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }, { type: "donnee", cle: "param:faconnage", valeur: "1" }] }]]);
  const bobine = (donnees: Record<string, unknown>) => {
    const { fiche: f, calc } = zinc();
    return calc({ ...f, donnees: { ...f.donnees, "param:epaisseur_zinc": { value: "0.65", unit: "mm" }, ...(donnees as FicheDeChantier["donnees"]) } }).purchase.toBuy.find((b) => /^Bobine/.test(b.label))!;
  };

  // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : « 650 par défaut, 500 en zone 3 » vaut aussi pour « Je ne sais pas » (avant : 500 tant que l'exposition n'était pas dite).
  it("1. bobine sur « Je ne sais pas » : 650, 500 en zone 3, dit en ⓘ", () => {
    for (const [expo, largeur] of [["1", "650"], ["2", "650"], ["3", "500"], ["4", "500"], [null, "650"]] as const) {
      const b = bobine({ "param:largeur_bobine": null, [EXPOSITION_KEY]: expo });
      expect(b.label).toMatch(new RegExp(`largeur ${largeur} mm`));
      expect((b.hypotheses ?? []).join(" ")).toMatch(new RegExp(`Bacs de ${largeur} mm, par défaut`));
    }
    // Choisie par le couvreur : jamais « à vérifier » pour la bobine.
    const choisie = bobine({ "param:largeur_bobine": { value: "650", unit: "mm" } });
    expect((choisie.rules ?? []).some((r) => /Largeur de bobine/.test(r.text))).toBe(false);
  });

  it("1. les deux cartes ne se mélangent pas : aucun libellé ne parle de « bord de mer » ni du NF DTU 40.11 pour la bobine", () => {
    const ref = referentialFor("roofing")!;
    const w = ref.workItems.find((x) => x.id === "couverture-zinc-joint-debout")!;
    const p = w.params.find((x) => x.key === "largeur_bobine")!;
    expect(`${p.label} ${p.question} ${p.default?.note}`).not.toMatch(/bord de mer|littoral|DTU/i);
    expect(w.slots.find((s) => s.key === "bobine_littoral")!.label).not.toMatch(/bord de mer/i);
    expect(w.constants!.largeur_littoral!.note ?? "").toMatch(/NV65 \/ Eurocode 1 : une autre carte/);
  });

  it("2. pattes du joint debout : tableau VMZINC 36.2, « à vérifier sur un vrai chantier »", () => {
    const { fiche: f, calc } = zinc();
    const p = calc({ ...f, donnees: { ...f.donnees, "param:largeur_bobine": { value: "650", unit: "mm" }, "param:epaisseur_zinc": { value: "0.65", unit: "mm" } } }).purchase.toBuy.find((b) => /^Pattes coulissantes/.test(b.label))!;
    // G1-r20 : le texte de l'écran ne cite plus le tableau (jargon) ; la source reste dans le tiroir (exclusions, commentaire).
    // G1-r22 (5 décembre) : valeur du fabricant dite sur la ligne (ⓘ), plus d'écran « C'est bon ».
    expect(p.hypotheses?.join(" ")).toMatch(/d'après le tableau du fabricant : bobine 650 mm.* à vérifier sur un vrai chantier$/);
    expect((p.rules ?? []).map((r) => r.text).join(" ")).not.toMatch(/à vérifier/);
  });

  it("3. exposition : seulement en couverture ; la commune vaut pour tous les métiers, en dernier, jamais bloquante", () => {
    const { fiche: f, calc } = jouer("painting", [["modifier_fiche", { modifications: [{ type: "ajouter", texte: "peinture acrylique murs 40 m²" }] }]]);
    const avant = calc(f).purchase;
    // RÈGLE CHANGÉE (multimétier, Greg, 22 décembre 2026) : avant, « un rouleau fait combien de m² ? » (la peinture dite n'était
    // pas calculée) → la ligne est rangée sur l'ouvrage de la fiche peinture, qui pose ses questions (couches, impression).
    expect(avant.questions.map((q) => q.question?.key)).not.toContain(`${ROULEAU_KEY}dit1:1`);
    expect(avant.questions.map((q) => q.question?.key)).toEqual(expect.arrayContaining(["fiche:couches", "fiche:impression"]));
    expect(avant.questions.map((q) => q.question?.key)).not.toContain(EXPOSITION_KEY);
    expect(avant.livraison).toBeUndefined();
    const apres = calc({ ...f, donnees: { ...f.donnees, "fiche:couches": "2", "fiche:impression": "oui" } }).purchase;
    expect(apres.toBuy.map((b) => b.label)).toEqual(expect.arrayContaining(["Peinture acrylique murs et plafonds", "Impression acrylique"]));
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir) : la commune ne se demande plus dans la discussion (à l'envoi seulement).
    expect(apres.livraison).toBeUndefined();
    void COMMUNE_KEY;
    expect(apres.questions.some((q) => q.question)).toBe(false);
  });
});

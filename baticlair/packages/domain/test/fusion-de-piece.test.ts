import { describe, expect, it } from "vitest";
import {
  ROOFING_REFERENTIAL,
  appliquerALaFiche,
  choixDuConflit,
  douteDesProposees,
  douteDuConflit,
  estUnConflit,
  ficheDeLaDictee,
  fusionnerLaPiece,
  lectureDepuisLignes,
  phraseDeLaFusion,
  proposeesDeLaPhoto,
  vueDeLaFiche,
  type FicheDeChantier,
} from "../src/index.js";

/**
 * UNE PIÈCE AJOUTÉE À LA MÊME FICHE (Greg, 24 décembre 2026) : « Mobiiz l'intègre à la même fiche et complète ou corrige la
 * même liste, sans repartir de zéro et sans créer de doublons (s'il y a un conflit, il demande : « Le devis dit 33×23, tu
 * m'avais dit 32×22. Je garde lequel ? ») ». Le code fusionne ; rien n'est écrasé sans la réponse de l'artisan.
 */
const ref = ROOFING_REFERENTIAL;
const fiche = (): FicheDeChantier => ficheDeLaDictee(ref, "Couverture ardoise 32x22, 120 m², deux pans, rampant 10 m, 12 m de gouttière zinc");
const piece = (lignes: [string, string | null, string | null][]) => lectureDepuisLignes(lignes.map(([designation, quantity, unit], i) => ({ id: `p${i + 1}`, designation, quantity, unit })));
const fusion = (f: FicheDeChantier, p: ReturnType<typeof piece>, donnees = {}) => fusionnerLaPiece(ref, f, vueDeLaFiche(ref, f), p, donnees);

describe("la fusion d'une pièce dans la fiche", () => {
  it("le même élément, la même mesure : rien n'est ajouté ni changé", () => {
    const r = fusion(fiche(), piece([["Couverture ardoise 32x22", "120", "m²"], ["Gouttière zinc", "12", "m"]]));
    expect(r.modifications).toEqual([]);
    expect(r.ajoutees).toEqual([]);
    expect(r.conflits).toEqual([]);
    expect(r.identiques).toBe(2);
    expect(phraseDeLaFusion("devis", r)).toBe("Devis lu : tout y était déjà, je n'ai rien changé.");
  });

  it("un élément de plus est ajouté une seule fois, même écrit deux fois dans la pièce", () => {
    const f = fiche();
    const r = fusion(f, piece([["Couverture ardoise 32x22", "120", "m²"], ["Fenêtre de toit 78x98", "2", "u"], ["Fenêtre de toit 78x98", "2", "u"]]));
    expect(r.ajoutees).toEqual([{ libelle: "Fenêtre de toit 78x98", quantite: "2", unite: "u" }]);
    expect(r.conflits).toEqual([]);
    const apres = appliquerALaFiche(ref, f, r.modifications);
    expect(apres.lecture.lignes.length).toBe(f.lecture.lignes.length + 1);
    expect(phraseDeLaFusion("devis", r)).toBe("Devis lu : j'ai ajouté Fenêtre de toit 78x98 (2). Le reste y était déjà.");
    // Rejouée sur la fiche d'après : plus rien à ajouter.
    expect(fusion(apres, piece([["Fenêtre de toit 78x98", "2", "u"]])).ajoutees).toEqual([]);
  });

  it("le format diffère : un conflit, rien d'écrasé, une question à deux boutons", () => {
    const f = fiche();
    const r = fusion(f, piece([["Couverture ardoise 33x23", "120", "m²"]]));
    expect(r.modifications).toEqual([]);
    expect(r.conflits.map((c) => [c.libelle, c.ancienne, c.nouvelle])).toEqual([["Format", "32×22", "33×23"]]);
    const d = douteDuConflit(r.conflits[0]!, "devis");
    expect(d.question).toBe("Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ?");
    expect(d.boutons.map((b) => b.label)).toEqual(["Je garde 33×23 (devis)", "Je garde 32×22 (ce que tu m'as dit)"]);
    expect(estUnConflit(d)).toBe(true);
    // Garder le devis : les mots de l'élément changent, une seule couverture reste.
    const garde = appliquerALaFiche(ref, f, d.boutons[0]!.modifications);
    expect(garde.lecture.lignes.map((l) => l.designation).filter((x) => /ardoise/i.test(x))).toEqual(["Couverture ardoise 33x23"]);
    // Garder ce qui était dit : aucune modification.
    expect(d.boutons[1]!.modifications).toEqual([]);
  });

  it("la mesure diffère dans la même unité : un conflit ; dans une autre unité : rien", () => {
    const r = fusion(fiche(), piece([["Couverture ardoise 32x22", "135", "m²"], ["Gouttière zinc", "4", "longueurs"]]));
    expect(r.conflits.map((c) => [c.cle.split(":")[0], c.libelle, c.ancienne, c.nouvelle])).toEqual([["mesure", "Surface", "120 m²", "135 m²"]]);
    expect(douteDuConflit(r.conflits[0]!, "devis", true).question).toBe("Le devis dit 135 m² (surface, Couverture ardoise 32x22), tu avais mis 120 m². Je garde lequel ?");
    expect(r.modifications).toEqual([]);
  });

  it("ce qui manquait est complété : la mesure d'un élément dit sans mesure", () => {
    const f = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 120 m², gouttière zinc");
    const sansMesure = f.lecture.lignes.find((l) => /goutti/i.test(l.designation));
    if (!sansMesure || sansMesure.quantite !== null) return;
    const r = fusion(f, piece([["Gouttière zinc", "12", "m"]]));
    expect(r.completees.map((c) => c.valeur)).toEqual(["12 m"]);
    expect(r.conflits).toEqual([]);
  });

  it("une donnée du chantier : posée si rien n'était dit, en conflit si la fiche dit autre chose", () => {
    const f = fiche();
    const r = fusion(f, piece([]), { "param:longueur_rampant": { value: "8", unit: "m" }, "param:nb_descentes": { value: "2", unit: "u" } });
    expect(r.conflits.map((c) => [c.cle, c.ancienne, c.nouvelle])).toEqual([["param:longueur_rampant", "10 m", "8 m"]]);
    expect(r.modifications).toEqual([{ type: "donnee", cle: "param:nb_descentes", valeur: "2", unite: expect.any(String) }]);
  });

  it("la réponse par des mots : le libellé, la valeur, « garde le devis », « comme je t'ai dit »", () => {
    const d = douteDuConflit(fusion(fiche(), piece([["Couverture ardoise 33x23", "120", "m²"]])).conflits[0]!, "devis");
    const [devis, dit] = d.boutons;
    expect(choixDuConflit(d, "Je garde 33×23 (devis)")).toBe(devis);
    expect(choixDuConflit(d, "33x23")).toBe(devis);
    expect(choixDuConflit(d, "garde le devis")).toBe(devis);
    expect(choixDuConflit(d, "du 32 x 22")).toBe(dit);
    expect(choixDuConflit(d, "comme je t'ai dit")).toBe(dit);
    expect(choixDuConflit(d, "ajoute aussi un velux")).toBeUndefined();
    expect(choixDuConflit(d, "pas 33x23, 32x22")).toBeUndefined();
  });

  it("une photo de chantier : ce qui se voit est proposé sans quantité ni dimension, jamais ce qui est déjà dans la fiche", () => {
    const f = fiche();
    const p = proposeesDeLaPhoto(ref, vueDeLaFiche(ref, f), ["Couverture ardoise naturelle 80 m²", "Fenêtre de toit 78x98", "Faîtage"]);
    expect(p.map((x) => [x.mots, x.quantite, x.unite])).toEqual([
      ["Fenêtre de toit", null, null],
      ["Faîtage", null, null],
    ]);
    const d = douteDesProposees(p);
    expect(d.question).toBe("Sur ta photo, je vois : Fenêtre de toit, Faîtage. Une photo ne mesure rien : je les ajoute à ta liste, sans quantité ?");
    expect(d.question).not.toMatch(/\d/);
    expect(choixDuConflit(d, "oui")).toBe(d.boutons[0]);
    expect(choixDuConflit(d, "non merci")).toBe(d.boutons[1]);
  });
});

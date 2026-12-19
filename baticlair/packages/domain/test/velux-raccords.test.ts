import { describe, expect, it } from "vitest";
import { calculerLaFiche, dicteeAuPropre, ficheDeLaDictee, ROOFING_REFERENTIAL as ref, type EngineAnswer, type FicheDeChantier } from "../src/index.js";

/**
 * VELUX (Greg, 7 décembre 2026 : « toute fenêtre Velux entraîne AUTOMATIQUEMENT son raccord d'étanchéité, de la même
 * taille, choisi selon la couverture du chantier »). Raccords d'après documentation.velux.fr (EDW tuiles, EDL ardoises,
 * EKW / EKL combinés) ; tailles et anciens codes d'après les documents VELUX France (fiche GGL, brochure de remplacement).
 * Les accessoires (BDX, BBX, BFX, volet, store, habillage) restent des cases « Suggestions », jamais d'office.
 */
function liste(phrase: string, reponses: Record<string, EngineAnswer> = {}) {
  const d = dicteeAuPropre(ref, phrase);
  let fiche: FicheDeChantier = ficheDeLaDictee(ref, d.texte);
  const posees: string[] = [];
  for (let i = 0; i < 40; i++) {
    const q = calculerLaFiche(ref, fiche, { demanderLaCommune: true }).purchase.questions.find((x) => x.question)?.question;
    if (!q) break;
    posees.push(q.key);
    const dite = Object.entries(reponses).find(([k]) => q.key.startsWith(k))?.[1];
    const valeur: EngineAnswer = dite !== undefined ? dite : !q.options?.length ? (q.unit === "m" ? { value: "10", unit: "m" } : null) : q.key.startsWith("product:") ? q.options[0]!.value : { value: q.options[0]!.value, unit: q.unit ?? "u" };
    fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: valeur } };
  }
  const p = calculerLaFiche(ref, { ...fiche, donnees: { ...fiche.donnees, "suggestions:choisies": "aucune" } }, { demanderLaCommune: true }).purchase;
  return { posees, p, lignes: p.toBuy.map((b) => `${b.label} = ${b.quantity}`) };
}
const raccords = (l: string[]) => l.filter((x) => /^Raccords/.test(x));

describe("Velux : le raccord vient avec la fenêtre, à sa taille, selon la couverture", () => {
  it("1 Velux sur ardoise : la fenêtre et un raccord ardoise (EDL) de la même taille, avec sa ⓘ", () => {
    const r = liste("le chantier est à Paimpol, 80 m² d'ardoise 32x22, un velux MK06");
    expect(raccords(r.lignes)).toEqual(["Raccords d'étanchéité pour ardoises (type EDL), MK06 (78 × 118) = 1 pièce"]);
    expect(r.posees.filter((k) => /raccord/.test(k))).toEqual([]);
    const ligne = r.p.toBuy.find((b) => /^Raccords/.test(b.label))!;
    expect(JSON.stringify(ligne)).toContain("Raccord ardoise ajouté avec la fenêtre : MK06 (78 × 118)");
  });

  it("1 Velux sur tuile : un raccord tuile (EDW)", () => {
    const r = liste("le chantier est à Paimpol, 90 m² de tuiles mécaniques, un velux SK06");
    expect(raccords(r.lignes)).toEqual(["Raccords d'étanchéité pour tuiles (type EDW), SK06 (114 × 118) = 1 pièce"]);
    expect(r.posees.filter((k) => /raccord/.test(k))).toEqual([]);
  });

  it("2 Velux côte à côte : UN raccord combiné", () => {
    const r = liste("le chantier est à Paimpol, 80 m² d'ardoise 32x22, deux velux MK04 côte à côte");
    expect(raccords(r.lignes)).toEqual(["Raccords combinés pour ardoises (type EKL), MK04 (78 × 98) = 1 pièce"]);
  });

  it("« M04 » d'un ancien devis se lit MK04 (brochure VELUX France de remplacement)", () => {
    const r = liste("le chantier est à Paimpol, 90 m² de tuiles mécaniques, un velux M04");
    expect(raccords(r.lignes)).toEqual(["Raccords d'étanchéité pour tuiles (type EDW), MK04 (78 × 98) = 1 pièce"]);
  });

  it("couverture inconnue : UNE question pour toutes les fenêtres ; couverture métallique : aucune question", () => {
    const r = liste("le chantier est à Paimpol, deux velux MK04 et un velux SK06");
    expect(r.posees.filter((k) => /raccord/.test(k))).toEqual(["param:raccord_couverture@couverture-des-fenetres"]);
    const z = liste("le chantier est à Paimpol, 60 m² de zinc joint debout, un velux MK04");
    expect(z.posees.filter((k) => /raccord/.test(k))).toEqual([]);
  });

  it("SOURCES VELUX (Greg, 7 décembre 2026 : « trouve ce qui manque ») : zinc → profilés de dormant ZWC ; tuiles plates → EDP ; bac acier → une ligne « à voir avec ton négoce » ; INTEGRA est une fenêtre de toit", () => {
    // FAQ VELUX : sur zinc, « façonnage intégral », « penser à commander le jeu de profilés dormant ZWC ».
    const z = liste("le chantier est à Paimpol, 60 m² de zinc joint debout, un velux MK04");
    expect(z.lignes.filter((x) => /ZWC/.test(x))).toEqual(["Jeux de profilés de dormant (type ZWC), MK04 (78 × 98) = 1 pièce"]);
    expect(raccords(z.lignes)).toEqual([]);
    // FAQ VELUX : EDP pour tuile plate de pays.
    const t = liste("le chantier est à Paimpol, deux velux MK04 et un velux SK06", { "param:raccord_couverture": { value: "3", unit: "u" } });
    expect(raccords(t.lignes).every((x) => /\(type EDP\)/.test(x))).toBe(true);
    // Bac acier (Greg, 8 décembre 2026) : une ligne « à voir avec ton négoce » par fenêtre, sans question.
    const b = liste("le chantier est à Paimpol, 80 m² de bac acier, un velux MK04");
    expect(b.lignes.filter((x) => /bac acier :/.test(x))).toEqual([
      "Raccord sur bac acier : à voir avec ton négoce (raccord EDW au-delà de 15°, ou pièce du fabricant du bac), MK04 (78 × 98) = 1 pièce",
    ]);
    expect(b.posees.filter((k) => /raccord/.test(k))).toEqual([]);
    // INTEGRA (fenêtre motorisée) : une fenêtre de toit, avec son raccord comme les autres.
    const i = liste("le chantier est à Paimpol, 80 m² d'ardoise 32x22, une fenêtre Integra MK06");
    expect(raccords(i.lignes)).toEqual(["Raccords d'étanchéité pour ardoises (type EDL), MK06 (78 × 118) = 1 pièce"]);
  });

  it("plus de 2 fenêtres posées ensemble : pas de calcul, une ligne « à voir avec ton négoce »", () => {
    const r = liste("le chantier est à Paimpol, 80 m² d'ardoise 32x22, quatre velux MK04 côte à côte");
    expect(raccords(r.lignes)).toEqual(["Raccords combinés pour ardoises (plus de 2 fenêtres posées ensemble) : à voir avec ton négoce, MK04 (78 × 98) = 1 pièce"]);
  });

  it("les accessoires de pose ne viennent jamais d'office", () => {
    const r = liste("le chantier est à Paimpol, 80 m² d'ardoise 32x22, un velux MK06");
    expect(r.lignes.join(" | ")).not.toMatch(/BDX|BBX|BFX|volet|store|habillage/i);
  });
});

import { describe, expect, it } from "vitest";
import { CONDITIONS_NEGOCE, CONDITIONS_NEGOCE_VERSION, fraisDeLivraisonPaliers, lirePaliers, mailLienDeConnexion, PALIERS_DEFAUT, type CommandeDArtisan, type GrilleChiffree } from "../src/index.js";

/**
 * L'ESPACE NÉGOCE AUTONOME (Greg, 23 octobre 2026) : paliers de livraison communs aux dépôts, « ne livre pas ta zone »,
 * prix non garantis (indicatifs, hors total), grille garantie 30 jours, textes vouvoyés sans nom d'artisan, conditions
 * en dix points.
 */
describe("les paliers de livraison (point 2)", () => {

  it("la saisie : distances croissantes, deux paliers au plus, nombres positifs, « 45,00 » accepté", () => {
    expect(lirePaliers({ gratuiteJusquaKm: "30", paliers: [{ jusquaKm: "60", prixHt: "45,00" }], maxKm: "100" })).toEqual({ gratuiteJusquaKm: 30, paliers: [{ jusquaKm: 60, prixHt: 45 }], maxKm: 100 });
    expect(lirePaliers({ gratuiteJusquaKm: 30, paliers: [], maxKm: 30 })).toEqual({ gratuiteJusquaKm: 30, paliers: [], maxKm: 30 });
    expect(lirePaliers({ gratuiteJusquaKm: 30, paliers: [{ jusquaKm: 20, prixHt: 45 }], maxKm: 100 })).toBeNull();
    expect(lirePaliers({ gratuiteJusquaKm: 30, paliers: [{ jusquaKm: 60, prixHt: 45 }], maxKm: 50 })).toBeNull();
    expect(lirePaliers({ gratuiteJusquaKm: 30, paliers: [{ jusquaKm: 40, prixHt: 1 }, { jusquaKm: 50, prixHt: 2 }, { jusquaKm: 60, prixHt: 3 }], maxKm: 100 })).toBeNull();
    expect(lirePaliers({ gratuiteJusquaKm: -1, paliers: [], maxKm: 10 })).toBeNull();
    expect(lirePaliers(null)).toBeNull();
  });
});


describe("les textes côté négoce : vouvoiement, jamais un nom d'artisan", () => {

  // Mise en conformité (Greg, 24 octobre 2026) : treize points, dont la grille unique, la concurrence, « ni vendeur ni
  // acheteur » et le versionnement ; la gratuité dans la formulation unique.
  it("les conditions : versionnées, dont grille unique, prix fermes, garantie 30 jours, paliers, confidentialité, concurrence, gratuité, désabonnement", () => {
    expect(CONDITIONS_NEGOCE).toHaveLength(12);
    expect(CONDITIONS_NEGOCE_VERSION).toBe("2026-12-19");
    const titres = CONDITIONS_NEGOCE.map((c) => c.titre);
    expect(titres).toEqual(expect.arrayContaining(["Ni vendeur ni acheteur", "Gratuit pour vous", "Les demandes de prix d'un artisan", "Les achats groupés", "Confidentialité des artisans", "Concurrence : vos prix restent les vôtres", "Liberté de ne pas répondre", "Versions et droit applicable"]));
    // Paquet 2 (Greg, 19 décembre 2026) : ce qui n'existe plus a disparu des conditions.
    expect(CONDITIONS_NEGOCE.map((c) => `${c.titre} ${c.texte}`).join(" ")).not.toMatch(/grille|palier|chasseur|Non-sollicitation|Garantie 30 jours|Commander à ce prix/i);
    expect(CONDITIONS_NEGOCE.find((c) => c.titre === "Gratuit pour vous")!.texte).toMatch(/^Aucun frais pour l'instant\. BATI INVEST pourra introduire une commission ultérieurement, avec un préavis de 60 jours et l'accord du négoce\. /);
    // RÈGLE CHANGÉE (Greg, 14 novembre 2026) : plus aucune commission écrite ; rien n'est facturé aux négoces au lancement.
    expect(CONDITIONS_NEGOCE.map((c) => c.texte).join(" ")).not.toMatch(/commission de 1 à 2|BATI INVEST vous la facture/);
    expect(CONDITIONS_NEGOCE.find((c) => c.titre === "Gratuit pour vous")!.texte).toContain("ne vous facture aucune commission");
    expect(CONDITIONS_NEGOCE.find((c) => c.titre === "Concurrence : vos prix restent les vôtres")!.texte).toContain("ni pendant ni après une consultation");
    for (const c of CONDITIONS_NEGOCE) expect(c.texte).not.toMatch(/\btu\b|\bton\b/);
  });
});

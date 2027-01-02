/**
 * UN PRIX UNITAIRE À CONFIRMER PAR LE NÉGOCE (recette du 1er janvier 2027 : 450 € l'ardoise pour 2 500 ardoises, total de
 * 1 125 350 € HT, parti sans un mot). « Avertir sans imposer » : une question, jamais un refus ; aucun prix de référence
 * inventé, seulement sa propre saisie.
 */
import { describe, expect, it } from "vitest";
import { negoceARepondu, prixUnitairesAConfirmer, resultatsNegoce } from "../src/index.js";

const LIGNES = [
  { cle: "a", quantite: 2500, unite: "ardoises" },
  { cle: "c", quantite: 5, unite: "boîtes" },
  { cle: "g", quantite: 12, unite: "m" },
];

describe("prix unitaire à confirmer", () => {
  it("le cas de la recette : 450 € l'ardoise (le prix du mille) quand le reste de l'offre fait 350 €", () => {
    expect(prixUnitairesAConfirmer(LIGNES, { a: 450, c: 40, g: 12.5 })).toEqual(["a"]);
  });

  it("le bon prix ne pose aucune question : 1,30 € l'ardoise, même si la ligne pèse presque toute l'offre", () => {
    expect(prixUnitairesAConfirmer(LIGNES, { a: 1.3, c: 40, g: 12.5 })).toEqual([]);
    // Une grosse commande d'ardoises à côté d'une seule petite ligne : toujours rien (une pièce ne vaut pas le reste).
    expect(prixUnitairesAConfirmer([{ cle: "a", quantite: 5000, unite: "pièces" }, { cle: "m", quantite: 1, unite: "cartouche" }], { a: 1.3, m: 8 })).toEqual([]);
  });

  it("sans repère, rien n'est dit : une seule ligne chiffrée, une petite quantité, une ligne qui se mesure", () => {
    expect(prixUnitairesAConfirmer(LIGNES, { a: 450 })).toEqual([]);
    expect(prixUnitairesAConfirmer([{ cle: "v", quantite: 2, unite: "pièces" }, { cle: "c", quantite: 5, unite: "boîtes" }], { v: 620, c: 40 })).toEqual([]);
    expect(prixUnitairesAConfirmer([{ cle: "z", quantite: 300, unite: "m²" }, { cle: "c", quantite: 5, unite: "boîtes" }], { z: 450, c: 40 })).toEqual([]);
  });

  it("un prix nul, absent ou illisible n'est jamais un repère ni une question", () => {
    expect(prixUnitairesAConfirmer(LIGNES, { a: 0, c: 40 })).toEqual([]);
    expect(prixUnitairesAConfirmer(LIGNES, { a: Number.NaN, c: 40 })).toEqual([]);
    expect(prixUnitairesAConfirmer(LIGNES, {})).toEqual([]);
  });
});

describe("« Vos résultats » du négoce et l'admin : une seule définition d'une réponse", () => {
  it("des prix saisis OU un devis reçu (déposé, ou joint à un e-mail) comptent comme une réponse", () => {
    expect(negoceARepondu({ reponduLe: new Date(), status: "sent" })).toBe(true);
    expect(negoceARepondu({ reponduLe: null, status: "received" })).toBe(true);
    expect(negoceARepondu({ reponduLe: null, status: "sent" })).toBe(false);
    expect(negoceARepondu({ reponduLe: null, status: "declined" })).toBe(false);
  });

  it("le taux de réponse n'est jamais rendu au négoce (visible seulement dans l'admin, Greg, 15 novembre 2026)", () => {
    const r = resultatsNegoce({ demandesRecues: 2, reponses: 2, commandesGagnees: 1, caHt: 1234.567 });
    expect(r).toEqual({ demandesRecues: 2, reponses: 2, commandesGagnees: 1, caHt: 1234.57 });
    expect(Object.keys(r)).not.toContain("tauxReponse");
  });
});

/**
 * GROUPÉ : LIVRAISON TOUJOURS (Greg, 12 décembre 2026, retour terrain sur iPhone). L'artisan ne sait pas quel négoce va
 * gagner : il ne choisit plus « livré / retrait » au départ, il donne le code postal de son chantier. Le négoce chiffre la
 * livraison par code postal, sur une ligne à part ; si l'artisan vient chercher au dépôt après le choix du négoce, la
 * livraison sort de son offre.
 */
import { describe, expect, it } from "vitest";
import { analyserOffre, codePostalDe, fraisLivraisonPour, INFORMATIONS_NEGOCE, offreAuDepot, offreNegoceSchema, offrePersonnelle, PHRASE_RETRAIT_FACTURE } from "../src/groupe/sessions-groupees.js";

const ligne = { referenceId: "r32", prixUnitaireHt: 1, conditionnement: "", disponibilite: "stock" as const, delaiJours: null };

describe("groupé : la livraison est toujours chiffrée, par code postal", () => {
  it("le code postal se lit dans tout lieu ; sans code, null", () => {
    expect(codePostalDe("Paimpol (22500)")).toBe("22500");
    expect(codePostalDe("22500")).toBe("22500");
    expect(codePostalDe("3 rue des Ajoncs, 22300 Lannion")).toBe("22300");
    expect(codePostalDe("Paimpol")).toBeNull();
  });

  it("le négoce donne un prix par code postal ; l'offre est incomplète tant qu'un code postal n'a pas son prix", () => {
    const livraison = offreNegoceSchema.shape.livraison.parse({ fraisParCodePostal: { "22500": 60 }, villeDepot: "Lannion" });
    expect(fraisLivraisonPour(livraison, "22500")).toBe(60);
    expect(fraisLivraisonPour(livraison, "22300")).toBeNull();
    const base = { lignes: [ligne], livraison, validiteJusquau: "2099-01-01", totalHt: 1000, pdf: true };
    const volumes = [{ referenceId: "r32", libelle: "Ardoise", quantite: 1000, uniteComparaison: "piece" }];
    const incomplete = analyserOffre(base, volumes, ["22500", "22300"], new Date("2026-12-12"));
    expect(incomplete.complete).toBe(false);
    expect(incomplete.manques).toContain("Frais de livraison manquants : 22300");
    const complete = analyserOffre({ ...base, livraison: { ...livraison, fraisParCodePostal: { "22500": 60, "22300": 80 } } }, volumes, ["22500", "22300"], new Date("2026-12-12"));
    expect(complete.coutGlobalHt).toBe(1000 + 60 + 80);
  });

  it("l'offre de l'artisan porte la livraison de SON code postal, sur une ligne à part", () => {
    const o = offrePersonnelle({ lignes: [ligne], livraison: { fraisParLivraisonHt: null, fraisParCodePostal: { "22500": 60, "22300": 80 }, francoAPartirDeHt: null, retraitPossible: true, conditions: "" } }, [{ referenceId: "r32", libelle: "Ardoise", quantiteComparee: 500, uniteComparaison: "piece", reception: "livraison", lieu: "Paimpol (22500)" }])!;
    expect(o.livraisons).toEqual([{ lieu: "Paimpol (22500)", fraisHt: 60 }]);
    expect(o.livraisonHt).toBe(60);
    expect(o.totalHt).toBe(560);
  });

  it("« Je viens chercher au dépôt » : la livraison sort de l'offre, le total suit", () => {
    const o = offrePersonnelle({ lignes: [ligne], livraison: { fraisParLivraisonHt: null, fraisParCodePostal: { "22500": 60 }, francoAPartirDeHt: null, retraitPossible: true, conditions: "" } }, [{ referenceId: "r32", libelle: "Ardoise", quantiteComparee: 500, uniteComparaison: "piece", reception: "livraison", lieu: "22500" }])!;
    const depot = offreAuDepot(o);
    expect(depot).toMatchObject({ livraisonHt: 0, livraisons: [], reception: "retrait", totalHt: 500, tvaHt: 100, totalTtc: 600 });
  });

  it("une offre d'avant (un seul prix de livraison) reste lisible", () => {
    const ancienne = { fraisParLivraisonHt: 45, francoAPartirDeHt: null, retraitPossible: true, conditions: "" };
    expect(fraisLivraisonPour(ancienne, "22500")).toBe(45);
  });

  it("la demande au négoce dit que la livraison est à chiffrer par code postal et qu'un retrait la retire de la facture", () => {
    expect(INFORMATIONS_NEGOCE).toContain(PHRASE_RETRAIT_FACTURE);
    expect(PHRASE_RETRAIT_FACTURE).toBe("Si l'artisan vient chercher sa commande au dépôt, la livraison est retirée de sa facture.");
  });
});

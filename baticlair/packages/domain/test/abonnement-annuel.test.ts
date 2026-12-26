/**
 * MENSUEL OU ANNUEL (Greg, 12 novembre 2026, dossier de corrections UX, point 13). L'annuel est facturé dix mois pour douze
 * mois de service. Offre de lancement (Greg, 28 novembre 2026) : Pro 199 € HT par an pendant l'offre (16,58 € HT par mois
 * en équivalent arrondi), 299 € HT par an au prix normal ; Pro Max 490 € HT par an (40,83 €), masqué au lancement.
 * (Avant : Pro 290 € le 15 novembre 2026 ; Essentiel 199 € et Pro 399 € le 12 novembre.)
 * Deux mois offerts, aucune autre remise. Le mensuel ne change pas.
 */
import { describe, expect, it } from "vitest";
import {
  economieDeLAnnuel,
  emailRenouvellementAnnuel,
  equivalentMensuelDeLAnnuel,
  eurosDeCentimes,
  finDePeriode,
  MOIS_FACTURES_PAR_AN,
  montantsFacture,
  offresAbonnement,
  periodiciteDe,
  prixAnnuelDeFormule,
  prixDeFormule,
  prixDeLAbonnement,
  REGLAGES_ABONNEMENT_DEFAUT,
  appliquerOffre,
} from "../src/abonnement/abonnement.js";

describe("abonnement annuel : dix mois facturés pour douze", () => {
  it("les montants de Greg, au centime (28 novembre 2026 : Pro 199 € pendant l'offre, 299 € ensuite ; Pro Max 490 €)", () => {
    const normal = appliquerOffre({ ...REGLAGES_ABONNEMENT_DEFAUT, offreLancement: false });
    expect(MOIS_FACTURES_PAR_AN).toBe(10);
    expect(prixAnnuelDeFormule("pro")).toBe(19_900);
    expect(prixAnnuelDeFormule("pro", normal)).toBe(29_900);
    expect(prixAnnuelDeFormule("promax")).toBe(49_000);
    expect(equivalentMensuelDeLAnnuel("pro")).toBe(1_658);
    expect(equivalentMensuelDeLAnnuel("pro", normal)).toBe(2_492);
    expect(equivalentMensuelDeLAnnuel("promax")).toBe(4_083);
    // L'économie est exactement deux mois, rien de plus.
    expect(economieDeLAnnuel("pro")).toBe(2 * prixDeFormule("pro"));
    expect(economieDeLAnnuel("promax")).toBe(2 * prixDeFormule("promax"));
    expect(prixDeLAbonnement("pro", "mensuel")).toBe(1_990);
    expect(prixDeLAbonnement("pro", "mensuel", normal)).toBe(2_990);
    expect(prixDeLAbonnement("promax", "mensuel")).toBe(4_900);
    expect(prixDeLAbonnement("pro", "annuel")).toBe(19_900);
    expect(prixDeLAbonnement("promax", "annuel")).toBe(49_000);
    // TVA à 20 % : ce qui sera réellement prélevé.
    expect(montantsFacture(19_900, 20)).toMatchObject({ ht: 19_900, tva: 3_980, ttc: 23_880 });
    expect(montantsFacture(1_990, 20)).toMatchObject({ ht: 1_990, tva: 398, ttc: 2_388 });
    expect(montantsFacture(49_000, 20)).toMatchObject({ ht: 49_000, tva: 9_800, ttc: 58_800 });
  });

  it("les libellés : le montant facturé, l'équivalent par mois, les deux mois offerts ; aucune autre promesse", () => {
    const [pro] = offresAbonnement();
    expect(pro!.prix).toBe("19,90 € HT par mois");
    expect(pro!.annuel).toMatchObject({ prix: "199 € HT par an", prixBarre: "299 € HT par an", equivalent: "soit 16,58 € HT par mois", economie: "2 mois offerts : 39,80 € HT de moins que douze mois payés au mois" });
    const [normal] = offresAbonnement({ ...REGLAGES_ABONNEMENT_DEFAUT, offreLancement: false });
    expect(normal!.annuel).toMatchObject({ prix: "299 € HT par an", prixBarre: null, equivalent: "soit 24,92 € HT par mois", economie: "2 mois offerts : 59,80 € HT de moins que douze mois payés au mois" });
    // Aucun nombre d'analyses n'est dit (plafond caché), et l'engagement de l'annuel est dit.
    expect(pro!.annuel.details).toEqual(["Tout le Gratuit", "L'analyse de tes devis, photos et listes incluse", "Payé en une fois, renouvelé chaque année ; tu peux arrêter le renouvellement quand tu veux, l'année payée reste acquise."]);
    // La seule promesse : la garantie du prix de lancement, dite par Greg ; jamais une remise en %, un code ou une « offre spéciale ».
    expect(JSON.stringify([pro, normal])).not.toMatch(/%|promo|offre spéciale|\d+ analyses/i);
    expect(normal!.garantie).toBeNull();
    expect(JSON.stringify(Object.values(normal!))).not.toMatch(/garanti/i);
  });

  it("les prix réglés dans l'admin suivent : toujours dix mois", () => {
    const r = { ...REGLAGES_ABONNEMENT_DEFAUT, prixMensuelProHtCentimes: 2_490 };
    expect(prixAnnuelDeFormule("pro", r)).toBe(24_900);
    expect(equivalentMensuelDeLAnnuel("pro", r)).toBe(2_075);
    expect(eurosDeCentimes(economieDeLAnnuel("pro", r))).toBe("49,80 €");
  });

  it("la période : un mois, ou un an pour l'annuel ; tout ce qui existait avant reste mensuel", () => {
    const debut = new Date("2026-11-12T10:00:00Z");
    expect(finDePeriode(debut, "pro").toISOString()).toBe("2026-12-12T10:00:00.000Z");
    expect(finDePeriode(debut, "promax", "mensuel").toISOString()).toBe("2026-12-12T10:00:00.000Z");
    expect(finDePeriode(debut, "pro", "annuel").toISOString()).toBe("2027-11-12T10:00:00.000Z");
    expect(finDePeriode(debut, "promax", "annuel").toISOString()).toBe("2027-11-12T10:00:00.000Z");
    expect([periodiciteDe("annuel"), periodiciteDe("mensuel"), periodiciteDe(null), periodiciteDe(undefined), periodiciteDe("autre")]).toEqual(["annuel", "mensuel", "mensuel", "mensuel", "mensuel"]);
  });

  it("le rappel de renouvellement dit le montant réellement prélevé", () => {
    const m = emailRenouvellementAnnuel({ echeance: new Date("2027-11-12T10:00:00Z"), lien: "https://mobiiz.fr/abonnement", nomApp: "Mobiiz", htCentimes: prixAnnuelDeFormule("pro") });
    expect(m.texte).toContain("199 € HT (238,80 € TTC) pour un an");
    expect(m.texte).toContain("résilie avant cette date");
  });

  it("recette du 13 novembre 2026 (G1) : la page Tarifs dit les mêmes prix à l'année que « Mon abonnement »", async () => {
    const { TARIFS, MOIS_FACTURES_A_L_ANNEE, reponseAnnee } = await import("../src/groupe/tarifs.js");
    const { offresAbonnement, MOIS_FACTURES_PAR_AN } = await import("../src/abonnement/abonnement.js");
    expect(MOIS_FACTURES_PAR_AN).toBe(MOIS_FACTURES_A_L_ANNEE);
    // Offre allumée : la réponse de la page Tarifs dit le prix de l'offre ; coupée, le prix normal (28 novembre 2026).
    for (const o of offresAbonnement()) expect(reponseAnnee(true).replace(/\s/g, " ")).toContain(`${o.titre} : ${o.annuel.prix}`.replace(/\s/g, " "));
    for (const o of offresAbonnement({ ...REGLAGES_ABONNEMENT_DEFAUT, offreLancement: false })) expect(TARIFS.annee.r.replace(/\s/g, " ")).toContain(`${o.titre} : ${o.annuel.prix}`.replace(/\s/g, " "));
    expect(TARIFS.annee.r).toContain("Deux mois offerts");
  });
});

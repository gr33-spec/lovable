import { describe, expect, it } from "vitest";
import { ANALYSES_OFFERTES, BADGE_OFFRE_LANCEMENT, PHRASE_PRIX_GARANTI, PRIX_LANCEMENT_PRO_HT, PRO_MAX_PROPOSE, prixProHt, reponseAnnee, droitCommandeGroupee, formuleAuDessus, formuleDuCompte, LIGNES_PAR_ANALYSE, moisDAbonnement, OFFRES, PAGES_MAX_PAR_DEVIS, phrasePlafondAtteint, PHRASE_ANALYSES_OFFERTES_UTILISEES, PLAFOND_IA_EUR_DEFAUT, poidsAnalyse, prixAnnuelDeLOffre, prixDeLOffre, TARIFS } from "../src/index.js";

/**
 * LES TROIS FORMULES (RÈGLE CHANGÉE, Greg, 15 novembre 2026) : Gratuit (3 analyses offertes en tout, première commande
 * groupée offerte), Pro 29 € HT par mois ou 290 € HT par an, Pro Max 49 € ou 490 € ; plafond caché en euros par mois
 * (5 € et 20 € pour commencer) ; 20 pages au plus par devis. Avant : Découverte, Essentiel 19,90 €, Pro 39,90 €.
 */
describe("les offres", () => {
  it("la grille (offre de lancement, Greg, 28 novembre 2026) : Pro normal 29,90 € (299 € par an), lancement 19,90 € (199 €) ; Pro Max 49 € masqué", () => {
    expect(Object.values(OFFRES).map((o) => [o.formule, o.nom, o.prixHt])).toEqual([
      ["gratuit", "Gratuit", 0],
      ["pro", "Pro", 29.9],
      ["promax", "Pro Max", 49],
    ]);
    expect(prixDeLOffre(OFFRES.gratuit)).toBe("Gratuit");
    expect(prixDeLOffre(OFFRES.pro)).toBe("29,90 € HT par mois");
    expect(prixDeLOffre({ ...OFFRES.pro, prixHt: PRIX_LANCEMENT_PRO_HT })).toBe("19,90 € HT par mois");
    expect([prixProHt("lancement"), prixProHt("normal")]).toEqual([19.9, 29.9]);
    expect(prixDeLOffre(OFFRES.promax)).toBe("49 € HT par mois");
    expect(prixAnnuelDeLOffre(OFFRES.pro)).toBe("299 € HT par an");
    expect(prixAnnuelDeLOffre({ ...OFFRES.pro, prixHt: PRIX_LANCEMENT_PRO_HT })).toBe("199 € HT par an");
    expect(PRO_MAX_PROPOSE).toBe(false);
    expect(BADGE_OFFRE_LANCEMENT).toBe("Offre de lancement");
    expect(PHRASE_PRIX_GARANTI).toBe("Ton prix de lancement est garanti tant que ton abonnement reste actif.");
    expect(prixAnnuelDeLOffre(OFFRES.promax)).toBe("490 € HT par an");
    expect([formuleAuDessus("gratuit"), formuleAuDessus("pro"), formuleAuDessus("promax")]).toEqual(["pro", "promax", null]);
  });

  it("les garde-fous : 3 analyses offertes, plafond de 10 € (Greg, 18 décembre 2026) et 20 € par mois, 20 pages par devis", () => {
    expect(ANALYSES_OFFERTES).toBe(3);
    expect(PLAFOND_IA_EUR_DEFAUT).toEqual({ pro: 10, promax: 20 });
    expect(PAGES_MAX_PAR_DEVIS).toBe(20);
  });

  it("150 lignes par analyse ; au-delà, un devis compte pour 2", () => {
    expect(LIGNES_PAR_ANALYSE).toBe(150);
    expect([1, 150, 151, 324].map(poidsAnalyse)).toEqual([1, 1, 2, 2]);
  });

  it("la formule d'un compte : promax, sinon pro pour tout abonnement en cours (anciens essentiel, mensuel et annuel compris)", () => {
    expect(formuleDuCompte({ actif: false, formule: "pro" })).toBe("gratuit");
    expect(formuleDuCompte({ actif: true, formule: "promax" })).toBe("promax");
    for (const f of ["pro", "essentiel", "mensuel", "annuel", null]) expect(formuleDuCompte({ actif: true, formule: f })).toBe("pro");
  });

  it("le mois d'un abonné va d'un jour anniversaire au suivant ; sans date, le mois civil", () => {
    const d = (s: string) => new Date(`${s}T10:00:00Z`);
    expect(moisDAbonnement(d("2026-11-12"), d("2026-11-20"))).toEqual({ debut: d("2026-11-12"), fin: d("2026-12-12") });
    expect(moisDAbonnement(d("2026-11-12"), new Date("2026-12-12T09:59:00Z"))).toEqual({ debut: d("2026-11-12"), fin: d("2026-12-12") });
    expect(moisDAbonnement(d("2026-11-12"), d("2026-12-12"))).toEqual({ debut: d("2026-12-12"), fin: d("2027-01-12") });
    // Un abonnement annuel : le plafond repart quand même chaque mois.
    expect(moisDAbonnement(d("2026-11-12"), d("2027-05-30"))).toEqual({ debut: d("2027-05-12"), fin: d("2027-06-12") });
    // Pris un 31 : ramené au dernier jour des mois plus courts.
    expect(moisDAbonnement(d("2027-01-31"), d("2027-03-01"))).toEqual({ debut: d("2027-02-28"), fin: d("2027-03-31") });
    expect(moisDAbonnement(null, d("2026-11-20"))).toEqual({ debut: new Date("2026-11-01T00:00:00Z"), fin: new Date("2026-12-01T00:00:00Z") });
  });

  it("le plafond atteint : le message de Greg, avec la date du renouvellement ; aucun montant, aucun compteur", () => {
    const le = new Date("2026-12-12T10:00:00Z");
    // Pro Max masqué au lancement : on ne propose pas une formule qu'on ne vend pas.
    expect(phrasePlafondAtteint("pro", le)).toBe("Tu as atteint la limite d'analyses de ton mois. Attends le renouvellement le 12 décembre ; d'ici là, note ta liste à la main.");
    expect(phrasePlafondAtteint("promax", le)).toBe("Tu as atteint la limite d'analyses de ton mois. Attends le renouvellement le 12 décembre ; d'ici là, note ta liste à la main.");
    expect(phrasePlafondAtteint("pro", le) + phrasePlafondAtteint("promax", le)).not.toMatch(/€|\d+ %|sur \d/);
    expect(PHRASE_ANALYSES_OFFERTES_UTILISEES).toBe("Tes 3 analyses offertes sont utilisées. Tes chantiers commencés vont jusqu'au bout. Pour en démarrer un autre avec Mobiiz, passe à Pro, ou note ta liste à la main : c'est gratuit.");
  });

  it("achats groupés 100 % gratuits (Greg, 28 novembre 2026) : participer et voir le négoce retenu, sans abonnement, toujours", () => {
    for (const commandesPassees of [0, 1, 7]) for (const abonne of [false, true]) expect(droitCommandeGroupee({ abonne, commandesPassees })).toEqual({ ok: true, offerte: false, phrase: null });
    expect(TARIFS.paywallAchatGroupe).not.toMatch(/passe à Pro\.|offerte/);
  });

  it("TARIFS dit ce que le code applique, et les prix viennent de la grille", () => {
    expect(TARIFS.enUneLigne).toMatch(/^Gratuit : tes listes, tes négoces et les achats groupés\./);
    expect(TARIFS.gratuit.points).toContain("3 analyses offertes (devis, photo ou liste)");
    expect(TARIFS.gratuit.points).toContain("Les achats groupés : participer et voir le négoce retenu");
    expect(JSON.stringify(TARIFS)).not.toMatch(/commande groupée offerte|tu commandes/);
    expect(TARIFS.pro.sous).toBe("29,90 € HT par mois");
    expect(TARIFS.promax.sous).toBe("49 € HT par mois");
    expect(TARIFS.annee.r).toContain("Pro : 299 € HT par an.");
    expect(reponseAnnee(true)).toContain("Pro : 199 € HT par an avec l'offre de lancement (prix normal : 299 € HT par an).");
    // La limite d'usage existe et se dit, sans chiffre.
    expect(TARIFS.limite.q).toBe("Y a-t-il une limite d'analyses ?");
    expect(TARIFS.limite.r).toMatch(/^Oui : Pro couvre l'usage normal d'une entreprise du bâtiment/);
    expect(JSON.stringify(TARIFS)).not.toMatch(/illimit/i);
    // Plus aucun ancien prix ni ancienne formule ; jamais les mots interdits de la page publique.
    expect(JSON.stringify(TARIFS)).not.toMatch(/39,90|399 €|348 €|Essentiel|Découverte|\bIA\b|automatique|précis|exact/);
  });
});

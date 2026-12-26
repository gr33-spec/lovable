import { describe, expect, it } from "vitest";
import {
  ajouterJoursOuvres,
  analyserOffre,
  classerOffres,
  clotureEnCours,
  clotureSuivante,
  comparaisonsPossibles,
  doublonsSiren,
  estJourOuvre,
  familleAtteintMinimum,
  fautesDeReference,
  lireProduitV1,
  negocesAConsulter,
  nomDeReference,
  offrePersonnelle,
  premiereCloture,
  quantiteComparee,
  referenceDuBesoin,
  referencesAmbigues,
  referenceMobiiz,
  relanceAMiDelai,
  REGLAGES_SESSIONS_DEFAUT,
  type AnalyseOffre,
} from "../src/index.js";

/**
 * ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026). Accès 100 % gratuit (réglable) ; 3 artisans par FAMILLE, toutes
 * les références de la famille partent alors, sinon report ; négoces : 3 jours ouvrés, relance à mi-délai, 8 au plus ;
 * catalogue réglé dans l'admin ; comparaison par le code, jamais un prix manquant compté pour 0.
 */
describe("sessions d'achats groupés : réglages par défaut", () => {
  it("gratuit, 3 jours ouvrés, 8 négoces, seuil inhabituel 3 000 m²", () => {
    expect(REGLAGES_SESSIONS_DEFAUT).toEqual({ acces: "gratuit", delaiNegocesJoursOuvres: 3, maxNegoces: 8, seuilInhabituelM2: 3000, pauseFetes: { active: true, du: "12-24", au: "01-01" } });
  });
});

describe("le catalogue : des références tirées des produits que Mobiiz connaît", () => {
  const refs = [
    { id: "r32", libelle: "Ardoise 32 × 22 Espagne 1er choix", type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" },
    { id: "r30", libelle: "Ardoise 30 × 22", type: "ardoise", attributs: { format: "30x22" }, uniteComparaison: "mille" },
    { id: "lit", libelle: "Liteau 27 × 40", type: "liteau", attributs: { format: "27x40" }, uniteComparaison: "m" },
    { id: "cl", libelle: "Contre-liteau 27 × 40", type: "contre-liteau", attributs: { format: "27x40" }, uniteComparaison: "m" },
    { id: "vol", libelle: "Volige 18 × 200", type: "volige", attributs: { format: "18x200" }, uniteComparaison: "m2" },
  ];
  it("un besoin rejoint la référence dont il a toutes les valeurs ; l'épaisseur laissée libre n'empêche rien", () => {
    expect(referenceDuBesoin(refs, { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" } })?.id).toBe("r32");
    expect(referenceDuBesoin(refs, { type: "ardoise", attributs: { format: "32x22", origine: "france", qualite: "1" } })).toBeNull();
    expect(referenceDuBesoin(refs, { type: "ardoise", attributs: { format: "30x22", origine: "espagne", qualite: "nf" } })?.id).toBe("r30");
    expect(referenceDuBesoin(refs, { type: "liteau", attributs: { format: "27x40" } })?.id).toBe("lit");
  });
  it("les contre-liteaux et les voliges se lisent dans un quantitatif, à part des liteaux", () => {
    expect(lireProduitV1("Contre-liteaux sapin traité 27x40")).toEqual({ type: "contre-liteau", attributs: { format: "27x40", essence: "sapin" } });
    expect(lireProduitV1("Liteaux sapin 27x40")?.type).toBe("liteau");
    expect(lireProduitV1("Voliges sapin traité 18x200")).toMatchObject({ type: "volige", attributs: { format: "18x200", essence: "sapin" } });
    expect(lireProduitV1("Ardoise NF type Cupa 32x22")).toMatchObject({ type: "ardoise", attributs: { format: "32x22", qualite: "nf" } });
    expect(lireProduitV1("Ardoises fibres-ciment 40x24 noires")).toMatchObject({ type: "ardoise-fibres-ciment", attributs: { format: "40x24", teinte: "noir" } });
  });
  it("l'admin ne peut fixer que des choix connus, avec une unité de comparaison compatible", () => {
    expect(fautesDeReference({ type: "ardoise", attributs: { format: "32x22" }, uniteComparaison: "mille", libelle: "x" })).toEqual([]);
    expect(fautesDeReference({ type: "ardoise", attributs: { format: "99x99" }, uniteComparaison: "mille", libelle: "x" })).toHaveLength(1);
    expect(fautesDeReference({ type: "liteau", attributs: { format: "27x40" }, uniteComparaison: "mille", libelle: "x" })).toHaveLength(1);
    expect(fautesDeReference({ type: "inconnu", attributs: {}, uniteComparaison: "m", libelle: "x" })).toEqual(["Produit inconnu de Mobiiz."]);
    expect(comparaisonsPossibles("ardoise").map((u) => u.code)).toEqual(["mille", "piece"]);
    expect(comparaisonsPossibles("volige").map((u) => u.code)).toEqual(["m2"]);
  });
  it("le nom d'une référence ne dit que ses valeurs fixées", () => {
    expect(nomDeReference("ardoise", { format: "32x22", origine: "espagne", qualite: "1" })).toBe("Ardoise naturelle · 32 × 22 · Espagne · 1er choix");
    expect(nomDeReference("ardoise", { format: "30x22", qualite: "nf" })).toBe("Ardoise naturelle · 30 × 22 · NF (type Cupa)");
    expect(nomDeReference("volige", { format: "18x200" })).toBe("Voliges · 18 × 200");
  });
  it("la quantité se ramène à l'unité de comparaison (4 800 ardoises = 4,8 mille)", () => {
    expect(quantiteComparee(4800, "mille")).toBe(4.8);
    expect(quantiteComparee(120, "m")).toBe(120);
  });
});

describe("le calendrier : une session tous les N jours, à 18 h à Paris, sans clôture pendant les fêtes", () => {
  const ancre = premiereCloture(new Date("2026-12-01T10:00:00Z"), 15);
  it("la première clôture tombe 15 jours plus tard à 18 h à Paris (17 h UTC l'hiver)", () => {
    expect(ancre.toISOString()).toBe("2026-12-16T17:00:00.000Z");
  });
  it("PAUSE DES FÊTES (Greg, 19 décembre 2026) : le 31 décembre passe au premier jour ouvré après le 1er janvier, puis 15 jours", () => {
    expect(clotureEnCours(ancre, 15, new Date("2026-12-05T00:00:00Z")).toISOString()).toBe("2026-12-16T17:00:00.000Z");
    // 31 déc. 2026 dans la pause → lundi 4 janvier 2027 (2 et 3 : week-end).
    expect(clotureEnCours(ancre, 15, new Date("2026-12-16T17:00:00Z")).toISOString()).toBe("2027-01-04T17:00:00.000Z");
    expect(clotureSuivante(ancre, 15).toISOString()).toBe("2027-01-04T17:00:00.000Z");
    // Le rythme reprend du 4 janvier : 19 janvier.
    expect(clotureEnCours(ancre, 15, new Date("2027-01-05T00:00:00Z")).toISOString()).toBe("2027-01-19T17:00:00.000Z");
    // Le calendrier vu par Greg : 15 déc. → 4 janv. (et non le 30 déc., ni le 14 janv.).
    const quinzeDec = premiereCloture(new Date("2026-11-30T10:00:00Z"), 15);
    expect(quinzeDec.toISOString()).toBe("2026-12-15T17:00:00.000Z");
    expect(clotureEnCours(quinzeDec, 15, new Date("2026-12-19T10:00:00Z")).toISOString()).toBe("2027-01-04T17:00:00.000Z");
    // Sans pause (réglage de l'admin), le calendrier simple.
    expect(clotureEnCours(quinzeDec, 15, new Date("2026-12-19T10:00:00Z"), { active: false, du: "12-24", au: "01-01" }).toISOString()).toBe("2026-12-30T17:00:00.000Z");
  });
  it("HEURE (Greg, 19 décembre 2026) : 18 h à Paris l'été aussi (16 h UTC), jamais 19 h", () => {
    const ete = clotureEnCours(new Date("2027-06-01T16:00:00Z"), 15, new Date("2027-06-02T00:00:00Z"));
    expect(ete.toISOString()).toBe("2027-06-16T16:00:00.000Z");
    // Le passage à l'heure d'été (28 mars 2027) ne décale pas l'heure.
    expect(clotureSuivante(new Date("2027-03-20T17:00:00Z"), 15).toISOString()).toBe("2027-04-04T16:00:00.000Z");
  });
});

describe("le délai des négoces en jours ouvrés", () => {
  it("3 jours ouvrés après un vendredi soir : le mercredi soir", () => {
    expect(ajouterJoursOuvres(new Date("2026-12-04T17:00:00Z"), 3).toISOString()).toBe("2026-12-09T17:00:00.000Z");
  });
  it("les jours fériés ne comptent pas (Noël, Pâques, Ascension)", () => {
    expect(estJourOuvre(new Date("2026-12-25T12:00:00Z"))).toBe(false);
    expect(estJourOuvre(new Date("2027-03-29T12:00:00Z"))).toBe(false); // lundi de Pâques 2027
    expect(estJourOuvre(new Date("2027-05-06T12:00:00Z"))).toBe(false); // Ascension 2027
    // Mercredi 23 décembre 2026 : jeudi 24, (vendredi 25 férié), lundi 28, mardi 29.
    expect(ajouterJoursOuvres(new Date("2026-12-23T17:00:00Z"), 3).toISOString()).toBe("2026-12-29T17:00:00.000Z");
  });
  it("la relance tombe à mi-délai", () => {
    expect(relanceAMiDelai(new Date("2026-12-04T17:00:00Z"), new Date("2026-12-09T17:00:00Z")).toISOString()).toBe("2026-12-07T05:00:00.000Z");
  });
});

describe("le minimum : 3 artisans DIFFÉRENTS par famille", () => {
  it("deux lignes du même artisan ne font qu'un artisan ; trois artisans atteignent le minimum ; un réglage plus bas ne descend jamais sous 3 (Greg, 26 décembre 2026)", () => {
    expect(familleAtteintMinimum([{ companyId: "a" }, { companyId: "a" }], 2)).toEqual({ atteint: false, artisans: 1 });
    expect(familleAtteintMinimum([{ companyId: "a" }, { companyId: "b" }], 2)).toEqual({ atteint: false, artisans: 2 });
    expect(familleAtteintMinimum([{ companyId: "a" }, { companyId: "b" }, { companyId: "c" }], 2)).toEqual({ atteint: true, artisans: 3 });
  });
});

describe("les négoces consultés : une seule consultation par négoce, 8 au plus", () => {
  it("dix artisans qui invitent le même négoce ne lui envoient qu'une consultation ; les invités d'abord, puis l'annuaire", () => {
    const invitations = [
      ...Array.from({ length: 10 }, (_, i) => ({ companyId: `c${i}`, email: "Contact@Negoce-A.fr", nom: "Négoce A" })),
      { companyId: "c1", email: "b@negoce-b.fr", nom: "Négoce B" },
    ];
    const annuaire = [{ email: "contact@negoce-a.fr", nom: "Négoce A" }, ...Array.from({ length: 10 }, (_, i) => ({ email: `n${i}@annuaire.fr`, nom: `Annuaire ${i}` }))];
    const l = negocesAConsulter(invitations, annuaire, 8);
    expect(l).toHaveLength(8);
    expect(l[0]).toMatchObject({ email: "Contact@Negoce-A.fr", invitePar: 10 });
    expect(l[1]).toMatchObject({ email: "b@negoce-b.fr", invitePar: 1 });
    expect(l.filter((x) => x.email.toLowerCase() === "contact@negoce-a.fr")).toHaveLength(1);
  });
});

describe("la comparaison des offres par le code", () => {
  const volumes = [
    { referenceId: "r32", libelle: "Ardoise 32 × 22", quantite: 20, uniteComparaison: "mille" },
    { referenceId: "lit", libelle: "Liteau 27 × 40", quantite: 1000, uniteComparaison: "m" },
  ];
  const auj = new Date("2026-12-10T10:00:00Z");
  const base = { livraison: { fraisParLivraisonHt: 60, francoAPartirDeHt: null, retraitPossible: true, conditions: "" }, validiteJusquau: "2027-01-31", pdf: true };
  it("une offre complète a un coût global : prix × quantités + frais × livraisons", () => {
    const a = analyserOffre({ ...base, totalHt: 19_000, lignes: [{ referenceId: "r32", prixUnitaireHt: 900, conditionnement: "palette de 480", disponibilite: "stock", delaiJours: null }, { referenceId: "lit", prixUnitaireHt: 1, conditionnement: "botte", disponibilite: "stock", delaiJours: null }] }, volumes, ["22500", "22500", "22700"], auj);
    expect(a).toMatchObject({ complete: true, fiable: true, coutGlobalHt: 19_180, detailHt: 19_000 });
  });
  it("une donnée manquante n'est jamais un prix nul : l'offre n'est pas complète, pas de coût", () => {
    const a = analyserOffre({ ...base, totalHt: 18_000, lignes: [{ referenceId: "r32", prixUnitaireHt: 900, conditionnement: "", disponibilite: "stock", delaiJours: null }] }, volumes, ["22500", "22500", "22700"], auj);
    expect(a.complete).toBe(false);
    expect(a.coutGlobalHt).toBeNull();
    expect(a.manques).toContain("Prix manquant : Liteau 27 × 40");
    const sansFrais = analyserOffre({ ...base, livraison: { ...base.livraison, fraisParLivraisonHt: null }, totalHt: 19_000, lignes: [{ referenceId: "r32", prixUnitaireHt: 900, conditionnement: "", disponibilite: "stock", delaiJours: null }, { referenceId: "lit", prixUnitaireHt: 1, conditionnement: "", disponibilite: "stock", delaiJours: null }] }, volumes, ["22500", "22500", "22700"], auj);
    expect(sansFrais.manques).toContain("Frais de livraison manquants : 22500, 22700");
  });
  it("un total qui ne correspond pas au détail rend l'offre peu fiable (jamais gagnante d'office)", () => {
    const a = analyserOffre({ ...base, totalHt: 15_000, lignes: [{ referenceId: "r32", prixUnitaireHt: 900, conditionnement: "", disponibilite: "stock", delaiJours: null }, { referenceId: "lit", prixUnitaireHt: 1, conditionnement: "", disponibilite: "stock", delaiJours: null }] }, volumes, [], auj);
    expect(a).toMatchObject({ complete: true, fiable: false });
  });
  it("un total livraison comprise est juste aussi (26 décembre 2026)", () => {
    const lignes = [{ referenceId: "r32", prixUnitaireHt: 100, conditionnement: "", disponibilite: "stock" as const, delaiJours: null }, { referenceId: "lit", prixUnitaireHt: 1, conditionnement: "", disponibilite: "stock" as const, delaiJours: null }];
    // Détail 3 000, trois livraisons à 60 : 3 180 est le bon total d'un devis livré ; 3 500 ne correspond à rien.
    expect(analyserOffre({ ...base, totalHt: 3180, lignes }, volumes, ["22500", "22500", "22700"], auj)).toMatchObject({ fiable: true, coutGlobalHt: 3180 });
    expect(analyserOffre({ ...base, totalHt: 3500, lignes }, volumes, ["22500", "22500", "22700"], auj).fiable).toBe(false);
  });
  it("le classement : la moins chère des offres complètes et fiables ; aucune : pas de gagnant forcé", () => {
    const an = (cout: number | null, fiable = true): AnalyseOffre => ({ complete: cout !== null, fiable: fiable && cout !== null, manques: [], alertes: [], coutGlobalHt: cout, detailHt: cout });
    const d = new Date();
    expect(classerOffres([{ id: "a", deposeLe: d, analyse: an(20_000) }, { id: "b", deposeLe: d, analyse: an(18_000) }, { id: "c", deposeLe: d, analyse: an(10_000, false) }]).gagnante?.id).toBe("b");
    expect(classerOffres([{ id: "a", deposeLe: d, analyse: an(null) }]).gagnante).toBeNull();
    expect(classerOffres([{ id: "a", deposeLe: d, analyse: an(1), ecartee: true }]).gagnante).toBeNull();
  });
  it("deux réponses du même établissement (même SIREN) sont signalées", () => {
    expect(doublonsSiren([{ id: "a", siret: "12345678900011" }, { id: "b", siret: "12345678900029" }, { id: "c", siret: "98765432100011" }]).map((g) => g.map((o) => o.id))).toEqual([["a", "b"]]);
  });
});

describe("l'offre personnelle : seulement les quantités de l'artisan", () => {
  const offre = { lignes: [{ referenceId: "r32", prixUnitaireHt: 900, conditionnement: "palette de 480", disponibilite: "stock" as const, delaiJours: null }], livraison: { fraisParLivraisonHt: 60, francoAPartirDeHt: 5000, retraitPossible: true, conditions: "" } };
  it("livré sous le franco : les frais comptent ; au-delà : offerts ; en retrait : aucun frais", () => {
    expect(offrePersonnelle(offre, [{ referenceId: "r32", libelle: "Ardoise", quantiteComparee: 2, uniteComparaison: "mille", reception: "livraison" }])).toMatchObject({ livraisonHt: 60, totalHt: 1860, tvaHt: 372, totalTtc: 2232 });
    expect(offrePersonnelle(offre, [{ referenceId: "r32", libelle: "Ardoise", quantiteComparee: 6, uniteComparaison: "mille", reception: "livraison" }])).toMatchObject({ livraisonHt: 0, totalHt: 5400 });
    expect(offrePersonnelle(offre, [{ referenceId: "r32", libelle: "Ardoise", quantiteComparee: 2, uniteComparaison: "mille", reception: "retrait" }])).toMatchObject({ livraisonHt: 0, totalHt: 1800 });
  });
  it("deux chantiers, un article (Greg, 5 décembre 2026) : UNE ligne au total, même prix unitaire, une livraison par lieu", () => {
    const o = offrePersonnelle(offre, [
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 2.5, uniteComparaison: "mille", reception: "livraison", lieu: "Paimpol (22500)" },
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 1.2, uniteComparaison: "mille", reception: "livraison", lieu: "Lannion (22300)" },
    ])!;
    expect(o.lignes).toHaveLength(1);
    expect(o.lignes[0]).toMatchObject({ quantite: 3.7, prixUnitaireHt: 900, totalHt: 3330 });
    expect(o.livraisons).toEqual([{ lieu: "Paimpol (22500)", fraisHt: 60 }, { lieu: "Lannion (22300)", fraisHt: 60 }]);
    expect(o).toMatchObject({ livraisonHt: 120, totalHt: 3450 });
    // Le même lieu écrit deux fois : une seule livraison ; un chantier en retrait n'a pas de livraison.
    expect(offrePersonnelle(offre, [
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 1, uniteComparaison: "mille", reception: "livraison", lieu: "Paimpol (22500)" },
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 1, uniteComparaison: "mille", reception: "livraison", lieu: "paimpol (22500) " },
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 1, uniteComparaison: "mille", reception: "retrait", lieu: "Dépôt" },
    ])!.livraisons).toEqual([{ lieu: "Paimpol (22500)", fraisHt: 60 }]);
    // Le franco se juge par livraison : 6 000 ardoises livrées à Paimpol (franco), 1 000 à Lannion (frais).
    expect(offrePersonnelle(offre, [
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 6, uniteComparaison: "mille", reception: "livraison", lieu: "Paimpol (22500)" },
      { referenceId: "r32", libelle: "Ardoise", quantiteComparee: 1, uniteComparaison: "mille", reception: "livraison", lieu: "Lannion (22300)" },
    ])!.livraisons).toEqual([{ lieu: "Paimpol (22500)", fraisHt: 0 }, { lieu: "Lannion (22300)", fraisHt: 60 }]);
  });
  it("une référence non chiffrée : pas d'offre personnelle (jamais un total faux)", () => {
    expect(offrePersonnelle(offre, [{ referenceId: "lit", libelle: "Liteau", quantiteComparee: 10, uniteComparaison: "m", reception: "retrait" }])).toBeNull();
  });
  it("la référence Mobiiz ne dit aucun nom", () => {
    expect(referenceMobiiz("22", 14, "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f7f3a")).toBe("MZ-22-S14-7F3A");
  });
});


it("ne départage un recouvrement que si une référence spécialise l'autre", () => {
  const format = { type: "ardoise", attributs: { format: "32x22" } };
  const origine = { type: "ardoise", attributs: { origine: "espagne", qualite: "1" } };
  const forte = { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" } };
  expect(referencesAmbigues(format, origine)).toBe(true);
  expect(referencesAmbigues(forte, format)).toBe(false);
  expect(referencesAmbigues(format, { ...format, attributs: { format: "35x25" } })).toBe(false);
  expect(referenceDuBesoin([format, origine], forte)).toBeNull();
  expect(referenceDuBesoin([format, forte, origine], forte)).toBe(forte);
});

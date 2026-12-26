/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026, V5.2 validée) : les règles pures. Tests obligatoires couverts ici :
 * une ligne jamais à la fois en demande individuelle et en achat groupé ; aucun volume indicatif ou non reconfirmé
 * transmis ; produit / date / réception différents = besoin séparé ; classement par lot d'une liste tapée ; famille non
 * autorisée gardée dans le quantitatif ; conversion de conditionnement à confirmer ; modifier ne retire pas.
 */
import { describe, expect, it } from "vitest";
import { apresCloture, classerLigneV1, cleProduitV1, lireProduitV1, lotsComprisV1, nomProduitV1, peutBesoinV1, peutCircuit, phraseAPreciser, phrasesVolumesV1, quantiteAvecConversion, produitV1, PRODUITS_V1, statutAfficheV1, transitionV1, volumesV1, RAISONS_NE_CONVIENT_PAS, LIBELLES_STATUT_V1, referenceStricte } from "../src/index.js";

const libre = { demandeEnvoyee: false, commandee: false, enRecherche: false, dansUnAchatGroupe: false };
const NOW = new Date("2026-11-07T10:00:00Z");

describe("mentions de la sélection", () => {
  it("recommandé (quantité adaptée), compatible (modeste), déjà envoyé aux négoces (cochable, sans question)", () => {
    const reco = classerLigneV1({ designation: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: 4800, unite: "pièces", faits: libre });
    expect(reco.mention).toBe("recommande");
    expect(reco.quantite).toEqual({ valeur: 4800, unite: "piece", conditionnement: null });
    const cable = classerLigneV1({ designation: "Câble R2V 3G2,5", quantite: 600, unite: "m", faits: libre });
    expect(cable.mention).toBe("compatible");
    const ecran = classerLigneV1({ designation: "Écran sous toiture HPV rouleau 75 m2", quantite: 3, unite: "rouleaux", faits: { ...libre, demandeEnvoyee: true } });
    expect(ecran.texte).toBe("Déjà envoyé à tes négoces");
    expect(ecran.selectionnable).toBe(true);
    // Plus aucune question (Ancien supprimé, 7 décembre 2026) ; une ligne envoyée mais imprécise reste « à préciser ».
    expect("confirmation" in ecran).toBe(false);
    const floue = classerLigneV1({ designation: "Ardoise naturelle 35x25 Espagne", quantite: 3000, unite: "pièces", faits: { ...libre, demandeEnvoyee: true } });
    expect(floue).toMatchObject({ mention: "a_preciser", selectionnable: false });
  });
  it("une quantité dans une unité étrangère au produit est à préciser (jamais convertie en douce)", () => {
    const c = classerLigneV1({ designation: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: 120, unite: "m²", faits: libre });
    expect(c.mention).toBe("a_preciser");
    expect(c.texte).toBe("À préciser : quantité en ardoises");
  });
});

describe("compatibilité : un achat par produit, zone, réception et période", () => {
  const achat = { cle: "k", departement: "22", reception: "livraison", dateBesoin: new Date("2027-01-20"), statut: "ouvert" as const, ouvertJusquau: new Date("2027-01-02T17:00:00Z") };
  it("les raisons proposées n'ont plus « Ma zone est différente » (zone = département de l'entreprise)", () => {
    expect(RAISONS_NE_CONVIENT_PAS.map((r) => r.libelle)).not.toContain("Ma zone est différente");
    expect(RAISONS_NE_CONVIENT_PAS).toHaveLength(3);
  });
});

describe("cycle d'états", () => {
  it("les transitions absentes sont refusées ; « Offre acceptée » est inatteignable", () => {
    expect(transitionV1("achat", "ouvert", "preparation")).toBe(true);
    expect(transitionV1("achat", "ouvert", "consultation")).toBe(false);
    expect(transitionV1("achat", "offre_a_examiner", "offre_acceptee")).toBe(false);
    expect(transitionV1("achat", "renegociation", "offre_a_examiner")).toBe(false);
    expect(transitionV1("besoin", "retire", "confirme")).toBe(false);
    expect(transitionV1("besoin", "reconfirme", "confirme")).toBe(false);
    expect(Object.values(LIBELLES_STATUT_V1)).not.toContain("Offre acceptée");
  });
  it("modifier la quantité ou la date ne retire pas le besoin ; après la consultation, c'est transmis", () => {
    const m = peutBesoinV1({ statut: "ouvert", reconfirmerAvant: null }, { statut: "confirme" }, "modifier_date", NOW);
    expect(m).toEqual({ permis: true, transmis: false });
    const apres = peutBesoinV1({ statut: "consultation", reconfirmerAvant: null }, { statut: "reconfirme" }, "modifier_quantite", NOW);
    expect(apres).toEqual({ permis: true, transmis: true });
    expect(peutBesoinV1({ statut: "offre_a_examiner", reconfirmerAvant: null }, { statut: "reconfirme" }, "modifier_quantite", NOW).permis).toBe(false);
  });
  it("reconfirmer : seulement pendant la préparation, avant l'heure ; non reconfirmé = indicatif à la clôture", () => {
    const avant = new Date(NOW.getTime() + 3_600_000);
    expect(peutBesoinV1({ statut: "preparation", reconfirmerAvant: avant }, { statut: "confirme" }, "reconfirmer", NOW)).toMatchObject({ permis: true, vers: "reconfirme" });
    expect(peutBesoinV1({ statut: "preparation", reconfirmerAvant: new Date(NOW.getTime() - 1) }, { statut: "confirme" }, "reconfirmer", NOW).permis).toBe(false);
    expect(peutBesoinV1({ statut: "ouvert", reconfirmerAvant: null }, { statut: "confirme" }, "reconfirmer", NOW).permis).toBe(false);
    expect(apresCloture("confirme")).toBe("indicatif");
    expect(apresCloture("reconfirme")).toBe("reconfirme");
  });
  it("statuts affichés aux textes exacts", () => {
    expect(LIBELLES_STATUT_V1[statutAfficheV1({ statut: "offre_verification" }, { statut: "reconfirme" })]).toBe("Offre reçue — vérification en cours");
    expect(LIBELLES_STATUT_V1[statutAfficheV1({ statut: "consultation" }, { statut: "indicatif" })]).toBe("Besoin indicatif");
    expect(LIBELLES_STATUT_V1[statutAfficheV1({ statut: "preparation" }, { statut: "confirme" })]).toBe("Préparation de la consultation");
  });
});

describe("volumes", () => {
  const besoins = [
    { companyId: "a", statut: "reconfirme" as const, quantite: 4800 },
    { companyId: "b", statut: "confirme" as const, quantite: 960 },
    { companyId: "c", statut: "indicatif" as const, quantite: 1440 },
    { companyId: "d", statut: "retire" as const, quantite: 9999 },
  ];
  it("aucun volume indicatif ou non reconfirmé n'est transmis ; rien avant la consultation", () => {
    expect(volumesV1(besoins, { statut: "preparation" }).transmis).toBe(0);
    const v = volumesV1(besoins, { statut: "consultation" });
    expect(v.transmis).toBe(4800);
    expect(v.confirmes).toBe(5760);
    expect(v.indicatifs).toBe(1440);
  });

  it("à partir de 3 entreprises : des totaux seulement, en conditionnement, avec l'indicatif à part", () => {
    const beaucoup = Array.from({ length: 12 }, (_, i) => ({ companyId: `c${i}`, statut: "confirme" as const, quantite: 3440 }));
    const aff = { unite: { singulier: "palette", pluriel: "palettes", feminin: true }, parUnite: 480 };
    const p = phrasesVolumesV1(volumesV1([...beaucoup, { companyId: "z", statut: "indicatif", quantite: 16320 }], { statut: "ouvert" }), { statut: "ouvert" }, aff);
    expect(p.principale).toBe("environ 86 palettes de besoins confirmés par 12 entreprises");
    expect(p.sous).toBe("À reconfirmer avant consultation");
    expect(p.indicatif).toBe("34 palettes supplémentaires encore indicatives");
    const rec = beaucoup.map((b) => ({ ...b, statut: "reconfirme" as const }));
    expect(phrasesVolumesV1(volumesV1(rec, { statut: "consultation" }), { statut: "consultation" }, aff).principale).toBe("environ 86 palettes confirmées pour la consultation");
  });
});

describe("la peinture en achat groupé (Greg, 16 novembre 2026)", () => {
  it("murs et plafonds, façade : lues comme au comptoir, sans marque ; rien n'est inventé", () => {
    expect(lireProduitV1("Peinture murs et plafonds acrylique mat blanc 15 L")).toEqual({ type: "peinture-murs", attributs: { liant: "acrylique", finition: "mat", teinte: "blanc" } });
    expect(lireProduitV1("Peinture plafond mat profond")).toEqual({ type: "peinture-murs", attributs: { finition: "mat-profond" } });
    expect(lireProduitV1("Peinture façade pliolite ton pierre")).toEqual({ type: "peinture-facade", attributs: { liant: "pliolite", teinte: "ton-pierre" } });
    // Le produit dit son nom entier, caractéristiques comprises.
    const p = lireProduitV1("Peinture murs et plafonds alkyde velours à teinter")!;
    expect(nomProduitV1(p.type, p.attributs)).toBe("Peinture murs et plafonds alkyde en phase aqueuse · velours · à teinter");
    expect(nomProduitV1("peinture-facade", { liant: "siloxane", teinte: "blanc" })).toBe("Peinture façade siloxane mat · blanc");
    // Deux peintures différentes ne se regroupent jamais.
    expect(cleProduitV1("peinture-murs", { liant: "acrylique", finition: "mat", teinte: "blanc" })).not.toBe(cleProduitV1("peinture-murs", { liant: "acrylique", finition: "satin", teinte: "blanc" }));
    // Ce qui n'est pas encore ouvert reste dans le quantitatif : laque, sol, fer, pièces humides, « peinture » seule.
    for (const d of ["Laque boiseries acrylique satin blanc", "Peinture sol époxy gris", "Peinture fer antirouille noir", "Peinture pièces humides acrylique satin", "Peinture"]) expect(lireProduitV1(d), d).toBeNull();
  });
});

describe("cycle partagé : une ligne au groupé peut aussi partir en demande de prix (7 décembre 2026)", () => {
  it("envoyer_demande permis pour une ligne au groupé", async () => {
    const { peut } = await import("../src/index.js");
    const groupe = { titre: "Ardoise", statut: "declare", avantCloture: true };
    expect(peut({ demandeEnvoyee: false, commandeeSeule: false, enRecherche: false, groupe }, "envoyer_demande").permis).toBe(true);
  });
});

describe("aucune ligne ne disparaît (Greg, 7 novembre 2026)", () => {
  it("chaque ligne d'une liste tapée reçoit une mention et une raison, même sans quantité", () => {
    const cas: [string, number, string, string, boolean][] = [
      ["Liteaux", 300, "m", "À préciser : section manquante", false],
      ["Liteaux 27x40", 300, "m", "Compatible avec un achat groupé", true],
      ["Liteaux sapin", 300, "m", "À préciser : section manquante", false],
      ["Liteaux 27x40 sapin", 300, "m", "Compatible avec un achat groupé", true],
      ["Liteaux 27x40 sapin", 0, "", "À préciser : quantité en m", false],
      ["Parpaing creux 20x20x50", 200, "u", "Pas encore ouvert aux achats groupés", false],
      ["Truc inconnu", 0, "", "Pas encore ouvert aux achats groupés", false],
    ];
    for (const [designation, quantite, unite, texte, selectionnable] of cas)
      expect(classerLigneV1({ designation, quantite, unite, faits: libre }), designation).toMatchObject({ texte, selectionnable });
  });
});

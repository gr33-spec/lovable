/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026, V5.2 validée) : les règles pures. Tests obligatoires couverts ici :
 * une ligne jamais à la fois en demande individuelle et en achat groupé ; aucun volume indicatif ou non reconfirmé
 * transmis ; produit / date / réception différents = besoin séparé ; classement par lot d'une liste tapée ; famille non
 * autorisée gardée dans le quantitatif ; conversion de conditionnement à confirmer ; modifier ne retire pas.
 */
import { describe, expect, it } from "vitest";
import {
  actionsAFaireV1,
  apresCloture,
  calculOffreV1,
  circuitDeLigne,
  classerLigneV1,
  cleProduitV1,
  differencesV1,
  lireProduitV1,
  lotDeLaLigne,
  LOT_PARENT_V1,
  lotsComprisV1,
  manquesOffreV1,
  nomProduitV1,
  ouvertureV1,
  besoinUrgentV1,
  DELAI_MIN_JOURS,
  peutBesoinV1,
  peutCircuit,
  phraseAPreciser,
  phrasesVolumesV1,
  PHRASE_SOUS_5,
  PHRASE_REGROUPEMENT,
  preparationV1,
  quantiteAvecConversion,
  produitV1,
  PRODUITS_V1,
  uniteDuProduit,
  lireUnite,
  statutAfficheV1,
  suiviRetraitsTardifs,
  transitionV1,
  volumesV1,
  RAISONS_NE_CONVIENT_PAS,
  LIBELLES_STATUT_V1,
  referenceStricte, } from "../src/index.js";

const libre = { demandeEnvoyee: false, commandee: false, enRecherche: false, dansUnAchatGroupe: false };
const NOW = new Date("2026-11-07T10:00:00Z");

describe("les deux circuits sont libres (RÈGLE CHANGÉE, Greg, 7 décembre 2026)", () => {
  it("une ligne au groupé peut aussi partir chez les négoces, et une ligne envoyée aux négoces rejoint le groupé sans question", () => {
    // Avant : « une ligne, un seul circuit » (7 novembre) et la question « Déjà envoyé à tes négoces. Tu veux quand même… ? »
    // (16 novembre). Maintenant : les deux, l'artisan compare et choisit.
    const enDemande = { ...libre, demandeEnvoyee: true };
    expect(circuitDeLigne(enDemande)).toBe("demande_individuelle");
    expect(peutCircuit(enDemande, "rejoindre_achat_groupe")).toEqual({ permis: true });
    const enGroupe = { ...libre, dansUnAchatGroupe: true };
    expect(circuitDeLigne(enGroupe)).toBe("achat_groupe");
    expect(peutCircuit(enGroupe, "envoyer_demande_individuelle", "Ardoise")).toEqual({ permis: true });
    // Restent refusés : une ligne commandée, et un second groupé pour la même ligne.
    expect(peutCircuit({ ...enDemande, commandee: true }, "rejoindre_achat_groupe", "Ardoise").permis).toBe(false);
    expect(peutCircuit({ ...enDemande, commandee: true }, "envoyer_demande_individuelle", "Ardoise").permis).toBe(false);
    expect(peutCircuit(enGroupe, "rejoindre_achat_groupe", "Ardoise").permis).toBe(false);
  });
});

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

describe("conditionnement (RÈGLE CHANGÉE, Greg, 30 novembre 2026 : « une palette d'ardoises n'a pas de taille fixe »)", () => {
  it("ANCIEN SUPPRIMÉ : Mobiiz n'écrit plus aucun conditionnement ; l'ardoise se compte en ardoises, le bois en mètres ou en m²", () => {
    // Avant : « Je compte en palettes » et « palettes de 480 », longueurs de 4 m, bottes, paquets, couronnes de 100 m, pots
    // de 15 L, tous écrits par Mobiiz sans source. Maintenant : l'unité de base du métier ; le négoce dit son conditionnement
    // dans son offre.
    for (const p of PRODUITS_V1) expect(p.conditionnements, p.type).toEqual([]);
    expect(produitV1("ardoise")!.unite).toMatchObject({ code: "piece", pluriel: "ardoises" });
    expect(produitV1("volige")!.unite.code).toBe("m2");
    expect(produitV1("liteau")!.unite.code).toBe("m");
    expect(JSON.stringify(PRODUITS_V1)).not.toMatch(/480|palette/);
    // « 10 palettes » d'ardoise n'est plus converti : à préciser, en ardoises.
    const c = classerLigneV1({ designation: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: 10, unite: "palettes", faits: libre });
    expect(c).toMatchObject({ mention: "a_preciser", texte: "À préciser : quantité en ardoises" });
    expect(uniteDuProduit(produitV1("ardoise")!, "palettes")?.sorte).not.toBe("conditionnement");
    expect(quantiteAvecConversion(produitV1("ardoise")!, 4800, null)).toMatch(/^4\s?800 ardoises$/u);
    expect(quantiteAvecConversion(produitV1("gouttiere")!, 40, null)).toBe("40 m");
  });
});

describe("compatibilité : un achat par produit, zone, réception et période", () => {
  const achat = { cle: "k", departement: "22", reception: "livraison", dateBesoin: new Date("2027-01-20"), statut: "ouvert" as const, ouvertJusquau: new Date("2027-01-02T17:00:00Z") };
  it("identique = compatible (il faut le rejoindre, jamais en ouvrir un second)", () => {
    expect(differencesV1(achat, { cle: "k", departement: "22", reception: "livraison", dateBesoin: new Date("2027-01-27") }, NOW)).toEqual([]);
  });
  it("produit, date ou réception différents ouvrent un besoin séparé", () => {
    expect(differencesV1(achat, { cle: "k2", departement: "22", reception: "livraison", dateBesoin: new Date("2027-01-20") }, NOW)).toEqual(["produit"]);
    expect(differencesV1(achat, { cle: "k", departement: "22", reception: "retrait", dateBesoin: new Date("2027-01-20") }, NOW)).toEqual(["reception"]);
    expect(differencesV1(achat, { cle: "k", departement: "22", reception: "livraison", dateBesoin: new Date("2027-02-10") }, NOW)).toEqual(["date"]);
    expect(differencesV1(achat, { cle: "k", departement: "29", reception: "livraison", dateBesoin: new Date("2027-01-20") }, NOW)).toEqual(["zone"]);
  });
  it("les raisons proposées n'ont plus « Ma zone est différente » (zone = département de l'entreprise)", () => {
    expect(RAISONS_NE_CONVIENT_PAS.map((r) => r.libelle)).not.toContain("Ma zone est différente");
    expect(RAISONS_NE_CONVIENT_PAS).toHaveLength(3);
  });
  // RÈGLE CHANGÉE (Greg, 15 novembre 2026, lot E) : avant, refusée sous 21 jours ; maintenant sous 7 jours seulement.
  it("ouverture : jusqu'à 18 jours avant le besoin ; une date proche s'ouvre 3 jours, dite urgente ; refusée sous 7 jours", () => {
    const o = ouvertureV1(new Date("2027-01-20T00:00:00Z"), NOW);
    expect(o.ok && o.ouvertJusquau.toISOString()).toBe("2027-01-02T17:00:00.000Z");
    const jours = (n: number) => new Date(Math.floor(NOW.getTime() / 86_400_000) * 86_400_000 + n * 86_400_000);
    expect(ouvertureV1(jours(6), NOW)).toMatchObject({ ok: false, message: expect.stringContaining("au moins 7 jours") });
    for (const n of [7, 10, 20]) {
      const proche = ouvertureV1(jours(n), NOW);
      expect(proche.ok && proche.ouvertJusquau.toISOString(), `${n} jours`).toBe(new Date(jours(3).getTime() + 17 * 3_600_000).toISOString());
      expect(besoinUrgentV1(jours(n), NOW)).toBe(true);
    }
    expect(besoinUrgentV1(jours(21), NOW)).toBe(false);
    expect(DELAI_MIN_JOURS).toBe(7);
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
  it("préparation : 72 h par défaut, 24 h à 5 jours, rappel 24 h avant", () => {
    const p = preparationV1(NOW);
    expect(p.ok && (p.reconfirmerAvant.getTime() - NOW.getTime()) / 3_600_000).toBe(72);
    expect(p.ok && (p.reconfirmerAvant.getTime() - p.rappelLe.getTime()) / 3_600_000).toBe(24);
    expect(preparationV1(NOW, 12).ok).toBe(false);
    expect(preparationV1(NOW, 121).ok).toBe(false);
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
  // RÈGLE CHANGÉE (Greg, 15 novembre 2026, lot H) : avant, rien sous 5 entreprises ; maintenant dès la première.
  it("RÈGLE CHANGÉE (Greg, 16 novembre 2026) : sous 3 entreprises, « Groupé en cours » à la place du volume ; à 3, le total", () => {
    const aff1 = { unite: { singulier: "pièce", pluriel: "pièces", feminin: true }, parUnite: 1 };
    const seul = volumesV1([{ companyId: "a", statut: "confirme", quantite: 1000 }], { statut: "ouvert" });
    expect(seul).toMatchObject({ entreprises: 1, confirmes: 1000, visibles: false });
    expect(phrasesVolumesV1(seul, { statut: "ouvert" }, aff1)).toEqual({ principale: "Groupé en cours", sous: "1 entreprise pour l'instant. Le volume s'affiche à partir de 3.", indicatif: null });
    // À deux, le total laisserait deviner la quantité de l'autre : toujours rien, pas même l'indicatif.
    const deux = volumesV1([{ companyId: "a", statut: "confirme", quantite: 1000 }, { companyId: "b", statut: "confirme", quantite: 400 }, { companyId: "c", statut: "indicatif", quantite: 50 }], { statut: "ouvert" });
    expect(JSON.stringify(phrasesVolumesV1(deux, { statut: "ouvert" }, aff1))).not.toMatch(/1 000|1 400|400|50 /);
    expect(phrasesVolumesV1(deux, { statut: "ouvert" }, aff1).principale).toBe(PHRASE_REGROUPEMENT);
    const trois = volumesV1([{ companyId: "a", statut: "confirme", quantite: 1000 }, { companyId: "b", statut: "confirme", quantite: 400 }, { companyId: "c", statut: "confirme", quantite: 600 }], { statut: "ouvert" });
    expect(phrasesVolumesV1(trois, { statut: "ouvert" }, aff1).principale).toBe("2 000 pièces de besoins confirmés par 3 entreprises");
    expect(phrasesVolumesV1(volumesV1(besoins, { statut: "ouvert" }), { statut: "ouvert" }, { unite: { singulier: "palette", pluriel: "palettes", feminin: true }, parUnite: 480 }).principale).not.toBe(PHRASE_SOUS_5);
    // Personne encore : la phrase d'avant.
    expect(phrasesVolumesV1(volumesV1([], { statut: "ouvert" }), { statut: "ouvert" }, aff1).principale).toBe("Aucune quantité confirmée pour le moment.");
  });

  it("à partir de 3 entreprises : des totaux seulement, en conditionnement, avec l'indicatif à part", () => {
    const beaucoup = Array.from({ length: 12 }, (_, i) => ({ companyId: `c${i}`, statut: "confirme" as const, quantite: 3440 }));
    const aff = { unite: { singulier: "palette", pluriel: "palettes", feminin: true }, parUnite: 480 };
    const p = phrasesVolumesV1(volumesV1([...beaucoup, { companyId: "z", statut: "indicatif", quantite: 16320 }], { statut: "ouvert" }), { statut: "ouvert" }, aff);
    expect(p.principale).toBe("86 palettes de besoins confirmés par 12 entreprises");
    expect(p.sous).toBe("À reconfirmer avant consultation");
    expect(p.indicatif).toBe("34 palettes supplémentaires encore indicatives");
    const rec = beaucoup.map((b) => ({ ...b, statut: "reconfirme" as const }));
    expect(phrasesVolumesV1(volumesV1(rec, { statut: "consultation" }), { statut: "consultation" }, aff).principale).toBe("86 palettes confirmées pour la consultation");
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

  it("une ligne de peinture incomplète est « à préciser » ; complète et libre, elle se coche ; litres ou pots", () => {
    expect(classerLigneV1({ designation: "Peinture murs et plafonds acrylique", quantite: 60, unite: "L", faits: libre })).toMatchObject({ lot: "peinture", selectionnable: false, mention: "a_preciser" });
    const complete = classerLigneV1({ designation: "Peinture murs et plafonds acrylique mat blanc", quantite: 12, unite: "pots", faits: libre });
    // Règle changée (30 novembre 2026) : le pot de 15 L n'est plus proposé ; la peinture se compte en litres.
    expect(complete).toMatchObject({ lot: "peinture", selectionnable: false, mention: "a_preciser" });
    expect(classerLigneV1({ designation: "Peinture murs et plafonds acrylique mat blanc", quantite: 180, unite: "L", faits: libre })).toMatchObject({ lot: "peinture", selectionnable: true });
    const produit = produitV1("peinture-murs")!;
    expect(uniteDuProduit(produit, "L")).toEqual({ sorte: "reference" });
    expect(uniteDuProduit(produit, "pots")?.sorte).not.toBe("conditionnement");
    // Les mots de l'artisan se lisent toujours (« pots de 15 L »), sans que Mobiiz en tire une conversion.
    expect(lireUnite("pots de 15 L")).toEqual({ code: "pot", contenu: 15 });
  });
});

describe("offre et suivi", () => {
  it("calcul de la V4 : 4 800 × 0,98 € = 4 704,00 € + 45 € = 4 749,00 € HT ; TVA 949,80 € ; 5 698,80 € TTC", () => {
    const c = calculOffreV1(4800, { prixUnitaireHt: 0.98, livraisonHt: 45, tvaPct: 20 });
    expect(c).toMatchObject({ produits: 4704, ht: 4749, tva: 949.8, ttc: 5698.8 });
    expect(c.lignes).toEqual(["4 800 × 0,98 € = 4 704,00 €", "4 704,00 € + 45,00 € = 4 749,00 € HT", "TVA 20 % 949,80 €", "5 698,80 € TTC"]);
  });
  it("une offre incomplète reste en vérification", () => {
    expect(manquesOffreV1({ fournisseur: "Négoce de l'Armor", prixUnitaireHt: 0.98, livraisonHt: 45, tvaPct: 20, delai: "10 jours", lieu: null, paiement: "30 jours", validite: "72 h", annulation: " " })).toEqual(["lieu de livraison ou de retrait", "conditions d'annulation"]);
  });
  it("retraits tardifs : rappel à 3, puis vérification manuelle, jamais de suspension", () => {
    expect(suiviRetraitsTardifs(2)).toBe("aucun");
    expect(suiviRetraitsTardifs(3)).toBe("rappel");
    expect(suiviRetraitsTardifs(5)).toBe("verification_manuelle");
  });
  it("À faire : reconfirmer et examiner une offre, par échéance", () => {
    const a = actionsAFaireV1(
      [
        { id: "1", nom: "Ardoise", quantite: "10 palettes", statut: "confirme", achat: { statut: "preparation", reconfirmerAvant: new Date("2026-11-09T17:00:00Z"), offreAvant: null } },
        { id: "2", nom: "Crochets", quantite: "950 pièces", statut: "reconfirme", achat: { statut: "offre_a_examiner", reconfirmerAvant: null, offreAvant: new Date("2026-11-08T17:00:00Z") } },
        { id: "3", nom: "Retiré", quantite: "1", statut: "retire", achat: { statut: "preparation", reconfirmerAvant: null, offreAvant: null } },
      ],
      NOW,
    );
    expect(a.map((x) => x.cle)).toEqual(["ag-offre:2", "ag-reconfirmer:1"]);
  });
});

describe("cycle partagé : une ligne au groupé peut aussi partir en demande de prix (7 décembre 2026)", () => {
  it("envoyer_demande permis pour une ligne au groupé", async () => {
    const { peut } = await import("../src/index.js");
    const groupe = { titre: "Ardoise", statut: "declare", avantCloture: true };
    expect(peut({ demandeEnvoyee: false, commandeeSeule: false, enRecherche: false, groupe }, "envoyer_demande").permis).toBe(true);
  });
});

describe("unités écrites par le moteur de liste", () => {
  it("« longueurs de 4 m » : le contenu écrit se convertit en mètres ; aucun conditionnement supposé par Mobiiz", async () => {
    const { lireUnite, codeUnite } = await import("../src/index.js");
    expect(lireUnite("longueurs de 4 m")).toEqual({ code: "longueur", contenu: 4 });
    expect(lireUnite("couronnes de 100 m")).toEqual({ code: "couronne", contenu: 100 });
    expect(codeUnite("ml")).toBe("m");
    const c = classerLigneV1({ designation: "Gouttière zinc dév. 33", quantite: 10, unite: "longueurs de 4 m", faits: libre });
    // Le contenu écrit dans l'unité de la liste se convertit (10 × 4 m = 40 m) : ce sont ses mots, pas une taille supposée.
    expect(c).toMatchObject({ mention: "recommande", quantite: { valeur: 40, unite: "m", conditionnement: null } });
    expect(classerLigneV1({ designation: "Gouttière zinc dév. 33", quantite: 40, unite: "m", faits: libre })).toMatchObject({ mention: "recommande", quantite: { valeur: 40, unite: "m", conditionnement: null } });
    // Sans contenu écrit, ou dans une autre unité : rien n'est supposé.
    expect(classerLigneV1({ designation: "Gouttière zinc dév. 33", quantite: 10, unite: "longueurs", faits: libre }).mention).toBe("a_preciser");
    expect(classerLigneV1({ designation: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: 10, unite: "palettes", faits: libre }).mention).toBe("a_preciser");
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

  it("recette du 13 novembre 2026 (G7) : l'arrondi au centime est commercial, et le prix unitaire garde ses décimales", () => {
    expect(calculOffreV1(7, { prixUnitaireHt: 1.275, livraisonHt: 0, tvaPct: 20 })).toMatchObject({ produits: 8.93, ht: 8.93, tva: 1.79, ttc: 10.72 });
    expect(calculOffreV1(1, { prixUnitaireHt: 1.005, livraisonHt: 0, tvaPct: 20 }).produits).toBe(1.01);
    expect(calculOffreV1(3, { prixUnitaireHt: 0.335, livraisonHt: 0, tvaPct: 20 }).lignes[0]).toBe("3 × 0,335 € = 1,01 €");
    expect(calculOffreV1(4800, { prixUnitaireHt: 0.98, livraisonHt: 45, tvaPct: 20 }).lignes[0]).toBe("4 800 × 0,98 € = 4 704,00 €");
  });
});

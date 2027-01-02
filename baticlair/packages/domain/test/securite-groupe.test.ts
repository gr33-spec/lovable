// ACHATS GROUPÉS : SÉCURITÉ (Greg, 18 décembre 2026). Code SMS, e-mails jetables, nom Sirene, quantités inhabituelles.
import { describe, expect, it } from "vitest";
import { emailJetable, equivalentLisible, nomsCorrespondent, portableE164, quantiteInhabituelle, telephoneMasque, texteCodeSms } from "../src/index.js";

describe("code SMS", () => {
  it("portable français seulement, masqué à l'écran ; texte court avec la ligne de remplissage automatique", () => {
    expect(portableE164("06 12 34 56 78")).toBe("+33612345678");
    expect(portableE164("+33 7 12 34 56 78")).toBe("+33712345678");
    expect(portableE164("02 96 00 00 00")).toBeNull();
    expect(telephoneMasque("0612345678")).toBe("06 •• •• •• 78");
    const t = texteCodeSms("123456", "groupe", "test.mobiiz.fr");
    expect(t).toContain("ton code pour valider ton achat groupé est 123456");
    expect(t.split("\n").at(-1)).toBe("@test.mobiiz.fr #123456");
  });
});

describe("e-mail jetable", () => {
  it("les domaines connus sont refusés, une adresse d'entreprise passe", () => {
    expect(emailJetable("toto@yopmail.com")).toBe(true);
    expect(emailJetable("x@mailinator.com")).toBe(true);
    expect(emailJetable("contact@toitures-dupont.fr")).toBe(false);
    expect(emailJetable("artisan@gmail.com")).toBe(false);
  });
});

describe("nom Sirene", () => {
  it("tolère majuscules, accents, formes juridiques et abréviations ; refuse un autre nom", () => {
    expect(nomsCorrespondent("Toitures Dupont", ["SARL TOITURES DUPONT"])).toBe(true);
    expect(nomsCorrespondent("Dupont Couverture", ["DUPONT COUV"])).toBe(true);
    expect(nomsCorrespondent("Le Gall Zinguerie", ["ETS LE GALL"])).toBe(true);
    expect(nomsCorrespondent("Jean Dupont", [null, "DUPONT JEAN"])).toBe(true);
    expect(nomsCorrespondent("Bâti Armor", ["BATI ARMOR SAS"])).toBe(true);
    expect(nomsCorrespondent("Couverture Martin", ["BOULANGERIE DURAND"])).toBe(false);
    expect(nomsCorrespondent("Toitures Dupont", [])).toBe(true);
  });
});

describe("quantités inhabituelles : jamais un refus", () => {
  it("au-delà de 3 000 m² (la plus petite surface de la fourchette), ou plus de 3 fois le quantitatif", () => {
    const ardoise = { type: "ardoise", attributs: { format: "32x22" } };
    // 2 500 ardoises : 53 à 70 m² ; rien d'inhabituel.
    expect(quantiteInhabituelle({ ...ardoise, quantite: 2500, seuilM2: 3000 }).inhabituelle).toBe(false);
    expect(equivalentLisible("ardoise", { format: "32x22" }, 2500)).toBe("≈ 53 à 70 m² de toiture");
    // 150 000 ardoises : au moins 3 199 m².
    expect(quantiteInhabituelle({ ...ardoise, quantite: 150000, seuilM2: 3000 })).toMatchObject({ inhabituelle: true, raisons: ["seuil"] });
    // 30 000 au lieu de 3 000 calculées : 10 fois le quantitatif.
    expect(quantiteInhabituelle({ ...ardoise, quantite: 30000, seuilM2: 3000, quantiteQuantitatif: 3000 })).toMatchObject({ inhabituelle: true, raisons: ["quantitatif"], rapport: 10 });
    expect(quantiteInhabituelle({ type: "volige", attributs: {}, quantite: 3200, seuilM2: 3000 }).raisons).toEqual(["seuil"]);
    // Un format absent du tableau : pas d'équivalent inventé.
    expect(equivalentLisible("ardoise", { format: "50x25" }, 2500)).toBeNull();
    expect(quantiteInhabituelle({ type: "ardoise", attributs: { format: "50x25" }, quantite: 1e6, seuilM2: 3000 }).inhabituelle).toBe(false);
  });
});

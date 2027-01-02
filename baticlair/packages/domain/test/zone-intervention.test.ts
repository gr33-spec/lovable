/**
 * LA ZONE D'INTERVENTION EN CHOIX SIMPLES (Greg, 7 décembre 2026) : « Autour de ma ville » (rayon 10 à 50 km, 30 par
 * défaut) ou « Par départements » ; l'ancien texte libre repris à la lecture, jamais réécrit.
 */
import { describe, expect, it } from "vitest";
import { departementsDeLAncienneZone, phraseZone, zoneAEnregistrer, zoneEffective, type ZoneEnregistree } from "../src/page-entreprise/index.js";

const RIEN: ZoneEnregistree = { zoneMode: null, zoneVille: null, zoneCodePostal: null, zoneRayonKm: null, zoneDepartements: null };

describe("la zone d'intervention", () => {
  it("ce que dit le site, dans les deux choix", () => {
    expect(phraseZone({ mode: "ville", ville: "Ploubazlanec", codePostal: "22620", rayonKm: 30 })).toEqual({ phrase: "Intervient dans un rayon de 30 km autour de Ploubazlanec", court: "30 km autour de Ploubazlanec" });
    expect(phraseZone({ mode: "departements", departements: ["22", "29"] })!.phrase).toBe("Intervient en Côtes-d'Armor et Finistère");
    expect(phraseZone({ mode: "departements", departements: ["22", "29", "56"] })!.phrase).toBe("Intervient en Côtes-d'Armor, Finistère et Morbihan");
    expect(phraseZone(null)).toBeNull();
  });

  it("par défaut : la ville du profil et 30 km ; un rayon inconnu revient à 30", () => {
    expect(zoneEffective(RIEN, null, "Ploubazlanec")).toEqual({ mode: "ville", ville: "Ploubazlanec", codePostal: null, rayonKm: 30 });
    expect(zoneEffective({ ...RIEN, zoneMode: "ville", zoneVille: "Paimpol", zoneRayonKm: 15 }, null, "Ploubazlanec")).toMatchObject({ ville: "Paimpol", rayonKm: 30 });
    expect(zoneEffective(RIEN, null, null)).toBeNull();
  });

  it("l'ancien texte : un texte qui ne nomme que des départements est converti ; sinon la ville du profil avec 30 km", () => {
    expect(departementsDeLAncienneZone("Côtes-d'Armor et Finistère")).toEqual(["22", "29"]);
    expect(departementsDeLAncienneZone("22, 29, 56")).toEqual(["22", "29", "56"]);
    expect(departementsDeLAncienneZone("Cotes d'Armor (22)")).toEqual(["22"]);
    expect(departementsDeLAncienneZone("dans le Morbihan")).toEqual(["56"]);
    expect(departementsDeLAncienneZone("Lannion et alentours")).toBeNull();
    expect(departementsDeLAncienneZone("Finistère et Lannion")).toBeNull();
    expect(zoneEffective(RIEN, "Finistère, Morbihan", "Ploubazlanec")).toEqual({ mode: "departements", departements: ["29", "56"] });
    expect(zoneEffective(RIEN, "PLOUBAZLANEC et alentours", "Paimpol")).toEqual({ mode: "ville", ville: "Paimpol", codePostal: null, rayonKm: 30 });
    // Une zone choisie l'emporte toujours sur l'ancien texte.
    expect(zoneEffective({ ...RIEN, zoneMode: "departements", zoneDepartements: ["35"] }, "Finistère", "Paimpol")).toEqual({ mode: "departements", departements: ["35"] });
  });

  it("à l'enregistrement : un choix efface l'autre ; un département inconnu ou en double est écarté", () => {
    expect(zoneAEnregistrer({ mode: "ville", ville: " Paimpol ", codePostal: "22500", rayonKm: 20 })).toEqual({ zoneMode: "ville", zoneVille: "Paimpol", zoneCodePostal: "22500", zoneRayonKm: 20, zoneDepartements: [] });
    expect(zoneAEnregistrer({ mode: "departements", departements: ["22", "22", "99x"] })).toEqual({ zoneMode: "departements", zoneVille: null, zoneCodePostal: null, zoneRayonKm: null, zoneDepartements: ["22"] });
  });
});

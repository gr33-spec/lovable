import { describe, expect, it } from "vitest";
import { artisansReels, emailCanonique, estUnArtisanDuGroupe, nombreDArtisans, reponseDeMonNegoce, volumeArrondi, type ArtisanDuGroupe } from "../src/index.js";

/** QUI COMPTE DANS UN GROUPÉ (Greg, 26 décembre 2026) : 3 artisans distincts, un négoce n'en est jamais un. */
const compte = (companyId: string, o: Partial<ArtisanDuGroupe> = {}): ArtisanDuGroupe => ({ companyId, siret: null, telephone: null, personnes: [`p-${companyId}`], emails: [`${companyId}@example.fr`], ...o });
const combien = (xs: ArtisanDuGroupe[], tests: string[] = []) => nombreDArtisans(artisansReels(xs, tests));

describe("une même personne ou une même entreprise ne compte qu'une fois", () => {
  it("trois inconnus font trois ; deux établissements de la même entreprise font un", () => {
    expect(combien([compte("a"), compte("b"), compte("c")])).toBe(3);
    expect(combien([compte("a", { siret: "11122233300011" }), compte("b", { siret: "111 222 333 00029" }), compte("c")])).toBe(2);
  });
  it("la même personne, le même portable vérifié ou la même boîte e-mail : un seul artisan", () => {
    expect(combien([compte("a", { personnes: ["u1"] }), compte("b", { personnes: ["u1"] })])).toBe(1);
    expect(combien([compte("a", { telephone: "+33612345678" }), compte("b", { telephone: "06 12 34 56 78" })])).toBe(1);
    expect(combien([compte("a", { emails: ["Jean.Martin@gmail.com"] }), compte("b", { emails: ["jeanmartin+2@googlemail.com"] })])).toBe(1);
    expect(emailCanonique(" Jean+chantier@Toits.fr ")).toBe("jean@toits.fr");
  });
  it("de proche en proche : A et B par le téléphone, B et C par l'entreprise", () => {
    expect(combien([compte("a", { telephone: "0612345678" }), compte("c", { siret: "11122233300011" }), compte("b", { telephone: "0612345678", siret: "11122233300011" })])).toBe(1);
  });
  it("le SIRET fictif du site de test ne rapproche personne", () => {
    const xs = ["a", "b", "c"].map((id) => compte(id, { siret: "73282932000074" }));
    expect(combien(xs)).toBe(1);
    expect(combien(xs, ["73282932000074"])).toBe(3);
  });
});

describe("un négoce consulté ne peut pas être un artisan du groupe", () => {
  const artisans = [compte("a", { siret: "11122233300011", emails: ["jean@toitures-martin.fr"] }), compte("b", { emails: ["paul@gmail.com"] })];
  it("même e-mail, même domaine d'entreprise, même SIRET", () => {
    expect(estUnArtisanDuGroupe({ email: "PAUL@gmail.com" }, artisans)).toBe(true);
    expect(estUnArtisanDuGroupe({ email: "devis@toitures-martin.fr" }, artisans)).toBe(true);
    expect(estUnArtisanDuGroupe({ email: "x@y.fr", siret: "11122233300029" }, artisans)).toBe(true);
  });
  it("une messagerie grand public commune ne suffit pas", () => {
    expect(estUnArtisanDuGroupe({ email: "negoce@gmail.com" }, artisans)).toBe(false);
    expect(estUnArtisanDuGroupe({ email: "devis@negoce-breizh.fr", siret: "99988877700011" }, artisans)).toBe(false);
  });
});

describe("la réponse d'un de ses négoces, même partielle", () => {
  const livraison = { fraisParLivraisonHt: 50, francoAPartirDeHt: null, retraitPossible: true, conditions: "" };
  const besoin = (referenceId: string, libelle: string) => ({ referenceId, libelle, quantiteComparee: 2, uniteComparaison: "mille", reception: "livraison", lieu: "Lannion (22300)" });
  const ligne = (referenceId: string, prixUnitaireHt: number | null) => ({ referenceId, prixUnitaireHt, conditionnement: "", disponibilite: "stock" as const, delaiJours: null });
  const base = { nom: "Négoce Breizh", applicableIndividuellement: true, validiteJusquau: "2027-02-01", livraison };
  it("tout est chiffré : pas partielle", () => {
    expect(reponseDeMonNegoce({ ...base, lignes: [ligne("a", 900)] }, [besoin("a", "Ardoise")])).toMatchObject({ partielle: false, manques: [], offre: { totalHt: 1850 } });
  });
  it("un prix manque : partielle, ce qui est chiffré reste visible, jamais un 0 à la place", () => {
    const r = reponseDeMonNegoce({ ...base, lignes: [ligne("a", 900), ligne("b", null)] }, [besoin("a", "Ardoise"), besoin("b", "Volige")]);
    expect(r).toMatchObject({ partielle: true, manques: ["Prix manquant : Volige"] });
    expect(r.offre!.lignes.map((l) => l.libelle)).toEqual(["Ardoise"]);
  });
  it("la livraison n'est pas chiffrée, ou rien ne l'est : partielle", () => {
    expect(reponseDeMonNegoce({ ...base, livraison: { ...livraison, fraisParLivraisonHt: null }, lignes: [ligne("a", 900)] }, [besoin("a", "Ardoise")])).toMatchObject({ partielle: true, manques: ["Livraison à voir avec lui"] });
    expect(reponseDeMonNegoce({ ...base, lignes: [] }, [besoin("a", "Ardoise")])).toMatchObject({ partielle: true, offre: null });
  });
});

it("le volume montré aux artisans est arrondi à deux chiffres : l'arrivée d'un petit besoin ne se lit pas", () => {
  expect([0, 7, 45, 140, 6720, 12_480, 13_600].map(volumeArrondi)).toEqual([0, 7, 45, 140, 6700, 12_000, 14_000]);
});

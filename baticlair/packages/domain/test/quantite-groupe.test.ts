// LA QUANTITÉ D'UN ACHAT GROUPÉ (recette du 25 décembre 2026) : un seul lecteur de nombre, un seul contrôle, et ce que
// lit le négoce en clair.
import { describe, expect, it } from "vitest";
import {
  PHRASE_GROUPE_EN_BREF,
  etapesExplication,
  fautesDeReference,
  lieuxUnifies,
  lireNombreFr,
  offrePersonnelle,
  nombreEnClair,
  phraseReportSansNegoce,
  quantiteDemandeeEnClair,
  suiviSession,
  verdictQuantiteGroupe,
  type SessionSuivie,
} from "../src/index.js";

const ardoise = { code: "piece", singulier: "ardoise", pluriel: "ardoises" };
const metre = { code: "m", singulier: "m", pluriel: "m" };

describe("le lecteur de nombre", () => {
  it("« 1.000 » et « 1 000 » font 1000, jamais 1", () => {
    expect(lireNombreFr("1.000")).toBe(1000);
    expect(lireNombreFr("1 000")).toBe(1000);
    expect(lireNombreFr("1\u202f000")).toBe(1000);
    expect(lireNombreFr("10.053")).toBe(10053);
    expect(lireNombreFr("1.000,50")).toBe(1000.5);
  });
  it("la virgule et le point décimal", () => {
    expect(lireNombreFr("12,5")).toBe(12.5);
    expect(lireNombreFr("12.5")).toBe(12.5);
    expect(lireNombreFr("0,0001")).toBe(0.0001);
  });
  it("ce qui n'est pas un nombre n'est rien", () => {
    for (const s of ["", "abc", "-5", "1e9", "1,2,3", "1.2.3"]) expect(lireNombreFr(s)).toBeNull();
  });
});

describe("le contrôle de la quantité", () => {
  it("ce qui se compte : un entier d'au moins 1", () => {
    expect(verdictQuantiteGroupe(2500, ardoise).ok).toBe(true);
    expect(verdictQuantiteGroupe(0.0001, ardoise)).toMatchObject({ ok: false, raison: "nulle", phrase: "Il faut au moins 1 ardoise." });
    expect(verdictQuantiteGroupe(0, ardoise).ok).toBe(false);
    expect(verdictQuantiteGroupe(12.5, ardoise)).toMatchObject({ ok: false, raison: "entier", phrase: "Écris un nombre entier d'ardoises, sans virgule." });
  });
  it("ce qui se mesure : positif, 2 décimales au plus", () => {
    expect(verdictQuantiteGroupe(12.5, metre).ok).toBe(true);
    expect(verdictQuantiteGroupe(0.07, metre).ok).toBe(true);
    expect(verdictQuantiteGroupe(0.0001, metre)).toMatchObject({ ok: false, raison: "decimales" });
    expect(verdictQuantiteGroupe(0, metre)).toMatchObject({ ok: false, raison: "nulle" });
  });
  it("trop grande ou illisible : une phrase claire", () => {
    expect(verdictQuantiteGroupe(1e9, ardoise)).toMatchObject({ ok: false, raison: "trop_grande", phrase: "Quantité trop grande : vérifie le nombre." });
    expect(verdictQuantiteGroupe(null, ardoise)).toMatchObject({ ok: false, raison: "vide", phrase: "Écris ta quantité en chiffres." });
    expect(verdictQuantiteGroupe(Number.NaN, metre).ok).toBe(false);
  });
});

describe("ce que lit le négoce", () => {
  it("« 10 053 ardoises », jamais « 10,053 (le mille) »", () => {
    expect(nombreEnClair(10053)).toBe("10 053");
    const texte = quantiteDemandeeEnClair({ type: "ardoise", quantite: 10.053, uniteComparaison: "mille" });
    expect(texte).toBe("10 053 ardoises");
  });
});

describe("assez d'artisans, aucun négoce", () => {
  const consultee: SessionSuivie = {
    statut: "consultation",
    clotureLe: new Date("2026-12-17T17:00:00Z"),
    consultationLe: new Date("2026-12-17T17:05:00Z"),
    reponsesAvant: new Date("2026-12-22T17:00:00Z"),
    negocesConsultes: 0,
    offresRecues: 0,
    offreRecue: false,
    commandeLe: null,
    artisans: 2,
    minimum: 2,
  };
  it("jamais « Devis attendus » quand personne n'est consulté", () => {
    const r = suiviSession(consultee, new Date("2026-12-18T09:00:00Z"));
    expect(r.prochaine).not.toMatch(/Devis attendus/);
    expect(r.prochaine).toBe("Aucun négoce à consulter pour cette session : invite tes négoces pour le prochain groupé.");
    expect(r.etapes.find((e) => e.cle === "envoye")!.detail).toBe("Aucun négoce à consulter");
  });
  it("la phrase du report dit la date du prochain groupé", () => {
    expect(phraseReportSansNegoce(new Date("2027-01-04T17:00:00Z"))).toMatch(/^Aucun négoce à consulter cette fois : invite tes négoces, ta part passe à l'envoi du .*4 janv/);
  });
});

describe("les textes du groupé", () => {
  it("gratuit, anonyme, et ce qui se passe à l'envoi", () => {
    const e = etapesExplication({ minimum: 3, delaiJoursOuvres: 3 });
    const tout = e.map((x) => `${x.titre} ${x.phrase}`).join(" ");
    expect(tout).toContain("C'est gratuit");
    expect(tout).toContain("Les autres artisans ne voient jamais ton nom ni ta quantité");
    expect(tout).toContain("Le jour de l'envoi, Mobiiz envoie la demande groupée à tes négoces");
    expect(tout).not.toMatch(/cl[oô]tur|session/i);
    expect(tout).toContain("la meilleure offre du groupe");
    expect(tout).not.toMatch(/n'en retient qu'un seul/);
    expect(PHRASE_GROUPE_EN_BREF).toMatch(/Gratuit et anonyme/);
  });
});

describe("le catalogue du groupé", () => {
  it("une référence sans aucune caractéristique est refusée ; avec son format, elle passe", () => {
    expect(fautesDeReference({ type: "ardoise", attributs: {}, uniteComparaison: "mille", libelle: "Ardoise" }).join(" ")).toMatch(/Choisis au moins une caractéristique/);
    expect(fautesDeReference({ type: "ardoise", attributs: { format: "32x22" }, uniteComparaison: "mille", libelle: "Ardoise 32 × 22" })).toEqual([]);
  });
});

describe("deux écritures du même lieu (rejeu du 25 décembre 2026)", () => {
  const ligne = { referenceId: "r32", prixUnitaireHt: 1, conditionnement: "", disponibilite: "stock" as const, delaiJours: null };
  const livraison = { fraisParLivraisonHt: null, fraisParCodePostal: { "29000": 60, "22500": 40 }, francoAPartirDeHt: null, retraitPossible: true, conditions: "" };
  const besoin = (lieu: string) => ({ referenceId: "r32", libelle: "Ardoise", quantiteComparee: 500, uniteComparaison: "piece", reception: "livraison", lieu });
  it("l'élision : « d'ardoises », « de rouleaux »", () => {
    expect(verdictQuantiteGroupe(12.5, { code: "piece", singulier: "ardoise", pluriel: "ardoises" }).phrase).toBe("Écris un nombre entier d'ardoises, sans virgule.");
    expect(verdictQuantiteGroupe(1.5, { code: "rouleau", singulier: "rouleau", pluriel: "rouleaux" }).phrase).toBe("Écris un nombre entier de rouleaux, sans virgule.");
  });
  it("« Quimper (29000) » et « 29000 » : un seul lieu, celui qui dit la commune", () => {
    const u = lieuxUnifies(["Quimper (29000)", "29000", " quimper (29000) "]);
    expect(u("29000")).toBe("Quimper (29000)");
    expect(u("Quimper (29000)")).toBe("Quimper (29000)");
  });
  it("deux communes du même code : on ne devine pas, le code seul reste à part", () => {
    const u = lieuxUnifies(["Paimpol (22500)", "Kerfot (22500)", "22500"]);
    expect(u("22500")).toBe("22500");
    expect(lieuxUnifies(["22500"])("22500")).toBe("22500");
  });
  it("l'offre : une seule livraison pour les deux écritures, facturée une fois ; deux vrais lieux restent deux livraisons", () => {
    const o = offrePersonnelle({ lignes: [ligne], livraison }, [besoin("Quimper (29000)"), besoin("29000")])!;
    expect(o.livraisons).toEqual([{ lieu: "Quimper (29000)", fraisHt: 60 }]);
    expect(o.livraisonHt).toBe(60);
    const deux = offrePersonnelle({ lignes: [ligne], livraison }, [besoin("Quimper (29000)"), besoin("Paimpol (22500)")])!;
    expect(deux.livraisons).toHaveLength(2);
    expect(deux.livraisonHt).toBe(100);
  });
});

/**
 * LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026 : textes validés, au plus 2 « s'ajoute » par session, e-mail = récapitulatif du
 * jour à 7 h 30). Règles contre le harcèlement : une par jour, heures calmes, pas le dimanche.
 */
import { describe, expect, it } from "vitest";
import {
  aParis,
  articleCourt,
  CANAUX_GROUPE_DEFAUT,
  choisirDuJour,
  chronoCloture,
  emailDuJour,
  encoreUtile,
  heurePermise,
  lendemainPermis,
  lireCanauxGroupe,
  REGLAGES_ALERTES_DEFAUT,
  LIGNES_REGLAGES_GROUPE,
  peutRecevoirAjout,
  prochainCreneau,
  rappelDu,
  texteAlerteGroupe,
} from "../src/index.js";

// Mercredi 16 décembre 2026, 10 h à Paris (9 h UTC, heure d'hiver).
const MERCREDI_10H = new Date("2026-12-16T09:00:00Z");
const CLOTURE = new Date("2026-12-20T17:00:00Z");
const D = { departement: "22", famille: "Ardoise", article: "Ardoise 32 × 22 · Espagne · 1er choix", metier: "roofing", cloture: CLOTURE };

// RÈGLE CHANGÉE (Greg, 27 décembre 2026) : trois moments (ajouté, envoyé, prix reçus) et le rappel de la veille. Les
// textes « Groupé ouvert » et « vient de s'ajouter » restent lisibles (anciennes alertes en base), mais plus rien ne les pose.
describe("les textes, mot pour mot", () => {
  it("envoyé, rappel de la veille, prix reçus", () => {
    expect(texteAlerteGroupe("ouverture", D, MERCREDI_10H)).toEqual({ titre: "Groupé ouvert dans le 22", texte: "Ardoise 32 × 22 : clôture le 20 décembre. Ajoute tes quantités." });
    expect(texteAlerteGroupe("ajout", { ...D, cloture: new Date("2026-12-21T17:00:00Z") }, MERCREDI_10H)).toEqual({ titre: "Un couvreur du 22 vient de s'ajouter", texte: "Ardoise 32 × 22. Toi aussi ? Clôture dans 5 j." });
    expect(texteAlerteGroupe("depart", { ...D, artisans: 2 }, MERCREDI_10H)).toEqual({ titre: "C'est envoyé aux négoces", texte: "Groupé ardoise : 2 couvreurs. Tes prix arrivent sous quelques jours." });
    expect(texteAlerteGroupe("rappel", D, MERCREDI_10H)).toEqual({ titre: "Le groupé part demain", texte: "Ardoise 32 × 22 est dans ta liste : un toucher pour l'ajouter avant l'envoi du 20 décembre." });
    expect(texteAlerteGroupe("offre", D, MERCREDI_10H)).toEqual({ titre: "Tes prix sont arrivés", texte: "Groupé ardoise : regarde tes prix et décide." });
  });
  it("jamais un nom ni un volume ; un métier sans mot dit « artisan » ; « de volige »", () => {
    expect(texteAlerteGroupe("ajout", { ...D, metier: "inconnu" }, MERCREDI_10H).titre).toBe("Un artisan du 22 vient de s'ajouter");
    expect(texteAlerteGroupe("rappel", { ...D, article: "Volige 18 × 200" }, MERCREDI_10H).texte).toMatch(/^Volige 18 × 200 est dans ta liste : un toucher pour l'ajouter/);
    expect(articleCourt("Ardoise naturelle · 32 × 22 · Espagne")).toBe("Ardoise 32 × 22");
  });
  it("le chrono de la vignette", () => {
    expect(chronoCloture(new Date(MERCREDI_10H.getTime() + (4 * 24 + 6) * 3_600_000), MERCREDI_10H)).toBe("4 j 6 h");
    expect(chronoCloture(new Date(MERCREDI_10H.getTime() + 5 * 3_600_000 + 12 * 60_000), MERCREDI_10H)).toBe("5 h 12 min");
    expect(chronoCloture(MERCREDI_10H, MERCREDI_10H)).toBe("Envoyé");
  });
});

describe("heures calmes : rien entre 20 h et 7 h 30, rien le dimanche", () => {
  it("dans la journée, tout de suite", () => {
    expect(heurePermise(MERCREDI_10H)).toBe(true);
    expect(prochainCreneau(MERCREDI_10H)).toEqual(MERCREDI_10H);
  });
  it("la nuit : 7 h 30 ; samedi soir et dimanche : lundi 7 h 30 ; heure d'été comprise", () => {
    expect(prochainCreneau(new Date("2026-12-16T21:00:00Z"))).toEqual(new Date("2026-12-17T06:30:00Z"));
    expect(prochainCreneau(new Date("2026-12-17T05:00:00Z"))).toEqual(new Date("2026-12-17T06:30:00Z"));
    expect(prochainCreneau(new Date("2026-12-19T19:30:00Z"))).toEqual(new Date("2026-12-21T06:30:00Z"));
    expect(prochainCreneau(new Date("2026-12-20T12:00:00Z"))).toEqual(new Date("2026-12-21T06:30:00Z"));
    expect(aParis("2026-07-08", 7 * 60 + 30)).toEqual(new Date("2026-07-08T05:30:00Z"));
    expect(lendemainPermis(new Date("2026-12-19T10:00:00Z"))).toEqual(new Date("2026-12-21T06:30:00Z"));
  });
});

describe("une alerte par jour, la plus utile d'abord", () => {
  it("deux le même jour : la plus utile part, l'offre attend le lendemain, le reste est perdu", () => {
    expect(choisirDuJour([{ id: "a", type: "ajout" }, { id: "o", type: "ouverture" }], false)).toEqual({ envoyer: "o", reporter: [], jeter: ["a"] });
    expect(choisirDuJour([{ id: "r", type: "rappel" }, { id: "f", type: "offre" }], false)).toEqual({ envoyer: "f", reporter: [], jeter: ["r"] });
    expect(choisirDuJour([{ id: "f", type: "offre" }, { id: "d", type: "depart" }], true)).toEqual({ envoyer: null, reporter: ["f"], jeter: ["d"] });
  });
  it("« s'ajoute » : deux par session au plus, et seulement aux artisans venus depuis 60 jours", () => {
    const venu = new Date(MERCREDI_10H.getTime() - 10 * 86_400_000);
    expect(peutRecevoirAjout({ ajoutsDejaRecusDansLaSession: 1, derniereVisite: venu, maintenant: MERCREDI_10H })).toBe(true);
    expect(peutRecevoirAjout({ ajoutsDejaRecusDansLaSession: 2, derniereVisite: venu, maintenant: MERCREDI_10H })).toBe(false);
    expect(peutRecevoirAjout({ ajoutsDejaRecusDansLaSession: 0, derniereVisite: new Date(MERCREDI_10H.getTime() - 61 * 86_400_000), maintenant: MERCREDI_10H })).toBe(false);
  });
  it("une alerte d'une session close entre-temps est jetée ; le rappel tombe entre 24 et 48 h", () => {
    expect(encoreUtile("ouverture", { statut: "consultation", clotureLe: CLOTURE }, MERCREDI_10H)).toBe(false);
    expect(encoreUtile("offre", { statut: "transmise", clotureLe: CLOTURE }, MERCREDI_10H)).toBe(true);
    expect(rappelDu(new Date(MERCREDI_10H.getTime() + 30 * 3_600_000), MERCREDI_10H)).toBe(true);
    expect(rappelDu(new Date(MERCREDI_10H.getTime() + 50 * 3_600_000), MERCREDI_10H)).toBe(false);
  });
});

describe("les réglages et l'e-mail du jour", () => {
  it("par défaut les trois alertes sont allumées ; pas d'e-mail pour « envoyé » ; les prix restent dans l'appli ; les deux alertes retirées sont éteintes", () => {
    expect(LIGNES_REGLAGES_GROUPE.map((l) => l.type)).toEqual(["depart", "rappel", "offre"]);
    expect(CANAUX_GROUPE_DEFAUT.depart).toEqual({ telephone: true, appli: true, email: false });
    expect(CANAUX_GROUPE_DEFAUT.ajout).toEqual({ telephone: false, appli: false, email: false });
    expect(CANAUX_GROUPE_DEFAUT.ouverture).toEqual({ telephone: false, appli: false, email: false });
    expect(lireCanauxGroupe({ offre: { appli: false, email: false }, depart: { email: true }, rappel: { telephone: false }, ouverture: { telephone: true } })).toMatchObject({
      offre: { appli: true, email: false },
      depart: { email: false },
      rappel: { telephone: false, appli: true, email: true },
      ouverture: { telephone: false },
    });
    expect(lireCanauxGroupe("n'importe quoi")).toEqual(CANAUX_GROUPE_DEFAUT);
    // La copie de missions.ts (qui n'importe rien) reste la même.
    expect(REGLAGES_ALERTES_DEFAUT.groupeCanaux).toEqual(CANAUX_GROUPE_DEFAUT);
  });
  it("« Ton groupé du jour », un bouton « Voir le groupé »", () => {
    const m = emailDuJour([{ titre: "Ton offre est arrivée", texte: "Groupé ardoise : regarde le prix et décide.", href: "/achats-groupes/besoins/x" }], (h) => `https://test.mobiiz.fr${h}`);
    expect(m.objet).toBe("Ton groupé du jour");
    expect(m.texte).toContain("Groupé ardoise : regarde le prix et décide.");
    expect(m.bouton).toEqual({ libelle: "Voir le groupé", url: "https://test.mobiiz.fr/achats-groupes/besoins/x" });
  });
});

import { chantierDe } from "../src/groupe/groupe-simple.js";
describe("D'où vient la part (Greg, 27 décembre 2026)", () => {
  it("dit la commune du chantier, jamais autre chose", () => {
    expect(chantierDe(["Paimpol (22500)"])).toBe("Chantier de Paimpol");
    expect(chantierDe(["Saint-Lô (50000)"])).toBe("Chantier de Saint-Lô");
    expect(chantierDe(["Yffiniac (22120)"])).toBe("Chantier d'Yffiniac");
    expect(chantierDe(["Le Faouët (56320)"])).toBe("Chantier du Faouët");
    expect(chantierDe(["22500"])).toBe("Chantier du 22500");
    expect(chantierDe(["Paimpol (22500)", "Lannion (22300)", "Paimpol (22500)"])).toBe("Chantiers de Paimpol et de Lannion");
    expect(chantierDe([])).toBe("Chantier");
  });
});

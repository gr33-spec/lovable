// ACHATS GROUPÉS : COMPRENDRE ET SUIVRE (Greg, 15 décembre 2026). Compte à rebours, suivi façon colis, phrases.
import { describe, expect, it } from "vitest";
import { etapesExplication, reboursCloture, suiviSession, type SessionSuivie } from "../src/index.js";

const base: SessionSuivie = {
  statut: "ouverte",
  clotureLe: new Date("2026-12-17T17:00:00Z"),
  consultationLe: null,
  reponsesAvant: null,
  negocesConsultes: 0,
  offresRecues: 0,
  offreRecue: false,
  commandeLe: null,
  artisans: 1,
  minimum: 2,
};

describe("compte à rebours", () => {
  it("jours et heures, puis heures et minutes le dernier jour, rien une fois passé", () => {
    expect(reboursCloture(new Date("2026-12-17T17:00:00Z"), new Date("2026-12-15T13:00:00Z"))).toBe("Clôture dans 2 j 4 h");
    expect(reboursCloture(new Date("2026-12-17T17:00:00Z"), new Date("2026-12-17T11:48:00Z"))).toBe("Clôture dans 5 h 12 min");
    expect(reboursCloture(new Date("2026-12-17T17:00:00Z"), new Date("2026-12-17T18:00:00Z"))).toBeNull();
  });
});

describe("suivi façon colis", () => {
  it("ouvert : le rebours et ce qui manque", () => {
    const r = suiviSession(base, new Date("2026-12-15T13:00:00Z"));
    expect(r.enCours).toBe("Ouvert");
    expect(r.prochaine).toBe("Clôture dans 2 j 4 h. Il faut encore 1 artisan pour que le groupé parte.");
  });
  it("clôture passée mais pas encore traitée : jamais « Envoyé » à tort", () => {
    const r = suiviSession(base, new Date("2026-12-17T17:02:00Z"));
    expect(r.enCours).toBe("Clôture en cours");
    expect(r.etapes.find((e) => e.cle === "envoye")!.etat).toBe("a_venir");
  });
  it("envoyé : la date, le nombre de négoces, les devis attendus, les offres « 2 sur 3 »", () => {
    const s = { ...base, statut: "consultation", consultationLe: new Date("2026-12-17T17:05:00Z"), reponsesAvant: new Date("2026-12-22T17:00:00Z"), negocesConsultes: 3, offresRecues: 2, artisans: 2 };
    const r = suiviSession(s, new Date("2026-12-18T09:00:00Z"));
    expect(r.etapes.find((e) => e.cle === "envoye")!.detail).toMatch(/3 négoces$/);
    expect(r.etapes.find((e) => e.cle === "offres")!.detail).toBe("2 sur 3");
    expect(r.prochaine).toBe("Devis attendus d'ici mardi 18 h.");
  });
  it("les 4 étapes disent les vraies valeurs (minimum, délai)", () => {
    const e = etapesExplication({ minimum: 3, delaiJoursOuvres: 3 });
    expect(e).toHaveLength(4);
    expect(e[1]!.phrase).toContain("au moins 3 artisans différents");
    expect(e[2]!.phrase).toContain("3 jours ouvrés");
    expect(e.map((x) => x.phrase).join(" ")).not.toMatch(/72 h/);
  });
});

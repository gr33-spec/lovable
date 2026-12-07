import { describe, expect, it } from "vitest";
import { dansNJoursAParis, jourAParis, joursAParis } from "../src/index.js";

/** Greg, 7 décembre 2026 : « Groupé du 22 décembre » disait « dans 16 jours » le 7 ; c'est 15. */
describe("les jours à Paris", () => {
  // La clôture d'une session : 22 décembre à 23 h 59, heure de Paris (22 h 59 UTC l'hiver).
  const cloture = new Date("2026-12-22T22:59:00Z");
  it("le 7 décembre, à toute heure, le groupé du 22 décembre est dans 15 jours", () => {
    for (const h of ["2026-12-06T23:30:00Z", "2026-12-07T08:00:00Z", "2026-12-07T15:00:00Z", "2026-12-07T22:30:00Z"]) expect(dansNJoursAParis(cloture, new Date(h))).toBe("dans 15 jours");
  });
  it("aujourd'hui et demain, à Paris (pas dans le fuseau de l'appareil)", () => {
    expect(dansNJoursAParis(cloture, new Date("2026-12-22T21:00:00Z"))).toBe("aujourd'hui");
    expect(dansNJoursAParis(cloture, new Date("2026-12-21T23:30:00Z"))).toBe("aujourd'hui"); // 0 h 30 le 22 à Paris
    expect(dansNJoursAParis(cloture, new Date("2026-12-21T12:00:00Z"))).toBe("demain");
    expect(joursAParis(cloture, new Date("2026-12-24T12:00:00Z"))).toBe(-2);
  });
  it("une date « AAAA-MM-JJ » est prise telle quelle ; l'heure d'été est comptée", () => {
    expect(jourAParis("2026-12-22")).toBe("2026-12-22");
    expect(jourAParis(new Date("2026-07-01T22:30:00Z"))).toBe("2026-07-02");
    expect(joursAParis("2026-03-30", new Date("2026-03-28T12:00:00Z"))).toBe(2);
  });
});

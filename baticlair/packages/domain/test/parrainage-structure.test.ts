import { describe, expect, it } from "vitest";
import {
  ALPHABET_INVITATION,
  codeGardeValable,
  codeInvitationDe,
  codeInvitationValide,
  DUREE_CODE_GARDE_MS,
  phraseRecompense,
  programmeParrainageOuvert,
  REGLAGE_PARRAINAGE_DEFAUT,
  reglageParrainageLu,
  validerReglageParrainage,
  type ReglageParrainage,
} from "../src/index.js";

/** LE PARRAINAGE, LA STRUCTURE SEULE (Greg, 29 novembre 2026). */
describe("parrainage : la structure, programme fermé par défaut", () => {
  it("un code tiré au hasard est toujours un code valable", () => {
    for (let i = 0; i < 200; i++) {
      const o = new Uint8Array(10).map(() => Math.floor(Math.random() * 256));
      expect(codeInvitationValide(codeInvitationDe(o))).toBe(true);
    }
    expect(() => codeInvitationDe(new Uint8Array(4))).toThrow();
    // Le même alphabet que les codes d'invitation : chaque lettre peut sortir.
    expect(new Set(Array.from({ length: 32 }, (_, i) => codeInvitationDe(new Uint8Array(10).fill(i))[0])).size).toBe(ALPHABET_INVITATION.length);
    for (let i = 0; i < 32; i++) expect(codeInvitationDe(new Uint8Array(10).fill(i))[0]).toBe(ALPHABET_INVITATION[i]);
  });

  it("le code d'un lien cliqué reste valable 30 jours sur l'appareil, puis il est oublié", () => {
    const le = Date.parse("2026-12-01T10:00:00Z");
    const garde = JSON.stringify({ code: "abcdefghij", le });
    expect(codeGardeValable(garde, le + 29 * 86_400_000)).toBe("abcdefghij");
    expect(codeGardeValable(garde, le + DUREE_CODE_GARDE_MS + 1)).toBeNull();
    expect(codeGardeValable(JSON.stringify({ code: "ABCDEFGHIJ", le }), le)).toBe("abcdefghij");
    // Abîmé, faux, sans date, daté dans le futur : rien.
    for (const brut of [null, "", "abcdefghij", "{", JSON.stringify({ code: "abc", le }), JSON.stringify({ code: "abcdefghij" }), JSON.stringify({ code: "abcdefghij", le: le + 86_400_000 })]) {
      expect(codeGardeValable(brut, le)).toBeNull();
    }
  });

  it("sans réglage, ou avec un réglage abîmé, le programme est FERMÉ", () => {
    expect(REGLAGE_PARRAINAGE_DEFAUT.ouvert).toBe(false);
    expect(programmeParrainageOuvert(reglageParrainageLu(null))).toBe(false);
    expect(programmeParrainageOuvert(reglageParrainageLu({ ouvert: true }))).toBe(false);
    expect(programmeParrainageOuvert(null)).toBe(false);
  });

  it("la structure permet les deux récompenses : mois offerts ou argent (prime, pourcentage)", () => {
    const base = REGLAGE_PARRAINAGE_DEFAUT;
    const mois = validerReglageParrainage({ ...base, ouvert: true, recompense: { ...base.recompense, type: "mois_offerts", valeur: 2 } });
    const prime = validerReglageParrainage({ ...base, recompense: { type: "prime", valeur: 49.9, duree: "une_fois", abonnements: "annuel" } });
    const pct = validerReglageParrainage({ ...base, recompense: { type: "pourcentage", valeur: 20, duree: "12_mois", abonnements: "les_deux" } });
    expect([mois.ok, prime.ok, pct.ok]).toEqual([true, true, true]);
    if (mois.ok) expect(phraseRecompense(mois.reglage)).toBe("2 mois offerts au parrain, une fois, pour un abonnement mensuel ou annuel.");
    if (prime.ok) expect(phraseRecompense(prime.reglage)).toBe("Une prime de 49,90 € HT au parrain, une fois, pour un abonnement annuel.");
    if (pct.ok) expect(phraseRecompense(pct.reglage)).toBe("20 % du montant HT payé par le filleul, pendant 12 mois, pour un abonnement mensuel ou annuel.");
  });

  it("30 % à vie est écarté : aucune durée « à vie », 30 % au plus", () => {
    const base = REGLAGE_PARRAINAGE_DEFAUT;
    const aVie = validerReglageParrainage({ ...base, recompense: { type: "pourcentage", valeur: 30, duree: "a_vie", abonnements: "les_deux" } });
    expect(aVie).toMatchObject({ ok: false });
    if (!aVie.ok) expect(aVie.fautes.join(" ")).toMatch(/jamais à vie/);
    expect(validerReglageParrainage({ ...base, recompense: { type: "pourcentage", valeur: 31, duree: "12_mois", abonnements: "les_deux" } }).ok).toBe(false);
    // Mois offerts et prime : une seule fois.
    expect(validerReglageParrainage({ ...base, recompense: { type: "prime", valeur: 20, duree: "24_mois", abonnements: "annuel" } }).ok).toBe(false);
  });

  it("chaque champ refusé a sa phrase", () => {
    const v = validerReglageParrainage({ ouvert: "oui", recompense: { type: "virement" }, conditions: {} });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.fautes.length).toBeGreaterThanOrEqual(7);
    const r: ReglageParrainage = { ...REGLAGE_PARRAINAGE_DEFAUT, conditions: { ...REGLAGE_PARRAINAGE_DEFAUT.conditions, delaiJours: 1.5 } };
    expect(validerReglageParrainage(r).ok).toBe(false);
  });
});

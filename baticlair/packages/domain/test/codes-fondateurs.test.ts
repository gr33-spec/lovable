import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ALPHABET_CODE_FONDATEUR, codeFondateurLu, DUREE_CODE_FONDATEUR_DEFAUT, DUREES_CODE_FONDATEUR, estDureeCodeFondateur, finPeriodeOfferte, genererCodeFondateur, messageCodeFondateur, phraseCodeFondateur } from "../src/abonnement/codes-fondateurs.js";

/** CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026). */
describe("codes fondateurs", () => {
  it("un code court, lisible, sans caractère ambigu (0/O, 1/I/L), tiré sans biais", () => {
    expect(ALPHABET_CODE_FONDATEUR).not.toMatch(/[01OIL]/);
    const vus = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const c = genererCodeFondateur((n) => randomBytes(n));
      expect(c).toMatch(/^MBZ-[2-9A-HJKMNP-Z]{6}$/);
      vus.add(c);
    }
    // 890 millions de codes : deux tirages égaux sur 2 000 arrivent une fois sur 450 (vu en CI le 26 décembre 2026) ; un tirage biaisé
    // en donnerait des dizaines. (En base, un code déjà pris est retiré au sort.)
    expect(vus.size).toBeGreaterThanOrEqual(1997);
    // Un tirage qui ne donnerait que des octets trop grands n'est jamais pris (rejet), puis un octet utile suffit.
    let appel = 0;
    const c = genererCodeFondateur((n) => (appel++ === 0 ? new Uint8Array(n).fill(255) : new Uint8Array(n).fill(0)));
    expect(c).toBe("MBZ-222222");
  });

  it("un code tapé à la main est remis au propre ; tout le reste est refusé sans chercher en base", () => {
    expect(codeFondateurLu("mbz-7k4qw2")).toBe("MBZ-7K4QW2");
    expect(codeFondateurLu(" 7K4 QW2 ")).toBe("MBZ-7K4QW2");
    expect(codeFondateurLu("MBZ7K4QW2")).toBe("MBZ-7K4QW2");
    expect(codeFondateurLu("FONDATEUR")).toBeNull();
    expect(codeFondateurLu("MBZ-7K4Q")).toBeNull();
    expect(codeFondateurLu("MBZ-0K4QW2")).toBeNull();
    expect(codeFondateurLu(42)).toBeNull();
  });

  it("1, 3, 6 ou 12 mois ; 3 d'office ; le message et la phrase disent la bonne durée et le prix de lancement", () => {
    expect(DUREES_CODE_FONDATEUR).toEqual([1, 3, 6, 12]);
    expect(DUREE_CODE_FONDATEUR_DEFAUT).toBe(3);
    expect(estDureeCodeFondateur(12)).toBe(true);
    expect(estDureeCodeFondateur(24)).toBe(false);
    expect(phraseCodeFondateur(3)).toBe("3 mois offerts, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif");
    expect(messageCodeFondateur({ code: "MBZ-7K4QW2", mois: 12, lien: "https://mobiiz.fr/code/MBZ-7K4QW2" })).toBe(
      "Salut ! Comme promis, voici ton code pour Mobiiz : MBZ-7K4QW2. Il t'offre 12 mois de Mobiiz Pro, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif. Il suffit de cliquer ici : https://mobiiz.fr/code/MBZ-7K4QW2. Merci de faire partie des premiers ! Greg",
    );
  });

  it("la fin de la période offerte : même jour X mois plus tard, fin de mois tenue", () => {
    expect(finPeriodeOfferte(new Date("2026-12-10T08:00:00Z"), 3).toISOString()).toBe("2027-03-10T08:00:00.000Z");
    expect(finPeriodeOfferte(new Date("2027-01-31T08:00:00Z"), 1).toISOString()).toBe("2027-02-28T08:00:00.000Z");
    expect(finPeriodeOfferte(new Date("2026-12-10T08:00:00Z"), 12).toISOString()).toBe("2027-12-10T08:00:00.000Z");
  });
});

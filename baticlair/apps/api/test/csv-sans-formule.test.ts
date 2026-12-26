import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { celluleCsv, ligneCsv, sansFormule } from "../src/platform/csv/csv.js";
import { ObservatoireService } from "../src/modules/recentrage/application/observatoire.service.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * AUCUNE FORMULE DE TABLEUR DANS UN EXPORT CSV (recette de nuit, 25 décembre 2026, faille n° 5 de l'attaquant) : un
 * artisan nommait une ligne « =HYPERLINK(…) », l'export de l'admin rendait une cellule qui commençait par « = », et
 * Excel l'exécutait. Règle : toute cellule de texte qui commence par = + - @ tabulation ou retour chariot prend une
 * apostrophe devant ; un vrai nombre passe tel quel.
 */
describe("les cellules d'un export CSV", () => {
  it("les six débuts de formule sont neutralisés", () => {
    for (const debut of ["=", "+", "-", "@", "\t", "\r"]) {
      expect(sansFormule(`${debut}SOMME(A1:A9)`)).toBe(`'${debut}SOMME(A1:A9)`);
      expect(celluleCsv(`${debut}x`, true).startsWith(`"'${debut}`)).toBe(true);
    }
    expect(sansFormule("Ardoise 32x22")).toBe("Ardoise 32x22");
    expect(sansFormule("a=b")).toBe("a=b");
  });

  it("un vrai nombre reste un nombre, un texte garde ses guillemets doublés", () => {
    expect(ligneCsv(["2026-12", "couverture", -3.5, null, 12])).toBe("2026-12;couverture;-3.5;;12");
    expect(ligneCsv(['=HYPERLINK("http://evil.example";"clic")', "@cmd", "-3,5"])).toBe(`"'=HYPERLINK(""http://evil.example"";""clic"")";'@cmd;'-3,5`);
    expect(celluleCsv("ligne\rcoupée")).toBe('"ligne\rcoupée"');
  });
});

describe("l'export de l'observatoire (admin)", () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
  });

  it("une ligne nommée comme une formule sort inoffensive", async () => {
    const le = new Date("2026-12-25T10:00:00Z");
    const base = { prixUnitaireHt: 1, quantite: 1, departement: "14", region: "Normandie", le, type: "perso", statut: "propose" };
    await ctx.prisma.observationPrix.createMany({
      data: [
        { ...base, article: '=hyperlink("http://evil.example","clic")', libelle: '=HYPERLINK("http://evil.example","clic")', unite: "@SUM(1+1)", source: "s1" },
        { ...base, article: "+cmd|' /c calc'!a0", libelle: "-2+3", unite: "\t=1+1", palier: "\r=1+1", source: "s2" },
      ],
    });
    const csv = await new ObservatoireService(ctx.prisma, () => le).csv();
    const cellules = csv.split("\n").slice(1).flatMap((l) => l.split(";"));
    // Aucune cellule, guillemet ouvrant retiré, ne commence par un début de formule.
    for (const c of cellules) expect(c.replace(/^"/, "")).not.toMatch(/^[=+\-@\t\r]/);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""clic"")"`);
    expect(csv).toContain(`"'@SUM(1+1)"`);
  });
});

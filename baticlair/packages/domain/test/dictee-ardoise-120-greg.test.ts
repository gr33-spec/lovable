import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOFING_REFERENTIAL, calculerLaFiche, ficheDeLaDictee, fenetreDuCouvreur, lesMentionsAbsorbees } from "../src/index.js";

/**
 * Test réel de Greg sur iPhone (19 décembre 2026), dictée d'ardoise de 120 m² : « Ardoises · m² » et « Crochets d'ardoise »
 * deux fois dans « À valider », alors que les ardoises et les crochets étaient déjà calculés. Une mention de la dictée qui
 * redit un article calculé est absorbée par lui. Aussi : le texte du « camion » ne revient jamais ; « fenêtre » seule devient
 * « fenêtre de toit » chez un couvreur.
 */
const DICTEES = [
  `Couverture ardoise 32×22, 120 m²\nArdoises naturelles Espagne 1er choix\nCrochets d'ardoise inox\nChantier à Paimpol`,
  `Ardoises 32×22 120 m²\nArdoises m²\nCrochets d'ardoise\nCrochets d'ardoise inox\nChantier à Paimpol`,
  `120 m² d'ardoise 32x22 à Paimpol avec les crochets inox, ardoise d'Espagne`,
];

describe("dictée d'ardoise de 120 m² : aucune mention en double", () => {
  for (const d of DICTEES)
    it(d.split("\n")[0]!, () => {
      const e = calculerLaFiche(ROOFING_REFERENTIAL, ficheDeLaDictee(ROOFING_REFERENTIAL, d), { demanderLaCommune: true });
      const lignes = [...e.purchase.toBuy, ...e.purchase.toQuote] as unknown as { label: string; state?: string }[];
      const ardoises = lignes.filter((l) => /^ardoises/i.test(l.label));
      expect(ardoises).toHaveLength(1);
      expect(ardoises[0]!.state).toBe("ready");
      const crochets = lignes.filter((l) => /^crochets d'ardoise/i.test(l.label));
      expect(crochets.map((c) => c.label).sort()).toEqual([expect.stringMatching(/à agrafe/), expect.stringMatching(/à pointe/)]);
      for (const c of crochets) {
        expect(c.state).toBe("ready");
        expect(JSON.stringify(c)).toMatch(/boîtes? de 500/);
      }
      expect(e.purchase.questions.some((q) => q.key.startsWith("duplicate:"))).toBe(false);
      expect(lignes.some((l) => /m²|camion/.test(JSON.stringify(l).match(/"reason":"[^"]*"/)?.[0] ?? ""))).toBe(false);
    });

  it("l'origine dite (Espagne) passe sur les ardoises, la qualité n'est plus demandée", () => {
    const e = calculerLaFiche(ROOFING_REFERENTIAL, ficheDeLaDictee(ROOFING_REFERENTIAL, DICTEES[0]!), { demanderLaCommune: true });
    expect(e.purchase.toBuy.find((l) => /^ardoises/i.test(l.label))!.label).toMatch(/Espagne 1er choix/);
    expect(e.purchase.questions.map((q) => q.key)).not.toContain("engine:param:qualite_ardoise");
  });

  it("une ligne qui ne redit pas l'article reste la sienne", () => {
    expect(lesMentionsAbsorbees(["Couverture ardoise 32×22, 120 m²", "Écran sous-toiture", "Faîtage zinc"])).toEqual(["Couverture ardoise 32×22, 120 m²", "Écran sous-toiture", "Faîtage zinc"]);
    expect(lesMentionsAbsorbees(["Couverture ardoise 32×22, 120 m²", "Crochets d'ardoise", "Crochets d'ardoise inox"])).toEqual(["Couverture ardoise 32×22, 120 m², crochets d'ardoise inox"]);
  });
});

describe("le texte du camion ne revient jamais", () => {
  const fichiers = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(f) ? [p] : []; });
  it("ni dans le moteur, ni dans le serveur, ni dans le site", () => {
    const racine = join(__dirname, "..", "..", "..");
    const src = [join(racine, "packages/domain/src"), join(racine, "apps/api/src"), join(racine, "apps/web/src")].flatMap(fichiers);
    const avec = src.filter((f) => /ne se charge pas dans un camion|Le fournisseur proposera pour cette mesure/.test(readFileSync(f, "utf8")));
    expect(avec).toEqual([]);
  });
});

describe("fenêtre de toit, jamais « fenêtre » seule", () => {
  it("chez un couvreur", () => {
    expect(fenetreDuCouvreur("Tu veux poser la fenêtre ?")).toBe("Tu veux poser la fenêtre de toit ?");
    expect(fenetreDuCouvreur("Fenêtres posées ensemble")).toBe("Fenêtres de toit posées ensemble");
    expect(fenetreDuCouvreur("Raccord de la fenêtre de toit")).toBe("Raccord de la fenêtre de toit");
    expect(fenetreDuCouvreur("Une porte-fenêtre")).toBe("Une porte-fenêtre");
  });
});

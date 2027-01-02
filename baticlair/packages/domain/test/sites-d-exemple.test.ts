import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { photoDefautDe, PRESENTATIONS_EXEMPLE, presentationExemple, REALISATIONS_EXEMPLE, realisationsExemple } from "../src/page-entreprise/index.js";

/**
 * SITES D'EXEMPLE (Greg, 29 novembre 2026 : « le site est déjà rempli, beau et propre ») : des chantiers et une
 * présentation d'exemple dans l'aperçu, marqués « Exemple » ; jamais publiés (le serveur ne les connaît pas).
 */
describe("sites d'exemple", () => {
  it("un couvreur voit trois chantiers en ardoise, marqués exemple, et sa photo d'accueil est une longère en ardoise sans crédit", () => {
    const x = realisationsExemple(["roofing"]);
    expect(x).toHaveLength(3);
    expect(x.every((r) => r.exemple && r.photos.length === 1 && r.id.startsWith("exemple:"))).toBe(true);
    expect(x.map((r) => r.titre).join(" ")).toMatch(/ardoise/);
    expect(photoDefautDe(null, ["roofing"])).toMatchObject({ nom: "Longère bretonne en ardoise", credit: null });
  });

  it("chaque exemple a ses quatre fichiers ; deux ou trois par métier ; un métier sans exemple n'en montre aucun", () => {
    for (const e of REALISATIONS_EXEMPLE) for (const f of [`${e.id}.webp`, `${e.id}.avif`, `${e.id}-800.webp`, `${e.id}-800.avif`]) expect(existsSync(new URL(`../../../apps/web/public/site/exemples/${f}`, import.meta.url)), f).toBe(true);
    const parMetier = new Map<string, number>();
    for (const e of REALISATIONS_EXEMPLE) parMetier.set(e.metier, (parMetier.get(e.metier) ?? 0) + 1);
    for (const [m, n] of parMetier) expect(n, m).toBeGreaterThanOrEqual(2);
    expect(realisationsExemple(["hvac"])).toEqual([]);
  });

  it("la présentation d'exemple prend la ville, ou s'en passe ; une par métier qui a des chantiers d'exemple", () => {
    expect(presentationExemple(["roofing"], "Lannion")).toMatch(/^Couvreur à Lannion, nous refaisons/);
    expect(presentationExemple(["roofing"], null)).toMatch(/^Couvreur, nous refaisons/);
    expect(presentationExemple(["hvac"], "Lannion")).toBeNull();
    for (const m of new Set(REALISATIONS_EXEMPLE.map((e) => e.metier))) expect(PRESENTATIONS_EXEMPLE[m], m).toBeTruthy();
  });
});

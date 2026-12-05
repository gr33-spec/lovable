import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { referentialFor, SUGGESTIONS_DITES, SUGGESTIONS_KEY, type EngineAnswer } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, reponseConforme, type TourDuCerveau } from "../src/cerveau/cerveau.js";
import { vueDeLaFiche } from "../src/fiche-chantier/fiche-de-chantier.js";

/**
 * Faux couvreur D46, passage 12 (5 décembre 2026) : « mets-moi aussi les contre-liteaux, l'écran, les pointes et les clous ».
 * Les cases dites dans la discussion sont gardées à part (`suggestions:dites`) : elles valent des cases cochées, la carte
 * « Suggestions » ne propose plus que les autres, et y répondre ne les efface jamais.
 */
const ref = referentialFor("roofing")!;
const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f);
const devis = (plus: Record<string, EngineAnswer> = {}) => {
  const d = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
  return ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, { "param:longueur_crochet": { value: "11", unit: "cm" }, "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" }, ...plus });
};
function jouer(tour: TourDuCerveau, appels: unknown[]) {
  for (const entree of appels) tour = executerOutil(ref, tour, "modifier_fiche", entree, calc).tour;
  return tour;
}
const PHRASE = { modifications: [{ type: "mots", element: "ligne 2", mots: "Ardoises naturelles 32x22" }, { type: "ajouter", texte: "contre-liteaux, écran sous toiture, pointes et clous pour la couverture ardoise" }] };

describe("faux couvreur D46, passage 12", () => {
  it("« pointes et clous pour la couverture ardoise » coche les quatre cases, jamais une ligne « Clous pour la couverture ardoise »", { timeout: 60000 }, () => {
    const t = jouer(nouveauTour(devis()), [PHRASE]);
    expect(String(t.fiche.donnees[SUGGESTIONS_DITES]).split(",").sort()).toEqual(["couverture-ardoises-crochet/clou", "couverture-ardoises-crochet/contre_liteau", "couverture-ardoises-crochet/ecran", "couverture-ardoises-crochet/pointe"]);
    expect(t.fiche.lecture.lignes.some((l) => l.dite)).toBe(false);
    const e = calc(t.fiche);
    const noms = e.purchase.toBuy.map((b) => b.label);
    expect(noms.some((n) => /^Pointes/.test(n))).toBe(true);
    expect(noms.some((n) => /^Contre-liteaux/.test(n))).toBe(true);
    expect(noms.some((n) => /^Écran/.test(n))).toBe(true);
    // La carte « Suggestions » ne propose plus ce qui a été dit.
    expect((e.suggestions ?? []).map((s) => s.key)).not.toContain("couverture-ardoises-crochet/pointe");
  });

  it("« clous d'ardoise » dit sans quantité coche la case (ses questions suivent), jamais une ligne rangée sur la couverture", { timeout: 60000 }, () => {
    const t = jouer(nouveauTour(devis()), [{ modifications: [{ type: "element", mots: "clous d'ardoise" }] }]);
    expect(t.fiche.donnees[SUGGESTIONS_DITES]).toBe("couverture-ardoises-crochet/clou");
    expect(t.fiche.lecture.lignes.some((l) => /^ia/.test(l.ref))).toBe(false);
  });

  it("répondre à la carte « Suggestions » n'efface jamais les cases dites ; les 3 kg de clous dits restent sur la liste", { timeout: 60000 }, () => {
    const t = jouer(nouveauTour(devis()), [PHRASE]);
    const fiche = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:longueur_rives": { value: "28", unit: "m" }, [SUGGESTIONS_KEY]: "gouttiere/crochet" } };
    const clous = calc(fiche).purchase.toBuy.find((b) => /^Clous d'ardoise galva/.test(b.label))!;
    expect(clous).toBeDefined();
    const t2 = jouer({ ...t, fiche }, [{ modifications: [{ type: "quantite_article", article: clous.key, quantite: "3", unite: "kg" }] }]);
    const liste = calc(t2.fiche).purchase.toBuy;
    expect(liste.some((b) => /^Pointes/.test(b.label))).toBe(true);
    expect(liste.some((b) => /^Crochets de gouttière/.test(b.label))).toBe(true);
    expect(liste.find((b) => b.key === clous.key)?.quantity).toMatch(/^3 kg/);
  });

  it("D46-r15 : contre-liteaux et écran ajoutés avec des valeurs à confirmer : ni quantités récapitulées, ni « Ta liste est prête »", { timeout: 60000 }, () => {
    const base = nouveauTour(devis({ "param:qualite_ardoise": { value: "1", unit: "u" } }));
    const avant = { vue: vueDeLaFiche(ref, base.fiche, calc(base.fiche)), purchase: calc(base.fiche).purchase };
    const t = jouer(nouveauTour(base.fiche, "mets aussi les contre-liteaux et l'écran sous-toiture"), [{ modifications: [{ type: "ajouter", texte: "contre-liteaux et écran sous-toiture" }] }]);
    const p = calc(t.fiche).purchase;
    const anciennes = (k: string) => new Set((avant.purchase.toBuy.find((a) => a.key === k)?.rules ?? []).map((r) => r.key));
    expect(p.toBuy.some((b) => [...(b.toConfirm ?? []), ...(b.rules ?? []).filter((r) => r.key.startsWith("defaut:"))].some((r) => !anciennes(b.key).has(r.key)))).toBe(true);
    const r = reponseConforme("C'est noté. Ta liste est prête.", t, p, "mets aussi les contre-liteaux et l'écran sous-toiture", avant);
    expect(r, r).not.toMatch(/Dans ta liste|Ta liste est prête/);
    if (p.questions.length === 0) expect(r, r).toMatch(/Confirme juste en dessous les valeurs prises par défaut/);
  });
});

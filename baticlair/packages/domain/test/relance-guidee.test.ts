import { describe, expect, it } from "vitest";
import { relanceGuidee, relancesALaSuite } from "../src/cerveau/relance-guidee.js";
import { calculerLaFiche, ficheDeLaDictee, vueDeLaFiche } from "../src/fiche-chantier/fiche-de-chantier.js";
import { referentialFor } from "../src/referential/index.js";

/**
 * L10 et L11 de la passe du 24 décembre 2026 : l'artisan répond à côté (« il fait beau ») ou « je sais pas » ; la même
 * question revenait mot pour mot. Le code récapitule la fiche, redit la question plus simplement, puis la laisse.
 */
const ref = referentialFor("roofing")!;
const fiche = ficheDeLaDictee(ref, "Couverture ardoise 32×22, 90 m²\nGouttière zinc dév. 25");
const ecran = calculerLaFiche(ref, fiche, { demanderLaCommune: true });
const vue = vueDeLaFiche(ref, fiche, ecran);
const q0 = ecran.purchase.questions.find((x) => /goutti/i.test(x.text))!;
const question = { cle: q0.key, texte: q0.text, options: q0.question?.options ?? [] };

describe("la relance guidée : récapitulatif par le code, question redite, jamais trois fois", () => {
  it("la question en attente du cas est bien celle de la longueur de gouttière", () => {
    expect(question.texte).toMatch(/goutti/i);
  });
  it("première réponse à côté : ce qui est noté (tiré de la fiche), puis la question, et « je ne sais pas » possible", () => {
    const r = relanceGuidee(vue, question, 0);
    expect(r.message).toMatch(/^J'ai déjà : couverture ardoise 32x22 90 m²/);
    expect(r.message).toContain(question.texte);
    expect(r.message).toMatch(/tu ne sais pas/);
    expect(r.boutons.at(-1)).toEqual({ label: "Je ne sais pas", valeur: null });
    expect(r.laisser).toBe(false);
  });
  it("deuxième fois : la question est redite autrement, jamais mot pour mot seule", () => {
    const un = relanceGuidee(vue, question, 0).message;
    const deux = relanceGuidee(vue, question, 1).message;
    expect(deux).not.toBe(un);
    expect(deux).toMatch(/^Plus simplement : /);
    expect(deux).toMatch(/Je ne sais pas/);
  });
  it("troisième fois : la question n'est pas reposée, Mobiiz avance sans elle", () => {
    const r = relanceGuidee(vue, question, 2);
    expect(r.laisser).toBe(true);
    expect(r.message).not.toContain(question.texte.replace(/\s*\?$/, ""));
  });
  it("aucun nombre ni article que la fiche ne tient pas", () => {
    const r = relanceGuidee(vue, question, 0).message.replace(question.texte, "");
    for (const n of r.match(/\d+(?:[.,]\d+)?/g) ?? []) expect(["32", "22", "90", "25"]).toContain(n);
  });
  it("le compte des relances à la suite se lit dans le fil", () => {
    const m1 = relanceGuidee(vue, question, 0).message;
    const m2 = relanceGuidee(vue, question, 1).message;
    expect(relancesALaSuite([], question)).toBe(0);
    expect(relancesALaSuite(["C'est noté.", m1], question)).toBe(1);
    expect(relancesALaSuite([m1, m2], question)).toBe(2);
    expect(relancesALaSuite([m1, "Ta gouttière est notée."], question)).toBe(0);
  });
});

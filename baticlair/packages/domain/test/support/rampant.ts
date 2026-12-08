import { calculerLaFiche, type FicheDeChantier } from "../../src/fiche-chantier/fiche-de-chantier.js";
import type { EngineAnswer, Referential } from "../../src/index.js";

/**
 * Règle changée (Greg, 8 décembre 2026, check UX point 9 : « Rampant à 5,5 m par défaut : interdit. Une mesure n'est jamais
 * devinée ») : le rampant de l'ardoise et des tuiles se lit au devis ou à la voix, sinon il se demande. Les bancs de
 * conversation qui mesurent autre chose y répondent « Jusqu'à 5,5 m », comme l'artisan au bouton, SEULEMENT quand la question
 * est posée : un rampant dit n'est jamais remplacé. La question elle-même a son test (`rampant-jamais-devine.test.ts`).
 */
export const RAMPANT_REPONDU: Record<string, EngineAnswer> = { "param:longueur_rampant": { value: "5.5", unit: "m" } };

/** La question du rampant de l'ardoise ou des tuiles (celle des bacs a ses mots : « Longueur des bacs »). */
export const demandeLeRampant = (questions: readonly { question?: { key: string; text?: string } | null }[]) =>
  questions.some((d) => d.question?.key === "param:longueur_rampant" && !/bacs/i.test(d.question.text ?? ""));

/** La fiche, avec le rampant répondu d'avance s'il est demandé. */
export function avecLeRampant(ref: Referential, f: FicheDeChantier, extra: Parameters<typeof calculerLaFiche>[2] = {}): FicheDeChantier {
  if (f.donnees["param:longueur_rampant"] || !demandeLeRampant(calculerLaFiche(ref, f, extra).purchase.questions)) return f;
  return { ...f, donnees: { ...f.donnees, ...RAMPANT_REPONDU } };
}

/** `calculerLaFiche`, le rampant répondu d'avance s'il est demandé. */
export const calculerAvecLeRampant = (ref: Referential, f: FicheDeChantier, extra: Parameters<typeof calculerLaFiche>[2] = {}) =>
  calculerLaFiche(ref, avecLeRampant(ref, f, extra), extra);

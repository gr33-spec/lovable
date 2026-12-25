import { createHash, timingSafeEqual } from "node:crypto";

/**
 * LE SECRET DES TÂCHES PLANIFIÉES ET DES ROUTES INTERNES, COMPARÉ EN TEMPS CONSTANT (recette de nuit, 25 décembre 2026).
 * Avant : `authorization !== \`Bearer ${secret}\``, qui s'arrête au premier caractère faux (le temps de réponse renseigne
 * un attaquant patient). Règle : les deux valeurs sont d'abord réduites à une empreinte SHA-256 (même longueur, quelle
 * que soit la saisie), puis comparées par `timingSafeEqual`. Sans secret posé, rien ne passe.
 */
const empreinte = (texte: string) => createHash("sha256").update(texte, "utf8").digest();

/** Vrai seulement si l'en-tête « Authorization » est exactement « Bearer <secret> ». */
export function secretInterneValide(authorization: string | undefined | null, secret: string | undefined | null): boolean {
  if (!secret || typeof authorization !== "string") return false;
  return timingSafeEqual(empreinte(authorization), empreinte(`Bearer ${secret}`));
}

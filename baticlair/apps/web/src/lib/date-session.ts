import { useSyncExternalStore } from "react";
import { dateAbregee, dateCourte } from "@/lib/ag-v1";

/**
 * LA DATE D'UNE SESSION (Greg, 8 décembre 2026) : sur petit écran, le mois abrégé (« 23 déc. ») ; ailleurs, en entier
 * (« 23 décembre »). Avant : toujours en entier, la ligne « Groupé du … · dans N jours » tenait sur trois lignes sur un
 * petit iPhone.
 */
const REQUETE = "(max-width: 430px)";
function abonner(rappel: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const m = window.matchMedia(REQUETE);
  m.addEventListener("change", rappel);
  return () => m.removeEventListener("change", rappel);
}
const etroit = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(REQUETE).matches;

export function useDateSession(): (iso: string) => string {
  const petit = useSyncExternalStore(abonner, etroit, () => false);
  return petit ? dateAbregee : dateCourte;
}

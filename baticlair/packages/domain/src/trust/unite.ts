/**
 * Une valeur et son unité, jamais l'unité en double (Greg, 12 décembre 2026 : « longueur du rampant Jusqu'à 5,5 m m ») :
 * une valeur qui finit déjà par son unité (le libellé d'un bouton) la garde seule ; « u » et une valeur sans chiffre n'en
 * prennent pas ; les degrés se collent.
 */
export function valeurEtUnite(valeur: string, unite: string | null | undefined): string {
  const v = valeur.trim();
  if (!unite || unite === "u" || !/\d/.test(v)) return v;
  const u = unite.replace(/^m2$/, "m²").replace(/^ml$/, "m");
  const fin = (x: string) => new RegExp(`(?:^|[\\d\\s])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.?$`, "i").test(v);
  if (fin(u) || fin(unite) || (u === "m" && fin("ml"))) return v;
  return u === "°" ? `${v}°` : `${v} ${u}`;
}

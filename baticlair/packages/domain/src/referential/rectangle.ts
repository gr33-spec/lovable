import type { ParamDef } from "./model.js";

/**
 * HYPOTHÈSE = QUESTION (Greg, 5 décembre 2026) : « J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ? ».
 * Le bouton « Oui, 1 × 1 m » vaut ses dimensions ; « Non, je donne les dimensions » laisse écrire « 1,2 × 0,8 » (en mètres,
 * ou « 120 × 80 » en centimètres), qui vaut le périmètre et règle aussi la largeur et la profondeur. Rien n'est deviné :
 * une réponse qui n'est pas un rectangle n'en donne aucun.
 */
export function reponsesDuRectangle(def: Pick<ParamDef, "key" | "rectangle"> | undefined, valeur: string | null): Record<string, string> | null {
  const r = def?.rectangle;
  if (!r || valeur === null) return null;
  const v = valeur.trim();
  // Les tailles courantes en boutons (Greg, 1er janvier 2027) : le bouton « 40 × 40 cm » vaut ses deux cotes.
  const bouton = [r.oui, ...(r.tailles ?? [])].find((t) => t.perimetre === v);
  if (bouton) return { [def.key]: bouton.perimetre, [r.largeur]: bouton.largeur, [r.profondeur]: bouton.profondeur };
  const m = v.match(/^(\d+(?:[.,]\d+)?)\s*(cm|m)?\s*(?:[x×*]|sur|par)\s*(\d+(?:[.,]\d+)?)\s*(cm|m)?$/i);
  if (!m) return null;
  let [a, b] = [Number(m[1]!.replace(",", ".")), Number(m[3]!.replace(",", "."))];
  const enCm = /cm/i.test(`${m[2] ?? ""}${m[4] ?? ""}`) || (a >= 10 && b >= 10);
  if (enCm) [a, b] = [a / 100, b / 100];
  if (!(a > 0 && b > 0 && a <= 10 && b <= 10)) return null;
  const nombre = (x: number) => String(Math.round(x * 1000) / 1000);
  return { [def.key]: nombre(2 * (a + b)), [r.largeur]: nombre(a), [r.profondeur]: nombre(b) };
}

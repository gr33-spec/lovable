import type { ScreenRow, Takeoff } from "@/lib/api";

/** « Commencer » du suivi (Greg, 8 décembre 2026) : la liste ouvre le premier point à vérifier, puis le suivant. */
export const COMMENCER_LES_POINTS = "mobiiz:commencer-les-points";

/** La clé d'article d'une ligne (« quote:<clé> » pour une ligne à faire chiffrer). */
export const articleDe = (r: ScreenRow) => r.itemKey ?? (r.quoteKey ? `quote:${r.quoteKey}` : null);

/**
 * Un POINT NON RÉGLÉ (Greg, 5 décembre 2026) : une ligne sans quantité, qui attend sa question, ou une ligne à faire chiffrer.
 * Il ne part jamais chez le négoce tant qu'il n'est pas réglé.
 */
export function estNonRegle(takeoff: Takeoff, r: ScreenRow, envoyes: ReadonlyMap<string, string>): boolean {
  if (envoyes.has(articleDe(r) ?? "")) return false;
  if (r.quoteKey) return true;
  if (r.status !== "check") return false;
  if (r.pending) return true;
  const q = (r.itemKey ? takeoff.purchase.toBuy.find((b) => b.key === r.itemKey)?.quantity : null) ?? null;
  return !q || /\?|à préciser/i.test(q);
}

/**
 * APRÈS L'ENVOI, CE QUI N'EST PAS PARTI (Greg, 13 décembre 2026 : « 2 articles pas encore envoyés », un toucher pour les
 * compléter et les envoyer). Les lignes laissées de côté à l'envoi sont notées sur l'appareil par leurs lignes du devis
 * (stables, même quand la ligne change de clé une fois complétée) ; une ligne déjà envoyée à part n'y est plus.
 */
const cleLaissees = (takeoffId: string) => `non-envoyes:${takeoffId}`;
export function noterLesLaissees(takeoffId: string, rows: readonly ScreenRow[]): void {
  try {
    const avant = lireLesLaissees(takeoffId);
    localStorage.setItem(cleLaissees(takeoffId), JSON.stringify([...new Set([...avant, ...rows.flatMap((r) => (r.lineIds.length ? r.lineIds : [r.key]))])]));
  } catch {}
}
export function lireLesLaissees(takeoffId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(cleLaissees(takeoffId)) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export interface PasEncoreEnvoyes {
  /** Encore à compléter (sans quantité, ou à chiffrer). */
  aCompleter: ScreenRow[];
  /** Complétées depuis l'envoi : prêtes à partir chez les mêmes négoces. */
  pretes: ScreenRow[];
}
export function pasEncoreEnvoyes(takeoff: Takeoff, envoyes: ReadonlyMap<string, string>, dejaEnvoyee: boolean): PasEncoreEnvoyes {
  if (!dejaEnvoyee) return { aCompleter: [], pretes: [] };
  const laissees = new Set(lireLesLaissees(takeoff.id));
  const rows = takeoff.purchase.screen.groups.flatMap((g) => g.rows);
  const aCompleter = rows.filter((r) => estNonRegle(takeoff, r, envoyes));
  const pretes = rows.filter((r) => !estNonRegle(takeoff, r, envoyes) && Boolean(articleDe(r)) && !envoyes.has(articleDe(r)!) && (r.lineIds.length ? r.lineIds : [r.key]).some((k) => laissees.has(k)));
  return { aCompleter, pretes };
}

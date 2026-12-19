/**
 * LES JOURS À PARIS (Greg, 7 décembre 2026 : « Groupé du 22 décembre » affichait « dans 16 jours » alors qu'on était le 7).
 * Avant : l'écart en millisecondes divisé par 24 h, arrondi au-dessus, dans le fuseau de l'appareil ; une clôture à 23 h 59
 * comptait un jour de trop dès l'après-midi. Maintenant : le nombre de JOURS DU CALENDRIER entre aujourd'hui et la date,
 * tous les deux lus à Paris. Une seule fonction, pour l'écran et pour le serveur.
 */
export const FUSEAU_PARIS = "Europe/Paris";

/** « 2026-12-22 » : le jour, lu à Paris, d'un instant (ou d'une date « AAAA-MM-JJ », prise telle quelle). */
export function jourAParis(d: Date | string): string {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return new Intl.DateTimeFormat("fr-CA", { timeZone: FUSEAU_PARIS, year: "numeric", month: "2-digit", day: "2-digit" }).format(typeof d === "string" ? new Date(d) : d);
}

/** Le nombre de jours du calendrier, à Paris, entre `maintenant` et `cible` (0 : aujourd'hui, 1 : demain, négatif : passé). */
export function joursAParis(cible: Date | string, maintenant: Date = new Date()): number {
  const a = Date.parse(`${jourAParis(maintenant)}T00:00:00Z`);
  const b = Date.parse(`${jourAParis(cible)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** « aujourd'hui », « demain », « dans 15 jours » (jamais « dans 0 jour »). */
export function dansNJoursAParis(cible: Date | string, maintenant: Date = new Date()): string {
  const j = joursAParis(cible, maintenant);
  return j <= 0 ? "aujourd'hui" : j === 1 ? "demain" : `dans ${j} jours`;
}

/** Minuit à Paris, le jour de `d` (l'instant UTC où le jour de Paris commence). */
export function debutDuJourAParis(d: Date = new Date()): Date {
  const jour = jourAParis(d);
  const midi = new Date(`${jour}T12:00:00Z`);
  const heure = Number(new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU_PARIS, hour: "2-digit", hourCycle: "h23" }).format(midi));
  return new Date(Date.parse(`${jour}T00:00:00Z`) - (heure - 12) * 3_600_000);
}

/** Le 1er du mois à minuit, à Paris, du mois de `d` (l'instant UTC où le mois de Paris commence). */
export function debutDuMoisAParis(d: Date = new Date()): Date {
  return debutDuJourAParis(new Date(`${jourAParis(d).slice(0, 8)}01T12:00:00Z`));
}

/**
 * UN COÛT IA S'ÉCRIT TOUJOURS AU CENTIME (audit du 18 décembre 2026, paquet 4 : « 0,41 € aujourd'hui » sur une page,
 * « 0 € ce mois » sur l'autre, l'arrondi à l'euro effaçait les centimes). Partout dans l'admin : « 0,41 € ».
 */
export function eurosIa(eur: number): string {
  return `${(Math.round(eur * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** « Ce mois (depuis le 1er décembre) », « Aujourd'hui (depuis minuit) » : la période dite avec chaque coût IA. */
export function libellePeriodeIa(periode: "jour" | "mois", maintenant: Date = new Date()): string {
  if (periode === "jour") return "Aujourd'hui, depuis minuit (heure de Paris)";
  const mois = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU_PARIS, month: "long" }).format(maintenant);
  return `Ce mois, depuis le 1er ${mois} (heure de Paris)`;
}

/**
 * DATES LISIBLES D'UN QUANTITATIF (Greg, 24 décembre 2026) : « Aujourd'hui 13:22 », « Hier », « 18 déc. », à l'heure de
 * Paris ; et le temps écoulé de la carte « Reprendre » (« il y a 10 min »).
 */
const JOUR = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const HEURE = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
const COURT = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
const AVEC_ANNEE = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", year: "numeric" });

const jourDe = (d: Date) => JOUR.format(d);

export function dateLisible(iso: string, maintenant: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (jourDe(d) === jourDe(maintenant)) return `Aujourd'hui ${HEURE.format(d)}`;
  if (jourDe(d) === jourDe(new Date(maintenant.getTime() - 86_400_000))) return "Hier";
  return jourDe(d).slice(0, 4) === jourDe(maintenant).slice(0, 4) ? COURT.format(d) : AVEC_ANNEE.format(d);
}

export function ilYA(iso: string, maintenant: Date = new Date()): string {
  const d = new Date(iso);
  const minutes = Math.floor((maintenant.getTime() - d.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 24 * 60 && jourDe(d) === jourDe(maintenant)) return `il y a ${Math.floor(minutes / 60)} h`;
  return dateLisible(iso, maintenant).toLowerCase();
}

/**
 * LE CODE FONDATEUR D'UN LIEN MAGIQUE (Greg, 10 décembre 2026) : `/code/MBZ-…` le garde sur l'appareil le temps de
 * l'inscription ou de la connexion (7 jours au plus), puis la fenêtre Pro s'ouvre avec lui, une fois. Stockage du site
 * lui-même ; navigation privée : rien n'est gardé, « J'ai un code » reste possible. Aucun import (lu tel quel par le site).
 */
const CLE = "mobiiz.codeFondateur";
const DUREE = 7 * 24 * 3600_000;
/** Le format d'un code (sans 0, O, 1, I ni L) ; le serveur vérifie tout le reste. */
const FORMAT = /^MBZ-[2-9A-HJKMNP-Z]{6}$/;

export function garderCodeFondateur(code: string): boolean {
  const c = code.trim().toUpperCase();
  if (!FORMAT.test(c)) return false;
  try {
    localStorage.setItem(CLE, JSON.stringify({ code: c, le: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function codeFondateurGarde(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLE) ?? "null") as { code?: unknown; le?: unknown } | null;
    if (!v || typeof v.code !== "string" || typeof v.le !== "number" || Date.now() - v.le > DUREE || !FORMAT.test(v.code)) return null;
    return v.code;
  } catch {
    return null;
  }
}

export function oublierCodeFondateur(): void {
  try {
    localStorage.removeItem(CLE);
  } catch {
    /* rien à oublier */
  }
}


/** Validité minimale d'une offre de négoce, en jours. */
export const VALIDITE_MIN_JOURS = 7;

/** Lit une liste « cle=valeur,cle2=valeur2 » (variables d'environnement). Une valeur non numérique est ignorée. */
export function lireTableNombres(texte: string | null | undefined): Record<string, number> {
  const t: Record<string, number> = {};
  for (const morceau of (texte ?? "").split(",")) {
    const [cle, valeur] = morceau.split("=").map((s) => s?.trim());
    const n = Number(valeur?.replace(",", "."));
    if (cle && Number.isFinite(n) && n >= 0) t[cle] = n;
  }
  return t;
}

/** L'unité ramenée à une forme (« pièces », « pc », « u » → « pieces » ; « ml », « m » → « m »). */
export function uniteRepere(unite: string): string {
  const u = unite.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\.$/, "");
  if (/^(pieces?|pcs?|u|unites?|ardoises?|plaques?|panneaux?|bacs?)$/.test(u)) return "pieces";
  if (/^(m|ml|metres?( lineaires?)?)$/.test(u)) return "m";
  if (/^(m2|m²|metres? carres?)$/.test(u)) return "m2";
  if (/^(m3|m³)$/.test(u)) return "m3";
  if (/^rouleaux?$/.test(u)) return "rouleaux";
  if (/^kg$/.test(u)) return "kg";
  return u;
}

/** La validité d'une offre de négoce : un nombre entier de jours, 7 au moins. */
export function validiteAcceptee(jours: number): boolean {
  return Number.isInteger(jours) && jours >= VALIDITE_MIN_JOURS && jours <= 365;
}

/** La fin de validité d'une offre, et si elle tient encore. */
export function finDeValidite(deposeLe: Date, jours: number): Date {
  return new Date(deposeLe.getTime() + jours * 86_400_000);
}
export const offreValide = (deposeLe: Date, jours: number, maintenant: Date) => maintenant.getTime() <= finDeValidite(deposeLe, jours).getTime();

/** Le nombre de participants sous lequel on n'affiche que « Regroupement en cours ». */
export const SEUIL_ANONYMAT_DEFAUT = 5;

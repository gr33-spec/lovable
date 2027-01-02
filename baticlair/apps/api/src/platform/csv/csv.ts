/**
 * LES CELLULES D'UN EXPORT CSV (recette de nuit, 25 décembre 2026, faille n° 5 de l'attaquant).
 *
 * Règle : un texte saisi par un artisan ou un négoce ne doit JAMAIS devenir une formule dans le tableur de celui qui
 * ouvre l'export. Excel, LibreOffice et Google Sheets lisent comme une formule toute cellule qui commence par « = »,
 * « + », « - », « @ », une tabulation ou un retour chariot : on la fait précéder d'une apostrophe (le tableur l'affiche
 * alors comme du texte). Un vrai nombre (type `number`) passe tel quel : « -3,5 » reste un nombre.
 * TOUS les exports CSV du serveur passent par ici.
 */
const DEBUT_DE_FORMULE = /^[=+\-@\t\r]/;

/** Le texte, rendu inoffensif pour un tableur (apostrophe devant un début de formule). */
export function sansFormule(texte: string): string {
  return DEBUT_DE_FORMULE.test(texte) ? `'${texte}` : texte;
}

/**
 * Une cellule prête à écrire. `toujoursEntreGuillemets` : pour les colonnes de texte libre ; sinon les guillemets ne
 * viennent que si la cellule contient un séparateur, un guillemet ou un saut de ligne.
 */
export function celluleCsv(valeur: string | number | null | undefined, toujoursEntreGuillemets = false): string {
  if (valeur === null || valeur === undefined) return toujoursEntreGuillemets ? '""' : "";
  const texte = typeof valeur === "number" ? String(valeur) : sansFormule(valeur);
  return toujoursEntreGuillemets || /[;"\r\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

/** Une ligne d'export (séparateur « ; », celui des tableurs français). */
export const ligneCsv = (cellules: (string | number | null | undefined)[]): string => cellules.map((c) => celluleCsv(c)).join(";");

/**
 * LA MARQUE UTF-8 EN TÊTE D'UN EXPORT (recette de nuit, 25 décembre 2026, défaut 7 du testeur admin) : sans elle, Excel
 * sous Windows lit le fichier en Windows-1252 et affiche « Ã© » à la place de « é ». Posée par le contrôleur qui envoie
 * le fichier, une seule fois, tout au début ; les tableurs la retirent à l'ouverture.
 */
export const MARQUE_UTF8 = "\uFEFF";
export const csvPourTableur = (csv: string): string => (csv.startsWith(MARQUE_UTF8) ? csv : `${MARQUE_UTF8}${csv}`);

/** Le texte sans ses accents (« châtière » → « chatiere »), casse et ponctuation gardées. */
export const sansAccent = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

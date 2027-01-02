/**
 * LA TABLE DES FIXATIONS DU BOIS (Greg, 26 décembre 2026 : « des pointes de 28 mm sur une volige de 18 : 1 cm dans le bois »).
 * Une pointe suit la pièce qu'elle fixe et son épaisseur réelle. Les longueurs sont celles de Greg ; les nombres viennent de son
 * référentiel (§25.5 : une pointe par croisement liteau / chevron, contre-liteau : une tous les 30 cm, volige : deux par planche
 * et par chevron ; DTU 40.11 §4.2.1.4) ; le nombre au kilo, des fabricants (Alsafix, ArcelorMittal : 2,5 × 50 ≈ 510, 3,1 × 70 ≈ 230).
 * Modifiable dans l'admin (Réglages › « Pointes et fixations »). Une épaisseur absente de la table n'a jamais de longueur inventée.
 */
export const PIECES_DE_BOIS = ["liteau", "contre-liteau", "volige"] as const;
export type PieceDeBois = (typeof PIECES_DE_BOIS)[number];
export interface FixationDuBois {
  piece: PieceDeBois;
  /** L'épaisseur de la pièce fixée, en mm. */
  epaisseur: number;
  /** La longueur de la pointe, en mm. */
  longueur: number;
  /** Combien de pointes dans un kilo (boîte de 1 kg au comptoir). */
  parKg: number;
}
export const FIXATIONS_DU_BOIS_DEPART: readonly FixationDuBois[] = [
  { piece: "liteau", epaisseur: 18, longueur: 50, parKg: 510 },
  { piece: "volige", epaisseur: 18, longueur: 50, parKg: 510 },
  { piece: "liteau", epaisseur: 27, longueur: 70, parKg: 230 },
  { piece: "contre-liteau", epaisseur: 27, longueur: 70, parKg: 230 },
];

/** Une table lisible : pièces connues, nombres plausibles, une seule règle par pièce et par épaisseur ; sinon `null`. */
export function fixationsValides(brut: unknown): FixationDuBois[] | null {
  if (!Array.isArray(brut) || brut.length > 60) return null;
  const out: FixationDuBois[] = [];
  for (const x of brut as Partial<FixationDuBois>[]) {
    const ok = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
    if (!x || !PIECES_DE_BOIS.includes(x.piece as PieceDeBois) || !ok(x.epaisseur, 5, 120) || !ok(x.longueur, 15, 300) || !ok(x.parKg, 5, 5000)) return null;
    // Une pointe plus courte que la pièce qu'elle fixe ne tient rien.
    if (x.longueur <= x.epaisseur || out.some((o) => o.piece === x.piece && o.epaisseur === x.epaisseur)) return null;
    out.push({ piece: x.piece as PieceDeBois, epaisseur: x.epaisseur, longueur: x.longueur, parKg: x.parKg });
  }
  return out;
}

let table: readonly FixationDuBois[] = FIXATIONS_DU_BOIS_DEPART;
/** La table en service : celle de l'admin (posée par le serveur avant le calcul), sinon celle de départ. */
export const fixationsDuBois = (): readonly FixationDuBois[] => table;
export function reglerLesFixationsDuBois(t: readonly FixationDuBois[] | null): void {
  table = t ?? FIXATIONS_DU_BOIS_DEPART;
}

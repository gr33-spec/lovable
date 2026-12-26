/**
 * Les tailles des fenêtres de toit (grille « Tailles disponibles », fiche VELUX GGL, Velux France ; sources complètes :
 * `data/roofing.ts`). [largeur en cm, hauteur en cm, code actuel, anciens codes encore cités sur les devis]
 */
const GRILLE: readonly (readonly [number, number, string, readonly string[]])[] = [
  [47, 98, "BK04", []],
  [55, 70, "CK01", []],
  [55, 78, "CK02", ["c02", "102"]],
  [55, 98, "CK04", ["c04", "104"]],
  [55, 118, "CK06", []],
  [66, 98, "FK04", []],
  [66, 118, "FK06", []],
  [66, 140, "FK08", []],
  [78, 62, "MK27", []],
  [78, 98, "MK04", ["m04", "304"]],
  [78, 118, "MK06", ["m06", "306"]],
  [78, 140, "MK08", ["m08", "308"]],
  [78, 160, "MK10", []],
  [78, 180, "MK12", []],
  [94, 55, "PK25", []],
  [94, 98, "PK04", []],
  [94, 118, "PK06", []],
  [94, 140, "PK08", []],
  [94, 160, "PK10", ["p10", "410"]],
  [114, 70, "SK01", []],
  [114, 118, "SK06", ["s06", "606"]],
  [114, 140, "SK08", ["s08", "608"]],
  [114, 160, "SK10", []],
  [134, 98, "UK04", ["u04", "804"]],
  [134, 140, "UK08", ["u08", "808"]],
  [134, 160, "UK10", []],
];
/** Un ancien code ne se lit que collé à la gamme ou à la marque (« GGL 304 », « Velux M04 ») : jamais un nombre seul. */
const ANCIENS_PREFIXES = ["ggl", "ggu", "gpl", "gpu", "ghl", "gfl", "velux"];

export const TAILLES_DE_FENETRE = GRILLE.map(([largeur, hauteur, code, anciens]) => ({
  largeur,
  hauteur,
  code,
  /** La valeur du calcul (« 7898 »). */
  valeur: `${largeur}${hauteur}`,
  anciens: anciens.flatMap((a) => ANCIENS_PREFIXES.flatMap((p) => [`${p} ${a}`, `${p}-${a}`, `${p} - ${a}`, `${p}${a}`])),
}));
/** Les tailles proposées en boutons : les plus courantes. */
export const TAILLES_COURANTES = ["MK04", "MK06", "SK06", "CK02", "CK04"];

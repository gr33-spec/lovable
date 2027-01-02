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

export interface TailleDeFenetre { largeur: number; hauteur: number; valeur: string | null; mots: string }

const COTES = /(\d{1,4}(?:[.,]\d+)?)\s*(mm|cm|m)?\s*(?:x|×|\*|par|sur)\s*(\d{1,4}(?:[.,]\d+)?)\s*(mm|cm|m)?(?![\p{L}\d])/giu;
const sansAccents = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Une taille dite ou écrite : « MK04 », « M04 » (ancien code), « 78 x 98 », « 0,78 par 0,98 m », « 780 × 980 mm ». */
export function tailleDeFenetreDite(texte: string): TailleDeFenetre | null {
  const t = ` ${sansAccents(texte).replace(/[^a-z0-9]+/g, " ")} `;
  const connue = (f: (typeof TAILLES_DE_FENETRE)[number]): TailleDeFenetre => ({ largeur: f.largeur, hauteur: f.hauteur, valeur: f.valeur, mots: `${f.code} (${f.largeur} × ${f.hauteur})` });
  const parCode = TAILLES_DE_FENETRE.find((f) => t.includes(` ${f.code.toLowerCase()} `) || t.includes(` ${f.code.slice(0, 2).toLowerCase()} ${f.code.slice(2)} `) || t.trim() === f.valeur || f.anciens.some((a) => t.includes(` ${sansAccents(a).replace(/[^a-z0-9]+/g, " ")} `)));
  if (parCode) return connue(parCode);
  for (const m of texte.matchAll(COTES)) {
    const cm = (x: string, u: string | undefined) => {
      const v = Number(x.replace(",", "."));
      const unite = u?.toLowerCase() ?? (v < 4 ? "m" : v >= 400 ? "mm" : "cm");
      return Math.round(v * (unite === "m" ? 100 : unite === "mm" ? 0.1 : 1));
    };
    const [largeur, hauteur] = [cm(m[1]!, m[2] ?? m[4]), cm(m[3]!, m[4] ?? m[2])];
    if (largeur < 35 || largeur > 200 || hauteur < 40 || hauteur > 300) continue;
    const f = TAILLES_DE_FENETRE.find((x) => x.largeur === largeur && x.hauteur === hauteur);
    return f ? connue(f) : { largeur, hauteur, valeur: null, mots: `${largeur} × ${hauteur}` };
  }
  return null;
}

/** La taille se dit par son code ou ses deux dimensions, sans toucher « Autre » : le lecteur donné à SA question. */
export const lecteurDeTaille = (cle: string) => (/^(?:engine:)?param:taille_fenetre(?:@|$)/.test(cle) ? tailleDeFenetreDite : undefined);

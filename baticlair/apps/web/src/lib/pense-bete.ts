/**
 * LE PENSE-BÊTE DE LA DICTÉE (Greg, 11 décembre 2026, direction « Un seul geste » avec les pastilles du pense-bête) :
 * pendant que l'artisan parle, cinq pastilles rappellent quoi dire et se cochent quand le code les repère dans ce qui a été
 * entendu. Lecture par le code, sans IA ; une aide à l'écran seulement : rien de ce qui est repéré ici n'entre dans le calcul
 * (la dictée part ensuite au moteur, qui lit tout lui-même).
 */
export const PENSE_BETE = [
  { cle: "surface", libelle: "Surface" },
  { cle: "pente", libelle: "Pente" },
  { cle: "materiaux", libelle: "Matériaux" },
  { cle: "longueurs", libelle: "Longueurs" },
  { cle: "commune", libelle: "Commune" },
] as const;

export type ClePenseBete = (typeof PENSE_BETE)[number]["cle"];

const NOMBRE = String.raw`\d+(?:[.,]\d+)?|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt|trente|quarante|cinquante|soixante|cent`;
// Un nombre suivi d'une unité de surface (« 54 m² », « 54 m2 », « 54 mètres carrés »).
const SURFACE = new RegExp(String.raw`(?:${NOMBRE})\s*(?:m²|m2\b|mètres?\s+carr|metres?\s+carr|m\s+carr)`, "iu");
const PENTE = /(?<!\p{L})pentes?(?!\p{L})|\d+\s*(?:°|degr)/iu;
const MATERIAUX =
  /(?<!\p{L})(?:ardoises?|tuiles?|zinc|zingue|joint\s+debout|tasseaux|bacs?\s+acier|bac|cuivre|voliges?|liteaux?|contre-liteaux?|écran|ecran|gouttières?|goutieres?|gouttieres?|descentes?|velux|fenêtres?\s+de\s+toit|faîtage|faitage|faîtières?|faitieres?|noues?|rives?|chatières?|chatieres?|crochets?|closoir|plomb|pvc|alu)(?!\p{L})/iu;
// Une longueur : un nombre suivi de « m », « ml », « mètres » qui n'est pas une surface.
const LONGUEUR = new RegExp(String.raw`(?:${NOMBRE})\s*(?:ml\b|m(?![²2\p{L}])|mètres?(?!\s+carr)|metres?(?!\s+carr))`, "iu");
// « le chantier est à Paimpol », « … a paimpol », « à Saint-Brieuc » : un mot de 4 lettres au moins après « à », qui n'est pas
// une façon de poser (« à pointe », « à agrafe », « à joint debout », « à tasseaux », « à emboîtement »).
const PAS_UNE_COMMUNE = /^(?:pointe|pointes|agrafe|agrafes|joint|joints|tasseaux|tasseau|emboîtement|emboitement|crochet|crochets|clou|clous|faire|prévoir|prevoir|changer|remplacer|poser|refaire|peu|près|pres|plat|plate|chaque|deux|trois|quatre|partir|droite|gauche|côté|cote|l'identique|lidentique|neuf|neuve|besoin|aussi|environ|également|egalement|mettre|prévu|prevu|peu près)$/iu;
const COMMUNE = /(?:^|[\s,;.])(?:chantier\s+(?:est\s+|se\s+trouve\s+)?(?:situé\s+)?)?(?:à|a|au|sur)\s+([\p{L}'’-]{4,})/giu;

/** Ce que le code repère dans ce qui a été dit. */
export function penseBete(texte: string): Record<ClePenseBete, boolean> {
  const t = texte.replace(/\s+/g, " ");
  const surface = SURFACE.test(t);
  // Une longueur se compte à part de la surface : « 54 m² » seul n'est pas une longueur.
  const sansSurfaces = t.replace(new RegExp(SURFACE.source, "giu"), " ");
  const commune = [...t.matchAll(COMMUNE)].some((m) => {
    const mot = m[1]!;
    if (PAS_UNE_COMMUNE.test(mot)) return false;
    // « … sur pente de 45° », « sur chevrons » : seul « chantier … sur <commune> » vaut, sinon « à » ou « au ».
    return !/(?:^|\s)sur\s/i.test(m[0]) || /chantier/i.test(m[0]);
  });
  return {
    surface,
    pente: PENTE.test(t),
    materiaux: MATERIAUX.test(t),
    longueurs: LONGUEUR.test(sansSurfaces),
    commune,
  };
}

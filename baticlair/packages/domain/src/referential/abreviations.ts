import { ROOFING_ABREVIATIONS } from "./data/roofing-abreviations.js";

/**
 * LES ABRÉVIATIONS, PAR MÉTIER (Greg, 24 décembre 2026 : l'artisan pressé abrège, « gout zinc 16 dév 25, 2 DEP »). Chaque métier
 * déclare ses abréviations et le mot du comptoir qui les remplace (`data/<métier>-abreviations.ts`) ; le code commun ne fait
 * que les remplacer, en MOT ENTIER (jamais dans un mot : « dépose », « égout »), avant le rangement de la dictée. Un métier
 * sans déclaration : le texte ne change pas.
 */
export interface AbreviationDeMetier {
  /** Les formes abrégées, en mot entier (un point final est accepté : « dév. »). */
  formes: readonly string[];
  /** Le mot du comptoir. */
  mot: string;
  /** Sa forme au pluriel (après un nombre de 2 ou plus, ou une forme dite avec « s »). */
  pluriel?: string;
  /** L'abréviation ne vaut que devant un nombre (« dév 25 ») ou après un nombre de pièces (« 2 DEP »). */
  place?: "avant-nombre" | "apres-nombre";
  /** Un nombre nu dit juste avant l'abréviation est une mesure dans cette unité (« 16 dév 25 » : 16 m de gouttière). */
  mesureAvant?: string;
  /** La forme ne vaut qu'écrite telle quelle, majuscules comprises (« DEP »). */
  casse?: true;
}

/** Un métier = une entrée ; ajouter un métier n'ajoute aucun code. */
const ABREVIATIONS: Readonly<Record<string, readonly AbreviationDeMetier[]>> = { roofing: ROOFING_ABREVIATIONS };

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOMBRE = String.raw`\d+(?:[.,]\d+)?`;

/** Le texte, ses abréviations du métier remplacées par le mot du comptoir. */
export function sansAbreviations(metier: string, texte: string): string {
  let t = texte;
  for (const a of ABREVIATIONS[metier] ?? []) {
    const formes = a.formes.map(esc).join("|");
    const drapeaux = a.casse ? "gu" : "giu";
    if (a.place === "apres-nombre") {
      // « 2 DEP » : un nombre de pièces, puis l'abréviation, jamais suivie d'une mesure (« ep 0,65 » est une épaisseur).
      t = t.replace(new RegExp(String.raw`(?<![\p{L}\d.,])(\d+)\s+(?:${formes})(s?)\.?(?![\p{L}\d])(?!\s*(?:de\s+)?${NOMBRE}\s*(?:mm|/10))`, drapeaux), (_m, k: string, s: string) => `${k} ${a.pluriel && (Number(k) > 1 || s) ? a.pluriel : a.mot}`);
      continue;
    }
    const suite = a.place === "avant-nombre" ? String.raw`(?=\s*(?:de\s+)?${NOMBRE})` : "";
    if (a.mesureAvant) t = t.replace(new RegExp(String.raw`(?<=\p{L}\s)(${NOMBRE})(?=\s+(?:${formes})\.?${suite})`, drapeaux), `$1 ${a.mesureAvant}`);
    t = t.replace(new RegExp(String.raw`(?<![\p{L}\d])(?:${formes})(s?)(?:\.(?!\d))?(?![\p{L}\d])${suite}`, drapeaux), (_m, s: string) => (a.pluriel && s ? a.pluriel : a.mot));
  }
  return t;
}

import { ROOFING_GUIDAGE } from "./data/roofing-guidage.js";

/**
 * LE GUIDAGE, PAR MÉTIER (passe du 24 décembre 2026, « l'artisan perdu » : « je dois refaire un toit »). Quand l'artisan ne
 * dit que le nom vague de son ouvrage, Mobiiz le guide par UNE question du métier, à boutons, au lieu de « c'est quoi ? ».
 * Les mots vagues, la question et ses boutons sont une DONNÉE du métier (`data/<métier>-guidage.ts`), jamais du code commun ;
 * un métier sans déclaration garde la question du mot inconnu.
 */
export interface OuvrageVague {
  /** Les mots qui nomment l'ouvrage sans le décrire (au singulier, sans accent). */
  mots: readonly string[];
  /** Les mots qui peuvent les entourer sans rien dire de plus (« refaire », « neuf »). */
  autour?: readonly string[];
  /** La question, avec les mots du métier. */
  question: string;
  /** Les boutons : ce que l'artisan lit, et les mots de comptoir qui remplacent les mots vagues. */
  choix: readonly { label: string; valeur: string }[];
}

/**
 * UNE QUESTION DE FIN DE GUIDAGE (Greg, 24 décembre 2026 : l'artisan perdu qui n'a jamais parlé de zinguerie). Posée UNE fois,
 * à la fin, seulement à l'artisan qui a été guidé (son ouvrage vague a reçu sa réponse), quand l'ouvrage a sa mesure et que
 * rien de ce qu'elle propose n'est dit. Un bouton sans `lignes` n'ajoute rien ; un autre ajoute ses lignes comme si l'artisan
 * les avait dites, et le moteur pose alors SES questions. Jamais un article, jamais une quantité.
 */
export interface QuestionDeFin {
  /** La clé de la question (lettres, chiffres, espaces) : sa réponse se range à `mot:<cle>`. */
  cle: string;
  question: string;
  /** Les mots (sans accent, début de mot) qui disent que l'artisan en a déjà parlé : la question ne se pose pas. */
  dejaDit: readonly string[];
  choix: readonly { label: string; valeur: string; lignes?: readonly { designation: string; unite: string | null }[] }[];
}

export interface GuidageDeMetier {
  ouvragesVagues: readonly OuvrageVague[];
  questionsDeFin?: readonly QuestionDeFin[];
}

/** Les questions de fin de guidage du métier. */
export const questionsDeFinDuMetier = (metier: string): readonly QuestionDeFin[] => GUIDAGES[metier]?.questionsDeFin ?? [];

/** Un métier = une entrée ; ajouter un métier n'ajoute aucun code. */
const GUIDAGES: Readonly<Record<string, GuidageDeMetier>> = { roofing: ROOFING_GUIDAGE };


const mots = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((m) => m.length >= 2).map((m) => (m.length > 3 ? m.replace(/s$/, "") : m));

/** L'ouvrage vague que disent ces mots, et eux seuls (« Toit », « Refaire ma toiture ») ; rien dès qu'un autre mot ou un nombre est dit. */
export function ouvrageVagueDit(metier: string, designation: string): OuvrageVague | null {
  const dits = mots(designation);
  if (dits.length === 0 || /\d/.test(designation)) return null;
  for (const o of GUIDAGES[metier]?.ouvragesVagues ?? []) {
    if (dits.some((m) => o.mots.includes(m)) && dits.every((m) => o.mots.includes(m) || (o.autour ?? []).includes(m) || /^(?:je|j|de|du|la|le|les|un|ma|mes|il|me|on|a|au|en|et|tout|toute)$/.test(m))) return o;
  }
  return null;
}

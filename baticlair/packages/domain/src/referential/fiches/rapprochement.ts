import { normalizeText } from "../../trades/trade-profile.js";
import type { FicheMetier, OuvrageFiche } from "./fiche.js";

/**
 * MULTIMÉTIER, LA DICTÉE ET LA CONVERSATION (Greg, 22 décembre 2026 : « une fois que les petites cases sont bonnes, il n'y a pas
 * de raison qu'on n'arrive pas à faire du multimétier »). Un métier calculé par sa fiche (§52 : peinture, plâtrerie, carrelage,
 * plomberie, maçonnerie…) n'a pas d'ouvrage du moteur générique : une ligne dite ou écrite par l'artisan n'était donc jamais
 * calculée (« Peinture murs 120 m² » partait telle quelle, « un paquet fait combien de m² ? »). Le code la rapproche ici de
 * l'ouvrage de la fiche dont la colonne « Ce que le devis écrit » (et le libellé) se retrouve dans ses mots, puis lit sur la
 * ligne les réponses que la fiche demande (« 2 couches »). Aucun mot propre à un métier dans ce code : tout vient de la fiche.
 */

const VIDES = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "en", "sur", "sous", "avec", "et", "a", "au", "aux", "pour", "par", "un", "une", "pose", "fourniture", "mise", "oeuvre"]);
const racine = (m: string) => m.replace(/(?:aux)$/, "al").replace(/[sx]$/, "");
/** Les mots qui portent le sens (sans accents, au singulier, sans les mots de liaison ni les nombres). */
export function motsUtiles(t: string): string[] {
  return normalizeText(t)
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((m) => m.length >= 3 && !VIDES.has(m) && !/^\d/.test(m))
    .map(racine);
}

/** Les façons d'écrire un ouvrage : son libellé et chaque phrase entre guillemets de « Ce que le devis écrit ». */
function phrasesDe(o: OuvrageFiche): string[][] {
  const citees = [...o.ecrit.matchAll(/«\s*([^»]+?)\s*»/g)].map((m) => m[1]!);
  return [o.libelle, ...citees].map(motsUtiles).filter((p) => p.length > 0);
}

/**
 * L'ouvrage de la fiche que nomme une ligne, ou null : le score d'une phrase est la part de ses mots retrouvés dans la
 * ligne ; le meilleur l'emporte s'il vaut au moins la moitié ; à égalité, celui qui retrouve le plus de mots.
 */
export function ouvrageDeLaFiche(fiche: FicheMetier, texte: string): OuvrageFiche | null {
  const dits = new Set(motsUtiles(texte));
  if (dits.size === 0) return null;
  let meilleur: { o: OuvrageFiche; score: number; n: number } | null = null;
  for (const o of fiche.ouvrages) {
    for (const p of phrasesDe(o)) {
      const trouves = p.filter((m) => dits.has(m)).length;
      if (trouves === 0) continue;
      // Le nom de tête de la phrase (« lavabo » de « Lavabo vasque sur meuble ») dit seul suffit à nommer l'ouvrage.
      const score = Math.max(trouves / p.length, dits.has(p[0]!) ? 0.5 : 0);
      if (score < 0.5) continue;
      if (!meilleur || score > meilleur.score || (score === meilleur.score && trouves > meilleur.n)) meilleur = { o, score, n: trouves };
    }
  }
  return meilleur?.o ?? null;
}

/**
 * Les réponses que la fiche demande, lues sur la ligne (« 2 couches », « sans impression ») : seulement un bouton de la
 * question dont le libellé entier est dit ; « sans … » choisit le bouton qui commence par « Sans ». Rien n'est deviné.
 */
export function donneesDeLaFiche(fiche: FicheMetier, ouvrage: string, texte: string): Record<string, string> {
  const t = ` ${normalizeText(texte).replace(/[^a-z0-9]+/g, " ").trim()} `;
  const out: Record<string, string> = {};
  for (const q of fiche.questions) {
    if (!q.ouvrages.includes(ouvrage)) continue;
    const dits = q.boutons.filter((b) => {
      const l = normalizeText(b.label).replace(/[^a-z0-9]+/g, " ").trim();
      if (!l) return false;
      const ici = t.includes(` ${l} `) || t.includes(` ${l.replace(/s\b/g, "")} `);
      // « Impression » est dans « sans impression » : le bouton « Sans … » passe devant.
      return ici && !(!/^sans /.test(l) && t.includes(` sans ${l} `));
    });
    if (dits.length === 1) out[q.cle] = dits[0]!.valeur;
  }
  return out;
}

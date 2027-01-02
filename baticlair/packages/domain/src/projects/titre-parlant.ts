import { nomDApresLeContenu } from "../lecture/dictee.js";
import { NEW_PROJECT_NAME } from "./site-name.js";

/**
 * LE NOM PARLANT D'UN QUANTITATIF (Greg, 24 décembre 2026 : « du mal à le retrouver, pas de nom parlant ») : « Réfection
 * ardoise 32×22 · 2 pans », écrit par le code d'après les lignes et les pans dits, jamais par l'IA. Il ne sert qu'à
 * retrouver son quantitatif (liste, « Reprendre », recherche) : le négoce, lui, reçoit toujours le nom du chantier.
 */
const ACCESSOIRE = /crochet|clou|pointe|vis\b|raccord|fen[êe]tre|velux|liteau|chati[èe]re|fa[îi]t|\brives?\b|ar[êe]tier|goutti|descente|naissance|abergement|solin|noue|[ée]cran|volige|closoir|[ée]gout|entourage|chemin[ée]e|sortie/i;
const MATERIAUX: readonly [RegExp, string][] = [
  [/ardoises?[^,;]*(?:fibres?[- ]ciment|fibro)|fibres?[- ]ciment|fibro/i, "ardoise fibres-ciment"],
  [/ardoises?/i, "ardoise"],
  [/tuiles?/i, "tuile"],
  [/joint[s]? debout/i, "zinc joint debout"],
  [/tasseaux/i, "zinc à tasseaux"],
  [/bacs? acier/i, "bac acier"],
  [/(?:couverture|toiture|toit)[^,;]*zinc/i, "zinc"],
];
const OUVRAGES: readonly [RegExp, string][] = [
  [/goutti[èe]re/i, "Gouttières"],
  [/ch[ée]neau/i, "Chéneau"],
  [/descente/i, "Descentes"],
  [/fen[êe]tres? de toit|velux/i, "Fenêtre de toit"],
  [/chemin[ée]e/i, "Cheminée"],
  [/fa[îi]tage|fa[îi]ti[èe]re/i, "Faîtage"],
];

export function titreParlant({ designations, pans = null }: { designations: readonly string[]; pans?: number | null }): string | null {
  for (const d of designations) {
    for (const [re, materiau] of MATERIAUX) {
      const m = re.exec(d);
      if (!m) continue;
      // « Crochets d'ardoise », « Raccord pour tuiles » : un accessoire n'est pas la couverture.
      if (ACCESSOIRE.test(d.slice(0, m.index))) break;
      const format = materiau.startsWith("ardoise") ? /(?<!\d)(\d{2})\s?[x×*/-]\s?(\d{2})(?!\d)/i.exec(d) : null;
      const modele = materiau === "tuile" ? /\b(HP\s?\d+|Volnay(?: PV)?|Romane(?: Sans)?|Alegra\s?\d+|canal|plates?)\b/i.exec(d)?.[1] : null;
      const geste = designations.some((x) => /r[ée]parat|cass[ée]e?s?\b/i.test(x)) ? "Réparation" : "Réfection";
      const nom = [geste, materiau, format ? `${format[1]}×${format[2]}` : null, modele ? modele.replace(/^hp\s?/i, "HP") : null].filter(Boolean).join(" ");
      return pans && pans > 0 ? `${nom} · ${pans} pan${pans > 1 ? "s" : ""}` : nom;
    }
  }
  for (const [re, ouvrage] of OUVRAGES) {
    const d = designations.find((x) => re.test(x));
    if (!d) continue;
    const matiere = /^(?:Gouttières|Chéneau|Descentes|Faîtage)$/.test(ouvrage) ? /\b(zinc|PVC|alu|cuivre)/i.exec(d)?.[1] : null;
    return [ouvrage, matiere ? (/pvc/i.test(matiere) ? "PVC" : matiere.toLowerCase()) : null].filter(Boolean).join(" ");
  }
  return nomDApresLeContenu(designations);
}

/** Un nom posé par Mobiiz (date, commune, contenu) ; tout autre nom est celui de l'artisan : on n'y touche jamais. */
export function estUnNomAutomatique(nom: string, { communes = [], designations = [] }: { communes?: readonly (string | null | undefined)[]; designations?: readonly string[] }): boolean {
  const n = nom.trim();
  if (n === NEW_PROJECT_NAME || /^(?:Liste|Chantier|Devis) du \d/.test(n)) return true;
  if (communes.some((c) => c && n === `Chantier ${c.trim()}`.slice(0, 120))) return true;
  return n === nomDApresLeContenu(designations)?.slice(0, 120);
}

/**
 * LE LEXIQUE DU MÉTIER (Greg, 12 décembre 2026, dossier « Mobiiz_Lexique_Couverture_Zinguerie » ; données dans
 * `baticlair/referentiels/lexique/`). Il RECONNAÎT les mots de chantier dans une phrase (dictée ou ligne de devis) ; il ne
 * prescrit ni calcul, ni fourniture, ni quantité : ça reste au référentiel du métier.
 *
 * Résolution PAR POSTE (la ligne du devis, ou la phrase dite) : les indices de contexte ne se cherchent que dans le même
 * poste ; un mot de toiture ailleurs dans le document ne décide jamais du sens. Le texte, les quantités et les corrections
 * ne sont jamais réécrits ici.
 *
 * Modes d'une forme (README du dossier) : « lexical » (le mot suffit), « contextuel » (il faut un indice positif dans le
 * poste), « confirmation » (un mot d'atelier, comme « jambon »). DÉCISION DE GREG (prime sur le dossier) : une forme
 * « confirmation » AVEC un indice dans le poste est APPLIQUÉE directement, avec un ⓘ (« « jambon » = cuvette de
 * descente »), sans bouton ; SANS aucun indice, une question courte à boutons. Un indice négatif du poste (« sandwich »,
 * « porc », « WC »…) écarte le terme. Une fiche « a_reviser » est seulement repérée (« revue ») : elle n'active rien.
 */
import { sansCeQuiEstRepris } from "../lecture/reprises-dites.js";
import { LEXIQUES_SOURCES, RAPPROCHEMENT_SOURCE } from "./sources.generated.js";

export type ModeDeForme = "lexical" | "contextuel" | "confirmation";

export interface FormeDuLexique {
  forme: string;
  normalisee: string;
  mode: ModeDeForme;
  source: string;
  provenance: string;
}

export interface EntreeDuLexique {
  id: string;
  libelle: string;
  famille: string;
  definition: string;
  metier: string;
  /** « documente » (relié à une source) : actif ; « a_reviser » : repéré seulement, n'active rien tant que Greg ne l'a pas revu. */
  statut: string;
  sources: string[];
  alias: FormeDuLexique[];
  contexte: { positifs: string[]; negatifs: string[] };
  action: string;
  question?: string;
}

/** Ce que le poste dit d'un terme : reconnu, appliqué sur un indice (ⓘ), à clarifier (question), ou à revoir (rien n'agit). */
export type StatutDeMention = "reconnu" | "applique" | "clarifier" | "revue";

export interface MentionDuLexique {
  id: string;
  libelle: string;
  /** La forme dite, telle que normalisée (« jambons »). */
  forme: string;
  debut: number;
  fin: number;
  statut: StatutDeMention;
}

/** Même normalisation que `valider_lexique.py` : minuscules, sans accents, mots et chiffres séparés par une espace. */
export function normaliserLexique(texte: string): string {
  const sansAccents = texte.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  return (sansAccents.match(/[a-z0-9]+/g) ?? []).join(" ");
}

const contient = (texte: string, mot: string) => ` ${texte} `.includes(` ${mot} `);

let cache: EntreeDuLexique[] | null = null;
/** Toutes les entrées : le lexique livré, puis les ajouts (`ajouts.json`) ; un identifiant déjà connu n'est pas repris. */
export function entreesDuLexique(): readonly EntreeDuLexique[] {
  if (cache) return cache;
  const vus = new Set<string>();
  const entrees: EntreeDuLexique[] = [];
  for (const s of LEXIQUES_SOURCES) {
    const data = JSON.parse(s.texte) as { entrees?: EntreeDuLexique[] };
    for (const e of data.entrees ?? []) {
      if (!e?.id || vus.has(e.id) || !Array.isArray(e.alias)) continue;
      vus.add(e.id);
      entrees.push({ ...e, contexte: { positifs: e.contexte?.positifs ?? [], negatifs: e.contexte?.negatifs ?? [] } });
    }
  }
  cache = entrees;
  return entrees;
}

let rapprochement: Record<string, { familles: string[]; catalogue: string[] }> | null = null;
/** Les familles du référentiel couverture qui calculent un concept (`rapprochement.json`), vide quand il n'y en a pas. */
export function famillesDuConcept(id: string): readonly string[] {
  rapprochement ??= (JSON.parse(RAPPROCHEMENT_SOURCE) as { concepts: Record<string, { familles: string[]; catalogue: string[] }> }).concepts;
  return rapprochement[id]?.familles ?? [];
}

/** Les produits du catalogue d'un concept (« couverture › Fixations › Crochet d'ardoise inox »), tels que `rapprochement.json` les relie. */
export function produitsDuConcept(id: string): readonly string[] {
  famillesDuConcept(id);
  return rapprochement?.[id]?.catalogue ?? [];
}

/**
 * LES POSTES D'UN TEXTE : une ligne, un « ; », une phrase (point suivi d'une espace). Jamais la virgule (« Pour la descente
 * zinc, deux jambons » est UN poste).
 */
export function postesDuTexte(texte: string): string[] {
  return texte
    .split(/\r?\n|;|(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Les termes dont une forme est dans le poste mais qu'un indice négatif du même poste écarte (« sandwich au jambon »). */
export function termesEcartes(poste: string): string[] {
  const t = normaliserLexique(poste);
  return entreesDuLexique()
    .filter((e) => e.contexte.negatifs.some((n) => contient(t, n)) && e.alias.some((a) => contient(t, a.normalisee)))
    .map((e) => e.id);
}

/**
 * LES MENTIONS D'UN POSTE : même algorithme que `identify` du dossier, borné au poste. Une forme longue l'emporte sur un mot
 * qu'elle contient (« crochet de gouttière » sur « crochet »). Deux mentions du même terme restent deux mentions.
 */
export function mentionsDuPoste(poste: string): MentionDuLexique[] {
  const texte = normaliserLexique(poste);
  const trouvees: MentionDuLexique[] = [];
  for (const e of entreesDuLexique()) {
    if (e.contexte.negatifs.some((n) => contient(texte, n))) continue;
    for (const a of e.alias) {
      const mot = a.normalisee;
      if (!mot || !contient(texte, mot)) continue;
      const indice = e.contexte.positifs.some((p) => p !== mot && contient(texte, p));
      if (a.mode !== "lexical" && a.mode !== "confirmation" && !indice) continue;
      const statut: StatutDeMention = a.mode === "confirmation" ? (indice ? "applique" : "clarifier") : e.statut === "a_reviser" ? "revue" : "reconnu";
      const re = new RegExp(`(?<![a-z0-9])${mot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "g");
      for (const m of texte.matchAll(re)) trouvees.push({ id: e.id, libelle: e.libelle, forme: mot, debut: m.index, fin: m.index + mot.length, statut });
    }
  }
  return trouvees.filter((m) => !trouvees.some((o) => o.debut <= m.debut && o.fin >= m.fin && (o.debut !== m.debut || o.fin !== m.fin)));
}

/** Les mentions de tout un texte, poste par poste (dictée entière, devis entier). */
export function mentionsDuTexte(texte: string): MentionDuLexique[] {
  return postesDuTexte(texte).flatMap((p) => mentionsDuPoste(p));
}

/** Le nom court d'un concept pour un ⓘ : sa première forme « lexical » (« cuvette de descente »), sinon son libellé. */
function nomCourt(e: EntreeDuLexique): string {
  return e.alias.find((a) => a.mode === "lexical")?.forme ?? e.libelle.toLowerCase();
}

/** L'ⓘ d'un mot d'atelier appliqué sur un indice : « « jambon » = cuvette de descente ». */
export function infoDuLexique(m: MentionDuLexique): string {
  const e = entreesDuLexique().find((x) => x.id === m.id);
  const singulier = m.forme.replace(/s$/, "");
  return `« ${singulier} » = ${e ? nomCourt(e) : m.libelle.toLowerCase()}`;
}

/** La question courte d'un mot d'atelier sans indice (8 mots au plus, des boutons) : « Jambon : une cuvette de descente ? ». */
export function questionDuLexique(m: MentionDuLexique): { texte: string; boutons: { label: string; valeur: string }[] } {
  const e = entreesDuLexique().find((x) => x.id === m.id);
  const nom = e ? nomCourt(e) : m.libelle.toLowerCase();
  const mot = m.forme.replace(/s$/, "");
  return {
    texte: `${mot.charAt(0).toUpperCase()}${mot.slice(1)} : une ${nom} ?`,
    boutons: [
      { label: `Oui, une ${nom}`, valeur: "oui" },
      { label: "Non", valeur: "non" },
    ],
  };
}

/** Les termes « documente » (actifs) : leurs formes, pour la remise au propre de la dictée. Les fiches à revoir n'y sont pas. */
export function termesActifs(): readonly EntreeDuLexique[] {
  return entreesDuLexique().filter((e) => e.statut === "documente");
}

/**
 * Le bloc donné au modèle qui remet la dictée au propre : chaque terme actif et ses formes. Il sert à comprendre ; un terme
 * reconnu n'est jamais remplacé par un autre mot (« jambon » reste « jambon », jamais « dauphin »).
 */
export function blocLexiquePourLaDictee(): string {
  const lignes = termesActifs().map((e) => `- ${e.libelle} : ${[...new Set(e.alias.map((a) => a.forme))].join(", ")}`);
  return ["LEXIQUE DU MÉTIER (couverture, zinguerie) : ces termes sont de vrais mots de couvreur. Garde-les tels que dits ; ne remplace jamais l'un par un autre.", ...lignes].join("\n");
}

/**
 * LA REMISE AU PROPRE NE CHANGE AUCUN TERME DU LEXIQUE (Greg, 12 décembre 2026 : le jambon devenu dauphin) : chaque terme
 * reconnu dans la dictée brute (reconnu, appliqué ou à clarifier) se retrouve dans le texte remis au propre, sous l'une de
 * ses formes. Rend les termes perdus (vide : rien n'est perdu) ; un seul suffit à refuser le texte du modèle.
 */
export function termesPerdus(brut: string, propre: string): string[] {
  const ids = (t: string) => new Set(mentionsDuTexte(t).map((m) => m.id));
  // Un terme que l'artisan retire lui-même en parlant (« du zinc joint debout non pardon de la tuile », passe du 24 décembre
  // 2026, L17) n'est pas perdu : avant, le texte au propre de l'IA (sans le zinc) était refusé, et la dictée brute partait à
  // l'assistant, qui demandait « Liteaux : quelle longueur, en mètres ? ».
  const avant = ids(sansCeQuiEstRepris(brut, false));
  const apres = new Set(mentionsDuTexte(propre).map((m) => m.id));
  const formesDans = (id: string, t: string) => {
    const e = entreesDuLexique().find((x) => x.id === id);
    const n = normaliserLexique(t);
    return !!e && e.alias.some((a) => contient(n, a.normalisee));
  };
  return [...avant].filter((id) => !apres.has(id) && !formesDans(id, propre));
}

/** Le nom de comptoir d'un concept (« Cuvette de descente »), pour une fourniture dite avec un mot d'atelier. */
export function nomDuConcept(id: string): string | null {
  const e = entreesDuLexique().find((x) => x.id === id);
  if (!e) return null;
  const n = nomCourt(e);
  return `${n.charAt(0).toUpperCase()}${n.slice(1)}`;
}

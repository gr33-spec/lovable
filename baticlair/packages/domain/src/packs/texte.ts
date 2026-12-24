import { nombresDits } from "../lecture/nombres-dits.js";
import type { PackMetier } from "./modele.js";

/** Minuscules, sans accent, apostrophes et tirets en espaces : la forme sous laquelle les mots des packs sont écrits. */
export function sansAccent(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, " ")
    .replace(/œ/g, "oe")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

/** « deux descentes », « trois fenêtres » : les petits nombres que la dictée laisse en lettres. « un » et « une » restent des articles. */
const PETITS: Record<string, number> = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16 };
const PETIT_NOMBRE = new RegExp(`(?<![a-z0-9-])(?:${Object.keys(PETITS).join("|")})(?![a-z0-9-])(?! neuf| neuve)`, "g");

const echappe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Un mot (ou une suite de mots) est dit dans le texte : en entier, au singulier ou au pluriel. */
export function dit(texte: string, mot: string): boolean {
  const m = sansAccent(mot);
  if (!m) return false;
  return motifDe(m).test(texte);
}

/** Le motif d'un mot du pack dans un texte mis au propre : chaque mot peut porter son pluriel (« plaques de 3 m »). */
export function motifDe(mot: string, drapeaux = ""): RegExp {
  const m = sansAccent(mot);
  return new RegExp(`(?<![a-z0-9])${echappe(m).replace(/ /g, "(?:s|x)?[ -]+")}(?:s|x|es)?(?![a-z0-9])`, drapeaux);
}

/**
 * La phrase de l'artisan mise au propre pour la lecture : nombres en chiffres, puis le lexique des packs (abréviations,
 * fautes courantes, formes dictées) ramené au mot du métier. Aucun mot n'est ajouté.
 */
export function auPropre(packs: readonly PackMetier[], brut: string): string {
  let t = sansAccent(nombresDits(brut))
    // « neuf » n'est un nombre que devant ce qu'il compte (« neuf fenêtres ») : « pose en neuf », « pavillon neuf » restent.
    .replace(PETIT_NOMBRE, (m, i: number, tout: string) => (m === "neuf" && !/^ (?:[a-z-]+[sx]|m|cm|mm|ml|m2|m²|metres?)(?![a-z])/.test(tout.slice(i + 4)) ? m : String(PETITS[m])))
    // « dix pour cent » devient « 10 pour 100 » à la mise en chiffres : c'est « 10 % ».
    .replace(/(\d) ?pour (?:100|cent)(?![0-9a-z])/g, "$1 %")
    // « 4 m 50 », « 2 mètres 40 » : 4,50 m.
    .replace(/(?<![\d.,])(\d+) ?(?:m|metres?) (\d{2})(?![\d.,]| ?(?:m|cm|mm|ml|m2|m²|%|par|x)(?![a-z]))/g, "$1,$2 m");
  const formes = packs
    .flatMap((p) => p.lexique.flatMap((l) => l.formes.map((f) => ({ forme: sansAccent(f), mot: sansAccent(l.mot) }))))
    .filter((f) => f.forme && f.forme !== f.mot)
    .sort((a, b) => b.forme.length - a.forme.length);
  for (const f of formes) {
    const motif = new RegExp(`(?<![a-z0-9])${echappe(f.forme).replace(/ /g, "[ -]+")}(?![a-z0-9])`, "g");
    t = t.replace(motif, (trouve: string, index: number, tout: string) => {
      // Une forme qui fait déjà partie de son mot écrit en entier (« rive » dans « bande de rive ») ne se remplace pas.
      const debut = Math.max(0, index - f.mot.length);
      const autour = tout.slice(debut, index + trouve.length + f.mot.length);
      let i = autour.indexOf(f.mot);
      while (i !== -1) {
        if (debut + i <= index && debut + i + f.mot.length >= index + trouve.length) return trouve;
        i = autour.indexOf(f.mot, i + 1);
      }
      return f.mot;
    });
  }
  return t;
}

/** Tous les nombres écrits dans un texte mis au propre (« 12,5 » → 12.5). */
export function nombresDuTexte(texte: string): number[] {
  return [...texte.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))).filter((x) => Number.isFinite(x));
}

/** « une descente », « un seul tronçon » : 1 est dit. « aucun », « pas de », « sans » : 0 est dit. Jamais changés d'unité. */
export function nombresEnMots(texte: string): number[] {
  return [...(/(?<![a-z])(?:un|une|seul|seule)(?![a-z])/.test(texte) ? [1] : []), ...(/(?<![a-z])(?:aucun|aucune|pas d|pas de|sans|zero)(?![a-z])/.test(texte) ? [0] : [])];
}

const proche = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * RIEN N'EST INVENTÉ : un nombre rendu par l'IA n'est gardé que s'il a été dit, tel quel ou changé d'unité
 * (80 cm → 0,8 m ; 250 mm → 25 cm ; 2 m 50 → 2,5).
 */
export function nombreDit(valeur: number, dits: readonly number[], enMots: readonly number[] = []): boolean {
  return enMots.includes(valeur) || dits.some((d) => [1, 10, 100, 1000, 0.1, 0.01, 0.001].some((k) => proche(valeur, d * k)));
}

const EXPRESSION = /^[\d\s.,+*x×()/-]+$/;

/**
 * Une petite opération écrite par l'IA à partir des nombres dits (« 2*6 », « 4*2,5 ») : c'est le code qui la calcule, et
 * chaque nombre doit avoir été dit. Rend null si ce n'est pas une opération sûre.
 */
export function calculerExpression(expr: string, dits: readonly number[], enMots: readonly number[] = []): number | null {
  const e = expr.trim();
  if (!EXPRESSION.test(e) || !/\d/.test(e)) return null;
  const propre = e.replace(/[x×]/g, "*").replace(/,/g, ".");
  const operandes = nombresDuTexte(propre);
  if (operandes.length === 0 || operandes.some((o) => !nombreDit(o, dits, enMots))) return null;
  const v = evaluer(propre);
  return v !== null && Number.isFinite(v) && v >= 0 ? Math.round(v * 1e6) / 1e6 : null;
}

/** Évalue + - * / et parenthèses, sans `eval`. */
function evaluer(src: string): number | null {
  const s = src.replace(/\s+/g, "");
  let i = 0;
  const nombre = (): number | null => {
    if (s[i] === "(") {
      i += 1;
      const v = somme();
      if (s[i] !== ")") return null;
      i += 1;
      return v;
    }
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const produit = (): number | null => {
    let v = nombre();
    while (v !== null && (s[i] === "*" || s[i] === "/")) {
      const op = s[i];
      i += 1;
      const d = nombre();
      if (d === null || (op === "/" && d === 0)) return null;
      v = op === "*" ? v * d : v / d;
    }
    return v;
  };
  function somme(): number | null {
    let v = produit();
    while (v !== null && (s[i] === "+" || s[i] === "-")) {
      const op = s[i];
      i += 1;
      const d = produit();
      if (d === null) return null;
      v = op === "+" ? v + d : v - d;
    }
    return v;
  }
  const v = somme();
  return i === s.length ? v : null;
}

/** 12.5 → « 12,5 » ; 6 → « 6 » ; au centième. */
export function fr(n: number): string {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

/** « 12 m », « 35 m² », « 3 » (pièces). */
export function avecUnite(n: number, unite: string | undefined): string {
  if (!unite || unite === "u") return fr(n);
  return `${fr(n)} ${unite === "m2" ? "m²" : unite === "m3" ? "m³" : unite}`;
}

import type { ChampDeFiche, FichePacks, OuvrageDePack, PackMetier } from "./modele.js";
import { ouvrageDuPack } from "./moteur.js";
import { auPropre, calculerExpression, dit, nombresDuTexte, nombresEnMots, sansAccent } from "./texte.js";

/**
 * LE REMPLISSAGE : ce que l'IA (ou, sans elle, le code) a compris de la phrase. Ce n'est jamais une liste ni une quantité
 * de matériaux : seulement des ouvrages du pack et les valeurs dites. Le code le revalide avant d'y croire.
 */
export interface Remplissage {
  ouvrages: {
    /** Le numéro d'un ouvrage déjà sur la fiche, pour le compléter ou le corriger ; absent : un nouvel ouvrage. */
    n?: number | null;
    pack: string;
    ouvrage: string;
    nom?: string | null;
    /** Plusieurs valeurs différentes pour la même clé = l'artisan s'est contredit sans trancher. */
    donnees: { cle: string; valeurs: string[] }[];
  }[];
  retirer?: number[];
  /** Ce que l'artisan commande tel quel (« 3 cartouches de silicone ») ou ce qu'aucun pack ne sait calculer. */
  lignes?: { mots: string; quantite?: string | null; unite?: string | null }[];
  neSaitPas?: { n: number; cle: string }[];
}

export const REMPLISSAGE_VIDE: Remplissage = { ouvrages: [] };

export interface OuvrageValide {
  n: number | null;
  pack: string;
  ouvrage: string;
  nom: string | null;
  donnees: Record<string, number | string>;
  contradictions: { cle: string; valeurs: (number | string)[] }[];
}

export interface RemplissageValide {
  ouvrages: OuvrageValide[];
  retirer: number[];
  lignes: { mots: string; quantite: number | null; unite: string | null }[];
  neSaitPas: { n: number; cle: string }[];
  /** Ce que le code a refusé de croire (valeur non dite, clé inconnue) : pour le journal, jamais montré à l'artisan. */
  refus: string[];
}

const UNITES: [RegExp, string][] = [
  [/^(?:m2|m²|metres? carres?|m carres?)$/, "m2"],
  [/^(?:m3|m³|metres? cubes?)$/, "m3"],
  [/^(?:m|ml|metres?|metres? lineaires?)$/, "m"],
  [/^(?:cm|centimetres?)$/, "cm"],
  [/^(?:mm|millimetres?)$/, "mm"],
  [/^(?:l|litres?)$/, "l"],
  [/^(?:kg|kilos?|kilogrammes?)$/, "kg"],
];

export function uniteDite(mot: string): string | null {
  const m = sansAccent(mot);
  return UNITES.find(([r]) => r.test(m))?.[1] ?? null;
}

const EN_METRES: Record<string, number> = { m: 1, cm: 0.01, mm: 0.001 };

/** Change d'unité de longueur ; null si les deux unités ne se convertissent pas (m en m², par exemple). */
export function convertir(n: number, de: string | null, vers: string | undefined): number | null {
  if (!de || !vers || de === vers) return n;
  const [a, b] = [EN_METRES[de], EN_METRES[vers]];
  if (a === undefined || b === undefined) return null;
  return Math.round(((n * a) / b) * 1e6) / 1e6;
}

/** La valeur d'un choix d'après ce que l'artisan a dit : libellé exact, valeur exacte, ou un seul choix dont un mot est dit. */
export function choixDit(champ: ChampDeFiche, propre: string): string | null {
  const choix = champ.choix ?? [];
  const exact = choix.find((c) => sansAccent(c.libelle) === propre || sansAccent(c.valeur) === propre);
  if (exact) return exact.valeur;
  const trouves = choix.filter((c) => [c.libelle, ...c.mots].some((m) => dit(propre, m)));
  if (trouves.length === 1) return trouves[0]!.valeur;
  // « zinc naturel » et « zinc » dits ensemble : le choix dont le mot dit est le plus long l'emporte.
  if (trouves.length > 1) {
    const poids = (c: (typeof choix)[number]): number => Math.max(...[c.libelle, ...c.mots].filter((m) => dit(propre, m)).map((m) => sansAccent(m).length));
    const tries = [...trouves].sort((a, b) => poids(b) - poids(a));
    if (poids(tries[0]!) > poids(tries[1]!)) return tries[0]!.valeur;
  }
  return null;
}

/**
 * LE GARDE-FOU : rien de ce que rend l'IA n'entre sur la fiche sans avoir été dit. Un nombre doit figurer dans la phrase
 * (tel quel, changé d'unité, ou par une opération dont chaque nombre est dit) ; un choix doit être un choix du pack dont
 * l'artisan a dit un mot ; une clé ou un ouvrage inconnu du pack est jeté.
 */
export function validerLeRemplissage(packs: readonly PackMetier[], fiche: FichePacks, message: string, r: Remplissage): RemplissageValide {
  const propre = auPropre(packs, message);
  const dits = nombresDuTexte(propre);
  const enMots = nombresEnMots(propre);
  const refus: string[] = [];
  const ouvrages: OuvrageValide[] = [];

  for (const brut of r.ouvrages ?? []) {
    // L'IA nomme parfois le bon ouvrage dans le mauvais métier (« charpente/rampants ») : s'il n'y en a qu'un de ce nom, c'est lui.
    const trouve = ouvrageNomme(packs, brut.pack, brut.ouvrage);
    if (!trouve) {
      refus.push(`ouvrage inconnu : ${brut.pack}/${brut.ouvrage}`);
      continue;
    }
    const o = { ...brut, pack: trouve.pack };
    const def = trouve.def;
    o.ouvrage = def.id;
    const existant = typeof o.n === "number" ? fiche.ouvrages.find((x) => x.n === o.n) : undefined;
    if (typeof o.n === "number" && (!existant || existant.pack !== o.pack || existant.ouvrage !== o.ouvrage)) {
      refus.push(`numéro ${o.n} : pas cet ouvrage sur la fiche`);
      continue;
    }
    const donnees: Record<string, number | string> = {};
    const contradictions: OuvrageValide["contradictions"] = [];
    for (const d of o.donnees ?? []) {
      const champ = def.champs.find((c) => c.cle === d.cle);
      if (!champ) {
        refus.push(`clé inconnue : ${def.id}.${d.cle}`);
        continue;
      }
      const lues: (number | string)[] = [];
      for (const brute of d.valeurs ?? []) {
        const v = valeurValide(champ, String(brute), propre, dits, enMots);
        if (v === null) refus.push(`valeur non dite : ${def.id}.${d.cle} = ${brute}`);
        else if (!lues.includes(v)) lues.push(v);
      }
      if (lues.length === 1) donnees[champ.cle] = lues[0]!;
      else if (lues.length > 1) contradictions.push({ cle: champ.cle, valeurs: lues });
    }
    const nom = o.nom && motsDits(o.nom, propre) ? o.nom.trim().slice(0, 60) : null;
    ouvrages.push({ n: existant?.n ?? null, pack: o.pack, ouvrage: o.ouvrage, nom, donnees, contradictions });
  }

  const lignes: RemplissageValide["lignes"] = [];
  for (const l of r.lignes ?? []) {
    const mots = (l.mots ?? "").trim().slice(0, 120);
    if (!mots || !motsDits(mots, propre)) {
      refus.push(`ligne non dite : ${mots}`);
      continue;
    }
    const q = l.quantite === null || l.quantite === undefined || l.quantite === "" ? null : calculerExpression(String(l.quantite), dits, enMots);
    if (l.quantite && q === null) refus.push(`quantité non dite : ${mots} = ${l.quantite}`);
    lignes.push({ mots, quantite: q, unite: q === null ? null : (l.unite ?? null) });
  }

  return {
    ouvrages,
    retirer: (r.retirer ?? []).filter((n) => fiche.ouvrages.some((o) => o.n === n)),
    lignes,
    neSaitPas: (r.neSaitPas ?? []).filter((x) => fiche.ouvrages.some((o) => o.n === x.n)),
    refus,
  };
}

export function ouvrageNomme(packs: readonly PackMetier[], pack: string, ouvrage: string): { pack: string; def: OuvrageDePack } | null {
  const exact = ouvrageDuPack(packs, pack, ouvrage);
  if (exact) return { pack, def: exact };
  const tous = packs.flatMap((p) => p.ouvrages.map((def) => ({ pack: p.id, def })));
  const memes = tous.filter((x) => x.def.id === ouvrage);
  if (memes.length === 1) return memes[0]!;
  const proches = tous.filter((x) => (x.pack === pack || memes.length === 0) && (ouvrage.includes(x.def.id) || x.def.id.includes(ouvrage)) && Math.min(ouvrage.length, x.def.id.length) >= 5);
  return proches.length === 1 ? proches[0]! : null;
}

/**
 * « 0,16 m » rendu « 0.16 » pour une donnée en cm : le nombre est bien dit, mais dans une autre unité. Quand il n'est dit
 * qu'avec cette unité-là, le code le convertit (16 cm). Dit avec deux unités, ou sans unité : on n'y touche pas.
 */
function dansLUniteDuChamp(n: number, champ: ChampDeFiche, propre: string): number {
  if (!champ.unite || !["m", "cm", "mm"].includes(champ.unite)) return n;
  const ecrit = String(n).replace(".", "[.,]") + (Number.isInteger(n) ? "(?:[.,]0+)?" : "0*");
  const unites = new Set<string>();
  let nu = false;
  for (const m of propre.matchAll(new RegExp(`(?<![\\d.,])${ecrit}(?![\\d.,]) ?(m2|m²|m3|m³|metres? carres?|metres? cubes?|ml|metres?|cm|centimetres?|mm|millimetres?|m)?(?![a-z0-9])`, "g"))) {
    const u = m[1] ? uniteDite(m[1]) : null;
    if (u && ["m", "cm", "mm"].includes(u)) unites.add(u);
    else nu = true;
  }
  if (nu || unites.size !== 1) return n;
  const [u] = [...unites];
  return u === champ.unite ? n : (convertir(n, u!, champ.unite) ?? n);
}

function valeurValide(champ: ChampDeFiche, brute: string, propre: string, dits: readonly number[], enMots: readonly number[]): number | string | null {
  if (champ.type === "choix") {
    const c = (champ.choix ?? []).find((x) => x.valeur === brute || sansAccent(x.libelle) === sansAccent(brute));
    if (!c) return null;
    return [c.libelle, c.valeur, ...c.mots].some((m) => dit(propre, m)) ? c.valeur : null;
  }
  if (champ.type === "texte") {
    const t = brute.trim().replace(/\s+/g, " ").slice(0, 60);
    return t && tousLesMotsDits(t, propre) ? t : null;
  }
  const n = calculerExpression(brute, dits, enMots);
  if (n === null) return null;
  if (champ.entier && !Number.isInteger(n)) return null;
  return /^\s*\d+(?:[.,]\d+)?\s*$/.test(brute) && horsBornes(champ, n) ? dansLUniteDuChamp(n, champ, propre) : n;
}

/** Les mots gardés d'une ligne ou d'un nom viennent de la phrase : au moins les deux tiers de ses mots y figurent. */
function motsDits(mots: string, propre: string): boolean {
  const ms = sansAccent(mots).split(/[^a-z0-9]+/).filter((m) => m.length > 2);
  if (ms.length === 0) return false;
  const base = propre.replace(/[^a-z0-9]+/g, " ");
  const vus = ms.filter((m) => base.includes(m.replace(/(?:s|x)$/, ""))).length;
  return vus / ms.length >= 2 / 3;
}

/** Un texte gardé tel quel (section, teinte) : CHAQUE mot et chaque nombre vient de la phrase. */
function tousLesMotsDits(texte: string, propre: string): boolean {
  // « 80×80 », « 80x80 », « 80 par 80 » : les mêmes nombres.
  const mots = (t: string): string[] => sansAccent(t).replace(/(\d)\s*[x×*/]\s*(?=\d)/g, "$1 ").split(/[^a-z0-9]+/).filter(Boolean);
  const ms = mots(texte);
  if (ms.length === 0) return false;
  const base = ` ${mots(propre).join(" ")} `;
  return ms.every((m) => base.includes(` ${m} `));
}

/** Hors bornes de vraisemblance : l'artisan confirme, on ne bloque pas. */
export function horsBornes(champ: ChampDeFiche, v: number): boolean {
  return (champ.min !== undefined && v < champ.min) || (champ.max !== undefined && v > champ.max);
}

export type { OuvrageDePack };

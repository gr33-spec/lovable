import type { ChampDeFiche, FichePacks, OuvrageDePack, PackMetier } from "./modele.js";
import { champsUtiles } from "./moteur.js";
import { type Remplissage, choixDit, convertir, uniteDite } from "./remplir.js";
import { auPropre, dit, sansAccent } from "./texte.js";

/**
 * LA LECTURE SANS IA : quand l'IA est éteinte, en panne ou au-delà du plafond, le code lit la phrase avec les mots des
 * packs. Il comprend moins bien qu'elle (une phrase simple, un ouvrage après l'autre) mais ne devine jamais : ce qu'il ne
 * lit pas sûrement se redemande.
 */
export function remplirParLeCode(packs: readonly PackMetier[], fiche: FichePacks, message: string): Remplissage {
  const propre = auPropre(packs, message);
  const vus = ouvragesDits(packs, propre);
  if (vus.length === 0) return { ouvrages: [], lignes: [] };
  const autre = /(?<![a-z])(?:autre|deuxieme|second|seconde|en plus|aussi)(?![a-z])/.test(propre);
  const ouvrages: Remplissage["ouvrages"] = vus.map((v, i) => {
    const fin = vus[i + 1]?.debut ?? propre.length;
    // Ce qui précède le premier ouvrage nommé lui revient (« 12 m de gouttière »).
    const morceau = propre.slice(i === 0 ? 0 : v.debut, fin);
    const memes = fiche.ouvrages.filter((o) => o.pack === v.pack.id && o.ouvrage === v.def.id);
    const n = memes.length === 1 && !autre ? memes[0]!.n : null;
    return { n, pack: v.pack.id, ouvrage: v.def.id, donnees: donneesDuMorceau(v.def, morceau) };
  });
  return { ouvrages, lignes: [] };
}

interface Vu {
  pack: PackMetier;
  def: OuvrageDePack;
  debut: number;
  poids: number;
}

/** Les ouvrages nommés dans la phrase, dans l'ordre ; à la même place, le mot le plus long l'emporte. */
function ouvragesDits(packs: readonly PackMetier[], propre: string): Vu[] {
  const trouves: Vu[] = [];
  for (const pack of packs) {
    for (const def of pack.ouvrages) {
      let meilleur: Vu | null = null;
      for (const mot of def.mots) {
        const m = sansAccent(mot);
        const r = new RegExp(`(?<![a-z0-9])${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ -]+")}(?:s|x|es)?(?![a-z0-9])`).exec(propre);
        if (r && (!meilleur || m.length > meilleur.poids)) meilleur = { pack, def, debut: r.index, poids: m.length };
      }
      if (meilleur) trouves.push(meilleur);
    }
  }
  // Deux ouvrages déclenchés par le même mot : on garde le plus précis (le mot le plus long).
  const gardes = trouves.filter((v) => !trouves.some((w) => w !== v && w.debut <= v.debut && w.debut + w.poids >= v.debut + v.poids && w.poids > v.poids));
  return gardes.sort((a, b) => a.debut - b.debut);
}

interface Mesure {
  valeur: number;
  unite: string | null;
  debut: number;
  fin: number;
}

const MESURE = /(\d+(?:[.,]\d+)?)\s*(m2|m²|m3|m³|metres? carres?|metres? cubes?|ml|metres?|cm|centimetres?|mm|millimetres?|%|pour cent|pourcent|m)?(?![a-z0-9])/g;
const AVEC_UNITE = /\d+(?:[.,]\d+)?\s*(?:m2|m²|m3|m³|metres? carres?|metres? cubes?|ml|metres?|cm|centimetres?|mm|millimetres?|m)(?![a-z0-9])/g;
const PRODUIT = /(\d+(?:[.,]\d+)?)\s*(?:m|metres?)?\s*(?:par|x|×|sur)\s*(\d+(?:[.,]\d+)?)\s*(?:m|metres?)?(?!\s*(?:cm|mm)(?![a-z]))(?![a-z0-9²])/g;

function donneesDuMorceau(def: OuvrageDePack, morceau: string): Remplissage["ouvrages"][number]["donnees"] {
  const donnees: Record<string, string[]> = {};
  const champs = champsUtiles(def, {});
  // Un nombre suivi de son unité est une mesure, jamais un choix (« gouttière de 25 m » n'est pas un développé de 25).
  const sansMesures = morceau.replace(AVEC_UNITE, " ");
  let reste = morceau;
  for (const c of champs.filter((x) => x.type === "choix")) {
    const v = choixDit(c, sansMesures);
    if (v === null) continue;
    donnees[c.cle] = [v];
    // Le nombre d'un choix (« de 25 ») ne sert pas une deuxième fois comme mesure.
    const choix = c.choix!.find((x) => x.valeur === v)!;
    const mot = [choix.libelle, ...choix.mots].map(sansAccent).filter((m) => /\d/.test(m) && dit(sansMesures, m)).sort((a, b) => b.length - a.length)[0];
    if (mot) reste = reste.replace(new RegExp(`(?<![a-z0-9.,])${mot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![0-9.,]|\\s*(?:m|cm|mm|ml|m2|m²)(?![a-z]))`), " ".repeat(mot.length));
  }
  const nombres = champs.filter((x) => x.type === "nombre");
  // « 4 par 2,5 » : une surface, calculée par le code.
  const surface = nombres.find((c) => c.unite === "m2");
  // Jamais quand la surface est dite à côté (« 40 m² en blocs 20 x 50 » : 20 x 50 est le format du bloc).
  if (surface && !/\d\s*(?:m2|m²|metres? carres?)(?![a-z0-9])/.test(reste)) {
    const p = PRODUIT.exec(reste);
    PRODUIT.lastIndex = 0;
    if (p) {
      donnees[surface.cle] = [`${p[1]}*${p[2]}`];
      reste = reste.replace(p[0], " ".repeat(p[0].length));
    }
  }
  const mesures: Mesure[] = [...reste.matchAll(MESURE)].map((m) => ({ valeur: Number(m[1]!.replace(",", ".")), unite: m[2] ? (/^(?:%|pour ?cent)$/.test(m[2]) ? "%" : uniteDite(m[2])) : null, debut: m.index, fin: m.index + m[0].length }));
  for (const mes of mesures) {
    const candidats = nombres.filter((c) => donnees[c.cle] === undefined && compatible(c, mes.unite));
    // Le champ dont un mot est tout près du nombre, sinon le seul champ possible.
    const pres = candidats.filter((c) => (c.mots ?? []).some((mot) => proche(reste, mot, mes)));
    const champ = pres.length >= 1 ? pres[0]! : candidats.length === 1 && mes.unite !== null ? candidats[0]! : null;
    if (!champ) continue;
    const v = convertir(mes.valeur, mes.unite, champ.unite);
    if (v !== null) donnees[champ.cle] = [String(v)];
  }
  // « une couche », « un tronçon » : 1, quand le mot du champ suit juste.
  for (const c of nombres.filter((x) => (x.unite === "u" || x.unite === undefined) && donnees[x.cle] === undefined)) {
    if ((c.mots ?? []).some((mot) => new RegExp(`(?<![a-z])(?:un|une|un seul|une seule) ${sansAccent(mot).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`).test(reste))) donnees[c.cle] = ["1"];
  }
  return Object.entries(donnees).map(([cle, valeurs]) => ({ cle, valeurs }));
}

function compatible(c: ChampDeFiche, unite: string | null): boolean {
  if (unite === "%" || c.unite === "%") return unite === c.unite;
  if (unite === null) return c.unite === "u" || c.unite === undefined;
  if (c.unite === "m2" || c.unite === "m3") return unite === c.unite;
  if (c.unite === "u" || c.unite === undefined) return false;
  return ["m", "cm", "mm"].includes(unite);
}

/** Un mot du champ suit le nombre de près (« 2 tronçons », « 12 m de gouttière ») ou le précède juste (« longueur 12 »). */
function proche(texte: string, mot: string, m: Mesure): boolean {
  const apres = texte.slice(m.fin, Math.min(texte.length, m.fin + 8 + sansAccent(mot).length)).split(/[,;.]/)[0]!;
  const avant = texte.slice(Math.max(0, m.debut - 6 - sansAccent(mot).length), m.debut).split(/[,;.]/).pop()!;
  return dit(apres, mot) || dit(avant, mot);
}

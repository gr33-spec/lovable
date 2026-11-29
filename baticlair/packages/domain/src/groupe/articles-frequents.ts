/**
 * LES ARTICLES LES PLUS FRÉQUENTS (Greg, 29 novembre 2026 : « une petite vue « Articles les plus fréquents », tirée des
 * quantitatifs des artisans : gouttières, zinc, crochets, etc., avec le nombre d'apparitions, pour que je choisisse le
 * prochain article à mettre en groupé »). Code pur, lecture seule :
 *
 * - une APPARITION = un chantier dont la liste cite l'article (deux lignes ou deux demandes du même chantier comptent une
 *   fois) ; on dit aussi chez combien d'entreprises ;
 * - un article que les achats groupés savent lire (ardoise, volige, gouttière…) est rangé par son produit et les valeurs
 *   écrites (« Ardoise naturelle · 32 × 22 · Espagne · 1er choix ») ; un autre, par sa désignation remise au propre ;
 * - aucun nom d'entreprise, de chantier ni de client ; aucune quantité ni aucun prix : seulement des comptes.
 */
import { normalizeText } from "../trades/trade-profile.js";
import { lireProduitV1 } from "./achats-groupes-v1.js";
import { nomDeReference, referenceCorrespond } from "./sessions-groupees.js";

export interface ListeDArticles {
  /** Le chantier (sert seulement à compter une fois). */
  chantier: string;
  /** L'entreprise (sert seulement à compter les entreprises). */
  entreprise: string;
  lignes: readonly { designation: string }[];
}

export interface ReferenceConnue {
  type: string;
  attributs: Readonly<Record<string, string>>;
  /** La référence et sa famille sont actives (le groupé tourne), ou en pause. */
  active: boolean;
}

export interface ArticleFrequent {
  article: string;
  /** Le nombre de chantiers dont la liste cite l'article. */
  chantiers: number;
  entreprises: number;
  /** Le produit des achats groupés quand Mobiiz sait le lire (« ardoise », « volige »…), sinon null. */
  produit: string | null;
  /** Déjà au catalogue des sessions : « actif », « pause », ou null (pas au catalogue). */
  catalogue: "actif" | "pause" | null;
}

/** Une ligne qui n'est pas un article à acheter (titre, main d'œuvre, ligne vide). */
const PAS_UN_ARTICLE = /^(main d.?oeuvre|pose|depose|transport|deplacement|forfait|echafaudage|nettoyage|evacuation)\b/;

/** La désignation remise au propre pour comparer (« Gouttière zinc dév. 33 » = « gouttiere  zinc dev 33 »). */
function cleTexte(designation: string): string {
  return normalizeText(designation).replace(/[.,;:()«»"]/g, " ").replace(/\s+/g, " ").trim();
}

export function articlesLesPlusFrequents(listes: readonly ListeDArticles[], catalogue: readonly ReferenceConnue[] = [], max = 60): { listes: number; articles: ArticleFrequent[] } {
  const parCle = new Map<string, { libelles: Map<string, number>; produit: string | null; attributs: Record<string, string> | null; chantiers: Set<string>; entreprises: Set<string> }>();
  const chantiers = new Set<string>();
  for (const l of listes) {
    chantiers.add(l.chantier);
    for (const ligne of l.lignes) {
      const texte = ligne.designation?.trim();
      if (!texte) continue;
      const brut = cleTexte(texte);
      if (!brut || PAS_UN_ARTICLE.test(brut)) continue;
      const lu = lireProduitV1(texte);
      const cle = lu ? `v1:${lu.type}|${Object.keys(lu.attributs).sort().map((k) => `${k}=${lu.attributs[k]}`).join("|")}` : `t:${brut}`;
      const libelle = lu ? nomDeReference(lu.type, lu.attributs) : texte.replace(/\s+/g, " ").slice(0, 120);
      const a = parCle.get(cle) ?? { libelles: new Map(), produit: lu?.type ?? null, attributs: lu?.attributs ?? null, chantiers: new Set(), entreprises: new Set() };
      a.libelles.set(libelle, (a.libelles.get(libelle) ?? 0) + 1);
      a.chantiers.add(l.chantier);
      a.entreprises.add(l.entreprise);
      parCle.set(cle, a);
    }
  }
  const articles = [...parCle.values()]
    .map((a): ArticleFrequent => {
      const article = [...a.libelles.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]![0];
      let etat: ArticleFrequent["catalogue"] = null;
      if (a.produit && a.attributs) {
        const refs = catalogue.filter((r) => referenceCorrespond(r, { type: a.produit!, attributs: a.attributs! }));
        etat = refs.some((r) => r.active) ? "actif" : refs.length ? "pause" : null;
      }
      return { article, chantiers: a.chantiers.size, entreprises: a.entreprises.size, produit: a.produit, catalogue: etat };
    })
    .sort((x, y) => y.chantiers - x.chantiers || y.entreprises - x.entreprises || x.article.localeCompare(y.article))
    .slice(0, max);
  return { listes: chantiers.size, articles };
}

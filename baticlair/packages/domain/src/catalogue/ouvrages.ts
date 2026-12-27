import { mentionsDuPoste, produitsDuConcept } from "../lexique/lexique.js";
import { sansAbreviations } from "../referential/abreviations.js";
import { cleDeSon } from "../lecture/orthographe.js";
import { CODES_FENETRES, FENETRES_TOIT } from "./donnees/couverture.js";
import { aPlat, distance, rechercherAvecPrecisions, type ArticleCatalogue, type MetierCatalogue, type Trouvaille } from "./catalogue.js";
import { CATALOGUES, cheminsDeLArticle, vueDesRayons, type ProduitDeVue, type RayonDef, type RayonDeVue } from "./rayons.js";
import { vaAvec, type ArticleVaAvec, type CotesDites, type LigneDeListe } from "./va-avec.js";

/**
 * LE CATALOGUE PAR OUVRAGE (Greg, 27 décembre 2026 : « au lieu d'une liste plate, parcourir par ouvrage, deux niveaux
 * maximum »). RÈGLE CHANGÉE pour la Couverture : avant, quatorze rayons par sorte de produit (« Fixations », « Bois de
 * couverture »), où les crochets d'ardoise voisinaient avec les vis de bac acier. Maintenant : ce qu'on est en train de poser
 * (« Couverture ardoise »), puis tout ce qui y sert, rangé en Support, Fixations, Accessoires, Zinguerie, sur UN écran.
 * Comme les rayons, c'est une vue : les articles ne bougent pas (même clé, même désignation), et un liteau se lit sous
 * l'ardoise comme sous la tuile. La Zinguerie reste un métier à part au sélecteur (Greg, 13 novembre 2026) ; ses pièces
 * utiles à un ouvrage de couverture y sont aussi. Tout article de couverture ou de zinguerie est dans un ouvrage (test).
 */
const C = "couverture" as const;
const Z = "zinguerie" as const;
type Prises = RayonDef["familles"][number]["prend"];
const g = (libelle: string, prend: Prises) => ({ libelle, prend });

const BOIS: Prises = [[C, "Bois de couverture"]];
const ECRANS: Prises = [[C, "Écrans et pare-vapeur"]];
const POINTES_BOIS = /^(?:Pointe (?:tête plate|annelée|torsadée)|Vis (?:inox pour liteaux|pour volige)|Agrafe pour)/;
const BANDES: Prises = [[Z, "Bandes et pièces façonnées"], [Z, "Zinc", /^Feuille de zinc/], [C, "Étanchéité"]];

/** Les tuiles gardent leurs sous-familles par format relevé (13 novembre 2026) : 74 modèles sur un écran, personne ne s'y retrouve. */
const tuiles = [
  ...CATALOGUES.couverture!.find((r) => r.libelle === "Tuiles en terre cuite")!.familles.map((f) => ({ ...f, libelle: f.libelle.replace(/ \((.*)\)$/, "").replace("Emboîtement ", "Tuiles ") })),
  g("Tuiles béton", [[C, "Tuiles béton"]]),
];

export const OUVRAGES: readonly RayonDef[] = [
  {
    libelle: "Couverture ardoise",
    familles: [
      g("Ardoises", [[C, "Ardoises"]]),
      g("Fixations", [[C, "Fixations", /ardois/i], [C, "Fixations", POINTES_BOIS]]),
      g("Support", [...BOIS, ...ECRANS]),
      g("Accessoires", [[C, "Faîtage et ventilation", /ardoise|closoir ventilé/i], [C, "Accessoires de tuiles", /^(?:Faîtière|Mortier)/], [C, "Sécurité et accès", /crochet|arrêt/i]]),
      g("Zinguerie", BANDES),
    ],
  },
  {
    libelle: "Couverture tuile",
    familles: [
      ...tuiles,
      g("Fixations", [[C, "Fixations", /tuile/i], [C, "Fixations", POINTES_BOIS], [C, "Accessoires de tuiles", /^(?:Clip|Crochet)/]]),
      g("Support", [...BOIS, ...ECRANS]),
      g("Faîtage, rives et accessoires", [[C, "Accessoires de tuiles"], [C, "Faîtage et ventilation", /^(?!.*(?:ardoise|bac))/i]]),
      g("Zinguerie", BANDES),
    ],
  },
  {
    libelle: "Couverture zinc",
    familles: [
      g("Zinc et métaux", [[Z, "Zinc", /^(?:Bobine|Feuille|Tôle|Bobineau|Couvre)/]]),
      g("Fixations", [[Z, "Zinc", /^Patte/], [C, "Fixations", /pattes de zinc|^Pointe annelée|^Vis pour volige/]]),
      g("Support", [[Z, "Zinc", /natte|feutre|tasseau bois/i], [C, "Bois de couverture", /volige|frise|OSB|CTBX/i]]),
      g("Rives, solins et habillages", [[Z, "Bandes et pièces façonnées"]]),
      g("Soudure", [[Z, "Soudure"]]),
    ],
  },
  {
    libelle: "Bac acier et plaques",
    familles: [
      g("Bacs, plaques et panneaux", [[C, "Bacs et plaques", /^(?:Bac|Panneau|Plaque|Tôle)/]]),
      g("Fixations", [[C, "Bacs et plaques", /^(?:Tire-fond|Pointe)/], [C, "Fixations", /bac acier/i]]),
      g("Faîtage, rives et accessoires", [[C, "Bacs et plaques"], [C, "Faîtage et ventilation", /bac/i]]),
    ],
  },
  {
    libelle: "Gouttières et descentes",
    familles: [
      g("Gouttières", [[Z, "Gouttières", /^(?:Gouttière|Chéneau)/]]),
      g("Crochets de gouttière", [[Z, "Gouttières", /^Crochet/]]),
      g("Accessoires de gouttière", [[Z, "Gouttières"]]),
      g("Descentes", [[Z, "Descentes"]]),
      g("Soudure et collage", [[Z, "Soudure"]]),
    ],
  },
  {
    libelle: "Fenêtres et sorties de toit",
    familles: [g("Fenêtres de toit", [[C, "Fenêtres de toit", /^(?:Fenêtre|Châssis)/]]), g("Raccords et accessoires", [[C, "Fenêtres de toit"]]), g("Sorties de toit", [[C, "Sorties de toit"]])],
  },
  {
    libelle: "Cheminée, solins et noues",
    familles: [g("Pièces en zinc", [[Z, "Bandes et pièces façonnées"]]), g("Plomb, mastic et mortier", [[C, "Étanchéité"]]), g("Zinc en feuilles et bobineaux", [[Z, "Zinc", /^(?:Feuille|Bobineau)/]])],
  },
  {
    libelle: "Isolation de toiture",
    familles: [g("Isolants", [[C, "Isolation de toiture"], ["platrerie_isolation", "Isolants"]]), g("Écrans et pare-vapeur", ECRANS)],
  },
  { libelle: "Bardeaux, lauzes et bois", familles: [g("Bardeaux bitumés", [[C, "Bardeaux bitumés"]]), g("Pierre et bois", [[C, "Couvertures de pierre et de bois"]])] },
  { libelle: "Sécurité et entretien", familles: [g("Sécurité et accès", [[C, "Sécurité et accès"]]), g("Entretien de toiture", [[C, "Entretien de toiture"]])] },
];
/** Les ouvrages remplacent les rayons dans ce catalogue du sélecteur. */
export const CATALOGUES_PAR_OUVRAGE: readonly MetierCatalogue[] = ["couverture"];

/**
 * UN CROCHET À AGRAFE ET UN CROCHET À POINTE SONT DEUX ARTICLES (Greg, 27 décembre 2026 : « une seule carte "Crochet
 * d'ardoise inox à agrafe" avec le choix de longueur dedans, au lieu de 8 »). Une présentation : la clé et la désignation de
 * l'article ne changent pas, seul le découpage produit / variante se lit autrement.
 */
type Presentable = Pick<ArticleCatalogue, "cle" | "metier" | "famille" | "produit" | "variante">;
export function presenter<T extends Presentable>(a: T): T {
  const m = /^Crochet d'ardoise/.test(a.produit) ? /^(à (?:agrafe|pointe))\s+(.+)$/.exec(a.variante ?? "") : null;
  return m ? { ...a, produit: `${a.produit} ${m[1]}`, variante: m[2]! } : a;
}

/** Des millimètres ne sont pas toujours une épaisseur : un crochet a une longueur, une bande plombée une largeur. */
const nommer = <T>(r: RayonDeVue<T>[]): RayonDeVue<T>[] => {
  const nom = (produit: string) => (/^(?:Crochet|Pointe)/.test(produit) ? "Longueur" : /plombée/.test(produit) ? "Largeur" : null);
  return r.map((x) => ({ ...x, familles: x.familles.map((f) => ({ ...f, produits: f.produits.map((p) => (nom(p.libelle) && p.choix?.nom === "Épaisseur" ? { ...p, choix: { ...p.choix, nom: nom(p.libelle)! }, caracteristiques: p.caracteristiques.map((c, i) => (i === 0 ? nom(p.libelle)! : c)) } : p)) })) }));
};

export const vueDesOuvrages = <T extends Presentable & { metiersSecondaires?: readonly string[] | null }>(articles: readonly T[]) => nommer(vueDesRayons(OUVRAGES, articles.map(presenter)));

/* --------------------------------------------------------------------------------------------- la recherche rangée */

/** Le titre d'un groupe de résultats : la chose elle-même, jamais « Fixations » (un crochet de gouttière n'est pas une vis). */
const TITRES: readonly (readonly [RegExp, string])[] = [
  [/^Crochet d'ardoise/, "Crochets d'ardoise"],
  [/^Crochet de gouttière/, "Crochets de gouttière"],
  [/^Crochet (?:de tuile|pare)|^Clip de faîtière|^Vis de fixation de tuile/, "Fixations de tuile"],
  [/^(?:Crochet (?:de sécurité|d'échelle)|Arrêt de neige|Ligne de vie|Échelle|Marche|Filet|Bâche)/, "Sécurité et accès"],
  [/^(?:Pointe|Clou)/, "Pointes et clous"],
  [/^(?:Vis|Tire-fond|Cavalier)/, "Vis"],
  [/^Agrafe/, "Agrafes"],
  [/^(?:Contre-latte|Liteau|Chanlatte)/, "Liteaux et contre-liteaux"],
  [/^(?:Volige|Frise|Panneau OSB|Contreplaqué)/, "Voliges et panneaux"],
  [/^Patte/, "Pattes pour le zinc"],
  [/^(?:Gouttière|Chéneau)/, "Gouttières et chéneaux"],
  [/^Faîtière (?:bac|pour)/, "Faîtières de bac et de plaque"],
  [/^(?:Faîtière|About|Fronton|Arêtier|Closoir ventilé|Rencontre|Poinçon)/, "Faîtage"],
];
export function titreDeGroupe(a: Presentable): string {
  const t = TITRES.find(([re]) => re.test(a.produit));
  if (t) return t[1];
  const c = cheminsDeLArticle(a)[0];
  return c ? c.famille : a.famille;
}

/** « Velux MK04 », « SK06 », « M04 » : le code VELUX devient sa taille (78×98), la seule que les articles portent. */
const avecLaTaille = (q: string): string => {
  const code = /\b(?:[bcfmpsu]k\d{2})\b/i.exec(q);
  const taille = code ? FENETRES_TOIT[CODES_FENETRES.indexOf(code[0].toLowerCase())] : undefined;
  return taille ? q.replace(code![0], taille.replace("×", "x")) : q;
};

/** « 3 velux mk04 », « crochets de 90 », « crochet 9 cm » : le compte et « de » tombent, les centimètres d'un crochet se lisent en mm. */
const commeAuComptoir = (q: string): string => {
  const t = q
    .replace(/^\d{1,3}\s+(?=[a-zà-ÿ]{3})/i, "")
    .replace(/\b(?:de|en|du|des|pour)\s+(?=\d)/gi, "")
    .trim();
  return /crochet/i.test(t) ? t.replace(/\b(\d{1,2})\s*cm\b/gi, (_, n: string) => `${Number(n) * 10}`) : t;
};

/** « crochais » se dit « crochet » : la fin en « ai » s'entend comme « et ». */
const entendu = (m: string) => cleDeSon(m.replace(/ai[st]?$/, "et").replace(/ai|ei/g, "e"));
/** Chaque mot inconnu du catalogue devient le mot du catalogue qui se dit pareil, à une lettre entendue près ; sinon, il reste. */
function aLOreille(q: string, articles: readonly Pick<ArticleCatalogue, "designation">[]): string {
  const mots = new Map<string, string>();
  for (const a of articles) for (const m of aPlat(a.designation).split(" ")) if (m.length > 3 && !/\d/.test(m)) mots.set(m, entendu(m));
  return aPlat(q)
    .split(" ")
    .map((m) => {
      if (m.length < 4 || /\d/.test(m) || mots.has(m)) return m;
      const son = entendu(m);
      let meilleur: [string, number] | null = null;
      for (const [mot, s] of mots) {
        const d = son === s ? 0 : son.length > 3 && s[0] === son[0] ? distance(son, s) : 9;
        if (d <= 1 && (!meilleur || d < meilleur[1])) meilleur = [mot, d];
      }
      return meilleur?.[0] ?? m;
    })
    .join(" ");
}

/**
 * Ce que l'artisan tape, avec les mots du métier : les abréviations (« gout zinc »), puis le lexique (« jambon » → cuvette de
 * descente, « lite » → liteau). Un mot du lexique AJOUTE les produits de son concept ; la recherche ordinaire (fautes, dimensions,
 * références) garde la main, et passe devant.
 */
export function chercherDansLeCatalogue<T extends Presentable & Pick<ArticleCatalogue, "designation" | "synonymes"> & { statut?: string | null }>(articles: readonly T[], q: string, max = 300, prefere?: (a: T) => boolean): Trouvaille<T>[] {
  const propre = commeAuComptoir(sansAbreviations("roofing", q).trim() || q);
  const chercher = (t: string) => rechercherAvecPrecisions(articles, t, max, prefere);
  let trouves = chercher(avecLaTaille(propre));
  if (!trouves.length && propre !== q) trouves = chercher(q);
  // Rien : les mots sont peut-être écrits comme ils s'entendent (« crochais ardoize »), le correcteur de la dictée les relit.
  if (!trouves.length) {
    const corrige = aLOreille(propre, articles);
    if (corrige !== aPlat(propre)) trouves = chercher(corrige);
  }
  // « faîtière hp10 » : la référence n'existe pas pour cet article ; l'article sans sa référence, plutôt que rien.
  if (!trouves.length && /\d/.test(propre) && /[a-zà-ÿ]{4}/i.test(propre)) trouves = chercher(propre.split(" ").filter((m) => !/\d/.test(m)).join(" "));
  const chemins = new Set(mentionsDuPoste(propre).filter((m) => m.statut !== "revue").flatMap((m) => produitsDuConcept(m.id)));
  if (!chemins.size) return trouves;
  const vus = new Set(trouves.map((t) => t.article.cle));
  // Une dimension tapée (« lite 27x40 ») reste une exigence : le lexique n'apporte que des articles qui la portent.
  const mesures = aPlat(propre).split(" ").filter((m) => /\d/.test(m));
  const duLexique = articles.filter((a) => !vus.has(a.cle) && chemins.has(`${a.metier} › ${a.famille} › ${a.produit}`) && mesures.every((m) => aPlat(a.designation).split(" ").includes(m)));
  const lus = duLexique.map((article) => ({ article, precisions: [], score: 0 }));
  // Un mot de métier seul (« jambon ») : ce qu'il désigne d'abord, puis ce qui s'écrit presque pareil (« jambonneau »).
  const motSeul = !/\s/.test(propre) && !trouves.some((t) => aPlat(t.article.designation).split(" ").some((m) => m === aPlat(propre) || m === `${aPlat(propre)}s`));
  return (motSeul ? [...lus, ...trouves] : [...trouves, ...lus]).slice(0, max);
}

export interface GroupeDeResultats<T> {
  titre: string;
  produits: ProduitDeVue<T>[];
}
/** Les résultats rangés : un groupe par famille (le meilleur résultat d'abord), une carte par produit, ses variantes dedans. */
export function rangerLesResultats<T extends Presentable>(trouves: readonly Trouvaille<T>[]): GroupeDeResultats<T>[] {
  const parTitre = new Map<string, T[]>();
  const ordre = [...new Set(trouves.map((t) => titreDeGroupe(presenter(t.article))))];
  // Dans une famille, l'article générique avant les références d'un fabricant : « ardoise 32×22 » d'abord, puis les CUPA.
  const marque = (a: T) => (/\(|réf\./.test(a.produit) ? 1 : 0);
  for (const article of trouves.map((t) => t.article).sort((x, y) => marque(x) - marque(y))) {
    const a = presenter(article);
    const t = titreDeGroupe(a);
    parTitre.set(t, [...(parTitre.get(t) ?? []), a]);
  }
  return [...parTitre].sort(([x], [y]) => ordre.indexOf(x) - ordre.indexOf(y)).map(([titre, articles]) => ({
    titre,
    produits: nommer(vueDesRayons([{ libelle: titre, familles: [{ libelle: titre, prend: [...new Set(articles.map((a) => a.metier))].map((m) => [m, null] as const) }] }], articles))[0]?.familles[0]?.produits ?? [],
  }));
}

/** Une ligne de la liste en cours, avec ce que l'artisan a dit de son toit pour elle (gardé dans le brouillon). */
export interface LigneEnCours extends LigneDeListe {
  cotes?: CotesDites;
  reponses?: Readonly<Record<string, string>>;
}
export interface PourTonChantier extends ArticleVaAvec {
  /** Le matériau de la liste qui l'appelle (« Ardoise naturelle 32×22 · Espagne 1er choix »). */
  pour: string;
}
/** « POUR TON CHANTIER » : les compléments des matériaux de la liste qui répondent à la recherche, déjà dimensionnés. */
export function pourTonChantier(q: string, liste: readonly LigneEnCours[], commune: string | null = null): PourTonChantier[] {
  const propre = sansAbreviations("roofing", q).trim() || q;
  const vus = new Set<string>();
  const tous = liste
    .slice(-12)
    .flatMap((l) => {
      const v = vaAvec(l, liste, l.cotes ?? {}, { commune, ...(l.reponses ? { reponses: l.reponses } : {}) });
      return v ? v.articles.filter((a) => !a.deja).map((a) => ({ ...a, pour: l.designation })) : [];
    })
    .filter((a) => !vus.has(a.designation) && !!vus.add(a.designation));
  if (!tous.length) return [];
  const noms = tous.map((a) => ({ a, designation: a.designation, famille: "", produit: a.designation, synonymes: [a.groupe] }));
  return rechercherAvecPrecisions(noms, propre, 8).map((t) => t.article.a);
}

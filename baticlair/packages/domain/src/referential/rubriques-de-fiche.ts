import { ROOFING_RUBRIQUES } from "./data/roofing-rubriques.js";

/**
 * LES RUBRIQUES DE LA FICHE CHANTIER, PAR MÉTIER (Greg, 24 décembre 2026, passe « le ChatGPT du quantitatif » : « une
 * discussion = un chantier = une fiche chantier = un quantitatif »). La fiche se montre rubrique par rubrique (toit,
 * matériau, zinguerie…) ; ce rangement est une DONNÉE du métier, jamais du code commun : un métier le déclare à côté de sa
 * fiche (`data/roofing-rubriques.ts`), sinon il a le rangement par défaut, tiré des sections de ses ouvrages.
 */

/** Ce qui range un élément de la fiche dans une rubrique : ses mots, son ouvrage, ou la section de son ouvrage. */
export interface FiltreDeRubrique {
  /** Mots du métier (au singulier, sans accent) : un élément qui en dit un va ici, quel que soit son ouvrage. */
  mots?: readonly string[];
  /** Identifiants d'ouvrages du référentiel. */
  ouvrages?: readonly string[];
  /** Sections d'ouvrage (`WorkItemType.section`). */
  sections?: readonly ("principal" | "singulier" | "evacuation")[];
}

export interface RubriqueDeMetier {
  cle: string;
  titre: string;
  /** Les éléments rangés ici en entier : leurs mots et leur mesure. */
  elements?: FiltreDeRubrique;
  /** Les éléments dont seule la MESURE se lit ici (la surface du toit). */
  mesures?: FiltreDeRubrique;
  /** Les éléments dont seuls les MOTS se lisent ici (le matériau et son format), avec les données de leur ouvrage. */
  mots?: FiltreDeRubrique;
  /** Le nom du champ « mots » dans cette rubrique (« Matériau et format ») ; absent : « Désignation ». */
  libelleDesMots?: string;
  /** Les données (nom court du référentiel) rangées ici, quel que soit leur ouvrage. */
  donnees?: readonly string[];
  /** Les parties de l'ouvrage dites une à une (les pans d'un toit : `partiesDuMetier`) se lisent ici, un groupe de champs par partie. */
  parties?: true;
  /** La commune du chantier se lit ici. */
  commune?: true;
  /** Ce que rien d'autre ne range. */
  reste?: true;
}

export interface PlanDeFiche {
  rubriques: readonly RubriqueDeMetier[];
  /** Données de travail du moteur, jamais montrées (notées par le code d'après une autre donnée). */
  cachees?: readonly string[];
  /** Données montrées seulement quand elles sont dites ou écrites, jamais comme valeur par défaut. */
  jamaisParDefaut?: readonly string[];
  /** Le nombre tel que dit, gardé à part de la donnée du calcul (« quatre pans » : la donnée du calcul reste bornée). */
  dites?: Readonly<Record<string, string>>;
}

/** Sans déclaration : le rangement de la fiche par les sections de ses ouvrages, sans rien de propre à un métier. */
export const PLAN_PAR_DEFAUT: PlanDeFiche = {
  rubriques: [
    { cle: "chantier", titre: "Chantier", commune: true },
    { cle: "principal", titre: "Ouvrage principal", elements: { sections: ["principal"] } },
    { cle: "singulier", titre: "Points particuliers", elements: { sections: ["singulier"] } },
    { cle: "evacuation", titre: "Évacuation", elements: { sections: ["evacuation"] } },
    { cle: "autres", titre: "Autres articles", reste: true },
  ],
};

/** Un métier = une entrée (comme `REFERENTIALS`) ; ajouter un métier n'ajoute aucun code. */
const PLANS: Readonly<Record<string, PlanDeFiche>> = { roofing: ROOFING_RUBRIQUES };

export function planDeFiche(metier: string): PlanDeFiche {
  return PLANS[metier] ?? PLAN_PAR_DEFAUT;
}

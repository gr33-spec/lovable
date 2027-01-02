import { COUVREURS_BRETAGNE } from "./couvreurs-bretagne";
import type { FichePageLocale } from "./fiche";

/**
 * « COUVREURS DES CÔTES-D'ARMOR » (Greg, 8 décembre 2026 : « une page propre, prête à être indexée ») : le département
 * du lancement. Même modèle et mêmes contenus que la fiche Bretagne, déjà sourcés (ardoise, histoire, photos) : seuls
 * l'adresse, le département, le titre pour Google et l'accroche changent. Rien d'inventé, aucun chiffre, aucun montant.
 * Textes à relire par Greg avant le lancement ; c'est la seule page locale ouverte aux moteurs (`PAGES_INDEXABLES`).
 */
export const COUVREURS_COTES_D_ARMOR: FichePageLocale = {
  ...COUVREURS_BRETAGNE,
  slug: "couvreurs-cotes-d-armor",
  enProduction: true,
  region: {
    nom: "Côtes-d'Armor",
    en: "dans les Côtes-d'Armor",
    drapeau: "gwenn-ha-du",
    departements: [{ code: "22", nom: "Côtes-d'Armor", dans: "dans les Côtes-d'Armor" }],
  },
  seo: {
    titre: "Couvreurs des Côtes-d'Armor : quantitatif et achats groupés · Mobiiz",
    description:
      "Couvreur dans les Côtes-d'Armor ? Ton quantitatif sort de ton devis, part chez tes négoces, et tu achètes ardoise et volige au prix des gros avec les couvreurs du département. Gratuit pour commencer.",
  },
  accroche: {
    kicker: "Couvreurs des Côtes-d'Armor",
    titre: ["L’outil des couvreurs", "des Côtes-d’Armor."],
    lead: "Ton quantitatif sort de ton devis en quelques instants. Il part chez tes négoces. Et avec les couvreurs du département, tu achètes au prix des gros.",
  },
};

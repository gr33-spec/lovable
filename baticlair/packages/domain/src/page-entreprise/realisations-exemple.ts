import type { RealisationPublique } from "./page.js";

/**
 * RÉALISATIONS D'EXEMPLE (Greg, 29 novembre 2026 : « un effet wahou en voyant le site »). Tant qu'une entreprise n'a mis
 * aucun chantier, l'aperçu de son site (éditeur, « Voir mon site ») montre deux ou trois chantiers de son métier, avec de
 * vraies photos libres de droits, chacun marqué « Exemple ». Ils ne sont JAMAIS publiés : ce ne sont pas ses chantiers,
 * les montrer à ses clients serait trompeur. Le premier chantier de l'artisan les remplace tous.
 * Photos : Wikimedia Commons, licence qui autorise l'usage commercial (sources et auteurs dans
 * `docs/photos-par-defaut.md`, « Réalisations d'exemple ») ; fichiers `apps/web/public/site/exemples/<id>[-800].webp|avif`.
 */
export interface ExempleRealisation {
  id: string;
  metier: string;
  titre: string;
  largeur: number;
  hauteur: number;
}

export const REALISATIONS_EXEMPLE: readonly ExempleRealisation[] = [
  { id: "roofing-1", metier: "roofing", titre: "Réfection de la couverture en ardoise naturelle d'un manoir", largeur: 1920, hauteur: 1081 },
  { id: "roofing-2", metier: "roofing", titre: "Lucarnes et couverture en ardoise", largeur: 1920, hauteur: 1280 },
  { id: "roofing-3", metier: "roofing", titre: "Toiture en ardoise d'une maison de maître", largeur: 1920, hauteur: 1081 },
  { id: "painting-1", metier: "painting", titre: "Mur de séjour peint en bleu gris", largeur: 919, hauteur: 1440 },
  { id: "painting-2", metier: "painting", titre: "Séjour repeint en blanc, plafond et boiseries", largeur: 1920, hauteur: 1280 },
  { id: "painting-3", metier: "painting", titre: "Pièce de vie, murs et plafonds en blanc mat", largeur: 1920, hauteur: 1280 },
  { id: "carpentry-1", metier: "carpentry", titre: "Charpente neuve en bois", largeur: 1920, hauteur: 1281 },
  { id: "carpentry-2", metier: "carpentry", titre: "Fermettes posées sur une maison neuve", largeur: 1920, hauteur: 1280 },
  { id: "carpentry-3", metier: "carpentry", titre: "Ossature et charpente bois", largeur: 1920, hauteur: 1280 },
  { id: "masonry-1", metier: "masonry", titre: "Maison en pierre restaurée", largeur: 960, hauteur: 1440 },
  { id: "masonry-2", metier: "masonry", titre: "Mur en pierres sèches", largeur: 1080, hauteur: 1440 },
  { id: "tiling-1", metier: "tiling", titre: "Salle de bains en grands carreaux gris", largeur: 1152, hauteur: 1440 },
  { id: "tiling-2", metier: "tiling", titre: "Salle de bains, faïence grand format", largeur: 1337, hauteur: 1440 },
  { id: "tiling-3", metier: "tiling", titre: "Douche à l'italienne en carrelage effet marbre", largeur: 1440, hauteur: 1440 },
  { id: "flooring-1", metier: "flooring", titre: "Parquet à bâtons rompus", largeur: 1920, hauteur: 1280 },
  { id: "flooring-2", metier: "flooring", titre: "Séjour en parquet chêne", largeur: 960, hauteur: 1440 },
  { id: "flooring-3", metier: "flooring", titre: "Séjour en parquet clair", largeur: 960, hauteur: 1440 },
  { id: "plumbing-1", metier: "plumbing", titre: "Salle d'eau refaite, meuble vasque et WC suspendu", largeur: 958, hauteur: 1440 },
  { id: "plumbing-2", metier: "plumbing", titre: "Douche à l'italienne et WC", largeur: 960, hauteur: 1440 },
  { id: "plumbing-3", metier: "plumbing", titre: "Salle de bains complète, douche et vasque", largeur: 1920, hauteur: 1440 },
  { id: "electrical-1", metier: "electrical", titre: "Contrôle d'un tableau électrique", largeur: 1920, hauteur: 1440 },
  { id: "electrical-2", metier: "electrical", titre: "Armoire électrique câblée", largeur: 1920, hauteur: 1280 },
  { id: "electrical-3", metier: "electrical", titre: "Tableau électrique : disjoncteurs et câblage", largeur: 1920, hauteur: 1280 },
  { id: "joinery-1", metier: "joinery", titre: "Fenêtre et volets en bois", largeur: 1920, hauteur: 1280 },
  { id: "joinery-2", metier: "joinery", titre: "Fenêtre bois à petits carreaux et volets", largeur: 1920, hauteur: 1280 },
  { id: "decking-1", metier: "decking", titre: "Terrasse bois en bordure de maison", largeur: 1920, hauteur: 1280 },
  { id: "decking-2", metier: "decking", titre: "Terrasse en lames de bois", largeur: 1920, hauteur: 1280 },
  { id: "decking-3", metier: "decking", titre: "Terrasse bois avec garde-corps", largeur: 1920, hauteur: 1280 },
  { id: "kitchen-1", metier: "kitchen", titre: "Cuisine avec îlot en bois", largeur: 960, hauteur: 1440 },
  { id: "kitchen-2", metier: "kitchen", titre: "Cuisine blanche avec îlot central", largeur: 1920, hauteur: 1272 },
  { id: "kitchen-3", metier: "kitchen", titre: "Cuisine rénovée, îlot et plan de travail", largeur: 1920, hauteur: 1280 },
];

/**
 * LA PRÉSENTATION D'EXEMPLE (Greg, 29 novembre 2026 : « des textes d'exemple crédibles, faciles à remplacer ») : le texte
 * « À propos » de l'aperçu tant que l'artisan n'a rien écrit, marqué « Exemple », jamais publié. Écrit comme un artisan
 * parle à ses clients ; « {ville} » prend sa ville (ou sa zone), sinon la phrase s'en passe.
 */
export const PRESENTATIONS_EXEMPLE: Readonly<Record<string, string>> = {
  roofing:
    "Couvreur{ville}, nous refaisons et entretenons les toitures en ardoise et en tuile : réfection complète, réparation après un coup de vent, zinguerie, gouttières et fenêtres de toit.\n\nChaque chantier commence par une visite sur place, puis un devis détaillé, poste par poste. Le chantier est bâché le soir, rangé et nettoyé à la fin.",
  painting:
    "Peintre{ville}, nous refaisons vos intérieurs et vos façades : préparation des supports, enduits, peinture des murs, des plafonds et des boiseries.\n\nNous protégeons les sols et les meubles avant de commencer, et nous rendons les pièces propres, prêtes à vivre.",
  carpentry:
    "Charpentier{ville}, nous fabriquons et posons les charpentes neuves, et nous reprenons les charpentes anciennes : traitement, renfort, remplacement des pièces abîmées.\n\nNous travaillons le bois à l'atelier et sur le chantier, du relevé des cotes à la pose.",
  masonry:
    "Maçon{ville}, nous construisons, agrandissons et restaurons : murs en pierre, enduits à la chaux, ouvertures, dallages et petits ouvrages.\n\nNous respectons le bâti ancien et choisissons les matériaux avec vous.",
  tiling:
    "Carreleur{ville}, nous posons carrelage et faïence dans les salles de bains, les cuisines et les pièces de vie, en intérieur comme en extérieur.\n\nNous préparons les supports avec soin et vous conseillons sur le format et le calepinage.",
  flooring:
    "Poseur de sols{ville}, nous posons parquets massifs et contrecollés, stratifiés et sols souples, et nous rénovons les parquets anciens.\n\nNous préparons le support, posons, puis finissons à la teinte que vous avez choisie.",
  plumbing:
    "Plombier{ville}, nous créons et rénovons les salles de bains, posons sanitaires et douches à l'italienne, et intervenons sur les réseaux d'eau.\n\nNous vous aidons à choisir les équipements et laissons la pièce propre en partant.",
  electrical:
    "Électricien{ville}, nous réalisons l'installation électrique des maisons neuves, la rénovation et la mise en sécurité des logements anciens, et le remplacement des tableaux.\n\nNous expliquons chaque intervention et laissons un tableau clair et repéré.",
  joinery:
    "Menuisier{ville}, nous fabriquons et posons fenêtres, portes et volets, en bois et sur mesure, et nous rénovons les menuiseries anciennes.\n\nNous prenons les cotes chez vous et posons dans le respect de votre maison.",
  decking:
    "Nous construisons des terrasses en bois{ville} : structure, lames, escaliers et garde-corps, selon votre maison et votre jardin.\n\nNous vous conseillons sur l'essence du bois et son entretien.",
  kitchen:
    "Cuisiniste{ville}, nous concevons et posons des cuisines sur mesure : meubles, plans de travail, électroménager et raccordements.\n\nNous dessinons votre cuisine avec vous, puis nous la posons de A à Z.",
};

/** La présentation d'exemple du métier principal, avec la ville quand elle est connue ; sinon rien. */
export function presentationExemple(metiers: readonly string[], ville: string | null): string | null {
  const metier = metiers.find((m) => PRESENTATIONS_EXEMPLE[m]);
  if (!metier) return null;
  return PRESENTATIONS_EXEMPLE[metier]!.replace("{ville}", ville ? ` à ${ville}` : "");
}

const DOSSIER = "/site/exemples";

/** Les exemples du métier principal (rien pour une entreprise de plusieurs métiers sans exemple du premier). */
export function realisationsExemple(metiers: readonly string[]): RealisationPublique[] {
  const metier = metiers.find((m) => REALISATIONS_EXEMPLE.some((e) => e.metier === m));
  if (!metier) return [];
  return REALISATIONS_EXEMPLE.filter((e) => e.metier === metier).map((e) => ({
    id: `exemple:${e.id}`,
    titre: e.titre,
    exemple: true,
    photos: [
      {
        id: `exemple:${e.id}`,
        legende: null,
        largeur: e.largeur,
        hauteur: e.hauteur,
        variantes: [
          { largeur: 800, avif: `${DOSSIER}/${e.id}-800.avif`, webp: `${DOSSIER}/${e.id}-800.webp` },
          { largeur: Math.min(1920, e.largeur), avif: `${DOSSIER}/${e.id}.avif`, webp: `${DOSSIER}/${e.id}.webp` },
        ],
        partage: null,
      },
    ],
  }));
}

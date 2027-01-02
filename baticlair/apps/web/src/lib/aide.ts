import { nom } from "@/lib/nom";
/**
 * L'AIDE DANS L'APP (plan du 20 octobre 2026, bloc 10) : un « ? » sur chaque écran, trois lignes au plus, tutoiement,
 * les mots de l'artisan. Pas de page d'aide : ce qui tient en trois lignes se dit ici, le reste se lit sur l'écran.
 */
export type SujetAide = "quantitatif" | "negoces" | "compte" | "chantiers";

export const AIDES: Record<SujetAide, { titre: string; lignes: readonly [string, string?, string?] }> = {
  quantitatif: {
    titre: "Ton chantier",
    lignes: [
      "Cette liste, c'est ce que reçoit ton fournisseur : une ligne par fourniture, dans tes mots.",
      "Une ligne à vérifier attend un geste de toi : touche-la, réponds ou corrige, et elle est réglée.",
      `Prête ? « Demander les prix », en bas, l'envoie à tes négoces ; tu peux aussi ajouter des lignes au ${nom}.`,
    ],
  },
  negoces: {
    titre: "Tes négoces",
    lignes: [
      `Ajoute l'e-mail de chaque négoce et ce qu'il vend : il recevra tes demandes du ${nom}.`,
      "Ton favori reçoit en premier ; ton numéro de compte chez lui est repris sur tes bons de commande.",
      "Dès trois lettres, la base Sirene te propose les négoces de ton département.",
    ],
  },
  compte: {
    titre: "Ton compte",
    lignes: [
      `Ton entreprise, ton adresse et ton SIRET servent aux demandes de prix et au ${nom} (SIRET vérifié à l'INSEE).`,
      "Tes données se téléchargent ou s'effacent ici, tout de suite, sans rien demander à personne.",
      `Les notifications te préviennent quand une liste est prête ou que ton ${nom} avance.`,
    ],
  },
  // Greg, 12 novembre 2026 : le texte suit le parcours actuel (deux façons de créer, puis la vérification par l'artisan).
  chantiers: {
    titre: "Tes quantitatifs",
    lignes: [
      "« Nouveau quantitatif » te laisse le choix : tu saisis ta liste toi-même, ou Mobiiz t'aide à partir de ce que tu dictes, écris ou importes.",
      "Dans les deux cas, c'est toi qui vérifies et valides chaque ligne : rien ne part sans ton accord.",
      "Touche un quantitatif pour le reprendre : le compléter, l'envoyer à tes négoces ou lire leurs réponses.",
    ],
  },
};

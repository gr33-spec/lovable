import { redirect } from "next/navigation";

/**
 * ANCIEN SUPPRIMÉ (Greg, 11 décembre 2026) : l'écran « Réponses à classer » et sa liste de cartes n'existent plus. Un e-mail
 * non relié est un message normal de « Messages » ; il se classe dans le message ouvert, en un geste. Cette adresse, gardée
 * pour les anciens liens, ouvre Messages filtré sur les e-mails à relier.
 */
export default function RecusPage() {
  redirect("/messages?a-relier=1");
}

import { redirect } from "next/navigation";

/**
 * L'ANCIEN ÉCRAN DES FORMULES EST SUPPRIMÉ (Greg, 9 décembre 2026 ; avant : « Ton essai est terminé », des formules par
 * nombre de chantiers, montré seulement si l'ancien paiement `PAYWALL=on` était rallumé). L'adresse mène à « Mon
 * abonnement », qui montre la fenêtre « Mobiiz Pro » (`OffrePro`, la même que partout). Aucun prix ne change.
 */
export default function FormulesPage() {
  redirect("/abonnement");
}

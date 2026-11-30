import { redirect } from "next/navigation";

/** Ancienne commande du mois et ancien « Groupé » d'octobre 2026, supprimés le 30 novembre 2026. L'ancienne adresse (liens d'e-mails, favoris) mène aux achats groupés par sessions. */
export default function Page() {
  redirect("/achats-groupes");
}

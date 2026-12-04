import { redirect } from "next/navigation";

/** Ancien formulaire « Lancer un achat groupé » (octobre 2026), supprimé le 30 novembre 2026. L'ancienne adresse (liens d'e-mails, favoris) mène aux achats groupés par sessions. */
export default function Page() {
  redirect("/achats-groupes");
}

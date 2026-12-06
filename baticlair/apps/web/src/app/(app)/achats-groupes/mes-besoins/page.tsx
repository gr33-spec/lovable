import { redirect } from "next/navigation";

/**
 * L'ancienne page « Mes besoins groupés » (Greg, 29 novembre 2026 : plus de doublons d'écrans) : depuis le 18 novembre,
 * mes besoins vivent dans Demandes › Groupées ; l'ancienne adresse (liens d'e-mails, favoris) y mène.
 */
export default function Page() {
  redirect("/demandes?type=groupees");
}

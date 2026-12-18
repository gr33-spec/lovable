import { redirect } from "next/navigation";

/**
 * Ancien supprimé (Greg, 10 décembre 2026) : « Codes promo » listait qui utilisait le code commun FONDATEUR. Les codes
 * fondateurs à usage unique le remplacent ; l'ancienne adresse y mène.
 */
export default function AnciensCodesPromo() {
  redirect("/admin/codes-fondateurs");
}

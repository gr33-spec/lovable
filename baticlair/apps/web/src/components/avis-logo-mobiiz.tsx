import { TriangleAlert } from "lucide-react";

/**
 * LE LOGO MOBIIZ N'EST JAMAIS LE LOGO D'UN ARTISAN (Greg, 6 décembre 2026). Le serveur l'a reconnu dans le profil : il n'est
 * affiché nulle part (site, demandes de prix) et cet avis le dit là où se règle le logo.
 */
export function AvisLogoMobiiz() {
  return (
    <p role="status" className="flex items-start gap-2 rounded-2xl bg-danger-bg px-3 py-2 text-[14px] font-semibold text-danger">
      <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>Ajoute ton propre logo : celui-ci est le logo de Mobiiz, il n&apos;est jamais affiché. En attendant, ton site montre le nom de ton entreprise.</span>
    </p>
  );
}

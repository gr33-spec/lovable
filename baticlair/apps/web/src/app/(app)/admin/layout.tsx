import { MenuAdmin } from "@/components/admin-menu";

/**
 * SUR GRAND ÉCRAN, DES LIGNES QUI SE LISENT (recette de nuit, 25 décembre 2026, défaut 9 : en 1920 et 2560 px, 165 à 185
 * caractères par ligne et des champs de 1 500 px sur Réglages, Tableau détaillé et Catalogue). Dans tout l'admin, à partir
 * de 1024 px : un paragraphe fait 72 caractères de large au plus, un champ (et son libellé) 640 px au plus. Le cadre ne
 * prend aucune place (`contents`) : la mise en page des écrans ne change pas, le téléphone non plus.
 */
const LISIBLE =
  "contents lg:[&_p]:max-w-[72ch] lg:[&_label]:max-w-[40rem] lg:[&_input:not([type=checkbox]):not([type=radio])]:max-w-[40rem] lg:[&_select]:max-w-[40rem] lg:[&_textarea]:max-w-[40rem]";

/** Toutes les pages de l'admin : le menu rangé par thème en haut (Greg, 9 décembre 2026). */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MenuAdmin />
      <div className={LISIBLE}>{children}</div>
    </>
  );
}

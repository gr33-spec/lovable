import { MenuAdmin } from "@/components/admin-menu";

/** Toutes les pages de l'admin : le menu rangé par thème en haut (Greg, 9 décembre 2026). */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MenuAdmin />
      {children}
    </>
  );
}

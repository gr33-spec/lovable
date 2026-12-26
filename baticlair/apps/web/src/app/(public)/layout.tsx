import { MesureAudience } from "@/components/mesure-audience";

/**
 * Les pages publiques (sans compte). La police des titres « niveau studio » et `landing.css` ne sont chargées que par les
 * pages qui s'en servent (`titre.tsx`, 25 décembre 2026).
 */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <MesureAudience />
    </>
  );
}

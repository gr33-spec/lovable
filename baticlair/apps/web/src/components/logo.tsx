import Image from "next/image";
import { NOM_APP } from "@/lib/nom";

/**
 * LE LOGO MOBIIZ : « clair » (lettres noires) sur un fond clair, « sombre » (lettres blanches) sur les fonds noirs.
 * RÈGLE CHANGÉE (Greg, 7 décembre 2026 : « le logo ACTUEL, celui de la landing page, avec les deux i retouchés ; identique
 * partout dans l'appli ») : avant, l'ancien dessin des casques (`logo-clair.png`, `logo-sombre.png`, gardés pour la
 * reconnaissance du logo de Mobiiz) → le logo de la landing (`landing/v3/logo-mobiiz.png`), copié en `logo-actuel-sombre.png`,
 * et sa version aux lettres noires `logo-actuel-clair.png` (mêmes pixels, seules les lettres blanches passent au noir #111).
 */
const LOGOS = {
  clair: { src: "/marque/logo-actuel-clair.png", width: 302, height: 89 },
  sombre: { src: "/marque/logo-actuel-sombre.png", width: 302, height: 89 },
} as const;

export function Logo({ fond = "clair", hauteur = 28, className }: { fond?: keyof typeof LOGOS; hauteur?: number; className?: string }) {
  const l = LOGOS[fond];
  return <Image src={l.src} alt={NOM_APP} width={Math.round((l.width * hauteur) / l.height)} height={hauteur} priority className={className} />;
}

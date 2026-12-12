import Image from "next/image";
import { NOM_APP } from "@/lib/nom";

/**
 * LE LOGO MOBIIZ : « clair » (lettres noires) sur un fond clair, « sombre » (lettres blanches) sur les fonds noirs.
 * RÈGLE CHANGÉE (Greg, 12 décembre 2026 : nouveau logo officiel, les « ii » sont deux artisans casqués) : avant, le logo de
 * la landing retouché (`logo-actuel-*.png`) → `logo-mobiiz-clair.png` et `logo-mobiiz-sombre.png` (fond transparent, 909 ×
 * 240, rognés au plus près : next/image en sert le 2x et le 3x ; jamais déformé, la largeur suit la hauteur).
 */
const LOGOS = {
  clair: { src: "/marque/logo-mobiiz-clair.png", width: 909, height: 240 },
  sombre: { src: "/marque/logo-mobiiz-sombre.png", width: 909, height: 240 },
} as const;

export function Logo({ fond = "clair", hauteur = 28, className }: { fond?: keyof typeof LOGOS; hauteur?: number; className?: string }) {
  const l = LOGOS[fond];
  return <Image src={l.src} alt={NOM_APP} width={Math.round((l.width * hauteur) / l.height)} height={hauteur} priority className={className} />;
}

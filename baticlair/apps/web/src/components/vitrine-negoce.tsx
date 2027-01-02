import Link from "next/link";
import { Logo } from "@/components/logo";
import { PAGES_LEGALES } from "@/lib/legal";
import { NOM_APP } from "@/lib/nom";

/**
 * L'EN-TÊTE ET LE PIED DE LA PAGE D'ACCÈS DES NÉGOCES (recette du 1er janvier 2027). RÈGLE CHANGÉE : avant, cette page
 * reprenait le pied des pages publiques des artisans (« L'union fait la force. », « Tarifs », « Revoir la démo ») ; un négoce
 * n'y lit plus ni slogan, ni prix des artisans, ni démo : le logo, les pages légales, le contact. Ce fichier n'importe jamais
 * `vitrine.tsx` (le test `slogan-jamais-dans-les-emails` suit les imports des pages négoce).
 */
export function EnteteNegoce() {
  return (
    <header className="mz-entete">
      <Link href="/" aria-label={`${NOM_APP}, accueil`} className="mz-marque" style={{ minHeight: 44 }}>
        <Logo fond="sombre" hauteur={26} />
      </Link>
    </header>
  );
}

export function PiedNegoce() {
  return (
    <footer className="mz-pied">
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16 }}>
        <Logo fond="sombre" hauteur={24} />
        <nav aria-label="Pages légales" className="mz-pied-liens">
          {PAGES_LEGALES.map((p) => (
            <Link key={p.href} href={p.href}>
              {p.label}
            </Link>
          ))}
        </nav>
      </div>
      <p style={{ maxWidth: "90ch" }}>
        Mobiiz · <a href="mailto:contact@mobiiz.fr">contact@mobiiz.fr</a> · <Link href="/mentions-legales">Mentions légales</Link>
      </p>
    </footer>
  );
}

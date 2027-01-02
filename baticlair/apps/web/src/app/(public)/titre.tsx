import localFont from "next/font/local";
import "./landing.css";

/**
 * La mise en page « niveau studio » (Greg, 26 octobre 2026) : titres en Bricolage Grotesque étroite et `landing.css`. Le
 * fichier vient du paquet `@fontsource-variable/bricolage-grotesque` (fichier « standard » ; le paquet lui-même n'est plus
 * une dépendance depuis le 1er janvier 2027, seul ce fichier est gardé dans le dépôt), réduit à la seule
 * variante utilisée (chasse 75, taille optique 96, graisse 800 : 21 Ko au lieu de 131) avec fontTools ; licence SIL OFL 1.1
 * jointe (`polices/OFL-bricolage-grotesque.txt`).
 * VITESSE (25 décembre 2026) : chargée seulement par les pages qui s'en servent (/couvreurs, mentions légales, connexion des
 * négoces) ; avant, toutes les pages publiques, la landing et les sites d'artisans compris, téléchargeaient la police et la
 * feuille de style sans s'en servir.
 */
const titre = localFont({
  src: "./polices/bricolage-etroite-800.woff2",
  weight: "800",
  display: "swap",
  variable: "--font-titre",
});

export function MiseEnPageStudio({ children }: { children: React.ReactNode }) {
  return <div className={titre.variable}>{children}</div>;
}

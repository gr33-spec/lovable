import { Archivo, Bitter, Cormorant_Garamond, DM_Sans, Fraunces, Inter, Jost, Manrope, Outfit, Space_Grotesk } from "next/font/google";

/**
 * LES POLICES DES MODÈLES DE SITE (Greg, 28 novembre 2026, cahier « Sites vitrines »). Chargées par `next/font/google` :
 * les fichiers sont téléchargés UNE fois à la construction et servis par Mobiiz ; le navigateur du visiteur n'appelle
 * jamais Google (aucun tiers, `scripts/sans-tiers.test.mjs`). `preload: false` : un fichier ne part que si le modèle
 * affiché s'en sert. Aucune nouvelle dépendance : `next/font` fait partie de Next.
 */
export const manrope = Manrope({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-manrope" });
export const inter = Inter({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-inter" });
/** Héritage (30 novembre 2026, cahier « Sites vitrines ») : Cormorant Garamond 600 et 700 pour les titres, DM Sans pour le texte. */
export const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["600", "700"], display: "swap", preload: false, variable: "--font-cormorant" });
export const dmSans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "700"], display: "swap", preload: false, variable: "--font-dm-sans" });
/**
 * Passe 2026 (24 décembre 2026) : deux familles variables de plus, servies de la même façon. Archivo, dont la LARGEUR se
 * règle (étroite pour le titre géant d'Impact, large pour Ancrage) ; Fraunces, un caractère
 * à empattements doux, pour Matière.
 */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", preload: false, variable: "--font-archivo" });
export const fraunces = Fraunces({ subsets: ["latin"], axes: ["opsz"], display: "swap", preload: false, variable: "--font-fraunces" });
/**
 * « 10 modèles vraiment différents » (Greg, 26 décembre 2026) : chacun des quatre modèles refaits a sa police à lui,
 * servie de la même façon. Jost, fine et géométrique (Ligne) ; Space Grotesk, les lettres d'un cartouche de plan (Trame) ;
 * Outfit, ronde et franche (Relief) ; Bitter, à empattements carrés, comme une enseigne peinte (Perspective).
 */
export const jost = Jost({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-jost" });
export const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-space-grotesk" });
export const outfit = Outfit({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-outfit" });
export const bitter = Bitter({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-bitter" });

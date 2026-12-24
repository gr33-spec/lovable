import { Archivo, Cormorant_Garamond, DM_Sans, Fraunces, Inter, Manrope } from "next/font/google";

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
 * règle (étroite pour le titre géant d'Impact, large pour Ancrage, normale pour Trame et Relief) ; Fraunces, un caractère
 * à empattements doux, pour Matière et Perspective.
 */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", preload: false, variable: "--font-archivo" });
export const fraunces = Fraunces({ subsets: ["latin"], axes: ["opsz"], display: "swap", preload: false, variable: "--font-fraunces" });

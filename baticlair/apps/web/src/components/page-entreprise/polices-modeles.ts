import { Cormorant_Garamond, DM_Sans, Inter, Manrope } from "next/font/google";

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

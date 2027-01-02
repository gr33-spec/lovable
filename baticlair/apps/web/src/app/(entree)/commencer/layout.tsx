import type { Metadata } from "next";
import { metadonneesPubliques } from "@/lib/partage";

// Le lien que les artisans se passent (25 décembre 2026) : un titre et un aperçu de partage qui disent la page ; avant, « Mobiiz » seul.
export const metadata: Metadata = metadonneesPubliques(
  "Créer mon compte · Mobiiz",
  "Ton métier, ton département, ton e-mail : ton compte Mobiiz en deux minutes, gratuit et sans carte bancaire.",
);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

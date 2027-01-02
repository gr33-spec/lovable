import { ImageResponse } from "next/og";
import { teinteDe, texteSurCouleur } from "@baticlair/domain/page-entreprise";
import { lirePage } from "@/lib/page-entreprise";

/**
 * L'ICÔNE D'ONGLET d'un site d'artisan SANS LOGO (Greg, 8 décembre 2026 : « une petite icône au logo de l'artisan ») : ses
 * initiales sur la teinte de son site, 180 × 180. Avant : l'icône de Mobiiz, sur le site d'un artisan. Avec un logo, c'est
 * le logo qui sert (`page.tsx`).
 */
const initiales = (nom: string) =>
  nom
    .split(/[\s-]+/)
    .filter((m) => /^[A-Za-zÀ-ÿ0-9]/.test(m) && !/^(et|de|du|des|la|le|les|sarl|sas|eurl|sasu)$/i.test(m))
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join("") || "•";

export async function GET(_req: Request, { params }: { params: Promise<{ adresse: string }> }) {
  const { adresse } = await params;
  const lu = await lirePage(adresse);
  if (!lu || "redirection" in lu) return new Response("Page introuvable", { status: 404 });
  const fond = teinteDe(lu.contenu);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: fond, color: texteSurCouleur(fond), fontSize: 84, fontWeight: 800, letterSpacing: -2, borderRadius: 36 }}>
        {initiales(lu.contenu.nom)}
      </div>
    ),
    { width: 180, height: 180, headers: { "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600" } },
  );
}

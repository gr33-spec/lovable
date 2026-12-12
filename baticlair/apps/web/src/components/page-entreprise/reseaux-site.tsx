import { reseauxAffiches, type ContenuPage } from "@baticlair/domain/page-entreprise";

/**
 * LES RÉSEAUX SOCIAUX SUR LE SITE DE L'ARTISAN (Greg, 11 décembre 2026). Seulement si au moins un réseau est rempli ; sinon
 * rien (pas de bloc vide). De simples liens, ouverts dans un nouvel onglet : aucun script, aucun pixel, aucun fil intégré
 * (vitesse, aucun cookie, RGPD). Les icônes sont dessinées au trait, d'une seule couleur, celle du modèle (jamais les
 * couleurs des marques) ; un léger effet au toucher (`page-entreprise.css`, « Réseaux sociaux »).
 */

/** Les icônes, au trait (24 × 24, `currentColor`), de la même famille que les autres icônes du site. */
export function IconeReseau({ id }: { id: string }) {
  const p = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (id) {
    case "facebook":
      return (
        <svg {...p}>
          <path d="M15 3h-2a4 4 0 0 0-4 4v3H7v3.5h2V21h3.5v-7.5H15l.5-3.5h-3V7.5a1 1 0 0 1 1-1H15z" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...p}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <path d="M17.5 6.5h.01" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...p}>
          <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
          <path d="M14 3c.4 2.6 2.2 4.4 5 4.6" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...p}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10.5V17M8 7.5v.01M12 17v-6.5M12 13.5c0-1.7 1.1-3 2.6-3S17 11.6 17 13.5V17" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...p}>
          <path d="M2.8 16.5a23 23 0 0 1 0-9 2 2 0 0 1 1.5-1.4 50 50 0 0 1 15.4 0 2 2 0 0 1 1.5 1.4 23 23 0 0 1 0 9 2 2 0 0 1-1.5 1.4 50 50 0 0 1-15.4 0 2 2 0 0 1-1.5-1.4z" />
          <path d="m10 9.5 4.5 2.5-4.5 2.5z" />
        </svg>
      );
    default:
      // La fiche Google : une étoile (les avis), jamais une note recopiée.
      return (
        <svg {...p}>
          <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
        </svg>
      );
  }
}

export function ReseauxSite({ c, lien, variante = "bloc" }: { c: Pick<ContenuPage, "reseaux" | "lienGoogle" | "nom">; lien: (href: string) => string | undefined; variante?: "bloc" | "pied" }) {
  const liste = reseauxAffiches(c.reseaux, c.lienGoogle);
  if (!liste.length) return null;
  const icones = (
    <ul className="pe-reseaux-liste" role="list">
      {liste.map((r) => (
        <li key={r.id}>
          <a href={lien(r.lien)} target="_blank" rel="noopener" className="pe-reseau" aria-label={`${r.nom} de ${c.nom} (nouvel onglet)`} title={r.nom}>
            <IconeReseau id={r.id} />
          </a>
        </li>
      ))}
    </ul>
  );
  if (variante === "pied") return <nav aria-label="Réseaux sociaux" className="pe-reseaux pe-reseaux-pied">{icones}</nav>;
  return (
    <section aria-labelledby="pe-t-reseaux" className="pe-reseaux pe-reseaux-bloc" data-zone="reseaux">
      <p id="pe-t-reseaux" className="pe-reseaux-titre">Suivez nos chantiers</p>
      {icones}
    </section>
  );
}

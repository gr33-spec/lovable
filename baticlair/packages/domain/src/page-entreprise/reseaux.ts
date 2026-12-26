/**
 * LES RÉSEAUX SOCIAUX DU SITE (Greg, 11 décembre 2026). Facebook, Instagram, TikTok, LinkedIn, YouTube : l'artisan colle un
 * lien complet ou écrit juste « @nom », on garde un lien propre (https, le bon site, un vrai profil). La fiche Google garde
 * son champ (`lienGoogle`). Sur le site : de simples liens (aucun script, aucun pixel, aucun fil intégré).
 */

export const RESEAUX_SITE = [
  { id: "facebook", nom: "Facebook", hotes: ["facebook.com", "fb.com"], profil: (n: string) => `https://www.facebook.com/${n}`, exemple: "facebook.com/tonentreprise" },
  { id: "instagram", nom: "Instagram", hotes: ["instagram.com"], profil: (n: string) => `https://www.instagram.com/${n}`, exemple: "@tonentreprise" },
  { id: "tiktok", nom: "TikTok", hotes: ["tiktok.com"], profil: (n: string) => `https://www.tiktok.com/@${n}`, exemple: "@tonentreprise" },
  { id: "linkedin", nom: "LinkedIn", hotes: ["linkedin.com"], profil: (n: string) => `https://www.linkedin.com/company/${n}`, exemple: "linkedin.com/company/tonentreprise" },
  { id: "youtube", nom: "YouTube", hotes: ["youtube.com"], profil: (n: string) => `https://www.youtube.com/@${n}`, exemple: "@tonentreprise" },
] as const;

export type ReseauId = (typeof RESEAUX_SITE)[number]["id"];
export type Reseaux = Partial<Record<ReseauId, string>>;

const NOM_SEUL = /^@?([A-Za-z0-9._-]{2,60})$/;
/** Des chemins qui ne sont pas un profil (une page de connexion, un partage, une recherche) : refusés. */
const CHEMINS_REFUSES = /^\/(?:login|signup|share|sharer|search|explore|home|watch|results|feed|hashtag|l\.php|dialog)(?:[/?#.]|$)/i;

/**
 * Le lien propre d'un réseau, ou une phrase qui dit quoi corriger. `null` : rien d'écrit (le réseau est retiré).
 * « @dupont » → https://www.instagram.com/dupont ; « instagram.com/dupont?igsh=… » → https://www.instagram.com/dupont.
 */
export function reseauPropre(id: ReseauId, valeur: string | null | undefined): { lien: string | null } | { erreur: string } {
  const r = RESEAUX_SITE.find((x) => x.id === id)!;
  const brut = (valeur ?? "").trim();
  if (!brut) return { lien: null };
  const seul = NOM_SEUL.exec(brut);
  if (seul && !/\.(?:com|fr|be)$/i.test(brut)) return { lien: r.profil(seul[1]!.replace(/^@/, "")) };
  // Le lien découpé à la main (code pur) : protocole facultatif, hôte, chemin, requête ; jamais d'espace ni d'identifiant.
  const m = /^(?:(https?):\/\/)?([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?(\/[^\s?#]*)?(\?[^\s#]*)?(#\S*)?$/i.exec(brut);
  if (!m || (/^[a-z][a-z0-9+.-]*:/i.test(brut) && !m[1])) return { erreur: `Colle le lien de ta page ${r.nom}, ou écris juste ton @nom.` };
  const hote = m[2]!.toLowerCase().replace(/^(?:www|m|mobile|fr|fr-fr|web)\./, "");
  if (!r.hotes.some((h) => hote === h || hote.endsWith(`.${h}`))) return { erreur: `Ce lien ne mène pas à ${r.nom}. Exemple : ${r.exemple}` };
  const chemin = (m[3] ?? "").replace(/\/+$/, "");
  if (!chemin || CHEMINS_REFUSES.test(chemin)) return { erreur: `Ce lien ne mène pas à ta page ${r.nom}. Exemple : ${r.exemple}` };
  // Les paramètres de suivi s'en vont ; « profile.php?id=… » (Facebook) garde son identifiant.
  const id_ = /[?&]id=(\d{5,30})(?:&|$)/.exec(m[4] ?? "")?.[1];
  const requete = /\/profile\.php$/i.test(chemin) && id_ ? `?id=${id_}` : "";
  return { lien: `https://www.${r.hotes[0]}${chemin}${requete}` };
}

/** Les réseaux lus en base (JSON libre) : seulement des liens propres, dans l'ordre de `RESEAUX_SITE`. */
export function reseauxLus(v: unknown): Reseaux {
  if (!v || typeof v !== "object") return {};
  const sortie: Reseaux = {};
  for (const r of RESEAUX_SITE) {
    const brut = (v as Record<string, unknown>)[r.id];
    if (typeof brut !== "string") continue;
    const p = reseauPropre(r.id, brut);
    if ("lien" in p && p.lien) sortie[r.id] = p.lien;
  }
  return sortie;
}

/** Les réseaux à afficher (et à donner aux moteurs, `sameAs`), dans l'ordre ; la fiche Google en dernier. */
export function reseauxAffiches(reseaux: Reseaux | null | undefined, lienGoogle: string | null | undefined): { id: ReseauId | "google"; nom: string; lien: string }[] {
  const liste: { id: ReseauId | "google"; nom: string; lien: string }[] = RESEAUX_SITE.filter((r) => reseaux?.[r.id]).map((r) => ({ id: r.id, nom: r.nom, lien: reseaux![r.id]! }));
  if (lienGoogle) liste.push({ id: "google", nom: "Avis Google", lien: lienGoogle });
  return liste;
}

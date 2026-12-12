const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * La version HTML du même mail (lot final, point 5 : un texte en clair accompagne le HTML) : mêmes mots, la ligne
 * « Répondre en ligne » devient un bouton ; aucun lien raccourci, quelques kilo-octets.
 */
/** Le bouton (contour) vers la page de la demande. */
const boutonDepot = (url: string, texte = "Déposer mon devis") =>
  `<a href="${echapper(url)}" class="m-contour" style="display:inline-block;margin:6px 0 10px;padding:10px 20px;border-radius:999px;border:2px solid #130901;color:#130901;font-weight:700;text-decoration:none">${texte}</a>`;

export function mailEnHtml(texte: string, lien: string | null): string {
  const blocs = texte.split("\n\n").map((b) => {
    // La signature en gris neutre (8 décembre 2026 : jamais de marron ; avant, #99844C).
    if (b.startsWith("--\n")) return `<p class="m-pied" style="margin:24px 0 0;color:#555555;font-size:12px">${echapper(b.slice(3))}</p>`;
    const lignes = b.split("\n").map((l) => {
      const m = lien ? /^(Répondre|Réponds) en ligne, sans inscription : (\S+)$/.exec(l) : null;
      if (m) return `<a href="${echapper(m[2]!)}" class="m-bouton" style="display:inline-block;margin:6px 0 10px;padding:12px 22px;border-radius:999px;background:#FED206;color:#130901;font-weight:700;text-decoration:none">${m[1]} en ligne</a><br><span class="m-pied" style="color:#4F4B45;font-size:13px">Sans inscription.</span>`;
      // Demande de prix individuelle (Greg, 12 novembre 2026) : répondre à l'e-mail vient d'abord ; la saisie en ligne est
      // une solution secondaire, donc un bouton discret (contour), pas le bouton jaune.
      // RÈGLE CHANGÉE (Greg, 11-12 décembre 2026, le devis PDF d'abord) : avant, « Vous pouvez aussi chiffrer en ligne » et le
      // bouton « Chiffrer en ligne » ; maintenant la relance dit « déposer votre devis PDF sur cette page » et le bouton
      // s'appelle comme celui de la page, « Déposer mon devis ». Le 12 décembre, la nouvelle phrase ne devenait plus un
      // bouton (lien en texte brut dans la relance) : corrigé ici.
      const s = lien ? /^(Vous pouvez aussi déposer votre devis PDF sur cette page|Tu peux aussi déposer ton devis PDF sur cette page), sans inscription : (\S+)$/.exec(l) : null;
      if (s) return `${echapper(s[1]!)}, sans inscription :<br>${boutonDepot(s[2]!)}`;
      // Greg, 17 novembre 2026 (e-mail court) : le lien de la demande, seul sur sa ligne, devient un bouton.
      const u = lien ? /^(https?:\/\/\S+\/(?:chiffrer|achat-groupe)\/\S+)$/.exec(l) : null;
      if (u) return boutonDepot(u[1]!, /\/achat-groupe\//.test(u[1]!) ? "Chiffrer en ligne" : "Déposer mon devis");
      return echapper(l);
    });
    return `<p style="margin:0 0 14px">${lignes.join("<br>")}</p>`;
  });
  // Le corps seulement (8 décembre 2026) : la mise en page commune (`miseEnPage`) l'habille (logo, carte, pied, clair et
  // sombre). Avant : un document HTML complet, emboîté tel quel dans la carte.
  return blocs.join("");
}

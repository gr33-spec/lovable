/**
 * LA MESURE D'AUDIENCE MAISON (Greg, 18 décembre 2026 : « pas de Vercel Web Analytics, un compteur maison, gratuit ») :
 * des visites ANONYMES des pages publiques, sans cookie, sans adresse IP gardée, sans empreinte du navigateur gardée.
 * On ne garde que le jour, la page, la provenance et le type d'appareil. Le visiteur unique du jour est approché par une
 * empreinte hachée avec un sel du jour, jetée chaque nuit (côté serveur). Ce module ne fait que ranger : aucun stockage.
 */

/** Les pages de Mobiiz mesurées (les sites des artisans sont comptés à part, par site). */
export const PAGES_MESUREES = ["accueil", "tarifs", "page_locale", "legales"] as const;
export type PageMesuree = (typeof PAGES_MESUREES)[number];

export const LIBELLES_PAGES: Record<PageMesuree, string> = {
  accueil: "Page d'accueil",
  tarifs: "Tarifs",
  page_locale: "Page Côtes-d'Armor",
  legales: "Pages légales",
};

export const PROVENANCES = ["direct", "google", "autre_moteur", "facebook", "instagram", "linkedin", "youtube", "tiktok", "site_artisan", "interne", "autre_site"] as const;
export type ProvenanceVisite = (typeof PROVENANCES)[number];

export const LIBELLES_PROVENANCES: Record<ProvenanceVisite, string> = {
  direct: "Direct (lien tapé ou partagé)",
  google: "Google",
  autre_moteur: "Autre moteur (Bing, Qwant…)",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  tiktok: "TikTok",
  site_artisan: "Lien d'un site d'artisan",
  interne: "Une autre page de Mobiiz",
  autre_site: "Un autre site",
};

export type Appareil = "telephone" | "ordinateur";

/** La page mesurée d'un chemin : une page de Mobiiz, un site d'artisan (son adresse), ou rien (jamais l'app). */
export function pageMesuree(chemin: string): { page: PageMesuree } | { site: string } | null {
  const c = (chemin.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  if (c === "/" || c === "/decouvrir") return { page: "accueil" };
  if (c === "/tarifs") return { page: "tarifs" };
  if (c === "/couvreurs-cotes-d-armor") return { page: "page_locale" };
  if (["/cgu", "/confidentialite", "/conditions-negoce", "/mentions-legales"].includes(c)) return { page: "legales" };
  const site = /^\/e\/([a-z0-9][a-z0-9-]{0,80})$/.exec(c);
  if (site) return { site: site[1]! };
  return null;
}

/** Robots connus, aperçus de liens et navigateurs automatisés : jamais comptés. Sans navigateur annoncé non plus. */
export function estUnRobot(ua: string | undefined | null): boolean {
  if (!ua || ua.trim().length < 10) return true;
  return /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|discord|slack|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl\/|wget|python|java\/|go-http|okhttp|axios|node-fetch|undici|postman|insomnia|playwright|puppeteer|phantom|selenium|scrapy|httpclient|libwww|ahrefs|semrush|mj12|dotbot|petalbot|yandex|baidu|bytespider|gptbot|claudebot|perplexity|ccbot|applebot|bingpreview|google-inspectiontool|googleother|feedfetcher|vercel/i.test(ua);
}

/** Téléphone (tablette comprise) ou ordinateur, d'après l'agent du navigateur (lu, jamais gardé). */
export function appareilDe(ua: string | undefined | null): Appareil {
  return /mobi|android|iphone|ipad|ipod|tablet|silk|kindle|opera mini/i.test(ua ?? "") ? "telephone" : "ordinateur";
}

/** D'où vient le visiteur, d'après la page d'avant (le « referrer ») ; seul le résultat est gardé, jamais l'adresse. */
export function provenanceDe(referrer: string | undefined | null, hote?: string | null): ProvenanceVisite {
  if (!referrer) return "direct";
  const m = /^https?:\/\/([^/:?#]+)(?::\d+)?([^?#]*)/i.exec(referrer.trim());
  if (!m) return "direct";
  const u = { pathname: m[2] || "/" };
  const h = m[1]!.toLowerCase().replace(/^www\./, "");
  const ici = (hote ?? "").toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "");
  if (ici && h === ici) return /^\/e\//.test(u.pathname) ? "site_artisan" : "interne";
  if (/(^|\.)google\.[a-z.]+$/.test(h)) return "google";
  if (/(^|\.)(bing\.com|duckduckgo\.com|qwant\.com|ecosia\.org|yahoo\.[a-z.]+|search\.brave\.com|lilo\.org|startpage\.com)$/.test(h)) return "autre_moteur";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(h)) return "facebook";
  if (/(^|\.)instagram\.com$/.test(h)) return "instagram";
  if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(h)) return "linkedin";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return "youtube";
  if (/(^|\.)tiktok\.com$/.test(h)) return "tiktok";
  if (/(^|\.)mobiiz\.fr$/.test(h)) return /^\/e\//.test(u.pathname) ? "site_artisan" : "interne";
  return "autre_site";
}

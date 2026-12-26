import { NOM_APP } from "@/lib/nom";
/**
 * Les pages légales (plan du 20 octobre 2026, bloc 6 ; mise en conformité du 24 octobre) : l'éditeur, les hébergeurs, la
 * version des CGU acceptée à l'inscription.
 *
 * LE REPÈRE « [A COMPLETER] » (Greg, 24 octobre 2026) : une information que seul Greg peut donner (Kbis, contact,
 * directeur de la publication). Il est le même partout (`A_COMPLETER`) et la construction de PRODUCTION échoue tant qu'il
 * reste dans une page (`scripts/garde-a-completer.mjs`, lancé avant `next build`). Liste dans `docs/groupe/CONFORMITE.md`.
 */
export const A_COMPLETER = "[A COMPLETER]";

/**
 * La version des CGU artisan. Une version MAJEURE (`VERSION_CGU_MAJEURE`) est redemandée à chaque compte, à sa prochaine
 * connexion, par l'écran « Nos conditions ont changé » (`CguAJour`), avec `RESUME_CGU`. RÈGLE CHANGÉE (Greg, 19 décembre
 * 2026) : avant, la version du 27 octobre 2026.
 */
export const VERSION_CGU = "2026-12-26";
/** La dernière version qui demande une nouvelle acceptation : un compte qui a accepté avant la voit et l'accepte. */
export const VERSION_CGU_MAJEURE = "2026-12-19";
/** Ce qui change, en trois lignes (tutoiement, comme l'application) : l'écran « Nos conditions ont changé ». */
export const RESUME_CGU: readonly string[] = [
  "Pro passe au prix de lancement de 19,90 € HT par mois, garanti tant que ton abonnement reste actif.",
  "Les achats groupés sont gratuits : tu reçois une offre, tu commandes directement au négoce, livraison toujours chiffrée.",
  "Mobiiz t'aide pour ta liste, mais peut se tromper : vérifie-la avant l'envoi.",
];

/** Une version acceptée (« 2026-10-22 ») est-elle à jour ? Les versions sont des dates : l'ordre alphabétique suffit. */
export const cguAJour = (acceptee: string | null | undefined) => !!acceptee && acceptee >= VERSION_CGU_MAJEURE;

export const EDITEUR = {
  nom: "BATI INVEST",
  forme: "SARL",
  capital: "1 000",
  rcs: "Saint-Brieuc",
  siren: "910 796 325",
  siret: "910 796 325 00017",
  adresse: "6 impasse du Ouipoure, 22620 Ploubazlanec",
  tva: "FR61910796325",
  produit: NOM_APP,
  /** Le directeur de la publication (LCEN, art. 6-III). */
  directeurPublication: "Grégory Roy, gérant",
  /** L'adresse e-mail de contact (LCEN) et des demandes RGPD. */
  contact: "contact@mobiiz.fr",
};

/** L'hébergeur du site et de l'API (code : `vercel.json`, région `fra1`). */
export const HEBERGEUR = { nom: "Vercel Inc.", adresse: "440 N Barranca Ave #4133, Covina, CA 91723, États-Unis", site: "vercel.com", serveurs: "Francfort (Allemagne, Union européenne)" };
/**
 * L'hébergeur de la base de données (code : PostgreSQL chez Neon, `docs/ARCHITECTURE.md`). Neon appartient à Databricks
 * depuis 2025 : le contrat est signé avec Databricks, Inc., maison mère de Neon, LLC (neon.com/platform-terms, vu le
 * 26 octobre 2026), adresse de sa notice de confidentialité (neon.com/privacy-policy).
 */
export const HEBERGEUR_BASE = { nom: "Neon, LLC (groupe Databricks, Inc.)", adresse: "160 Spear Street, Suite 1300, San Francisco, CA 94105, États-Unis", site: "neon.com", serveurs: "Francfort (Allemagne, Union européenne)" };

/** Le tribunal compétent (CGU et conditions négoces, Greg, 24 octobre 2026). */
export const TRIBUNAL = "tribunal de commerce de Saint-Brieuc";

/** Le pied de toutes les pages : les quatre documents et le contact. */
export const PAGES_LEGALES: readonly { href: string; label: string }[] = [
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/cgu", label: "CGU" },
  { href: "/conditions-negoce", label: "Conditions négoces" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/mentions-legales#contact", label: "Contact" },
];

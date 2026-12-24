import { reseauxLus, type Reseaux } from "./reseaux.js";
import { teinteDeLaPage, themeDuMetier, type Prestation, type ThemeMetier } from "./themes.js";

/**
 * MA PAGE MOBIIZ (Greg, 16 novembre 2026) : ce qui se décide sans base ni écran. L'adresse de la page, les trois modèles,
 * les rubriques qui s'affichent (JAMAIS une rubrique vide), les données structurées pour Google (LocalBusiness), et ce que
 * « Mobiiz m'aide à l'écrire » propose quand l'IA ne répond pas (le code seul, à partir du profil).
 */

/* ------------------------------------------------------------------------------------------------------------ Adresse */

/** `mobiiz.fr/e/<adresse>` : 3 à 50 caractères, minuscules, chiffres et tirets. */
export const ADRESSE_PAGE_MIN = 3;
export const ADRESSE_PAGE_MAX = 50;
/**
 * Les adresses que personne ne prend. Audit du 27 novembre 2026 (cahier 03 : « noms réservés, prise de contrôle de
 * sous-domaine impossible ») : en plus des écrans de Mobiiz, les noms qu'un sous-domaine `<adresse>.mobiiz.fr` ne doit
 * jamais porter (messagerie, technique, marque), au cas où les sites passeraient un jour en sous-domaines.
 */
const MOTS_RESERVES = new Set([
  "admin", "api", "v1", "mobiiz", "aide", "nouveau", "nouvelle", "compte", "connexion", "inscription", "page", "pages", "e", "test", "contact", "support", "negoce", "negoces", "missions", "www",
  "app", "site", "sites", "mon-site", "web", "mail", "email", "smtp", "imap", "pop", "mx", "webmail", "ns1", "ns2", "dns", "cdn", "static", "assets", "img", "images", "media", "fichiers",
  "blog", "docs", "doc", "status", "statut", "securite", "security", "auth", "login", "dev", "staging", "preprod", "prod", "demo", "api-test", "tarifs", "cgu", "legal", "mentions-legales",
  "confidentialite", "facture", "factures", "paiement", "abonnement", "stripe", "artisan", "artisans", "admin-mobiiz", "equipe-mobiiz", "mobiiz-fr", "bati-invest",
]);

/** « Toits Martin & Fils (SARL) » → « toits-martin-fils-sarl ». */
export function adresseDepuis(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, ADRESSE_PAGE_MAX)
    .replace(/-+$/g, "");
}

/** La raison d'un refus d'adresse (une phrase pour l'artisan), ou null si elle est valable. */
export function refusAdresse(adresse: string): string | null {
  if (adresse.length < ADRESSE_PAGE_MIN) return `Au moins ${ADRESSE_PAGE_MIN} caractères.`;
  if (adresse.length > ADRESSE_PAGE_MAX) return `${ADRESSE_PAGE_MAX} caractères au plus.`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(adresse)) return "Seulement des lettres sans accent, des chiffres et des tirets.";
  if (MOTS_RESERVES.has(adresse)) return "Cette adresse est réservée.";
  return null;
}

/** Les adresses à essayer dans l'ordre pour une entreprise : son nom, son nom et sa ville, puis numérotées. */
export function adressesCandidates(nom: string, ville: string | null | undefined): string[] {
  const base = adresseDepuis(nom);
  const sure = refusAdresse(base) ? `entreprise-${base}`.replace(/-$/, "").slice(0, ADRESSE_PAGE_MAX) : base;
  const avecVille = ville ? adresseDepuis(`${nom} ${ville}`) : null;
  const liste = [sure, ...(avecVille && avecVille !== sure && !refusAdresse(avecVille) ? [avecVille] : [])];
  for (let i = 2; i <= 99; i++) liste.push(`${sure.slice(0, ADRESSE_PAGE_MAX - 3)}-${i}`);
  return liste.filter((a) => !refusAdresse(a));
}

/* ------------------------------------------------------------------------------------------------------------ Contenu */

/** Les certifications et assurances les plus déclarées (pastilles à toucher) ; l'artisan peut en écrire d'autres. */
/**
 * Relecture du juriste (16 novembre 2026) : pas de « Garantie de parfait achèvement » (une garantie que la loi impose à
 * tous, présentée comme un avantage propre : pratique trompeuse) ni d'« Artisan certifié CMA » (pas un label reconnu).
 */
export const CERTIFICATIONS_SUGGEREES = ["Assurance décennale", "Responsabilité civile pro", "RGE", "Qualibat", "Qualifelec", "QualiPV", "QualiPAC", "Qualigaz"] as const;

export const LIMITES_PAGE = {
  accroche: 90,
  presentation: 900,
  zone: 120,
  horaires: 200,
  telephone: 25,
  siteWeb: 200,
  certification: 60,
  certifications: 10,
  legende: 120,
  photos: 20,
  prestations: 6,
  prestationTitre: 60,
  prestationTexte: 200,
  realisationTitre: 80,
  /** Les détails d'un chantier (Greg, 5 décembre 2026), tous facultatifs. */
  realisationCommune: 60,
  realisationTypeTravaux: 60,
  realisationDescriptif: 400,
  creeeEn: { min: 1900 },
} as const;

/** Une photo prête : ses variantes (largeur → adresses AVIF et WebP), dans l'ordre de la galerie. */
export interface PhotoPublique {
  id: string;
  legende: string | null;
  largeur: number;
  hauteur: number;
  variantes: { largeur: number; avif: string; webp: string }[];
  /** Version JPEG 1200 px, pour l'image d'aperçu des réseaux (WhatsApp, Facebook). */
  partage: string | null;
}

/** Un chantier réalisé : son titre (« Toiture ardoise · Paimpol ») et ses photos, la première en grand. */
export interface RealisationPublique {
  id: string;
  titre: string;
  /**
   * Les détails du chantier (Greg, 5 décembre 2026), tous facultatifs : la commune, l'année, le type de travaux et un court
   * descriptif, montrés dans la fiche qui s'ouvre au toucher de la photo.
   */
  commune?: string | null;
  annee?: number | null;
  typeTravaux?: string | null;
  descriptif?: string | null;
  photos: PhotoPublique[];
  /** Un chantier d'exemple de l'aperçu (Greg, 29 novembre 2026) : marqué « Exemple », jamais publié. */
  exemple?: boolean;
  /**
   * L'AVANT / APRÈS (Greg, 10 décembre 2026) : allumé par l'artisan ET les deux photos prêtes ; sinon absent (le chantier
   * reste une galerie). Les deux photos ont le même cadre (`RATIO_AVANT_APRES`), chacune son réglage au doigt.
   */
  avantApres?: AvantApresPublic | null;
}

/**
 * LE CADRAGE D'UNE PHOTO D'AVANT / APRÈS : le point de l'image au centre du cadre (en %) et le zoom (1 = la photo remplit
 * juste le cadre). Les deux photos d'un chantier sont montrées dans le MÊME cadre, chacune avec le sien.
 */
export interface CadragePhoto {
  x: number;
  y: number;
  zoom: number;
}
export const CADRAGE_NEUTRE: CadragePhoto = { x: 50, y: 50, zoom: 1 };
export const ZOOM_CADRAGE_MAX = 3;
/** Le cadre commun des deux photos : 4 / 3, celui des appareils photo des téléphones (rien n'est perdu sans réglage). */
export const RATIO_AVANT_APRES = 4 / 3;

/** Un cadrage enregistré (JSON), relu avec prudence : hors bornes, il est ramené dedans ; illisible, le cadre neutre. */
export function cadrageLu(v: unknown): CadragePhoto {
  if (!v || typeof v !== "object") return { ...CADRAGE_NEUTRE };
  const o = v as Record<string, unknown>;
  const nombre = (x: unknown, min: number, max: number, defaut: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x * 100) / 100)) : defaut);
  return { x: nombre(o.x, 0, 100, 50), y: nombre(o.y, 0, 100, 50), zoom: nombre(o.zoom, 1, ZOOM_CADRAGE_MAX, 1) };
}

/** Ce que le site reçoit d'un avant / après : les deux photos et leurs cadrages. */
export interface AvantApresPublic {
  avant: PhotoPublique;
  apres: PhotoPublique;
  cadrageAvant: CadragePhoto;
  cadrageApres: CadragePhoto;
}

/** Le premier avant / après en vedette (un seul) ; les autres chantiers restent dans le carrousel, dans leur ordre. */
export function vedetteEtCarrousel<R extends { avantApres?: AvantApresPublic | null }>(realisations: readonly R[]): { vedette: R | null; carrousel: R[] } {
  const vedette = realisations.find((r) => !!r.avantApres) ?? null;
  return { vedette, carrousel: realisations.filter((r) => r !== vedette) };
}

/** Ce que la page publique reçoit de l'API : tout est déjà filtré (rien de personnel sans le choix de l'artisan). */
export interface ContenuPage {
  /** L'aperçu de l'éditeur seulement (Greg, 29 novembre 2026) : ce qui est un exemple, marqué « Exemple », jamais publié. */
  exemples?: { presentation?: boolean };
  adresse: string;
  nom: string;
  metierPrincipal: string;
  metiers: string[];
  titrePersonnalise?: string | null;
  accroche: string | null;
  presentation: string | null;
  zone: string | null;
  /** La zone en choix simples (Greg, 7 décembre 2026) : la phrase entière et sa forme courte ; null si rien n'est connu. */
  zoneIntervention?: { phrase: string; court: string } | null;
  horaires: string | null;
  telephone: string | null;
  siteWeb: string | null;
  /** Le lien de la fiche Google de l'entreprise (bouton « Voir nos avis Google ») ; jamais une note recopiée. */
  lienGoogle: string | null;
  /** Les réseaux sociaux (Greg, 11 décembre 2026) : des liens propres, absent ou vide = rien ne s'affiche. */
  reseaux?: Reseaux;
  /** Les engagements que l'artisan coche lui-même (`ENGAGEMENTS`), affichés dans le bandeau de garanties. */
  engagements: string[];
  /** L'adresse postale : seulement si l'artisan a coché « Afficher mon adresse ». */
  adressePostale: string | null;
  creeeEn: number | null;
  certifications: string[];
  verifiee: boolean;
  /** Le SIRET de l'entreprise (mentions légales de la page, LCEN) ; null s'il n'est pas renseigné. */
  siret: string | null;
  /** La teinte choisie (une des quatre), sinon null : celle du métier. */
  couleur: string | null;
  /** La couleur des boutons choisie (une de `COULEURS_BOUTONS`), sinon null : le jaune Mobiiz. */
  couleurBoutons: string | null;
  /** Le modèle de site choisi (`MODELES_SITE`), sinon null : le premier. Un habillage, jamais le contenu. */
  modele?: string | null;
  /** Le design (`designDe`) : « 2026 » pour la passe 2026, absent ou null pour le design d'origine. Un habillage. */
  design?: string | null;
  logo: string | null;
  couverture: PhotoPublique | null;
  /**
   * La photo par défaut du métier (ou choisie dans la galerie), qui ouvre la page tant que l'artisan n'a pas mis sa
   * propre couverture (Greg, 17 novembre 2026), et son crédit quand la licence l'exige.
   */
  photoDefaut: PhotoPublique | null;
  creditPhoto: string | null;
  prestations: Prestation[];
  realisations: RealisationPublique[];
  /** La photo de l'artisan ou de l'équipe (« À propos »), si elle existe. */
  photoEquipe: PhotoPublique | null;
  /** Missions ouvertes ET une disponibilité publiée ; sinon null. */
  majLe: string;
}

/**
 * LES COMMUNES OÙ L'ARTISAN A TRAVAILLÉ (passe 2026) : celles qu'il a lui-même écrites sur ses chantiers, sans doublon, dans
 * l'ordre de ses chantiers, huit au plus. Rien n'est deviné ni calculé (aucune carte, aucun service extérieur) ; un chantier
 * d'exemple n'en donne aucune.
 */
export const COMMUNES_AFFICHEES_MAX = 8;
export function communesDesChantiers(realisations: readonly Pick<RealisationPublique, "commune" | "exemple">[]): string[] {
  const vues = new Map<string, string>();
  for (const r of realisations) {
    const v = r.exemple ? "" : (r.commune ?? "").trim().replace(/\s+/g, " ");
    if (!v) continue;
    const cle = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\s'’-]+/g, " ");
    if (!vues.has(cle)) vues.set(cle, villeLisible(v));
  }
  return [...vues.values()].slice(0, COMMUNES_AFFICHEES_MAX);
}

/** La ville de la zone (« Lannion, Perros-Guirec et le Trégor » → « Lannion »). */
export function villeDeLaZone(zone: string | null | undefined): string | null {
  const v = zone?.split(/[,;/(]| et | - /)[0]?.trim();
  return v ? villeLisible(v) : null;
}

const PETITS_MOTS = new Set(["en", "sur", "sous", "de", "du", "des", "la", "le", "les", "lès", "lez", "d", "l", "aux", "au"]);

/**
 * Une ville écrite tout en capitales (« PLOUBAZLANEC », « SAINT-QUAY-PORTRIEUX », souvent celle du registre) se lit
 * « Ploubazlanec », « Saint-Quay-Portrieux », « Bourg-en-Bresse » (retour de Greg, 17 novembre 2026 : le grand titre criait).
 * Une ville déjà écrite avec des minuscules reste telle quelle.
 */
export function villeLisible(ville: string): string {
  // Greg, 17 novembre 2026 : « majuscule initiale seulement » ; une ville tapée tout en minuscules prend aussi sa majuscule.
  const tout = ville === ville.toUpperCase() && /[A-ZÀ-Ý]/.test(ville);
  const rien = ville === ville.toLowerCase() && /[a-zà-ÿ]/.test(ville);
  if (!tout && !rien) return ville;
  let premier = true;
  return ville.toLowerCase().replace(/[a-zà-ÿœæ]+/g, (mot) => {
    const garder = !premier && PETITS_MOTS.has(mot);
    premier = false;
    return garder ? mot : mot[0]!.toUpperCase() + mot.slice(1);
  });
}

/** La zone telle qu'on l'écrit sur la page : chaque ville lisible (« PLOUBAZLANEC, PAIMPOL » → « Ploubazlanec, Paimpol »). */
export function zoneLisible(zone: string | null | undefined): string | null {
  const z = zone?.trim();
  if (!z) return null;
  // Chaque morceau entre virgules, « et », parenthèses : une ville à elle seule.
  return z.replace(/(?:(?! et )[^,;/()])+/gi, (morceau) => {
    const t = morceau.trim();
    return t ? morceau.replace(t, villeLisible(t)) : morceau;
  });
}

/**
 * La présentation sur la page (Greg, 17 novembre 2026 : « le texte n'apparaît pas deux fois ») : la première phrase va
 * dans la carte des prestations, la suite dans « À propos ». Une seule phrase : pas de carte, tout dans « À propos ».
 */
export function decouperPresentation(presentation: string | null | undefined): { carte: string | null; suite: string | null } {
  const texte = presentation?.trim();
  if (!texte) return { carte: null, suite: null };
  const m = /^([\s\S]*?[.!?…])(\s+)([\s\S]*\S[\s\S]*)$/.exec(texte);
  if (!m || !m[3]!.trim()) return { carte: null, suite: texte };
  return { carte: m[1]!.trim(), suite: m[3]!.trim() };
}

/** Le GRAND TITRE de l'accueil : le métier et la ville (« Couvreur à Lannion ») ; le nom de l'entreprise vient dessous. */
export function titreAccueil(c: Pick<ContenuPage, "metierPrincipal" | "zone" | "titrePersonnalise">): string {
  if (c.titrePersonnalise) return c.titrePersonnalise;
  const theme = themeDuMetier(c.metierPrincipal);
  const ville = villeDeLaZone(c.zone);
  return ville ? `${theme.nom} à ${ville}` : theme.nom;
}

/**
 * La ligne de preuves sous le titre (« Entreprise vérifiée · Décennale · 15 ans d'expérience ») : seulement ce qui est
 * vrai (SIRET vérifié, déclarations de l'artisan, année de création) ; trois au plus.
 */
export function preuvesCourtes(c: Pick<ContenuPage, "verifiee" | "certifications" | "creeeEn">, annee: number): string[] {
  const r: string[] = [];
  if (c.verifiee) r.push("Entreprise vérifiée");
  const decennale = c.certifications.find((x) => /d[ée]cennale/i.test(x));
  if (decennale) r.push("Décennale");
  if (c.creeeEn && annee - c.creeeEn >= 2) r.push(`${annee - c.creeeEn} ans d'expérience`);
  for (const x of c.certifications) if (r.length < 3 && x !== decennale && !/responsabilit/i.test(x)) r.push(x);
  return r.slice(0, 3);
}

/** La teinte de la page (une des quatre) : celle de l'artisan, sinon celle de son métier. */
export function teinteDe(c: Pick<ContenuPage, "couleur" | "metierPrincipal">): string {
  return teinteDeLaPage(c.couleur, c.metierPrincipal).hex;
}

/** La photo d'accueil : la couverture choisie, sinon la première photo du premier chantier, sinon aucune. */
export function photoAccueil(c: Pick<ContenuPage, "couverture" | "realisations"> & Partial<Pick<ContenuPage, "photoDefaut">>): PhotoPublique | null {
  // RÈGLE CHANGÉE (Greg, 17 novembre 2026) : sans couverture à lui, la photo par défaut de son métier ouvre la page
  // (avant : la première photo de ses chantiers).
  return c.couverture ?? c.photoDefaut ?? c.realisations[0]?.photos[0] ?? null;
}

export const RUBRIQUES = [
  { id: "prestations", menu: "Prestations" },
  { id: "realisations", menu: "Réalisations" },
  { id: "a-propos", menu: "À propos" },
  { id: "zone", menu: "Zone" },
  { id: "contact", menu: "Contact" },
] as const;
export type Rubrique = (typeof RUBRIQUES)[number]["id"];

/** Les rubriques qui ont un contenu, dans l'ordre : une rubrique vide n'apparaît JAMAIS (ni dans la page ni dans le menu). */
export function rubriquesVisibles(c: ContenuPage): Rubrique[] {
  const r: Rubrique[] = [];
  if (c.prestations.length > 0) r.push("prestations");
  if (c.realisations.length > 0) r.push("realisations");
  // L'accroche se lit sous le grand titre de l'accueil (maquette de Greg, 17 novembre 2026) : seule, elle ne fait pas « À propos ».
  if (c.presentation?.trim() || c.photoEquipe || c.certifications.length > 0 || c.verifiee || c.creeeEn) r.push("a-propos");
  if (c.zone?.trim() || c.adressePostale?.trim()) r.push("zone");
  r.push("contact");
  return r;
}

/** Le menu du haut : Prestations, Réalisations, À propos, Contact (la zone n'y est pas : elle suit « À propos »). */
export function menuDeLaPage(c: ContenuPage): { id: Rubrique; libelle: string }[] {
  const v = rubriquesVisibles(c);
  return RUBRIQUES.filter((r) => r.id !== "zone" && v.includes(r.id)).map((r) => ({ id: r.id, libelle: r.menu }));
}

/** Le type schema.org le plus précis connu pour le métier (sinon LocalBusiness du bâtiment). */
const TYPES_SCHEMA: Record<string, string> = {
  roofing: "RoofingContractor",
  painting: "HousePainter",
  electrical: "Electrician",
  plumbing: "Plumber",
  hvac: "HVACBusiness",
  general: "GeneralContractor",
};

/** Le titre de l'onglet et de Google : « Couvreur à Lannion – Toits Martin ». */
export function titreDeLaPage(c: Pick<ContenuPage, "nom" | "metierPrincipal" | "zone">): string {
  // RÈGLE CHANGÉE (Greg, 8 décembre 2026) : « Couvreur à Ploubazlanec · BATI INVEST » (la ville seule, lisible, et un
  // point médian). Avant : « Couvreur à <zone telle qu'écrite> – Nom » (une zone « 30 km autour de … » y passait entière).
  const theme = themeDuMetier(c.metierPrincipal);
  const ville = villeDeLaZone(c.zone);
  return `${theme.nom}${ville ? ` à ${ville}` : ""} · ${c.nom}`;
}

/** La description pour Google et les réseaux : l'accroche ou la présentation, coupée proprement à 160 caractères. */
export function descriptionDeLaPage(c: Pick<ContenuPage, "nom" | "metierPrincipal" | "zone" | "accroche" | "presentation" | "metiers">, libelles: Record<string, string>): string {
  const theme = themeDuMetier(c.metierPrincipal);
  const base = [c.accroche?.trim(), c.presentation?.trim()].filter(Boolean).join(". ") || `${c.nom}, ${theme.nom.toLowerCase()}${villeDeLaZone(c.zone) ? ` à ${villeDeLaZone(c.zone)}` : ""}. ${c.metiers.map((m) => libelles[m] ?? m).join(", ")}.`;
  const plat = base.replace(/\s+/g, " ").trim();
  if (plat.length <= 160) return plat;
  const coupe = plat.slice(0, 157);
  return `${coupe.slice(0, Math.max(coupe.lastIndexOf(" "), 120))}…`;
}

/** Les données structurées (JSON-LD) : jamais d'adresse exacte sans le choix de l'artisan, jamais de note inventée. */
export function donneesStructurees(c: ContenuPage, url: string, libelles: Record<string, string>): Record<string, unknown> {
  const d: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": TYPES_SCHEMA[c.metierPrincipal] ?? "HomeAndConstructionBusiness",
    name: c.nom,
    url,
    description: descriptionDeLaPage(c, libelles),
  };
  if (c.telephone) d.telephone = c.telephone;
  // Référencement (Greg, 8 décembre 2026) : la zone réglée (« 30 km autour de Ploubazlanec ») d'abord, sinon le texte.
  const zone = c.zoneIntervention?.court ?? (c.zone ? zoneLisible(c.zone) : null);
  if (zone) d.areaServed = zone;
  const ville = villeDeLaZone(c.zone);
  if (c.adressePostale) d.address = adresseStructuree(c.adressePostale);
  // Sans « Afficher mon adresse », la ville seule (déjà dans le titre de la page), jamais la rue.
  else if (ville) d.address = { "@type": "PostalAddress", addressLocality: ville, addressCountry: "FR" };
  if (c.logo) d.logo = c.logo;
  const image = photoAccueil(c)?.partage ?? null;
  if (image) d.image = image;
  // Les réseaux sociaux aussi (Greg, 11 décembre 2026) : Google relie la fiche de l'entreprise à ses pages.
  const memes = [...new Set([c.siteWeb, lienGooglePropre(c.lienGoogle), ...Object.values(reseauxLus(c.reseaux))].filter((x): x is string => !!x))];
  if (memes.length) d.sameAs = memes;
  if (c.creeeEn) d.foundingDate = String(c.creeeEn);
  if (c.metiers.length) d.knowsAbout = c.metiers.map((m) => libelles[m] ?? m);
  // Des horaires que Google comprend (« Mo-Fr 08:00-18:00 »), sinon rien : un texte libre n'est pas lu par les moteurs.
  const heures = horairesStructures(c.horaires);
  if (heures) d.openingHours = heures;
  if (c.prestations.length) d.makesOffer = c.prestations.map((x) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: x.titre, description: x.texte } }));
  return d;
}

/** L'adresse affichée par l'artisan, découpée pour Google : rue, code postal, ville (« 3 rue des Ardoises, 22300 Lannion »). */
export function adresseStructuree(adresse: string): Record<string, string> {
  const a = adresse.replace(/\s+/g, " ").trim();
  const m = /^(.*?)[,\s]*\b(\d{5})\s+(.+)$/.exec(a);
  if (!m || !m[1]) return { "@type": "PostalAddress", streetAddress: a, addressCountry: "FR" };
  return { "@type": "PostalAddress", streetAddress: m[1].trim(), postalCode: m[2]!, addressLocality: villeLisible(m[3]!.trim()), addressCountry: "FR" };
}

const JOURS_SCHEMA: Record<string, string> = { lundi: "Mo", mardi: "Tu", mercredi: "We", jeudi: "Th", vendredi: "Fr", samedi: "Sa", dimanche: "Su" };

/**
 * Les horaires écrits par l'artisan, traduits pour Google quand ils sont simples : « Du lundi au vendredi, 8 h à 18 h »
 * → « Mo-Fr 08:00-18:00 » ; « 8h-18h » seul → du lundi au vendredi. Sinon null (rien d'inventé).
 */
export function horairesStructures(texte: string | null | undefined): string | null {
  const t = texte?.toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return null;
  const h = /(\d{1,2})\s*h\s*(\d{2})?\s*(?:à|-|–|a)\s*(\d{1,2})\s*h\s*(\d{2})?/.exec(t);
  if (!h) return null;
  const debut = Number(h[1]), fin = Number(h[3]);
  if (debut > 23 || fin > 24 || fin <= debut) return null;
  const hh = (x: number, mm?: string) => `${String(x).padStart(2, "0")}:${mm ?? "00"}`;
  const jours = Object.keys(JOURS_SCHEMA).filter((j) => t.includes(j));
  let plage: string;
  if (jours.length === 0) plage = "Mo-Fr";
  else if (jours.length === 2 && /\b(?:du|de)\s+\w+\s+(?:au|à)\s+\w+/.test(t)) plage = `${JOURS_SCHEMA[jours[0]!]}-${JOURS_SCHEMA[jours[1]!]}`;
  else if (jours.length === 2 && /\w+\s*-\s*\w+/.test(t.split(/\d/)[0]!)) plage = `${JOURS_SCHEMA[jours[0]!]}-${JOURS_SCHEMA[jours[1]!]}`;
  else plage = jours.map((j) => JOURS_SCHEMA[j]).join(",");
  return `${plage} ${hh(debut, h[2])}-${hh(fin, h[4])}`;
}

/* -------------------------------------------------------------------------------------------- Textes et coordonnées */

/** Un lien de site web propre (https ajouté s'il manque), ou null s'il n'en est pas un. */
export function siteWebPropre(v: string | null | undefined): string | null {
  const brut = v?.trim();
  if (!brut) return null;
  const avec = /^https?:\/\//i.test(brut) ? brut : `https://${brut}`;
  // Le moteur n'a pas `URL` (ni navigateur ni Node) : protocole web, hôte à point, ni identifiant ni espace.
  const m = /^(https?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(:\d{1,5})?(\/[^\s]*)?$/i.exec(avec);
  if (!m) return null;
  return `${m[1]!.toLowerCase()}://${m[2]!.toLowerCase()}${m[3] ?? ""}${m[4] ?? ""}`.replace(/\/$/, "");
}

/**
 * LES ENGAGEMENTS COCHÉS PAR L'ARTISAN (Greg, 18 novembre 2026) : jamais écrits par Mobiiz, seulement ce qu'il coche.
 * RÈGLE CHANGÉE : avant, « Devis gratuit » était retiré comme texte inventé ; maintenant il s'affiche s'il le coche.
 */
export const ENGAGEMENTS = ["Devis gratuit", "Déplacement gratuit", "Intervention rapide"] as const;

/** Les engagements reconnus, dans l'ordre de la liste, sans doublon. */
export const engagementsPropres = (v: readonly string[] | null | undefined): string[] => ENGAGEMENTS.filter((e) => v?.includes(e));

/** Les adresses de fiche Google acceptées (Google Maps, fiche d'établissement, liens courts de partage). */
const HOTES_GOOGLE = /^(?:(?:www|maps|business|search)\.)?google\.(?:com|fr|be|ch|lu|ca|de|es|it|co\.uk)$|^maps\.app\.goo\.gl$|^g\.page$|^g\.co$|^share\.google$/;

/** Le lien de la fiche Google, propre, ou null s'il ne mène pas chez Google (« Voir nos avis Google »). */
export function lienGooglePropre(v: string | null | undefined): string | null {
  const propre = siteWebPropre(v);
  if (!propre || !propre.startsWith("https://")) return propre && /^http:\/\//.test(propre) ? lienGooglePropre(propre.replace(/^http:/, "https:")) : null;
  const hote = /^https:\/\/([^/:]+)/.exec(propre)![1]!;
  // Saboteur et développeur senior (19 novembre 2026) : un lien de redirection Google (« google.com/url?q=… ») ou l'ancien
  // raccourcisseur « goo.gl » mènent n'importe où ; seuls les vrais liens de fiche passent.
  if (/^https:\/\/[^/]+\/url(?:[/?#]|$)/i.test(propre)) return null;
  return HOTES_GOOGLE.test(hote) ? propre : null;
}

/** Un numéro de téléphone français ou international lisible, ou null. Garde le « + », retire le reste. */
export function telephonePropre(v: string | null | undefined): string | null {
  const brut = v?.trim();
  if (!brut) return null;
  const chiffres = brut.replace(/[^\d+]/g, "");
  if (!/^\+?\d{9,15}$/.test(chiffres)) return null;
  if (/^0\d{9}$/.test(chiffres)) return chiffres.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
  return chiffres;
}

/** Le lien d'appel (`tel:`) : chiffres et « + » seulement. */
export function lienAppel(tel: string): string {
  return `tel:${tel.replace(/[^\d+]/g, "")}`;
}

export type { ThemeMetier, Prestation };

/* ------------------------------------------------------------------------------------------------- Brouillon et publié */

/**
 * BROUILLON ET SITE PUBLIÉ (Greg, 27 novembre 2026, cahier 03 : « aperçu non publié, publication explicite, distinction
 * brouillon / site publié »). L'éditeur modifie le brouillon (la ligne de la page, ses photos, ses chantiers) ; le visiteur
 * lit l'instantané publié. « Publier » recopie le brouillon dans l'instantané. Les champs de la page recopiés : tous ceux
 * de l'éditeur, même ceux qu'un modèle n'affiche pas (rien ne se perd en changeant de modèle).
 */
export const CHAMPS_PUBLIES = [
  "couleur", "couleurBoutons", "modele", "photoDefaut", "prestations", "accroche", "presentation", "telephone", "zone", "horaires", "siteWeb", "lienGoogle", "engagements", "creeeEn", "certifications", "afficherAdresse", "couvertureId", "masquerBadgeVerifie", "titrePersonnalise",
  // Les réseaux sociaux (11 décembre 2026) : absents d'un instantané plus ancien (aucun réseau en ligne).
  "reseaux",
  // La zone en choix simples (7 décembre 2026) : absente d'un instantané plus ancien (l'ancien texte vaut alors).
  "zoneMode", "zoneVille", "zoneCodePostal", "zoneRayonKm", "zoneDepartements",
  // Le design (passe 2026, 24 décembre 2026) : absent d'un instantané plus ancien (le design d'origine reste en ligne).
  "design",
] as const;
export type ChampPublie = (typeof CHAMPS_PUBLIES)[number];

export interface InstantanePublie {
  /** Version du format (pour lire sans risque un ancien instantané après une mise à jour). */
  version: 1;
  champs: Partial<Record<ChampPublie, unknown>>;
  /** Les photos publiées (identifiants), toutes rubriques confondues ; une photo retirée depuis disparaît aussi du site. */
  photos: string[];
  /** Les chantiers publiés, dans leur ordre, avec leur titre et leurs détails au moment de la publication. */
  realisations: RealisationInstantane[];
}

/** Un chantier tel que publié : un instantané d'avant le 5 décembre 2026 n'a que l'identifiant et le titre. */
export interface RealisationInstantane {
  id: string;
  titre: string;
  commune?: string | null;
  annee?: number | null;
  typeTravaux?: string | null;
  descriptif?: string | null;
  /** L'avant / après (10 décembre 2026) : l'interrupteur et les cadrages publiés (absents d'un instantané plus ancien). */
  avantApres?: boolean;
  cadrageAvant?: CadragePhoto | null;
  cadrageApres?: CadragePhoto | null;
}

/** L'avant / après d'un chantier tel qu'il entre dans un instantané (rien quand il est éteint). */
export function avantApresInstantane(r: { avantApres?: unknown; cadrageAvant?: unknown; cadrageApres?: unknown }): Pick<RealisationInstantane, "avantApres" | "cadrageAvant" | "cadrageApres"> {
  return r.avantApres === true ? { avantApres: true, cadrageAvant: cadrageLu(r.cadrageAvant), cadrageApres: cadrageLu(r.cadrageApres) } : {};
}

/** Les détails d'un chantier, propres : un texte vide ou une année hors de 1900…l'an prochain ne valent rien. */
export function detailsRealisation(r: { commune?: unknown; annee?: unknown; typeTravaux?: unknown; descriptif?: unknown }, anneeCourante = new Date().getFullYear()) {
  const texte = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
  const annee = typeof r.annee === "number" && Number.isInteger(r.annee) && r.annee >= 1900 && r.annee <= anneeCourante + 1 ? r.annee : null;
  return {
    commune: texte(r.commune, LIMITES_PAGE.realisationCommune),
    annee,
    typeTravaux: texte(r.typeTravaux, LIMITES_PAGE.realisationTypeTravaux),
    descriptif: typeof r.descriptif === "string" && r.descriptif.trim() ? r.descriptif.trim().slice(0, LIMITES_PAGE.realisationDescriptif) : null,
  };
}

/** « Paimpol · 2012 · Rénovation de toiture » : les détails courts d'un chantier, sur une ligne (rien = null). */
export function ligneDetailsRealisation(r: Pick<RealisationPublique, "commune" | "annee" | "typeTravaux">): string | null {
  const morceaux = [r.commune ? villeLisible(r.commune) : null, r.annee ? String(r.annee) : null, r.typeTravaux ?? null].filter((x): x is string => !!x);
  return morceaux.length ? morceaux.join(" · ") : null;
}

/** Lit un instantané enregistré (JSON) ; un format inconnu vaut « rien de publié ». */
export function instantaneLu(x: unknown): InstantanePublie | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Partial<InstantanePublie>;
  if (o.version !== 1 || !o.champs || typeof o.champs !== "object" || !Array.isArray(o.photos) || !Array.isArray(o.realisations)) return null;
  return { version: 1, champs: o.champs, photos: o.photos.filter((p): p is string => typeof p === "string"), realisations: o.realisations.filter((r): r is RealisationInstantane => !!r && typeof r.id === "string" && typeof r.titre === "string").map((r) => ({ id: r.id, titre: r.titre, ...detailsRealisation(r), ...avantApresInstantane(r) })) };
}

/** Deux instantanés disent-ils la même chose ? (« Tu as des changements pas encore en ligne. ») */
export function memeInstantane(a: InstantanePublie | null, b: InstantanePublie | null): boolean {
  if (!a || !b) return a === b;
  const champs = (i: InstantanePublie) => JSON.stringify(CHAMPS_PUBLIES.map((k) => i.champs[k] ?? null));
  return champs(a) === champs(b) && JSON.stringify(a.photos) === JSON.stringify(b.photos) && JSON.stringify(a.realisations) === JSON.stringify(b.realisations);
}

/**
 * LE DROIT DE PUBLIER (cahier 03 : « préparer les droits de publication dans l'offre payante, sans toucher à Stripe ni aux
 * prix »). Tant que Greg ne l'a pas décidé, le réglage est COUPÉ et tout le monde publie. Allumé, publier demande un
 * abonnement en cours (Pro ou Pro Max) ; la vérification se fait côté serveur.
 */
export function publicationPermise(reglageAllume: boolean, abonnement: { statut: string; periodeFin: Date | null } | null, maintenant: Date): boolean {
  if (!reglageAllume) return true;
  if (!abonnement) return false;
  return (abonnement.statut === "actif" || abonnement.statut === "resilie") && !!abonnement.periodeFin && abonnement.periodeFin > maintenant;
}

/**
 * LE SITE APRÈS UNE RÉSILIATION (Greg, 28 novembre 2026, option 2), seulement quand la publication est réservée à
 * l'abonnement : le site reste en ligne 30 jours après la fin de l'abonnement, un e-mail prévient 7 jours avant le
 * retrait, puis il est retiré de la ligne. Rien n'est effacé (textes, photos, adresse) : réabonné, l'artisan republie en un
 * toucher. `finAcces` : la fin de la période payée ; sans abonnement, la date où la règle a pris effet (au lancement).
 */
export const JOURS_EN_LIGNE_APRES_FIN = 30;
export const JOURS_PREAVIS_RETRAIT = 7;

export function etatDuSiteApresFin(fin: { allume: boolean; abonne: boolean; finAcces: Date | null }, maintenant: Date): { etat: "en-ligne" | "prevenir" | "retirer"; retraitLe: Date | null } {
  if (!fin.allume || fin.abonne || !fin.finAcces) return { etat: "en-ligne", retraitLe: null };
  const retraitLe = new Date(fin.finAcces.getTime() + JOURS_EN_LIGNE_APRES_FIN * 86_400_000);
  if (maintenant >= retraitLe) return { etat: "retirer", retraitLe };
  if (maintenant.getTime() >= retraitLe.getTime() - JOURS_PREAVIS_RETRAIT * 86_400_000) return { etat: "prevenir", retraitLe };
  return { etat: "en-ligne", retraitLe };
}

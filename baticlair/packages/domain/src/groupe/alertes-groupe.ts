import { ARTISANS_DU_METIER } from "../accueil/mon-activite.js";
import { FUSEAU_PARIS, jourAParis, joursAParis } from "../temps/paris.js";

/**
 * LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026 : proposition `docs/proposition-alertes-groupe-installation-2026-12-09.md`,
 * textes validés tels quels). Cinq alertes, trois canaux (le téléphone, l'appli, l'e-mail du matin), et des règles contre
 * le harcèlement, toutes ici, testées :
 *  1. au plus UNE alerte « groupé » par jour et par artisan (tous canaux confondus) ; deux le même jour : la plus utile part
 *     (offre, rappel 48 h, le groupé part, ouverture, un artisan s'ajoute), l'autre est perdue, sauf l'offre qui attend le
 *     lendemain ;
 *  2. « un couvreur vient de s'ajouter » : au plus DEUX par session et par artisan (décision de Greg), et seulement à qui a
 *     ouvert Mobiiz depuis 60 jours ;
 *  3. heures calmes : rien entre 20 h et 7 h 30 (heure de Paris), rien le dimanche ; l'alerte part au prochain créneau, ou
 *     est jetée si elle n'a plus de sens (session close entre-temps) ;
 *  4. jamais un nom d'entreprise, jamais un volume (le nombre d'artisans seulement) ;
 *  5. rien à qui a tout coupé.
 * E-mail : UNIQUEMENT le récapitulatif du jour, à 7 h 30, qui reprend l'ouverture, le rappel 48 h et l'offre (Greg).
 */

/** Rangées de la plus utile à la moins utile (l'ordre décide quand deux tombent le même jour). */
export const TYPES_ALERTE_GROUPE = ["offre", "rappel", "depart", "ouverture", "ajout"] as const;
export type TypeAlerteGroupe = (typeof TYPES_ALERTE_GROUPE)[number];
export const estTypeAlerteGroupe = (t: unknown): t is TypeAlerteGroupe => typeof t === "string" && (TYPES_ALERTE_GROUPE as readonly string[]).includes(t);

export const CANAUX_ALERTE = ["telephone", "appli", "email"] as const;
export type CanalAlerte = (typeof CANAUX_ALERTE)[number];
export type CanauxDUnType = Record<CanalAlerte, boolean>;
export type CanauxGroupe = Record<TypeAlerteGroupe, CanauxDUnType>;

/** La grille de Profil › Notifications : une ligne par alerte, dans l'ordre où elles arrivent dans une session. */
export const LIGNES_REGLAGES_GROUPE: readonly { type: TypeAlerteGroupe; libelle: string; email: boolean; appliToujours: boolean }[] = [
  // Trois lignes depuis le 27 décembre 2026 : « Nouveau groupé ouvert » et « Un artisan vient de s'ajouter » n'existent plus.
  { type: "depart", libelle: "Ma demande est envoyée", email: false, appliToujours: false },
  { type: "rappel", libelle: "Rappel la veille de l'envoi", email: true, appliToujours: false },
  // « Dans l'appli » ne se coupe pas pour les prix : c'est le moment de décider.
  { type: "offre", libelle: "Prix reçus", email: true, appliToujours: true },
];

/** Tout est allumé par défaut, sauf ce qui n'a pas d'e-mail (l'ajout et le départ, trop légers pour un e-mail). */
export const CANAUX_GROUPE_DEFAUT: CanauxGroupe = Object.fromEntries([
  // Les deux alertes retirées gardent une case (les réglages déjà enregistrés se relisent), mais plus rien ne les pose.
  ...(["ouverture", "ajout"] as const).map((t) => [t, { telephone: false, appli: false, email: false }]),
  ...LIGNES_REGLAGES_GROUPE.map((l) => [l.type, { telephone: true, appli: true, email: l.email }]),
]) as CanauxGroupe;

/** La grille enregistrée (JSON) lue avec prudence : une valeur absente prend la valeur par défaut ; les cases fixes restent fixes. */
export function lireCanauxGroupe(brut: unknown): CanauxGroupe {
  const objet = brut && typeof brut === "object" ? (brut as Record<string, unknown>) : {};
  const out = { ...CANAUX_GROUPE_DEFAUT } as CanauxGroupe;
  for (const l of LIGNES_REGLAGES_GROUPE) {
    const ligne = objet[l.type] && typeof objet[l.type] === "object" ? (objet[l.type] as Record<string, unknown>) : {};
    const lire = (c: CanalAlerte) => (typeof ligne[c] === "boolean" ? (ligne[c] as boolean) : CANAUX_GROUPE_DEFAUT[l.type][c]);
    out[l.type] = { telephone: lire("telephone"), appli: l.appliToujours ? true : lire("appli"), email: l.email ? lire("email") : false };
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------- les textes */

/** « Ardoise 32 × 22 » : le matériau et sa dimension, sans les précisions (« Espagne », « 1er choix »). */
export function articleCourt(libelle: string): string {
  const parts = libelle.split(" · ").map((p) => p.trim()).filter(Boolean);
  const dimension = /\d+(?:[,.]\d+)?\s*[×x]\s*\d+/i;
  let materiau = (parts.shift() ?? libelle).replace(/^Ardoise naturelle\b/i, "Ardoise").replace(/\s+naturelles?\b/i, "");
  if (!dimension.test(materiau)) {
    const d = parts.find((p) => dimension.test(p));
    if (d) materiau = `${materiau} ${d}`;
  }
  return materiau;
}

/** « un couvreur » : le métier au singulier (« artisan » quand il n'a pas de mot juste). */
export function unArtisanDuMetier(metier: string): string {
  const pluriel = ARTISANS_DU_METIER[metier];
  if (!pluriel) return "artisan";
  const [premier, ...reste] = pluriel.split(" ");
  return [premier!.replace(/s$/, ""), ...reste].join(" ");
}

const jourMois = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU_PARIS, day: "numeric", month: "long" }).format(d);
const minusculeDebut = (t: string) => (/^[A-Z][a-zà-ÿ]/.test(t) ? t[0]!.toLowerCase() + t.slice(1) : t);
/** « d'ardoise 32 × 22 », « de volige » (élision devant une voyelle ou un h). */
const de = (t: string) => (/^[aeiouyhàâéèêëîïôöûüœ]/i.test(t) ? `d'${t}` : `de ${t}`);

/** « Clôture dans 5 j. » (jours du calendrier, lus à Paris). */
export function delaiCloture(cloture: Date, maintenant: Date): string {
  const j = joursAParis(cloture, maintenant);
  return j <= 0 ? "Clôture aujourd'hui." : j === 1 ? "Clôture demain." : `Clôture dans ${j} j.`;
}

export interface DonneesAlerteGroupe {
  departement: string;
  /** Le nom de la famille (« Ardoise »). */
  famille: string;
  /** L'article concerné (« Ardoise 32 × 22 ») ; à défaut, la famille. */
  article?: string | null;
  metier: string;
  cloture: Date;
  artisans?: number;
}

/** Les cinq textes, mot pour mot ceux validés par Greg (9 décembre 2026). Jamais un nom d'entreprise ni un volume. */
export function texteAlerteGroupe(type: TypeAlerteGroupe, d: DonneesAlerteGroupe, maintenant: Date): { titre: string; texte: string } {
  const article = d.article ? articleCourt(d.article) : d.famille;
  switch (type) {
    case "ouverture":
      return { titre: `Groupé ouvert dans le ${d.departement}`, texte: `${article} : clôture le ${jourMois(d.cloture)}. Ajoute tes quantités.` };
    case "ajout":
      return { titre: `Un ${unArtisanDuMetier(d.metier)} du ${d.departement} vient de s'ajouter`, texte: `${article}. Toi aussi ? ${delaiCloture(d.cloture, maintenant)}` };
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026, « version finale ») : trois moments seulement (ajouté, envoyé, prix reçus) et
    // un rappel la veille de l'envoi pour une ligne « Dispo en groupé » pas encore ajoutée. Avant : cinq alertes, dont
    // « Groupé ouvert », « Un couvreur vient de s'ajouter », « Le groupé part » et « Clôture dans 48 h ».
    case "depart":
      return { titre: "C'est envoyé aux négoces", texte: `Groupé ${minusculeDebut(d.famille)} : ${d.artisans ?? 3} ${unArtisanDuMetier(d.metier)}s. Tes prix arrivent sous quelques jours.` };
    case "rappel":
      return { titre: "Le groupé part demain", texte: `${article} est dans ta liste : un toucher pour l'ajouter avant l'envoi du ${jourMois(d.cloture)}.` };
    case "offre":
      return { titre: "Tes prix sont arrivés", texte: `Groupé ${minusculeDebut(d.famille)} : regarde tes prix et décide.` };
  }
}

/** Le bouton de la vignette : « Ajouter » pour qui n'est pas encore dedans, « Voir » sinon. */
export const actionDeLAlerte = (type: TypeAlerteGroupe): "Ajouter" | "Voir" => (type === "ouverture" || type === "ajout" || type === "rappel" ? "Ajouter" : "Voir");

/** « 4 j 6 h », « 5 h 12 min », « Clôturé » : le petit chrono de la vignette. */
export function chronoCloture(cloture: Date, maintenant: Date): string {
  const reste = cloture.getTime() - maintenant.getTime();
  if (reste <= 0) return "Envoyé";
  const minutes = Math.floor(reste / 60_000);
  const j = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  return j > 0 ? `${j} j ${h} h` : h > 0 ? `${h} h ${m} min` : `${Math.max(1, m)} min`;
}

/* ------------------------------------------------------------------------------------------- les heures calmes */

const HEURE_DEBUT = 7 * 60 + 30;
const HEURE_FIN = 20 * 60;

function partiesAParis(d: Date): { jour: string; semaine: number; minutes: number } {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU_PARIS, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const semaine = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v("weekday"));
  return { jour: jourAParis(d), semaine, minutes: Number(v("hour")) * 60 + Number(v("minute")) };
}

/** L'instant UTC de « jour à hh:mm, heure de Paris » (le décalage lu à midi ce jour-là : juste aux changements d'heure). */
export function aParis(jour: string, minutes: number): Date {
  const midi = new Date(`${jour}T12:00:00Z`);
  const heure = Number(new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU_PARIS, hour: "2-digit", hourCycle: "h23" }).format(midi));
  return new Date(Date.parse(`${jour}T00:00:00Z`) + minutes * 60_000 - (heure - 12) * 3_600_000);
}

const jourSuivant = (jour: string) => new Date(Date.parse(`${jour}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Vrai entre 7 h 30 et 20 h, du lundi au samedi, heure de Paris. */
export function heurePermise(d: Date): boolean {
  const { semaine, minutes } = partiesAParis(d);
  return semaine !== 0 && minutes >= HEURE_DEBUT && minutes < HEURE_FIN;
}

/** Le prochain instant permis à partir de `d` : `d` lui-même s'il l'est ; sinon 7 h 30 (le lundi pour un dimanche). */
export function prochainCreneau(d: Date): Date {
  if (heurePermise(d)) return d;
  const { jour, semaine, minutes } = partiesAParis(d);
  let cible = semaine !== 0 && minutes < HEURE_DEBUT ? jour : jourSuivant(jour);
  // Le dimanche n'existe pas pour les alertes.
  if (partiesAParis(aParis(cible, 12 * 60)).semaine === 0) cible = jourSuivant(cible);
  return aParis(cible, HEURE_DEBUT);
}

/** 7 h 30 le jour permis suivant (l'offre qui attend le lendemain). */
export const lendemainPermis = (d: Date): Date => prochainCreneau(aParis(jourSuivant(jourAParis(d)), 0));

/* --------------------------------------------------------------------------------------- une alerte par jour */

export interface AlerteEnAttente {
  id: string;
  type: TypeAlerteGroupe;
}

/**
 * Ce qui part aujourd'hui pour UN artisan : au plus une alerte. `dejaRecueAujourdhui` : une alerte « groupé » lui est déjà
 * parvenue ce jour (à Paris). Les autres : l'offre attend le lendemain, le reste est perdu.
 */
export function choisirDuJour(enAttente: readonly AlerteEnAttente[], dejaRecueAujourdhui: boolean): { envoyer: string | null; reporter: string[]; jeter: string[] } {
  const rang = (t: TypeAlerteGroupe) => TYPES_ALERTE_GROUPE.indexOf(t);
  const triees = [...enAttente].sort((a, b) => rang(a.type) - rang(b.type));
  const envoyer = dejaRecueAujourdhui ? null : (triees[0]?.id ?? null);
  const reste = triees.filter((a) => a.id !== envoyer);
  return { envoyer, reporter: reste.filter((a) => a.type === "offre").map((a) => a.id), jeter: reste.filter((a) => a.type !== "offre").map((a) => a.id) };
}

/** « Un artisan vient de s'ajouter » : au plus deux par session, et seulement à qui a ouvert Mobiiz depuis 60 jours. */
export const AJOUTS_MAX_PAR_SESSION = 2;
export const JOURS_ACTIVITE_AJOUT = 60;
export function peutRecevoirAjout(o: { ajoutsDejaRecusDansLaSession: number; derniereVisite: Date | null; maintenant: Date }): boolean {
  if (o.ajoutsDejaRecusDansLaSession >= AJOUTS_MAX_PAR_SESSION) return false;
  return !!o.derniereVisite && o.maintenant.getTime() - o.derniereVisite.getTime() <= JOURS_ACTIVITE_AJOUT * 86_400_000;
}

/** Une alerte qui a encore un sens au moment de partir : la session est ouverte (l'offre, elle, a toujours un sens). */
export function encoreUtile(type: TypeAlerteGroupe, session: { statut: string; clotureLe: Date }, maintenant: Date): boolean {
  // « Envoyé » part justement quand le groupé n'est plus ouvert ; les prix ont toujours un sens.
  if (type === "offre" || type === "depart") return true;
  return session.statut === "ouverte" && session.clotureLe.getTime() > maintenant.getTime();
}

/** Le rappel 48 h : la tâche du matin le pose quand la clôture tombe entre 24 h et 48 h plus tard. */
export function rappelDu(cloture: Date, maintenant: Date): boolean {
  const reste = cloture.getTime() - maintenant.getTime();
  return reste > 24 * 3_600_000 && reste <= 48 * 3_600_000;
}

/* ------------------------------------------------------------------------------------- l'e-mail du matin */

/** Les alertes qui vont dans l'e-mail du jour (jamais l'ajout ni le départ). */
export const TYPES_DANS_L_EMAIL: readonly TypeAlerteGroupe[] = ["ouverture", "rappel", "offre"];

/** « Ton groupé du jour » : les alertes depuis le dernier e-mail (une ou deux), et un bouton « Voir le groupé ». */
export function emailDuJour(alertes: readonly { titre: string; texte: string; href: string }[], lien: (href: string) => string): { objet: string; texte: string; bouton: { libelle: string; url: string } } {
  const lignes = alertes.flatMap((a) => [a.titre, a.texte, ""]);
  const href = alertes.length === 1 ? alertes[0]!.href : "/achats-groupes";
  return {
    objet: "Ton groupé du jour",
    texte: ["Bonjour,", "", ...lignes, `Voir le groupé : ${lien(href)}`].join("\n"),
    bouton: { libelle: "Voir le groupé", url: lien(href) },
  };
}

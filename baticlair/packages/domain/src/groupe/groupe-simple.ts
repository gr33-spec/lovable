/**
 * LE GROUPÉ, VERSION FINALE (Greg, 27 décembre 2026 : « J'ajoute mon ardoise ou mon bois, on s'occupe du reste, je reçois
 * mes prix. »). Les mots et les petits calculs de l'onglet Groupés : jamais « session » ni « clôture » ; l'artisan lit
 * « Groupé Côtes-d'Armor », « Prochain envoi : 4 janvier », trois étapes (Inscrit, Envoyé, Prix reçus), « Ma part » et
 * « Le groupe ». La zone d'une ligne est le département de SON chantier : jamais de carte ni de liste à choisir.
 */
import { nomDuDepartement } from "./ouverture-groupe.js";

/** Les départements annoncés « Bientôt » sous l'onglet, tant qu'ils ne sont pas ouverts (le reste de la Bretagne). */
export const DEPARTEMENTS_GROUPE_BIENTOT: readonly string[] = ["29", "56", "35"];

/**
 * Le code SMS d'une publication (Greg, 18 décembre 2026) prouve un vrai portable d'artisan. RÈGLE CHANGÉE (27 décembre
 * 2026, pour l'ajout en un toucher) : validé une fois, il vaut 30 jours pour ce même numéro ; avant, à chaque ajout.
 * Une quantité inhabituelle garde sa confirmation, toujours.
 */
export const CODE_SMS_GROUPE_VALIDITE_JOURS = 30;

export const ETAPES_GROUPE = ["inscrit", "envoye", "prix"] as const;
export type EtapeGroupe = (typeof ETAPES_GROUPE)[number];
export const LIBELLES_ETAPE_GROUPE: Record<EtapeGroupe, string> = { inscrit: "Inscrit", envoye: "Envoyé", prix: "Prix reçus" };

/** L'étape d'un groupé d'après l'état de sa session : ouverte → Inscrit ; négoces consultés → Envoyé ; offre ou fin → Prix reçus. */
export function etapeDuGroupe(statutSession: string): EtapeGroupe {
  if (statutSession === "ouverte" || statutSession === "reportee" || statutSession === "annulee") return "inscrit";
  if (statutSession === "consultation" || statutSession === "analyse") return "envoye";
  return "prix";
}

const jourMois = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }).format(d);
const jourIsoAParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

/** Les jours du calendrier (lus à Paris) entre maintenant et l'envoi. */
export function joursAvantEnvoi(envoi: Date, maintenant: Date): number {
  return Math.round((Date.parse(`${jourIsoAParis(envoi)}T00:00:00Z`) - Date.parse(`${jourIsoAParis(maintenant)}T00:00:00Z`)) / 86_400_000);
}

/** « aujourd'hui », « demain », « dans 8 jours ». */
export function reboursEnvoi(envoi: Date, maintenant: Date): string {
  const j = joursAvantEnvoi(envoi, maintenant);
  return j <= 0 ? "aujourd'hui" : j === 1 ? "demain" : `dans ${j} jours`;
}

/** « 4 janvier ». */
export const dateEnvoi = (envoi: Date): string => jourMois(envoi);

/** « Groupé Côtes-d'Armor ». */
export const titreDuGroupe = (departement: string): string => `Groupé ${nomDuDepartement(departement)}`;

/** « 5 couvreurs participent », « 1 couvreur participe », « Sois le premier couvreur ». */
export function phraseParticipants(n: number, artisan = "couvreur"): string {
  if (n <= 0) return `Sois le premier ${artisan}`;
  return n === 1 ? `1 ${artisan} participe` : `${n} ${artisan}s participent`;
}

/** « Il manque 1 couvreur », « Il manque 2 couvreurs » ; null quand le compte y est. */
export function phraseManque(participants: number, minimum: number, artisan = "couvreur"): string | null {
  const manque = minimum - participants;
  if (manque <= 0) return null;
  return `Il manque ${manque} ${artisan}${manque > 1 ? "s" : ""}`;
}

/** La confirmation d'un ajout, partout la même : « Ajouté au groupé du 4 janvier. » */
export const phraseAjoute = (envoi: Date): string => `Ajouté au groupé du ${jourMois(envoi)}.`;
export const PHRASE_RETIRE_DU_GROUPE = "Retiré du groupé.";

/** La question de fin du quantitatif : « Tu veux mettre ton ardoise en groupé ? Prochain envoi le 4 janvier. » */
export function questionDeFin(familles: readonly string[], envoi: Date): string {
  const noms = [...new Set(familles.map((f) => f.trim().toLowerCase()).filter(Boolean))];
  const quoi = noms.length === 0 ? "tes articles" : noms.length === 1 ? `ton ${noms[0]}` : `${noms.slice(0, -1).map((n) => `ton ${n}`).join(", ")} et ton ${noms[noms.length - 1]}`;
  return `Tu veux mettre ${quoi} en groupé ? Prochain envoi le ${jourMois(envoi)}.`;
}

/** Moins de 3 à la date : une phrase, puis « Envoyer ma part à mes négoces ». */
export const PHRASE_PAS_ASSEZ_CETTE_FOIS = "Pas assez de couvreurs cette fois : ta part est gardée pour le prochain envoi.";
export const PHRASE_AUTRES_ANONYMES = "Les autres participants restent anonymes.";
export const PHRASE_PRIX_CONFIDENTIELS = "Les autres prix restent confidentiels.";

/** La ligne discrète du bas : « Ouvert : Côtes-d'Armor · Bientôt : Finistère, Morbihan, Ille-et-Vilaine ». */
export function ligneOuvertBientot(ouverts: readonly string[], bientot: readonly string[]): string {
  const o = ouverts.map(nomDuDepartement).join(", ");
  const b = bientot.filter((c) => !ouverts.includes(c)).map(nomDuDepartement).join(", ");
  return [o ? `Ouvert : ${o}` : null, b ? `Bientôt : ${b}` : null].filter(Boolean).join(" · ");
}

/** L'article des départements de l'Ouest (le lancement) ; ailleurs, le numéro, toujours juste : « dans le 31 (Haute-Garonne) ». */
const AVEC_ARTICLE: Record<string, string> = { "22": "les Côtes-d'Armor", "29": "le Finistère", "35": "l'Ille-et-Vilaine", "56": "le Morbihan", "44": "la Loire-Atlantique", "50": "la Manche", "53": "la Mayenne", "49": "le Maine-et-Loire", "85": "la Vendée", "14": "le Calvados", "61": "l'Orne", "72": "la Sarthe" };

/** « Groupé bientôt dans le Morbihan » (une ligne ou un chantier d'un département pas encore ouvert). */
export function phraseBientotDans(departement: string): string {
  const a = AVEC_ARTICLE[departement];
  return `Groupé bientôt dans ${a ?? `le ${departement} (${nomDuDepartement(departement)})`}`;
}

/**
 * D'OÙ VIENT LA PART (Greg, 27 décembre 2026, deux cartes pour deux départements) : « Chantier de Paimpol », « Chantier de
 * Saint-Lô », « Chantiers de Paimpol et de Lannion ». La commune vient du lieu de livraison (« Paimpol (22500) ») ; un
 * lieu sans nom de commune dit son code postal (« Chantier du 22500 »). Jamais un nom de client.
 */
export function chantierDe(lieux: readonly (string | null | undefined)[]): string {
  const noms: string[] = [];
  for (const brut of lieux) {
    const lieu = (brut ?? "").trim();
    if (!lieu) continue;
    const commune = /^(.+?)\s*\(\d{5}\)$/.exec(lieu)?.[1]?.trim() ?? /^\d{5}\s*[–-]\s*(.+)$/.exec(lieu)?.[1]?.trim() ?? null;
    const code = /(?:^|\D)(\d{5})(?!\d)/.exec(lieu)?.[1] ?? null;
    const dit = commune
      ? /^le\s+/i.test(commune)
        ? `du ${commune.replace(/^le\s+/i, "")}`
        : /^les\s+/i.test(commune)
          ? `des ${commune.replace(/^les\s+/i, "")}`
          : /^[aeiouyhàâéèêëîïôöùûü]/i.test(commune)
            ? `d'${commune}`
            : `de ${commune}`
      : code
        ? `du ${code}`
        : `de ${lieu}`;
    if (!noms.includes(dit)) noms.push(dit);
  }
  if (!noms.length) return "Chantier";
  if (noms.length === 1) return `Chantier ${noms[0]}`;
  return `Chantiers ${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;
}

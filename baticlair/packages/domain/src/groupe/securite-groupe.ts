/**
 * ACHATS GROUPÉS : SÉCURITÉ CONTRE LES FAUX COMPTES ET LES QUANTITÉS FANTAISISTES (Greg, 18 décembre 2026).
 * - un code à 6 chiffres par SMS valide chaque publication (10 minutes, 5 essais, renvoi après 60 secondes) et chaque
 *   changement d'un numéro déjà validé ;
 * - le nom déclaré doit correspondre au nom de la base Sirene (majuscules, accents, formes juridiques et abréviations
 *   tolérés) ;
 * - les adresses e-mail jetables (liste connue) n'entrent pas dans un groupé ;
 * - une quantité « inhabituelle » n'est JAMAIS bloquée (il y a des châteaux) : elle se confirme d'une case, et Greg est prévenu.
 * Les équivalents en m² viennent du tableau des ardoises (table Cupa, `docs/tableau-ardoises.md`) ; sans donnée fiable,
 * rien n'est affiché ni calculé.
 */

export const CODE_SMS = { chiffres: 6, validiteMinutes: 10, essaisMax: 5, renvoiSecondes: 60 } as const;
export type ObjetCodeSms = "groupe" | "telephone";

export const PHRASE_TELEPHONE_SMS = "Ce numéro servira à recevoir un code par SMS pour valider tes achats groupés.";

/** Le texte du SMS. La dernière ligne (« @domaine #code ») permet le remplissage automatique sur Android ; iOS lit « code ». */
export function texteCodeSms(code: string, objet: ObjetCodeSms, domaine: string | null): string {
  const quoi = objet === "groupe" ? "valider ton achat groupé" : "confirmer ton nouveau numéro";
  return [`Mobiiz : ton code pour ${quoi} est ${code}. Il est valable ${CODE_SMS.validiteMinutes} minutes. Ne le donne à personne.`, ...(domaine ? ["", `@${domaine} #${code}`] : [])].join("\n");
}

/** Un portable français en E.164 (+33612345678), ou null. */
export function portableE164(t: string | null | undefined): string | null {
  const c = (t ?? "").replace(/[\s.\-()]/g, "");
  const m = /^(?:\+33|0033|0)([67]\d{8})$/.exec(c);
  return m ? `+33${m[1]}` : null;
}

/** « 06 •• •• •• 12 » : ce que l'écran dit du numéro qui reçoit le code. */
export function telephoneMasque(t: string | null | undefined): string {
  const e = portableE164(t);
  if (!e) return "ton portable";
  const n = `0${e.slice(3)}`;
  return `${n.slice(0, 2)} •• •• •• ${n.slice(8)}`;
}

/* ---------------------------------------------------------------------------------------------------------- e-mail */

/** Les domaines d'adresses jetables les plus courants (liste publique « disposable-email-domains », extrait). */
export const DOMAINES_JETABLES: readonly string[] = [
  "yopmail.com", "yopmail.fr", "yopmail.net", "cool.fr.nf", "jetable.fr.nf", "courriel.fr.nf", "moncourrier.fr.nf", "monemail.fr.nf", "monmail.fr.nf",
  "jetable.org", "jetable.com", "jetable.net", "mailinator.com", "mailinator.net", "mailinator2.com", "guerrillamail.com", "guerrillamail.net",
  "guerrillamail.org", "guerrillamail.biz", "guerrillamail.de", "sharklasers.com", "grr.la", "guerrillamailblock.com", "pokemail.net", "spam4.me",
  "10minutemail.com", "10minutemail.net", "10minutemail.co.uk", "20minutemail.com", "temp-mail.org", "temp-mail.io", "tempmail.com", "tempmail.net",
  "tempmailo.com", "tempmail.dev", "tempail.com", "tempr.email", "throwawaymail.com", "trashmail.com", "trashmail.net", "trashmail.de", "trashmail.fr",
  "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "mailnesia.com", "mintemail.com", "mohmal.com", "mytemp.email", "emailondeck.com",
  "fakeinbox.com", "fakemail.net", "spamgourmet.com", "spambox.us", "mailcatch.com", "mailpoof.com", "burnermail.io", "33mail.com", "discard.email",
  "emailfake.com", "fakemailgenerator.com", "inboxkitten.com", "harakirimail.com", "incognitomail.org", "mail-temp.com", "luxusmail.org",
  "minuteinbox.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "1secmail.com", "1secmail.net", "1secmail.org", "byom.de", "trbvm.com", "linshiyouxiang.net",
];

export function emailJetable(email: string | null | undefined): boolean {
  const domaine = (email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  if (!domaine) return false;
  return DOMAINES_JETABLES.some((d) => domaine === d || domaine.endsWith(`.${d}`));
}

export const PHRASE_EMAIL_JETABLE = "Cette adresse e-mail est une adresse jetable. Pour les achats groupés, il faut l'adresse de ton entreprise : change-la dans ton profil.";

/* ----------------------------------------------------------------------------------------------------------- SIRET */

const FORMES = new Set(["sarl", "sas", "sasu", "eurl", "sa", "sci", "snc", "scop", "ei", "eirl", "ets", "etablissements", "etablissement", "entreprise", "ent", "societe", "ste", "et", "de", "du", "des", "la", "le", "les", "l", "d"]);
const ABREVIATIONS: Readonly<Record<string, string>> = { couv: "couverture", couvert: "couverture", zing: "zinguerie", charp: "charpente", menuis: "menuiserie", renov: "renovation", bat: "batiment", bati: "batiment", st: "saint", cie: "compagnie", fr: "freres", frs: "freres" };

function motsDuNom(nom: string): string[] {
  return nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " et ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((m) => ABREVIATIONS[m] ?? m)
    .filter((m) => !FORMES.has(m));
}

/**
 * Le nom déclaré correspond-il au nom officiel (Sirene : dénomination, nom et prénom, enseigne) ? Tolère majuscules,
 * accents, ponctuation, formes juridiques (SARL, SAS…), abréviations courantes et un mot en plus ou en moins.
 * Sans mot utile d'un côté ou de l'autre, on ne conclut pas (vrai).
 */
export function nomsCorrespondent(declare: string | null | undefined, officiels: readonly (string | null | undefined)[]): boolean {
  const a = motsDuNom(declare ?? "");
  const listes = officiels.map((o) => motsDuNom(o ?? "")).filter((l) => l.length > 0);
  if (!a.length || !listes.length) return true;
  return listes.some((b) => {
    const sa = a.join(" ");
    const sb = b.join(" ");
    if (sa === sb || sa.includes(sb) || sb.includes(sa)) return true;
    // Un mot commun « long » (3 lettres et plus) suffit quand le nom déclaré est court (« Dupont » / « Dupont Jean ») ;
    // sinon, au moins la moitié des mots du plus court.
    const communs = a.filter((m) => m.length >= 3 && b.some((n) => n === m || (m.length >= 4 && (n.startsWith(m) || m.startsWith(n)))));
    return communs.length >= Math.max(1, Math.ceil(Math.min(a.length, b.length) / 2));
  });
}

export const PHRASE_SIRET_NOM_DIFFERENT =
  "Le nom de ton entreprise ne correspond pas à celui enregistré pour ce SIRET à l'INSEE. Vérifie le nom dans ton profil, ou écris à contact@mobiiz.fr.";

/* -------------------------------------------------------------------------------------------- quantités inhabituelles */

export const SEUIL_INHABITUEL_M2_DEFAUT = 3000;
export const RAPPORT_QUANTITATIF_INHABITUEL = 3;
export const PHRASE_QUANTITE_INHABITUELLE = "Quantité inhabituelle : c'est bien ça ?";

/**
 * Ardoises au m², la plus petite et la plus grande valeur du tableau des ardoises (table Cupa, toutes pentes et zones),
 * par format. Un format absent du tableau n'a pas d'équivalent (rien n'est inventé).
 */
export const ARDOISES_AU_M2: Readonly<Record<string, readonly [number, number]>> = {
  "40x25": [23.93, 28.8],
  "40x22": [27.18, 32.7],
  "35x25": [28.16, 35.73],
  "35x22": [31.98, 40.58],
  "33x23": [32.92, 42.65],
  "32x22": [35.77, 46.89],
  "30x22": [38.84, 52.31],
  "30x20": [42.2, 57.52],
  "30x18": [46.9, 63.87],
};
/** Liteaux d'ardoise au m² : un rang par pureau ; pureau de 8,65 à 16,65 cm dans le tableau. */
export const LITEAUX_AU_M2: readonly [number, number] = [100 / 16.65, 100 / 8.65];

/** La surface couverte par une quantité (fourchette en m²), quand le tableau le permet ; sinon null. */
export function surfaceEquivalente(type: string, attributs: Readonly<Record<string, string>>, quantite: number): readonly [number, number] | null {
  if (type === "volige" || type === "isolant") return [quantite, quantite];
  if (type === "ardoise") {
    const d = ARDOISES_AU_M2[(attributs.format ?? "").replace("×", "x").replace(/\s/g, "")];
    return d ? [quantite / d[1], quantite / d[0]] : null;
  }
  if (type === "liteau") return [quantite / LITEAUX_AU_M2[1], quantite / LITEAUX_AU_M2[0]];
  return null;
}

const nf = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n);
const arrondi = (n: number) => (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));

/** « ≈ 50 à 70 m² de toiture » (ou « 120 m² » pour une volige) ; null sans donnée fiable. */
export function equivalentLisible(type: string, attributs: Readonly<Record<string, string>>, quantite: number): string | null {
  if (type === "volige" || type === "isolant") return null; // déjà en m²
  const s = surfaceEquivalente(type, attributs, quantite);
  if (!s) return null;
  const [a, b] = [arrondi(s[0]), arrondi(s[1])];
  return a === b ? `≈ ${nf(a)} m² de toiture` : `≈ ${nf(a)} à ${nf(b)} m² de toiture`;
}

export interface VerdictQuantite {
  inhabituelle: boolean;
  /** « seuil » : au-delà du seuil de l'admin ; « quantitatif » : plus de 3 fois le calcul du quantitatif de ce chantier. */
  raisons: ("seuil" | "quantitatif")[];
  /** Quantité ÷ quantité du quantitatif, quand le besoin vient d'un quantitatif. */
  rapport: number | null;
}

/**
 * Une quantité est inhabituelle au-delà du seuil (m² ; la plus PETITE surface de la fourchette, pour ne pas crier trop
 * tôt) ou quand elle vaut plus de 3 fois ce que le quantitatif avait calculé. Jamais un refus.
 */
export function quantiteInhabituelle(i: { type: string; attributs: Readonly<Record<string, string>>; quantite: number; seuilM2: number; quantiteQuantitatif?: number | null }): VerdictQuantite {
  const raisons: VerdictQuantite["raisons"] = [];
  const s = surfaceEquivalente(i.type, i.attributs, i.quantite);
  if (s && s[0] > i.seuilM2) raisons.push("seuil");
  const rapport = i.quantiteQuantitatif && i.quantiteQuantitatif > 0 ? i.quantite / i.quantiteQuantitatif : null;
  if (rapport !== null && rapport > RAPPORT_QUANTITATIF_INHABITUEL) raisons.push("quantitatif");
  return { inhabituelle: raisons.length > 0, raisons, rapport };
}

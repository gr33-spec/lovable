/**
 * LE PARRAINAGE, LA STRUCTURE SEULE (Greg, 29 novembre 2026, d'après `docs/etudes/affiliation-2026-11-29.md`) :
 *  - chaque entreprise a son code d'invitation dès l'inscription, même s'il n'est affiché nulle part ;
 *  - le code d'un lien cliqué est gardé 30 jours sur l'appareil (le site lui-même, jamais un script ni un cookie tiers) ;
 *  - le registre des parrainages note les paiements Stripe confirmés d'un filleul (premier paiement, mensuel ou annuel,
 *    paiements suivants) et ses remboursements ;
 *  - la récompense (mois offerts, prime en euros ou pourcentage), sa durée et ses conditions se règlent dans l'admin ;
 *    chaque réglage est une version, et chaque ligne du registre garde la version du jour du paiement ;
 *  - PROGRAMME FERMÉ (le défaut) : rien ne se calcule, ne s'affiche à un artisan, ne s'envoie ni ne se verse.
 * Aucun outil ni plateforme externe : tout reste dans Mobiiz. Le 30 % à vie est écarté (aucune durée « à vie »).
 */

// Aucun import : le site lit ce fichier directement (comme `liste-attente.ts`). L'alphabet est celui des codes
// d'invitation (`ALPHABET_INVITATION`), tenu égal par le test `parrainage-structure`.
const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
const codeValide = (code: string): boolean => /^[23456789abcdefghijkmnpqrstuvwxyz]{10}$/.test(code);

/** Le code d'un lien cliqué reste sur l'appareil 30 jours, puis il est oublié. */
export const DUREE_CODE_GARDE_MS = 30 * 24 * 60 * 60 * 1000;

/** Un code d'invitation tiré de 10 octets au hasard (32 lettres : 256 est un multiple de 32, aucun biais). */
export function codeInvitationDe(octets: Uint8Array): string {
  if (octets.length < 10) throw new Error("10 octets au moins");
  return Array.from(octets.slice(0, 10), (o) => ALPHABET[o % ALPHABET.length]).join("");
}

/** Ce que l'appareil garde après le clic sur un lien d'invitation. */
export type CodeGarde = { code: string; le: number };

/** Le code encore valable sur l'appareil, ou rien (faux, abîmé, ou gardé depuis plus de 30 jours). */
export function codeGardeValable(brut: string | null | undefined, maintenant: number): string | null {
  if (!brut) return null;
  let v: unknown;
  try {
    v = JSON.parse(brut);
  } catch {
    return null;
  }
  const g = v as Partial<CodeGarde> | null;
  if (!g || typeof g.code !== "string" || typeof g.le !== "number" || !Number.isFinite(g.le)) return null;
  const code = g.code.trim().toLowerCase();
  if (!codeValide(code)) return null;
  if (g.le > maintenant + 60_000 || maintenant - g.le > DUREE_CODE_GARDE_MS) return null;
  return code;
}

// ------------------------------------------------------------------------------------------------ le réglage de l'admin

export const TYPES_RECOMPENSE = ["mois_offerts", "prime", "pourcentage"] as const;
export type TypeRecompense = (typeof TYPES_RECOMPENSE)[number];
/** Une fois, ou pendant 12 ou 24 mois de paiements du filleul. Jamais « à vie » (écarté par Greg le 29 novembre 2026). */
export const DUREES_RECOMPENSE = ["une_fois", "12_mois", "24_mois"] as const;
export type DureeRecompense = (typeof DUREES_RECOMPENSE)[number];
export const ABONNEMENTS_CONCERNES = ["mensuel", "annuel", "les_deux"] as const;
export type AbonnementsConcernes = (typeof ABONNEMENTS_CONCERNES)[number];

export type ReglageParrainage = {
  /** Programme ouvert ? Fermé par défaut. */
  ouvert: boolean;
  recompense: {
    type: TypeRecompense;
    /** Mois offerts : un nombre de mois ; prime : des euros HT ; pourcentage : un pourcentage du montant HT payé. */
    valeur: number;
    duree: DureeRecompense;
    abonnements: AbonnementsConcernes;
  };
  /** Mois offerts aussi au filleul (0 : rien). */
  moisOffertsFilleul: number;
  conditions: {
    /** Jours entre le paiement du filleul et la validation de la récompense (remboursement possible entre-temps). */
    delaiJours: number;
    /** Nombre de paiements du filleul avant la récompense (2 : après le 2e mois d'un mensuel). */
    paiementsMinimum: number;
    /** Récompenses au plus par parrain et par année civile (0 : aucune limite). */
    plafondParAn: number;
    /** Parrain et filleul au SIRET vérifié. */
    siretVerifie: boolean;
  };
};

/** Le réglage tant que l'admin n'a rien choisi : programme FERMÉ. Les valeurs ne servent qu'à préremplir la page. */
export const REGLAGE_PARRAINAGE_DEFAUT: ReglageParrainage = {
  ouvert: false,
  recompense: { type: "mois_offerts", valeur: 1, duree: "une_fois", abonnements: "les_deux" },
  moisOffertsFilleul: 0,
  conditions: { delaiJours: 60, paiementsMinimum: 1, plafondParAn: 12, siretVerifie: true },
};

/** Les bornes de chaque réglage (la page de l'admin les montre, le serveur les vérifie). */
export const BORNES_PARRAINAGE = {
  mois_offerts: { min: 1, max: 12 },
  prime: { min: 1, max: 200 },
  pourcentage: { min: 1, max: 30 },
  moisOffertsFilleul: { min: 0, max: 12 },
  delaiJours: { min: 0, max: 365 },
  paiementsMinimum: { min: 1, max: 12 },
  plafondParAn: { min: 0, max: 100 },
} as const;

const entierEntre = (v: unknown, b: { min: number; max: number }) => typeof v === "number" && Number.isInteger(v) && v >= b.min && v <= b.max;
const nombreEntre = (v: unknown, b: { min: number; max: number }) => typeof v === "number" && Number.isFinite(v) && v >= b.min && v <= b.max && Math.round(v * 100) === v * 100;
const parmi = <T extends string>(liste: readonly T[], v: unknown): v is T => typeof v === "string" && (liste as readonly string[]).includes(v);

/** Vérifie un réglage reçu : le réglage propre, ou la liste des fautes en français (une par champ). */
export function validerReglageParrainage(x: unknown): { ok: true; reglage: ReglageParrainage } | { ok: false; fautes: string[] } {
  const fautes: string[] = [];
  const r = (x ?? {}) as Record<string, unknown>;
  const rec = (r.recompense ?? {}) as Record<string, unknown>;
  const cond = (r.conditions ?? {}) as Record<string, unknown>;
  if (typeof r.ouvert !== "boolean") fautes.push("Dis si le programme est ouvert ou fermé.");
  if (!parmi(TYPES_RECOMPENSE, rec.type)) fautes.push("Choisis le type de récompense : mois offerts, prime ou pourcentage.");
  else {
    const b = BORNES_PARRAINAGE[rec.type];
    const bon = rec.type === "prime" ? nombreEntre(rec.valeur, b) : entierEntre(rec.valeur, b);
    if (!bon) {
      const unite = rec.type === "mois_offerts" ? "mois" : rec.type === "prime" ? "€ HT" : "%";
      fautes.push(`La récompense va de ${b.min} à ${b.max} ${unite}.`);
    }
  }
  if (!parmi(DUREES_RECOMPENSE, rec.duree)) fautes.push("La durée est une fois, 12 mois ou 24 mois (jamais à vie).");
  else if (rec.type !== "pourcentage" && rec.duree !== "une_fois") fautes.push("Des mois offerts ou une prime se donnent une seule fois.");
  if (!parmi(ABONNEMENTS_CONCERNES, rec.abonnements)) fautes.push("Dis quels abonnements comptent : mensuel, annuel ou les deux.");
  if (!entierEntre(r.moisOffertsFilleul, BORNES_PARRAINAGE.moisOffertsFilleul)) fautes.push("Les mois offerts au filleul vont de 0 à 12.");
  if (!entierEntre(cond.delaiJours, BORNES_PARRAINAGE.delaiJours)) fautes.push("Le délai va de 0 à 365 jours.");
  if (!entierEntre(cond.paiementsMinimum, BORNES_PARRAINAGE.paiementsMinimum)) fautes.push("Le nombre de paiements va de 1 à 12.");
  if (!entierEntre(cond.plafondParAn, BORNES_PARRAINAGE.plafondParAn)) fautes.push("Le plafond par parrain va de 0 (sans limite) à 100 par an.");
  if (typeof cond.siretVerifie !== "boolean") fautes.push("Dis si le SIRET vérifié est obligatoire.");
  if (fautes.length) return { ok: false, fautes };
  return {
    ok: true,
    reglage: {
      ouvert: r.ouvert as boolean,
      recompense: { type: rec.type as TypeRecompense, valeur: rec.valeur as number, duree: rec.duree as DureeRecompense, abonnements: rec.abonnements as AbonnementsConcernes },
      moisOffertsFilleul: r.moisOffertsFilleul as number,
      conditions: { delaiJours: cond.delaiJours as number, paiementsMinimum: cond.paiementsMinimum as number, plafondParAn: cond.plafondParAn as number, siretVerifie: cond.siretVerifie as boolean },
    },
  };
}

/** Un réglage lu en base : le réglage s'il est propre, sinon le défaut (programme FERMÉ). Jamais une erreur. */
export function reglageParrainageLu(x: unknown): ReglageParrainage {
  const v = validerReglageParrainage(x);
  return v.ok ? v.reglage : REGLAGE_PARRAINAGE_DEFAUT;
}

/** Le programme est-il ouvert ? Seule cette fonction en décide : fermé, rien ne se calcule, ne s'affiche ni ne se verse. */
export const programmeParrainageOuvert = (r: ReglageParrainage | null | undefined): boolean => r?.ouvert === true;

/** La récompense dite en une phrase, pour la page de l'admin. */
export function phraseRecompense(r: ReglageParrainage): string {
  const v = r.recompense.valeur;
  const quoi =
    r.recompense.type === "mois_offerts"
      ? `${v} mois offert${v > 1 ? "s" : ""} au parrain`
      : r.recompense.type === "prime"
        ? `une prime de ${v.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2 })} € HT au parrain`
        : `${v} % du montant HT payé par le filleul`;
  const duree = r.recompense.duree === "une_fois" ? "une fois" : r.recompense.duree === "12_mois" ? "pendant 12 mois" : "pendant 24 mois";
  const abos = r.recompense.abonnements === "les_deux" ? "abonnement mensuel ou annuel" : `abonnement ${r.recompense.abonnements}`;
  const filleul = r.moisOffertsFilleul > 0 ? `, et ${r.moisOffertsFilleul} mois offert${r.moisOffertsFilleul > 1 ? "s" : ""} au filleul` : "";
  return `${quoi[0]!.toUpperCase()}${quoi.slice(1)}, ${duree}, pour un ${abos}${filleul}.`;
}

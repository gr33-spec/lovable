import { departement, DEPARTEMENTS } from "../groupe/geographie.js";
import { villeLisible } from "./page.js";

/**
 * LA ZONE D'INTERVENTION EN CHOIX SIMPLES (Greg, 7 décembre 2026, test sur iPhone ; RÈGLE CHANGÉE : avant, un texte libre
 * « Zone d'intervention »). Deux choix en boutons, sans carte :
 * - « Autour de ma ville » (par défaut) : une commune (celle du profil, prérempli) et un rayon de 10, 20, 30, 40 ou 50 km
 *   (30 par défaut) ; le site dit « Intervient dans un rayon de 30 km autour de Ploubazlanec » ;
 * - « Par départements » : des départements cochés (les bretons d'abord) ; le site dit « Intervient en Côtes-d'Armor et
 *   Finistère ».
 * Données structurées (ville et rayon, ou liste de départements), réutilisables plus tard. L'ancien texte libre n'est
 * jamais réécrit : à la lecture, un texte qui ne nomme que des départements devient ces départements, sinon c'est la
 * ville du profil avec 30 km.
 */

export const RAYONS_ZONE_KM = [10, 20, 30, 40, 50] as const;
export const RAYON_ZONE_DEFAUT = 30;
/** Les départements bretons, proposés en premier (la communication cible d'abord les couvreurs bretons). */
export const DEPARTEMENTS_EN_PREMIER = ["22", "29", "35", "56"] as const;
export const DEPARTEMENTS_ZONE_MAX = 12;

export type ZoneIntervention = { mode: "ville"; ville: string; codePostal: string | null; rayonKm: number } | { mode: "departements"; departements: string[] };

/** Ce que la page enregistre (colonnes `zone_*`) ; `zoneMode` nul : jamais choisie. */
export interface ZoneEnregistree {
  zoneMode: string | null;
  zoneVille: string | null;
  zoneCodePostal: string | null;
  zoneRayonKm: number | null;
  zoneDepartements: readonly string[] | null;
}

const sansAccents = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const PAR_NOM = new Map(DEPARTEMENTS.map((d) => [sansAccents(d.nom), d.code]));

/** Un morceau d'ancien texte qui est un département (« 22 », « Finistère », « dans le Morbihan », « Côtes d'Armor »). */
function departementDuMorceau(morceau: string): string | null {
  const t = sansAccents(morceau)
    .replace(/^(?:tout(?:e)? |tout le |toute la )/, "")
    .replace(/^(?:en |dans (?:le |la |les |l )|le |la |les |l |departement (?:du |de la |de l |des |de )?)/, "")
    .replace(/\s*\(\d{2,3}\)$/, "")
    .trim();
  if (!t) return null;
  if (/^(?:\d{2}|2a|2b|97[1-6])$/.test(t)) return departement(t)?.code ?? null;
  return PAR_NOM.get(t) ?? null;
}

/** L'ancien texte libre, s'il ne nomme QUE des départements ; sinon null. */
export function departementsDeLAncienneZone(texte: string | null | undefined): string[] | null {
  const t = texte?.trim();
  if (!t) return null;
  const morceaux = t.split(/\s*(?:,|;|\/|\+|&|\bet\b)\s*/i).filter((m) => m.trim());
  if (!morceaux.length) return null;
  const codes: string[] = [];
  for (const m of morceaux) {
    const c = departementDuMorceau(m);
    if (!c) return null;
    if (!codes.includes(c)) codes.push(c);
  }
  return codes;
}

/**
 * La zone qui vaut pour la page : celle choisie, sinon l'ancien texte repris (départements reconnus, sinon la ville du
 * profil avec 30 km), sinon rien.
 */
export function zoneEffective(z: ZoneEnregistree, ancienTexte: string | null | undefined, villeDuProfil: string | null | undefined): ZoneIntervention | null {
  if (z.zoneMode === "departements") {
    const d = (z.zoneDepartements ?? []).filter((c) => departement(c));
    if (d.length) return { mode: "departements", departements: d };
  }
  if (z.zoneMode === "ville" && z.zoneVille?.trim()) {
    return { mode: "ville", ville: z.zoneVille.trim(), codePostal: z.zoneCodePostal ?? null, rayonKm: rayonPermis(z.zoneRayonKm) };
  }
  const anciens = departementsDeLAncienneZone(ancienTexte);
  if (anciens) return { mode: "departements", departements: anciens };
  const ville = villeDuProfil?.trim();
  return ville ? { mode: "ville", ville, codePostal: null, rayonKm: RAYON_ZONE_DEFAUT } : null;
}

export function rayonPermis(r: number | null | undefined): number {
  return (RAYONS_ZONE_KM as readonly number[]).includes(r ?? -1) ? r! : RAYON_ZONE_DEFAUT;
}

const liste = (noms: string[]) => (noms.length <= 1 ? (noms[0] ?? "") : `${noms.slice(0, -1).join(", ")} et ${noms.at(-1)}`);

/** Ce que dit le site : la phrase entière, et sa forme courte (sous l'étiquette « Zone d'intervention »). */
export function phraseZone(z: ZoneIntervention | null): { phrase: string; court: string } | null {
  if (!z) return null;
  if (z.mode === "ville") {
    const ville = villeLisible(z.ville);
    return { phrase: `Intervient dans un rayon de ${z.rayonKm} km autour de ${ville}`, court: `${z.rayonKm} km autour de ${ville}` };
  }
  const noms = z.departements.map((c) => departement(c)?.nom ?? c);
  return { phrase: `Intervient en ${liste(noms)}`, court: liste(noms) };
}

/** Les colonnes à enregistrer pour une zone choisie dans l'éditeur. */
export function zoneAEnregistrer(z: ZoneIntervention): Omit<ZoneEnregistree, "zoneDepartements"> & { zoneDepartements: string[] } {
  return z.mode === "ville"
    ? { zoneMode: "ville", zoneVille: z.ville.trim(), zoneCodePostal: z.codePostal, zoneRayonKm: rayonPermis(z.rayonKm), zoneDepartements: [] }
    : { zoneMode: "departements", zoneVille: null, zoneCodePostal: null, zoneRayonKm: null, zoneDepartements: [...new Set(z.departements.filter((c) => departement(c)))] };
}

/** Les départements proposés à cocher, avec leur nom (les bretons d'abord, puis l'ordre des codes). */
export const DEPARTEMENTS_DE_LA_ZONE: readonly { code: string; nom: string }[] = [
  ...DEPARTEMENTS_EN_PREMIER.map((c) => ({ code: c, nom: departement(c)!.nom })),
  ...DEPARTEMENTS.filter((d) => !(DEPARTEMENTS_EN_PREMIER as readonly string[]).includes(d.code)).map((d) => ({ code: d.code, nom: d.nom })),
];

/** La recherche « Autre département » : par numéro ou par nom, sans accents (« cotes » trouve les Côtes-d'Armor). */
export function chercherDepartement(saisie: string): { code: string; nom: string }[] {
  const t = sansAccents(saisie);
  if (!t) return [];
  return DEPARTEMENTS_DE_LA_ZONE.filter((d) => d.code.toLowerCase().startsWith(t) || sansAccents(d.nom).includes(t)).slice(0, 8);
}

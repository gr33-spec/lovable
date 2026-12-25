import { normalizeText } from "../trades/trade-profile.js";

/**
 * LES VERSIONS D'UNE LISTE APRÈS SON ENVOI (Greg, 24 décembre 2026 : « Après l'envoi aux négoces, un ajout crée une nouvelle
 * version de la liste, clairement signalée, sans casser la demande déjà envoyée. »). La version 1 est le premier envoi ;
 * tout changement de la liste après un envoi ouvre la version suivante. L'écart (lignes ajoutées, retirées, quantité
 * changée, avant → après) est calculé par le CODE entre la liste figée à l'envoi et la liste du moment. Aucun mot de métier.
 */
export interface LigneDeVersion {
  /** La clé de la ligne dans la liste (stable d'un calcul à l'autre) ; vide pour une liste figée avant les versions. */
  cle: string;
  libelle: string;
  quantite: string | null;
  unite: string | null;
}

export interface ChangementDeVersion {
  type: "ajoutee" | "retiree" | "quantite";
  cle: string;
  libelle: string;
  avant?: { quantite: string | null; unite: string | null };
  apres?: { quantite: string | null; unite: string | null };
}

/** Un envoi déjà parti : sa version, sa date, la liste entière figée à ce moment (nulle : inconnue), ses négoces. */
export interface EnvoiDeVersion {
  numero: number | null;
  envoyeeLe: string;
  lignes: readonly LigneDeVersion[] | null;
  negoces: readonly string[];
}

export interface EtatDeVersion {
  numero: number;
  envoyeeLe?: string;
  modifieeDepuisEnvoi: boolean;
  /** Les négoces de la dernière version envoyée (pour leur envoyer la mise à jour). */
  negoces: string[];
  changements: ChangementDeVersion[];
}

const n = (t: string) => normalizeText(t);
const nombre = (q: string | null) => (q === null || q.trim() === "" ? null : Number(q.trim().replace(/\s/g, "").replace(",", ".")));
const unite = (u: string | null) => {
  const x = n(u ?? "").replace(/s$/, "");
  return x === "ml" ? "m" : x === "piece" || x === "unite" || x === "" ? "u" : x;
};
const memeQuantite = (a: LigneDeVersion, b: LigneDeVersion) => {
  const x = nombre(a.quantite);
  const y = nombre(b.quantite);
  return (x === y || (x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 1e-9)) && (unite(a.unite) === unite(b.unite) || (x === null && y === null));
};

/** L'écart entre la liste envoyée et la liste du moment : par la clé de la ligne, sinon par son nom. Dans l'ordre de la liste. */
export function ecartDeListe(envoyee: readonly LigneDeVersion[], actuelle: readonly LigneDeVersion[]): ChangementDeVersion[] {
  const restantes = [...envoyee];
  const prendre = (l: LigneDeVersion): LigneDeVersion | undefined => {
    let i = l.cle ? restantes.findIndex((x) => x.cle !== "" && x.cle === l.cle) : -1;
    if (i < 0) i = restantes.findIndex((x) => n(x.libelle) === n(l.libelle) && memeQuantite(x, l));
    if (i < 0) i = restantes.findIndex((x) => n(x.libelle) === n(l.libelle));
    return i < 0 ? undefined : restantes.splice(i, 1)[0];
  };
  const out: ChangementDeVersion[] = [];
  for (const l of actuelle) {
    const avant = prendre(l);
    if (!avant) out.push({ type: "ajoutee", cle: l.cle, libelle: l.libelle, apres: { quantite: l.quantite, unite: l.unite } });
    else if (!memeQuantite(avant, l)) out.push({ type: "quantite", cle: l.cle, libelle: l.libelle, avant: { quantite: avant.quantite, unite: avant.unite }, apres: { quantite: l.quantite, unite: l.unite } });
  }
  for (const l of restantes) out.push({ type: "retiree", cle: l.cle, libelle: l.libelle, avant: { quantite: l.quantite, unite: l.unite } });
  return out;
}

/**
 * La version en cours d'une liste : avant tout envoi, la version 1 ; après, la dernière version envoyée, ou la suivante dès
 * que la liste du moment s'écarte de la liste envoyée (« modifiée depuis l'envoi »).
 */
export function etatDeVersion(envois: readonly EnvoiDeVersion[], actuelle: readonly LigneDeVersion[]): EtatDeVersion {
  if (envois.length === 0) return { numero: 1, modifieeDepuisEnvoi: false, negoces: [], changements: [] };
  const numero = Math.max(1, ...envois.map((e) => e.numero ?? 1));
  const derniers = envois.filter((e) => (e.numero ?? 1) === numero).sort((a, b) => a.envoyeeLe.localeCompare(b.envoyeeLe));
  const envoyeeLe = derniers[0]!.envoyeeLe;
  const negoces = [...new Set(derniers.flatMap((e) => e.negoces))];
  const figee = derniers.find((e) => e.lignes !== null)?.lignes ?? null;
  // Une liste figée inconnue (un envoi d'avant les versions, d'une partie seulement) : rien ne se compare, rien n'est signalé.
  const changements = figee ? ecartDeListe(figee, actuelle) : [];
  return changements.length > 0 ? { numero: numero + 1, envoyeeLe, modifieeDepuisEnvoi: true, negoces, changements } : { numero, envoyeeLe, modifieeDepuisEnvoi: false, negoces, changements: [] };
}

const dit = (x: { quantite: string | null; unite: string | null } | undefined) => (x && x.quantite !== null && x.quantite.trim() !== "" ? `${x.quantite.trim().replace(".", ",")}${x.unite && unite(x.unite) !== "u" ? ` ${x.unite === "ml" ? "m" : x.unite}` : ""}` : "");

/** Les changements dits au négoce, une ligne par changement : « Ajouté : … », « Retiré : … », « Quantité : … 3 → 4 boîtes ». */
export function phrasesDesChangements(changements: readonly ChangementDeVersion[]): string[] {
  return changements.map((c) => {
    if (c.type === "ajoutee") return `Ajouté : ${c.libelle}${dit(c.apres) ? `, ${dit(c.apres)}` : ""}`;
    if (c.type === "retiree") return `Retiré : ${c.libelle}${dit(c.avant) ? ` (${dit(c.avant)})` : ""}`;
    const memeUnite = unite(c.avant?.unite ?? null) === unite(c.apres?.unite ?? null);
    return `Quantité : ${c.libelle}, ${memeUnite ? (c.avant?.quantite ?? "").trim().replace(".", ",") : dit(c.avant)} → ${dit(c.apres)}`;
  });
}

/** « Mise à jour (version 2) » : la mention d'une demande qui remplace une liste déjà envoyée. */
export const mentionDeMiseAJour = (version: number): string => `Mise à jour (version ${version})`;

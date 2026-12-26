"use client";

import { dansNJoursAParis } from "@baticlair/domain";
import { useCallback } from "react";
import { api, ApiError } from "./api";
import { useResource } from "./use-resource";

/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026, V5.2 validée) : les contrats de `/v1/ag`. Le seul achat groupé depuis le
 * 30 novembre 2026 (les anciens écrans sont supprimés).
 */
export interface OptionV1 {
  valeur: string;
  libelle: string;
}
export interface UniteV1 {
  code: string;
  singulier: string;
  pluriel: string;
}
export interface ProduitV1 {
  type: string;
  libelle: string;
  lot: string;
  unite: UniteV1;
  conditionnements: { unite: UniteV1; parDefaut: number | null }[];
  caracteristiques: { attribut: string; libelle: string; options: OptionV1[]; importance?: "obligatoire" | "recommandee" }[];
}
/** Le groupé dans le département de l'artisan (Greg, 26 décembre 2026) : ouvert, ou « bientôt ». */
export interface OuvertureGroupe {
  departement: string | null;
  nom: string | null;
  ouvert: boolean;
  ouverts: { code: string; nom: string }[];
  attente: boolean;
  phrase?: { titre: string; texte: string; pourLInstant: string };
}
export interface EtatV1 {
  actif: true;
  ouverture?: OuvertureGroupe | null;
  zone: { code: string; nom: string } | null;
  /** Le département a ses sessions (29 novembre 2026) : la clôture est celle de la session, pas une date choisie. */
  sessions?: boolean;
  /** Le lieu de chantier déjà connu (dernier besoin, sinon l'adresse de l'entreprise), pour préremplir le code postal. */
  lieuConnu?: string | null;
  verification: { entreprise: string; siret: string | null; siretVerifie: boolean; siretVerifieLe: string | null; email: string | null; emailVerifie: boolean; emailJetable?: boolean; habilitation: string | null; complete: boolean };
  habilitations: { id: string; libelle: string }[];
  raisons: { id: string; libelle: string }[];
  motifs: { id: string; libelle: string; geste: "modifier" | "retirer" }[];
  produits: ProduitV1[];
  /** Lot C (Greg, 15 novembre 2026) : les métiers du filtre, les ouverts d'abord ; les autres se lisent « Bientôt ». */
  filtres?: { id: string; libelle: string; ouvert: boolean }[];
}
export interface VolumesV1 {
  principale: string;
  sous: string | null;
  indicatif: string | null;
}
export interface AchatV1 {
  id: string;
  numero: number;
  nom: string;
  type: string;
  attributs: Record<string, string>;
  lot: string;
  zone: { code: string; nom: string };
  reception: "livraison" | "retrait";
  dateBesoin: string;
  ouvertJusquau: string;
  statut: string;
  conditionnement: { unite: string; parUnite: number; libelle: string } | null;
  volumes: VolumesV1;
  /**
   * Greg, 15 novembre 2026 (lots F et H) : dès la première publication, le nombre d'entreprises (créateur compris), le
   * volume total et la dernière évolution réelle. Jamais un nom d'entreprise.
   */
  /** Greg, 28 novembre 2026 : anonymes entre artisans, jamais un nom ; le total et le nombre d'artisans ; sous 3 entreprises, pas de volume (« En cours de regroupement »). */
  resume?: { entreprises: number; volume: string | null; regroupement?: boolean; derniereEvolution: string | null; verifiees: boolean };
  /** Une date de besoin proche : dite, sans promesse. */
  urgent?: string | null;
  /** Les caractéristiques recommandées laissées « à préciser » (jamais bloquantes). */
  aPreciser?: string[];
  /** Mon besoin dans cet achat, si j'y suis déjà (onglet « Groupés » : « Voir » au lieu de « Rejoindre »). */
  monBesoinId?: string | null;
}
/** Une offre de session figée sur le besoin (Greg, 29 novembre 2026) : SES quantités seulement. */
export interface OffrePersoV1 {
  lignes: { referenceId: string; libelle: string; quantite: number; uniteComparaison: string; prixUnitaireHt: number; totalHt: number; conditionnement: string; disponibilite: string }[];
  livraisonHt: number | null;
  /** Une livraison par lieu (Greg, 5 décembre 2026) ; absente d'une offre figée avant ce jour. */
  livraisons?: { lieu: string; fraisHt: number | null }[];
  reception: string;
  totalHt: number;
  tvaHt: number;
  totalTtc: number;
}
/** La réponse d'un de ses négoces, même partielle (Greg, 26 décembre 2026). */
export interface ReponseNegoceV1 {
  nom: string;
  applicableIndividuellement: boolean;
  validiteJusquau: string;
  offre: OffrePersoV1 | null;
  partielle?: boolean;
  manques?: string[];
}
export interface SessionBesoinV1 {
  /** Sans offre complète : ce que ses propres négoces ont répondu. */
  reponsesNegoces?: ReponseNegoceV1[];
  numero: number;
  famille: string;
  clotureLe: string;
  statut: "ouverte" | "reportee" | "consultation" | "analyse" | "transmise" | "sans_offre" | "annulee";
  libelle: string;
  /** Les artisans de toute la famille dans cette session (un nombre, jamais un nom) et le minimum pour qu'elle parte. */
  artisans: number;
  minimum: number;
  reponsesAvant: string | null;
  phrase: string | null;
  invitations: { nom: string; email: string; supplierId: string | null }[];
  peutInviter: boolean;
  offre: null | {
    session: number;
    referenceMobiiz: string;
    validiteJusquau: string;
    negoce: { nom: string; email: string; telephone: string | null; siret: string; ville?: string };
    livraison: { conditions: string; retraitPossible: boolean; francoAPartirDeHt: number | null };
    offre: OffrePersoV1;
    comparatives: ReponseNegoceV1[];
  };
  masque: boolean;
  commandeDeclaree: string | null;
  peutDeclarerCommande: boolean;
  /** « Je viens chercher au dépôt » choisi (date), après le choix du négoce (Greg, 12 décembre 2026). */
  retraitDepot?: string | null;
  peutChoisirDepot?: boolean;
  peutPasserSuivante: boolean;
  /** Le suivi façon colis (Greg, 15 décembre 2026) : valeurs réelles du serveur. */
  consultationLe?: string | null;
  negocesConsultes?: number;
  offresRecues?: number;
  delaiJoursOuvres?: number;
  mesNegoces?: { nom: string; supplierId: string | null; telephone: string | null; etat: "offre" | "refus" | "attente" | "non_parti" | "non_consulte" | "a_venir"; libelle: string; horsDelai: boolean; aRelancer: boolean }[];
  /** Ce besoin vient d'une session sans le minimum, reportée ici. */
  reporteDe?: { id: string; clotureLe: string; motif?: "pas_assez" | "sans_negoce" } | null;
}

export interface BesoinV1 {
  id: string;
  /** La session d'achats groupés de ce besoin (29 novembre 2026) ; absente pour un achat groupé d'avant les sessions. */
  session?: SessionBesoinV1 | null;
  nom: string;
  lot: string;
  statut: { code: string; libelle: string };
  etat: "indicatif" | "confirme" | "reconfirme" | "retire";
  quantite: { valeur: number; saisie: number; unite: string; parUnite: number | null; lisible: string; reference: UniteV1 };
  reception: "livraison" | "retrait";
  lieu: string;
  contraintes: string | null;
  /** Le quantitatif d'où vient ce besoin (aucun quand il a été saisi à la main). */
  projectId?: string | null;
  /**
   * UNE ligne par article et par session (Greg, 5 décembre 2026) : le détail par chantier, visible par l'artisan seul (le
   * premier suit la quantité dite, les autres gardent la leur ; un lieu par chantier, une livraison par lieu dans l'offre).
   */
  chantiers?: { besoinId: string; projectId: string | null; nom: string | null; quantite: number; reception: "livraison" | "retrait"; lieu: string }[];
  /** Absente d'un besoin de session (la date est la clôture de la session). */
  dateBesoin?: string;
  achat: AchatV1;
  /** Ce que les autres entreprises ont confirmé après ce besoin : « +750 pièces ». */
  depuisPublication?: { entreprises: number; quantite: string | null };
  actions: { modifier: boolean; retirer: boolean };
  avertissements: { modification: string; retrait: string } | null;
  retrait: { le: string; motif: string; precision: string | null } | null;
  historique: { type: string; le: string; transmis: boolean }[];
}
export interface CompatibiliteV1 {
  produit: { cle: string; nom: string };
  zone: { code: string; nom: string };
  compatible: AchatV1 | null;
  urgent?: string | null;
  ouverture: { possible: true; ouvertJusquau: string } | { possible: false; message: string };
  phraseIdentique: string;
  /** Le besoin rejoint une session (29 novembre 2026) : sa famille, sa référence et sa clôture. */
  session?: { famille: string; reference: string; clotureLe: string | null };
}
export interface LigneQuantitatifV1 {
  key: string;
  designation: string;
  quantiteListe: number | null;
  unite: string;
  lot: string;
  lotLu: string;
  produit: { type: string; nom: string; cle: string | null; attributs: Record<string, string>; manquantes: { attribut: string; libelle: string }[]; aPreciser?: { attribut: string; libelle: string }[] } | null;
  quantite: { valeur: number; unite: string; conditionnement: { unite: string; parDefaut: number | null } | null } | null;
  mention: "recommande" | "compatible" | "a_preciser" | "demande_individuelle" | "deja_groupe" | "commandee" | "non_ouvert";
  texte: string;
  pourquoi: string;
  selectionnable: boolean;
  /** « À préciser » (29 novembre 2026) : les références du catalogue actif que la ligne peut devenir, à choisir d'abord. */
  references?: { libelle: string; attributs: Record<string, string> }[];
}

/**
 * RÈGLE CHANGÉE (Greg, 13 novembre 2026) : la zinguerie est un lot à part, plus un sous-lot de la couverture (même règle
 * que le serveur). `dans` reste possible pour ranger un lot SOUS un autre ; aucun ne l'utilise à ce jour.
 */
export const LOTS_V1: { id: string; libelle: string; dans?: string }[] = [
  { id: "couverture", libelle: "Couverture" },
  { id: "zinguerie", libelle: "Zinguerie" },
  { id: "isolation", libelle: "Isolation" },
  { id: "bois", libelle: "Bois" },
  { id: "electricite", libelle: "Électricité" },
  { id: "plomberie", libelle: "Plomberie" },
  { id: "maconnerie", libelle: "Maçonnerie" },
  { id: "platrerie", libelle: "Plâtrerie" },
  { id: "menuiserie", libelle: "Menuiserie" },
  { id: "peinture", libelle: "Peinture" },
  { id: "divers", libelle: "Divers" },
];
/** Les lots de premier niveau, chacun avec ses sous-lots (aucun à ce jour). */
export const LOTS_PRINCIPAUX_V1 = LOTS_V1.filter((l) => !l.dans).map((l) => ({ ...l, sous: LOTS_V1.filter((s) => s.dans === l.id) }));
/** Le lot de premier niveau d'un lot (lui-même tant qu'aucun sous-lot n'existe). */
export const lotPrincipal = (id: string) => LOTS_V1.find((l) => l.id === id)?.dans ?? id;
/** Les filtres de l'accueil : Couverture · Zinguerie (à part depuis le 13 novembre 2026) · Isolation · Bois · Électricité. */
export const FILTRES_V1 = LOTS_PRINCIPAUX_V1.slice(0, 5);
/** « Couverture », « Zinguerie » (« Lot › Sous-lot » si un sous-lot existe un jour). */
export const libelleLot = (id: string) => {
  const l = LOTS_V1.find((x) => x.id === id);
  if (!l) return id;
  return l.dans ? `${LOTS_V1.find((x) => x.id === l.dans)?.libelle ?? l.dans} › ${l.libelle}` : l.libelle;
};

/** La case « besoin réel », en une ligne (Greg, 7 décembre 2026 : « trop de texte ») ; le sens ne change pas. Avant : « Je confirme que cette quantité correspond à un besoin réel de mon entreprise. Ce n'est pas encore une commande : je pourrai accepter ou refuser l'offre finale. » */
export const CASE_BESOIN_REEL = "C'est un vrai besoin de mon entreprise. Pas encore une commande : je déciderai à l'offre.";
/**
 * LA PLACE D'UNE PHOTO D'ARTICLE (Greg, 7 décembre 2026 : « plus aucune photo dans le catalogue du groupé, elles ne sont pas
 * assez belles, on verra plus tard »). RÈGLE CHANGÉE : avant, une photo ou une icône à gauche de chaque article → le nom seul,
 * en typographie (`nomDArticle`). Pour remettre une photo plus tard : déposer le fichier dans `public/site/groupe/` et ajouter
 * sa ligne ici (clé : « type » ou « type:format », par exemple « ardoise:32x22 »). Tant que la liste est vide, aucune image.
 */
const PHOTOS_ARTICLE: Readonly<Record<string, string>> = {};
export const photoArticle = (type: string, attributs: Record<string, string> = {}): string | null =>
  PHOTOS_ARTICLE[`${type}:${attributs.format ?? ""}`] ?? PHOTOS_ARTICLE[type] ?? null;

/**
 * LE NOM D'UN ARTICLE, EN DEUX ÉTAGES (Greg, 7 décembre 2026) : le matériau en gros (« Ardoise 32 × 22 », « Volige 18 × 200 »)
 * et, dessous, ce qui le précise (« Espagne · 1er choix »). Lu dans le libellé du catalogue de l'admin, sans rien inventer :
 * « naturelle » et le pluriel du premier mot tombent, la dimension rejoint le matériau.
 */
export function nomDArticle(libelle: string): { materiau: string; precision: string } {
  const parts = titreCourt(libelle).split(" · ").map((p) => p.trim()).filter(Boolean);
  const dimension = /\d+(?:[,.]\d+)?\s*[×x]\s*\d+/i;
  let materiau = (parts.shift() ?? libelle).replace(/\s+naturelles?\b/i, "");
  materiau = materiau.replace(/^(\p{L}[\p{L}-]*?)(aux|s)\b/u, (_m, racine: string, fin: string) => (fin === "aux" ? `${racine}au` : racine));
  if (!dimension.test(materiau)) {
    const i = parts.findIndex((p) => dimension.test(p));
    if (i >= 0) materiau = `${materiau} ${parts.splice(i, 1)[0]}`;
  }
  return { materiau, precision: parts.join(" · ") };
}
export const SIGNATURE = "Mobiiz. Plus on est, moins on paie.";

/** Une date lue à Paris (7 décembre 2026 : la même partout, quel que soit le fuseau de l'appareil). Un « AAAA-MM-JJ » reste ce jour-là. */
const aParis = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
export const dateLongue = (iso: string) => aParis(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
export const dateCourte = (iso: string) => aParis(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" });
export const heureCourte = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}, ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ").replace(/ h 00$/, " h")}`;
};
export const zoneLisible = (z: { code: string; nom: string }) => `${z.nom} (${z.code})`;
/** Les métiers qu'un négoce coche dans sa fiche (mêmes codes que le serveur, `SPECIALITES`, hors « généraliste » et « autre ») : sert à ne proposer que ceux qui vendent la famille d'un besoin. */
export const FAMILLES_NEGOCE = ["couverture", "zinguerie", "etancheite", "charpente", "maconnerie", "isolation_platrerie", "plomberie", "electricite", "bois"] as const;
/** « 15 déc. » : la date d'une session sur une ligne d'avancement (Greg, 5 décembre 2026). */
export const dateAbregee = (iso: string) => aParis(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
/**
 * Dans combien de jours (« dans 15 jours », « demain », « aujourd'hui ») : les jours du calendrier, à Paris (Greg, 7 décembre
 * 2026 ; avant : l'écart en heures arrondi au-dessus, « dans 16 jours » le 7 pour le 22).
 */
export function dansNJours(iso: string, maintenant = new Date()): string {
  return dansNJoursAParis(iso, maintenant);
}
/**
 * Le titre court d'un besoin (Greg, 5 décembre 2026 : « Ardoise 32 × 22 · Espagne · 1er choix ») : une caractéristique
 * laissée à la valeur du fabricant ou que le catalogue ne demande pas ne s'écrit pas (« épaisseur standard fabricant »,
 * « épaisseur à préciser »). Affichage seul : le nom enregistré ne
 * change pas.
 */
export const titreCourt = (nom: string) =>
  nom
    .split(" · ")
    .filter((x) => !/(standard fabricant|à préciser)$/i.test(x.trim()))
    .join(" · ")
    .replace(/^Ardoise naturelle(?: ·)? /, "Ardoise ");
/** Le délai minimal d'un achat groupé (même valeur que le serveur, qui tranche) : 7 jours. Avant le 15 novembre 2026 : 21. */
export const DELAI_MIN_JOURS_AG = 7;
export const jourDans = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** L'état du parcours V1 : `undefined` pendant le chargement, `null` quand le réglage est coupé (404). */
export function useAgV1(): { etat: EtatV1 | null | undefined; recharger: () => void; setEtat: (e: EtatV1) => void } {
  const fetcher = useCallback(
    (signal: AbortSignal) =>
      api<EtatV1>("/v1/ag/etat", { signal }).then(
        (etat) => ({ etat }),
        (e: unknown) => (e instanceof ApiError && e.status === 404 ? { etat: null } : Promise.reject(e)),
      ),
    [],
  );
  const { data, error, reload, setData } = useResource<{ etat: EtatV1 | null }>(fetcher);
  // Une panne de l'API : `null` (l'écran le dit et propose de réessayer).
  return { etat: error ? null : data === null ? undefined : data.etat, recharger: reload, setEtat: (e) => setData({ etat: e }) };
}

/** Le groupé dans le département de l'artisan (accueil, guide) ; null tant qu'on ne sait pas, ou si l'API ne répond pas. */
export function useOuvertureGroupe(actif = true): OuvertureGroupe | null {
  const fetcher = useCallback((signal: AbortSignal) => (actif ? api<OuvertureGroupe>("/v1/ag/ouverture", { signal }).catch(() => null) : Promise.resolve(null)), [actif]);
  return useResource<OuvertureGroupe | null>(fetcher).data ?? null;
}

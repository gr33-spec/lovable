/**
 * RECENTRAGE (Greg, 25 octobre 2026) : les contrats de l'API pour les droits (gratuit ou payant), la demande perso
 * (envoi, chiffrage en ligne, comparaison, commande), « Mes prix » et les regroupements.
 */

export interface Droits {
  formule: "payant" | "gratuit";
  raison: "abonne" | "essai" | "zone_offerte" | null;
  lecturesParMois: number | null;
  negocesParDemande: number;
  regroupements: boolean;
  historiqueMois: number | null;
  zone: string | null;
  zoneActive: boolean;
  preavis: string | null;
  lecturesCeMois: number;
}

export interface NegocesProposes {
  zone: string | null;
  max: number;
  formule: "payant" | "gratuit";
  accord: string;
  habituels: { supplierId: string; nom: string; email: string; specialites?: string[] }[];
  zoneNegoces: { negoceId: string; nom: string; generaliste: boolean; familles: string[] }[];
}

export interface OffrePerso {
  recipientId: string;
  nom: string;
  totalLignesHt: number;
  livraisonHt: number;
  totalLivreHt: number;
  lignesChiffrees: number;
  lignesManquantes: string[];
  complete: boolean;
  delaiJours: number | null;
  valideJusquau: string;
  valide: boolean;
  ecartHt: number | null;
  /** Les prix très éloignés des autres prix reçus pour la même ligne (recette n° 2 du 14 novembre 2026). */
  prixAVerifier?: { designation: string; unite: string; prixHt: number }[];
}

export interface DemandePerso {
  id: string;
  chantier: string;
  but: "chiffrer" | "commander" | null;
  dateBesoin: string | null;
  closLe: string | null;
  close: boolean;
  lignes: { cle: string; designation: string; quantite: number; unite: string; repere: string | null }[];
  destinataires: { id: string; nom: string; statut: "a_envoyer" | "envoye" | "relance" | "repondu" | "refuse"; suivi: string | null; relanceLe?: string | null; vaRepondre?: boolean; refusMotif?: string | null; precision?: { question: string; reponse: string | null } | null }[];
  offres: OffrePerso[];
  commande: { recipientId: string; nom: string; suivi: "recue" | "confirmee" | "livree" | null; commandeLe: string } | null;
}

export interface PageChiffrage {
  /** « Recevoir les prochaines demandes… » (Greg, 13 décembre 2026) : proposé après la réponse, sinon null. */
  abonnement?: import("@/components/negoce/abonnement-zone").PropositionAbonnement | null;
  artisan: string;
  negoce: string;
  but: "chiffrer" | "commander";
  dateBesoin: string | null;
  ville: string | null;
  close: boolean;
  lignes: { cle: string; designation: string; quantite: number; unite: string }[];
  validiteMin: number;
  etat: "a_chiffrer" | "repondu" | "refuse" | "commande";
  reponse: {
    prix: Record<string, number>;
    livraisonHt: number;
    delaiJours: number | null;
    validiteJours: number | null;
    valideJusquau: string;
    /** Greg, 7 novembre 2026 : le coût réellement livré. */
    disponibilite?: "complete" | "partielle" | null;
    livraisons?: "unique" | "plusieurs" | null;
    minimumCommandeHt?: number | null;
    dechargement?: string | null;
  } | null;
  /** Recette du 25 décembre 2026 : la commande est partie chez un autre négoce (la demande est close pour celui-ci). */
  attribuee?: boolean;
  commande: { le: string; suivi: string | null } | null;
  /** Le parcours du négoce : motif d'un refus, précision et sa réponse. */
  refusMotif?: string | null;
  /** Greg, 30 novembre 2026 : la case « J'accepte les conditions », obligatoire à chaque version majeure. */
  conditions?: { version: string; aAccepter: boolean };
  precision?: { question: string; reponse: string | null; repondueLe: string | null } | null;
  /** Greg, 11 décembre 2026 : le résumé du chantier en haut de la page. */
  demande?: { description: string[]; date: string; telephone: string | null; pdf: boolean };
  /** Le devis du négoce est arrivé (déposé sur la page, ou joint à sa réponse par e-mail). */
  devis?: { le: string; depose: boolean; nom?: string | null } | null;
}

export interface MesPrix {
  formule: "payant" | "gratuit";
  depuis: string | null;
  articles: { cle: string; designation: string; unite: string; dernier: { prixHt: number; negoce: string; date: string; source: "recu" | "paye" }; meilleur: { prixHt: number; negoce: string; date: string }; nombre: number; repere: string }[];
}

export const euros = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n).replace(/ | /g, " ");
export const jourFr = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(new Date(iso));

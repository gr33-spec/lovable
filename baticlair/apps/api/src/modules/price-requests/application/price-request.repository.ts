import type { OrderGap } from "@baticlair/domain";
import type { SupplierPacket } from "./supplier-packet.js";
import type { TenantContext } from "../../tenancy/index.js";
import type { RequestedLine } from "./price-request-email.js";

export type RecipientStatus = "to_send" | "sent" | "received" | "declined";

export interface RecipientRecord {
  id: string;
  supplier: {
    id: string;
    name: string;
    contactName: string | null;
    email: string;
    phone: string | null;
  };
  status: RecipientStatus;
  sentAt: Date | null;
  document: { id: string; name: string; status: string } | null;
  /** R7 : l'étiquette de réponse (dans l'adresse « Répondre » et l'objet de la demande). */
  etiquette: string | null;
  /** Lot final, point 6 : l'artisan a été prévenu que ce négoce n'a pas répondu (mi-délai ou veille). */
  rappelLe?: Date | null;
  /** Le bon de commande est parti à ce négoce. */
  commandeLe?: Date | null;
  /** Le parcours du négoce (6 novembre 2026) : « Je vais répondre », le motif d'un refus, une précision demandée. */
  negoce?: {
    intentionLe: Date | null;
    refusMotif: string | null;
    precision: { question: string; demandeeLe: Date | null; reponse: string | null; repondueLe: Date | null } | null;
    /** Greg, 7 novembre 2026 : ce que le négoce a dit pour le coût réellement livré. */
    conditions?: { livraisons: string | null; minimumCommandeHt: number | null; dechargement: string | null };
  };
}

/**
 * §47.5 retour fournisseur : ce que l'artisan a commandé chez le fournisseur retenu. « as_is » : la liste telle
 * qu'envoyée ; « modified » : le bon de commande (collé, ou photographié puis lu), comparé ligne à ligne.
 */
export interface OrderFeedback {
  supplierId: string;
  outcome: "as_is" | "modified";
  /** D'où viennent les lignes commandées : rien (tel quel), le texte collé, ou la photo lue (document). */
  source: "none" | "text" | "document";
  documentId?: string | null;
  /** Une photo déposée attend sa lecture. */
  pendingReading?: boolean;
  gaps: OrderGap[];
  at: string;
}

export interface PriceRequestRecord {
  id: string;
  projectId: string;
  takeoffId: string;
  lines: RequestedLine[];
  message: string | null;
  dueDate: Date | null;
  createdAt: Date;
  /** « Classé » : l'artisan a fait son choix. */
  classifiedAt: Date | null;
  retainedSupplierIds: string[];
  /** §48.5 : les articles envoyés à part (clés de la liste) ; vide = toute la liste. */
  itemKeys: string[];
  /** Les demandes parties ensemble par le tri par métier ; null = demande seule. */
  lot: string | null;
  /** Après la commande (16 novembre 2026) : la date de livraison souhaitée, et le choix de prévenir les autres négoces. */
  apresCommande?: { livraisonSouhaitee: Date | null; autres: number; autresChoix: "oui" | "non" | null } | null;
  /** Le rappel de suivi à 7 jours (envoyé le), et « C'est réglé » (le). */
  suivi?: { rappelLe: Date | null; regleLe: Date | null };
  /** §47.5 : le retour du fournisseur retenu (null tant que l'artisan n'a rien dit). */
  orderFeedback: OrderFeedback | null;
  recipients: RecipientRecord[];
  /** §43 : les trois blocs envoyés au fournisseur, figés avec la demande (null pour une demande d'avant). */
  packet: SupplierPacket | null;
}

export interface ValidatedTakeoff {
  id: string;
  trade: string;
  /** Lignes validées, avec le rôle de leur quantité (mesure d'ouvrage ou à commander). */
  lines: (RequestedLine & { id: string; role: "measure" | "purchase" | "undetermined" | null })[];
}

export interface Sender {
  companyName: string;
  senderName: string;
  /** Lot final, points 1, 3 et 4 : le prénom de l'artisan, le métier du chantier, son modèle de message, tu ou vous. */
  prenom?: string | null;
  trade?: string | null;
  modeleMessage?: string | null;
  tutoie?: boolean;
  /** L'e-mail réécrit par l'artisan pour ce chantier (aperçu, 24 décembre 2026) ; null : le texte de Mobiiz. */
  mailNegoce?: string | null;
  project: { id: string; name: string; address: string | null; siteNotes: string | null };
  /** Coordonnées du compte (§45.2, §45.3) ; e-mail de l'artisan à défaut d'un e-mail d'entreprise. */
  company: { address: string | null; siret: string | null; phone: string | null; email: string | null; emailReponse?: string | null };
  /** Logo du compte (PNG ou JPEG), lu au rendu du PDF. */
  logo: { bytes: Uint8Array; type: string } | null;
}

export interface PriceRequestRepository {
  /**
   * Dernière liste de matériaux VALIDÉE du chantier. `anyStatus` : la dernière liste, même pas encore validée (§48.5 :
   * une sélection de lignes prêtes part sans attendre le reste de la liste).
   */
  validatedTakeoff(tenant: TenantContext, projectId: string, options?: { anyStatus?: boolean }): Promise<ValidatedTakeoff | null>;
  sender(tenant: TenantContext, projectId: string): Promise<Sender | null>;
  /** Apparence (Greg, 1er novembre 2026) : l'entreprise seule (nom, coordonnées, logo), pour l'aperçu des réglages du PDF. */
  entreprise(tenant: TenantContext): Promise<Pick<Sender, "companyName" | "senderName" | "company" | "logo"> | null>;
  /** La dernière demande réellement préparée (son document figé), pour l'aperçu des réglages du PDF ; null s'il n'y en a pas. */
  derniereDemande(tenant: TenantContext): Promise<{ projectId: string; packet: SupplierPacket } | null>;
  /** Lot final, point 4 : le message modifié et le tutoiement, gardés comme modèle personnel. */
  /** Garde (ou retire, avec null) l'e-mail réécrit par l'artisan pour ce chantier. */
  saveMail(tenant: TenantContext, projectId: string, mail: string | null): Promise<void>;
  saveModele(tenant: TenantContext, m: { message?: string | undefined; tutoie?: boolean | undefined }): Promise<void>;
  /** Les croquis rattachés à un article de la liste (clé de l'article), avec la précision de l'artisan. */
  itemSketches(tenant: TenantContext, projectId: string): Promise<{ id: string; nom: string; itemKey: string; note: string | null }[]>;
  create(
    tenant: TenantContext,
    data: {
      projectId: string;
      takeoffId: string;
      lines: RequestedLine[];
      message: string | null;
      dueDate: Date | null;
      supplierIds: string[];
      packet: SupplierPacket;
      itemKeys?: string[];
      lot?: string;
    },
  ): Promise<PriceRequestRecord>;
  /** Case « Joindre le détail du chantier » (§42.2), mémorisée par entreprise. */
  attachQuoteDetail(tenant: TenantContext): Promise<boolean>;
  setAttachQuoteDetail(tenant: TenantContext, value: boolean): Promise<void>;
  /** Assistant (31 octobre 2026, point 12) : le modèle et la couleur du PDF, retenus par entreprise (nuls = défauts). */
  reglagesPdf(tenant: TenantContext): Promise<{ modele: string | null; couleur: string | null }>;
  setReglagesPdf(tenant: TenantContext, r: { modele?: string | undefined; couleur?: string | undefined }): Promise<void>;
  addRecipients(tenant: TenantContext, requestId: string, supplierIds: string[]): Promise<void>;
  listByProject(tenant: TenantContext, projectId: string): Promise<PriceRequestRecord[]>;
  findById(tenant: TenantContext, id: string): Promise<PriceRequestRecord | null>;
  findByRecipient(tenant: TenantContext, recipientId: string): Promise<PriceRequestRecord | null>;
  /** Demande dont un destinataire a déposé ce devis. */
  findByDocument(tenant: TenantContext, documentId: string): Promise<PriceRequestRecord | null>;
  setStatus(tenant: TenantContext, recipientId: string, status: RecipientStatus): Promise<void>;
  attachDocument(tenant: TenantContext, recipientId: string, documentId: string): Promise<void>;
  /** R7 : l'étiquette de réponse posée à l'envoi (`adresse+r<étiquette>@mobiiz.fr`). */
  setEtiquette(tenant: TenantContext, recipientId: string, etiquette: string): Promise<void>;
  delete(tenant: TenantContext, id: string): Promise<boolean>;
  /** Classe la demande (fournisseurs retenus facultatifs) ; `null` la rouvre. */
  classify(tenant: TenantContext, id: string, retainedSupplierIds: string[] | null): Promise<void>;
  /** §47.5 : le retour fournisseur (remplace le précédent). */
  setOrderFeedback(tenant: TenantContext, id: string, feedback: OrderFeedback | null): Promise<void>;
}

export const PRICE_REQUEST_REPOSITORY = Symbol("PRICE_REQUEST_REPOSITORY");

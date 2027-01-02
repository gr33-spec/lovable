import { repartirLaDemande, specialiteDeLaLigne, LIBELLES_SPECIALITES, NEGOCES_PAR_DEMANDE, PHRASE_NEGOCES_PAR_DEMANDE, briefResume, briefSentence, brefDuNegoce, briefTexte, communeOf, LOTS_KEY, lotsRetenus, ratiosEnValidationDuDevis, groupIdenticalLines, orderGaps, parseOrderText, parseUnit, withoutLabour, writtenNumber, type OrderGap, type OrderedLine, objetAvecRepere, COULEUR_PDF_DEFAUT, estCouleurPdf, estModelePdf, MODELE_PDF_DEFAUT, type CouleurPdf, type ModelePdf } from "@baticlair/domain";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { ExceptionSignalee } from "../../../platform/supervision/exceptions.js";
import type { DocumentsService } from "../../documents/index.js";
import type { SupplierRepository } from "../../suppliers/index.js";
import { envoisDeVersion, lignesDeVersion, type ReviewedTakeoff } from "../../takeoff/index.js";
import { etatDeVersion, phrasesDesChangements } from "@baticlair/domain";
import type { RequestedLine } from "./price-request-email.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { priceRequestEmail, requestedQuantityText, supplierLineLabel } from "./price-request-email.js";
import type { PriceRequestRecord, PriceRequestRepository, RecipientStatus } from "./price-request.repository.js";
import { LIEN_ACCES_APERCU, LIEN_APERCU, mailEnHtml, texteLibreParDefaut, modeleDuMail, packetDocument, packetMail, packetPdf, packetSubject, type PacketDocument, type PacketSender, type PacketSupply, type SketchFile, type SupplierPacket, type ZonePdf } from "./supplier-packet.js";

/** §47.5 : une commande passée chez le fournisseur retenu, telle qu'elle part au journal. */
export interface SupplierOrder {
  priceRequestId: string;
  supplierId: string;
  outcome: "as_is" | "modified";
  gaps: OrderGap[];
}

export interface PriceRequestView extends PriceRequestRecord {
  /** E-mail prêt à envoyer, par destinataire : le texte des trois blocs (§43.5). */
  emails: Map<string, { subject: string; body: string }>;
  /** Les versions après l'envoi (24 décembre 2026) : la version de la liste, et la mise à jour dite au négoce (nulle sinon). */
  version?: number | null;
  miseAJour?: { version: number; changements: string[] } | null;
}

/** La date du jour, AAAA-MM-JJ, en heure de Paris. */
const today = (now: Date) => now.toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
const fileName = (chantier: string) =>
  `demande-de-devis-${chantier.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "chantier"}.pdf`;
/** Référence courte du chantier (§45.3), stable : la fin de son identifiant. */
export const shortReference = (projectId: string) => `CH-${projectId.replace(/-/g, "").slice(-6).toUpperCase()}`;

/**
 * LA DEMANDE DE DEVIS (§42, §43, §45), assemblée depuis le quantitatif, la lecture du devis et les réponses
 * de l'artisan. Aucun prix n'entre ici : les montants du devis client ne sont jamais lus.
 */
export function buildPacket(
  reviewed: ReviewedTakeoff,
  sender: {
    companyName: string;
    projectName: string;
    projectAddress: string | null;
    projectId?: string;
    projectNotes?: string | null;
    /** Coordonnées du compte (§45.2 signature, §45.3 en-tête). */
    profile?: PacketSender;
    /** Lot final : le prénom de l'artisan et le métier du chantier (objet du mail). */
    prenom?: string | null;
    trade?: string | null;
  },
  options: { date: string; joindreDetail: boolean; message: string | null; dueDate: Date | null; tutoie?: boolean },
  /** Les lignes reprises du devis telles qu'elles partent (identiques réunies, §43.5 : une ligne par article). */
  direct: readonly RequestedLine[],
  /** Croquis rattachés aux articles (clé de l'article) : la ligne dit « croquis joint », le PDF les montre. */
  sketches: readonly { id: string; nom: string; itemKey: string; note: string | null }[] = [],
): SupplierPacket {
  const { purchase, takeoff, validation } = reviewed;
  // Un croquis suit l'article de la liste : par sa clé (article calculé), ou par la ligne du devis reprise telle quelle.
  const keyed = new Map<string, string>();
  for (const b of purchase.toBuy) keyed.set(b.key, b.kind === "computed" ? b.label : supplierLineLabel(takeoff.lines.find((l) => b.lineIds.includes(l.id))?.designation ?? b.label));
  const croquis = sketches.filter((s) => keyed.has(s.itemKey)).map((s) => ({ article: keyed.get(s.itemKey)!, id: s.id, nom: s.nom, commentaire: s.note }));
  const withSketch = new Set(croquis.map((c) => c.article));
  // DROIT AU BUT (Greg, 17 novembre 2026) : « le négoce reçoit une commande claire, rien d'autre. Il n'a pas à savoir à quoi
  // servent les articles. » La précision ne porte que ce que l'ARTISAN a écrit lui-même sur la ligne, et « croquis joint ».
  // L'usage (« pour 8 ml de faîtage »), le calcul (« 4 ml × 2 kg/ml ») et les notes pour l'artisan restent dans l'app.
  // Avant (§45.3) : la précision du calcul et celle du modèle partaient dans la colonne « Précision ».
  // RÈGLE CHANGÉE (Greg, 5 décembre 2026, « hypothèses visibles ») : avant, jamais d'hypothèse dans le document envoyé → la
  // dimension retenue part sous l'article (« Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin »), sans « Modifier ».
  // Seule une dimension SUPPOSÉE part chez le négoce (« Compté pour 2 cheminées de 1 m × 1 m ») ; l'explication d'un calcul
  // fait sur des mesures connues (la gouttière lue au devis) reste dans l'app (faux couvreur D46-r20).
  const precision = (label: string, item?: { precision?: string; edited?: readonly string[]; hypothesesNegoce?: readonly string[] } | null) =>
    [item?.edited?.includes("precision") ? item.precision : null, item?.hypothesesNegoce?.join(" ; ") || null, withSketch.has(label) ? "croquis joint" : null].filter(Boolean).join(" ; ") || null;
  // Jamais un « ? » ni un mot d'hypothèse dans une désignation envoyée : la donnée inconnue tombe du nom.
  // Jamais deux fois la même chose : « Ø 80 (Ø80) » → « Ø 80 » (la parenthèse qui redit un mot du nom tombe).
  const serre = (t: string) => t.toLowerCase().replace(/[\s.]/g, "");
  const net = (t: string) =>
    t
      .replace(/\s*(?:d[ée]v\.\s*|Ø\s*)?\S*\?\S*/g, "")
      .replace(/\s*\(([^)]*)\)/g, (tout: string, dedans: string, at: number, entier: string) => (dedans.trim() && serre(entier.slice(0, at)).includes(serre(dedans)) ? "" : tout))
      .replace(/\s{2,}/g, " ")
      .replace(/\s+,/g, ",")
      .trim();
  // §45.3 bloc 2 : désignation · quantité dans l'unité de vente (et la longueur à couvrir quand elle diffère) · précision.
  const memes = (designation: string) => purchase.toBuy.filter((b) => b.kind === "direct" && takeoff.lines.some((t) => b.lineIds.includes(t.id) && t.designation === designation)).length;
  const dansLOrdre: (PacketSupply & { at: number })[] = [
    ...purchase.toBuy
      .filter((b) => b.kind === "computed")
      // Le matériau principal d'abord : dans l'ordre des lignes du devis d'où viennent les articles (§45.3).
      .map((b, i) => ({ b, i, at: Math.min(...b.lineIds.map((id) => takeoff.lines.findIndex((l) => l.id === id)).filter((x) => x >= 0), Number.MAX_SAFE_INTEGER) }))
      .sort((x, y) => x.at - y.at || x.i - y.i)
      .map(({ b, at }) => ({
        at,
        designation: net(b.label),
        // La quantité dans l'unité de vente, telle que l'app la montre : jamais « (10 ml à couvrir) », jamais une hypothèse.
        quantite: b.quantity ?? "",
        precision: precision(b.label, b),
        ...(b.consumable ? { consommable: true } : {}),
        cle: b.key,
      })),
    ...direct.map((l) => {
      const item = purchase.toBuy.find((b) => b.kind === "direct" && takeoff.lines.some((t) => b.lineIds.includes(t.id) && t.designation === l.designation));
      return {
        at: item ? Math.min(...item.lineIds.map((id) => takeoff.lines.findIndex((t) => t.id === id)).filter((x) => x >= 0), Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER,
        // Faux couvreur G2 (4 décembre 2026) : une ligne renommée dans la conversation (« chatières pour ardoise ») part sous
        // le nom de la liste, jamais sous l'ancien nom du devis ; le PDF dit ce que dit l'app.
        designation: net(`${supplierLineLabel(item && memes(l.designation) === 1 ? item.label : l.designation)}${l.reference ? ` (réf. ${l.reference})` : ""}`),
        // La même unité que dans l'app (« 2 tubes de 3 m », pas « 6 m ») : celle de la ligne de la liste, sinon celle du devis.
        // Des lignes identiques réunies (« Prise 2P+T » 3 + 2) gardent leur total : la quantité d'UNE ligne de la liste ne vaut pas pour elles.
        quantite: (memes(l.designation) === 1 ? item?.quantity : null) ?? requestedQuantityText(l),
        precision: precision(supplierLineLabel(l.designation), item),
        ...(item ? { cle: item.key } : {}),
      };
    }),
  ];
  // Le document suit l'ordre de la liste de l'app (celui du devis), que la ligne soit calculée ou reprise telle quelle.
  const fournitures: PacketSupply[] = dansLOrdre.map((f, i) => ({ f, i })).sort((x, y) => x.f.at - y.f.at || x.i - y.i).map(({ f }) => {
    const { at, ...sans } = f;
    void at;
    return sans;
  });
  const articles = fournitures.map((f) => `${f.designation} : ${f.quantite}${f.precision ? ` (${f.precision})` : ""}`);
  // §45.3 bloc 3 : la ligne du devis avec sa mesure, et une demande simple. Jamais la cuisine interne.
  const a_chiffrer = purchase.toQuote.map((q) => {
    const line = q.lineIds[0] ? takeoff.lines.find((l) => l.id === q.lineIds[0]) : undefined;
    return `${net(supplierLineLabel(line?.designation ?? q.label))}${q.measure ? ` · ${q.measure}` : ""}`;
  });
  // §45.3 bloc 1 : 5 à 8 faits confirmés (jamais une hypothèse de l'app tant que l'artisan ne l'a pas confirmée).
  // La commune dite par l'artisan (posée en dernier, pour la livraison ; Greg, 30 novembre 2026), sinon celle de l'adresse.
  const communeDite = reviewed.takeoff.answers["chantier:commune"];
  const brief = { ...reviewed.brief, ville: reviewed.brief.ville ?? communeOf(sender.projectAddress) ?? (typeof reviewed.takeoff.answers["chantier:adresse"] === "string" ? communeOf(reviewed.takeoff.answers["chantier:adresse"]) : null) ?? (typeof communeDite === "string" && communeDite.trim() ? communeDite.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : null) };
  // La note de l'artisan (§44 : « accès par la cour ») : telle qu'écrite, deux lignes au plus, jamais une ligne qui parle
  // de prix ni une ligne de mesures (déjà lues comme faits). Elle passe avant les derniers faits, la ville ferme le bloc.
  // §50.7 : le bref de l'écran « Ton chantier », corrections de l'artisan comprises : le fournisseur reçoit le même.
  // Retour du fondateur (2026-10-11) : un seul texte descriptif, celui de l'écran.
  const resumeLines = briefResume(brief, sender.projectNotes ?? null, reviewed.takeoff.answers, reviewed.takeoff.fiche ? reviewed.fiche : null);
  const resume = resumeLines.length > 0 ? [briefTexte(resumeLines, Boolean(brief.ville || brief.situation))] : [];
  const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).replace(/^1 /, "1er ");
  // Le devis sans les prix (§42) : une ligne par ouvrage, la main-d'œuvre seule exclue, jamais le prix.
  const kinds = new Map(validation.lines.map((l) => [l.lineId, l.kind]));
  const detail = takeoff.lines
    .filter((l) => kinds.get(l.id) !== "labor")
    .map((l) => ({
      // Marchandise seule : pas de « (Fourniture et pose) » chez le fournisseur.
      libelle: withoutLabour(l.designation),
      mesure: [l.quantityRaw && writtenNumber(l.quantityRaw), l.unitRaw].filter(Boolean).join(" ") || null,
      precisions: [
        ...(l.material ? [l.material] : []),
        ...Object.entries(l.dimensions ?? {}).map(([k, v]) => `${k} ${v}`),
        // §44.2 : la ligne visée par une phrase de la note reste au détail, marquée, et ne part pas dans la demande.
        ...(reviewed.excluded?.has(l.id) ? [`exclu par l'artisan (« ${reviewed.excluded.get(l.id)} »)`] : []),
      ],
    }));
  return {
    entreprise: sender.companyName,
    chantier: sender.projectName,
    commune: brief.ville,
    date: options.date,
    articles,
    a_chiffrer,
    resume,
    bref_negoce: brefDuNegoce(brief),
    detail,
    joindre_detail: options.joindreDetail,
    question_lien: null,
    // §52 : le métier pas encore relu par un artisan le dit au fournisseur (« Ratios en cours de validation »).
    ...(ratiosEnValidationDuDevis(takeoff.lecture ? { ...takeoff.lecture, lots: lotsRetenus(takeoff.lecture, takeoff.answers[LOTS_KEY]) } : null, takeoff.trade) ? { ratios_en_validation: true } : {}),
    ...(croquis.length > 0 ? { croquis } : {}),
    fournitures,
    phrase: briefSentence(brief),
    expediteur: sender.profile ?? { nom: "", adresse: null, siret: null, telephone: null, email: null },
    ...(sender.projectId ? { reference: shortReference(sender.projectId) } : {}),
    message: options.message?.trim() || null,
    echeance: options.dueDate ? dateFr(options.dueDate) : null,
    prenom: sender.prenom ?? null,
    famille: sender.trade ? (FAMILLE_DE_METIER[sender.trade] ?? null) : null,
    ...(options.tutoie ? { tutoie: true } : {}),
    // Assistant Mobiiz (31 octobre 2026, points 9 et 11) : l'adresse du chantier et la livraison, seulement si l'artisan les dit.
    ...(typeof takeoff.answers["chantier:adresse"] === "string" && takeoff.answers["chantier:adresse"].trim() ? { adresse_chantier: takeoff.answers["chantier:adresse"].trim() } : {}),
    ...(typeof takeoff.answers["chantier:livraison"] === "string" && takeoff.answers["chantier:livraison"].trim() ? { livraison: takeoff.answers["chantier:livraison"].trim() } : {}),
  };
}

/**
 * Demandes de prix d'un chantier. Pour le MVP, l'artisan envoie lui-même
 * l'e-mail préparé (sa messagerie) et dépose à la main le devis reçu ;
 * l'envoi et la réception automatiques reprendront les mêmes statuts.
 */
/** Lot final, point 3 : le mot de l'objet « demande de prix couverture » pour le métier du chantier. */
const FAMILLE_DE_METIER: Readonly<Record<string, string>> = {
  roofing: "couverture", drywall: "plâtrerie", tiling: "carrelage", painting: "peinture", masonry: "maçonnerie", electrical: "électricité",
  plumbing: "plomberie", joinery: "menuiserie", hvac: "chauffage", carpentry: "charpente", waterproofing: "étanchéité", cladding: "bardage",
  facade: "façade", ceiling: "plafonds", interior_joinery: "menuiserie", kitchen: "cuisine", solar: "photovoltaïque", decking: "terrasse",
  couverture: "couverture", platrerie: "plâtrerie", carrelage: "carrelage", peinture: "peinture", maconnerie: "maçonnerie", electricite: "électricité",
  plomberie: "plomberie", menuiserie: "menuiserie", charpente: "charpente", etancheite: "étanchéité", bardage: "bardage",
};

/** Lot final, point 3 : la réponse souhaitée trois jours après la demande, à midi (heure du serveur). */
export function dateLimiteParDefaut(maintenant: Date): Date {
  const d = new Date(maintenant.getTime() + 3 * 86_400_000);
  d.setUTCHours(12, 0, 0, 0);
  return d;
}

export class PriceRequestsService {
  constructor(
    private readonly requests: PriceRequestRepository,
    private readonly suppliers: SupplierRepository,
    private readonly documents: DocumentsService,
    /** Le quantitatif validé, revu par le moteur (liste d'achats, lecture du devis, hypothèses). */
    private readonly reviewedTakeoff: (tenant: TenantContext, takeoffId: string) => Promise<ReviewedTakeoff>,
    private readonly mailer: TransactionalEmailSender & { readonly deliversEmail: boolean },
    private readonly clock: () => Date = () => new Date(),
    /** §47.5 : le retour fournisseur au journal des corrections (écarts marqués « bon de commande »). */
    private readonly journalOrder: (tenant: TenantContext, takeoffId: string, order: SupplierOrder) => Promise<number> = async () => 0,
  ) {}

  /**
   * Recentrage (25 octobre 2026) : la DEMANDE PERSO ajoute au mail son but et le lien de chiffrage en ligne, propre à
   * chaque destinataire (branché par le module des demandes perso ; rien pour une demande sans but).
   */
  // Lot final, point 3 : une demande de la liste reçoit son lien « Répondre en ligne » (`lien`), dans le mail ; une demande
  // perso (avec un but) garde son bloc d'avant (`bloc`), ajouté sous la signature.
  private complement: (requestId: string, recipientId: string) => Promise<(({ bloc: string } | { lien: string; acces?: string | null }) & { stop?: string | null }) | null> = async () => null;
  brancherComplement(f: (requestId: string, recipientId: string) => Promise<(({ bloc: string } | { lien: string; acces?: string | null }) & { stop?: string | null }) | null>): void {
    this.complement = f;
  }

  /**
   * R7 (Greg, 27 octobre 2026) : la demande part de l'ADRESSE MOBIIZ de l'entreprise (« Toitures Martin via Mobiiz »),
   * « Répondre » écrit à son adresse étiquetée et l'objet porte le repère : la réponse du négoce revient dans Mobiiz.
   * Branché par le module de l'adresse ; null = l'adresse de l'application et « Répondre » vers l'artisan, comme avant.
   */
  private expediteur: (companyId: string) => Promise<{ from: string; replyTo: string; etiquette: string } | null> = async () => null;
  brancherExpediteur(f: (companyId: string) => Promise<{ from: string; replyTo: string; etiquette: string } | null>): void {
    this.expediteur = f;
  }

  /** Des e-mails partent-ils vraiment du serveur (sinon : messagerie de l'artisan + PDF à télécharger) ? */
  get deliversEmail(): boolean {
    return this.mailer.deliversEmail;
  }

  async settings(tenant: TenantContext): Promise<{ attachQuoteDetail: boolean; modelePdf: ModelePdf; couleurPdf: CouleurPdf }> {
    const r = await this.requests.reglagesPdf(tenant);
    return { attachQuoteDetail: await this.requests.attachQuoteDetail(tenant), modelePdf: estModelePdf(r.modele) ? r.modele : MODELE_PDF_DEFAUT, couleurPdf: estCouleurPdf(r.couleur) ? r.couleur : COULEUR_PDF_DEFAUT };
  }

  async setSettings(
    tenant: TenantContext,
    settings: { attachQuoteDetail?: boolean | undefined; modelePdf?: ModelePdf | undefined; couleurPdf?: CouleurPdf | undefined },
  ): Promise<{ attachQuoteDetail: boolean; modelePdf: ModelePdf; couleurPdf: CouleurPdf }> {
    assertCanWrite(tenant);
    if (settings.attachQuoteDetail !== undefined) await this.requests.setAttachQuoteDetail(tenant, settings.attachQuoteDetail);
    if (settings.modelePdf !== undefined || settings.couleurPdf !== undefined) await this.requests.setReglagesPdf(tenant, { modele: settings.modelePdf, couleur: settings.couleurPdf });
    return this.settings(tenant);
  }

  /**
   * L'ADRESSE DE RÉPONSE IMPRIMÉE DANS LE PDF (assistant, point 10) : celle qui sert DÉJÀ de « Répondre à » du mail. Avec
   * l'adresse Mobiiz : l'adresse étiquetée du négoce (sa réponse revient sur sa demande) ; avant l'envoi (aperçu, export),
   * l'adresse Mobiiz de l'entreprise (la réponse arrive dans « Reçus »). Sans domaine : l'e-mail de l'entreprise. Jamais
   * une adresse inventée ; rien ne change à l'envoi du mail.
   */
  /** Le métier du catalogue de chaque désignation qui en vient exactement (branché par le module ; vide sinon). */
  private metiersDuCatalogue: (designations: readonly string[]) => Promise<Map<string, string>> = async () => new Map();
  brancherCatalogue(f: (designations: readonly string[]) => Promise<Map<string, string>>): void {
    this.metiersDuCatalogue = f;
  }

  private adresseReponse: (companyId: string, etiquette: string | null) => Promise<string | null> = async () => null;
  brancherAdresseReponse(f: (companyId: string, etiquette: string | null) => Promise<string | null>): void {
    this.adresseReponse = f;
  }

  /** Le modèle, la couleur et l'adresse de réponse du PDF, pour un exemplaire (étiquette du négoce) ou l'aperçu. */
  private async optionsPdf(tenant: TenantContext, packet: SupplierPacket, etiquette: string | null): Promise<{ modele: ModelePdf; couleur: CouleurPdf; reponse: string | null }> {
    const r = await this.settings(tenant);
    const mobiiz = await this.adresseReponse(tenant.companyId, etiquette).catch(() => null);
    // RÈGLE CHANGÉE (Greg, 17 novembre 2026 : « jamais mon e-mail personnel ») : le document ne porte que l'adresse de
    // réponse Mobiiz du chantier. Sans elle, pas de bloc de réponse (le négoce répond à l'e-mail). Avant : l'e-mail du
    // compte servait de repli.
    void packet;
    return { modele: r.modelePdf, couleur: r.couleurPdf, reponse: mobiiz ?? null };
  }

  /**
   * APPARENCE, « TA DEMANDE DE PRIX » (Greg, 1er novembre 2026) : l'aperçu en direct des réglages, rendu par LE MÊME
   * générateur et les mêmes options que le PDF envoyé (`packetPdf`, `optionsPdf` : logo, coordonnées, adresse de réponse).
   * Le document est celui de la dernière demande réellement préparée ; sans demande, un exemple marqué « Exemple ». Le
   * modèle et la couleur choisis à l'écran (pas encore enregistrés) remplacent ceux du compte, pour cet aperçu seulement.
   */
  async apercuReglages(tenant: TenantContext, choix: { modele?: ModelePdf | undefined; couleur?: CouleurPdf | undefined }): Promise<{ filename: string; bytes: Uint8Array; exemple: boolean }> {
    const derniere = await this.requests.derniereDemande(tenant);
    const entreprise = await this.requests.entreprise(tenant);
    const packet = derniere ? derniere.packet : exemplePacket(entreprise, today(this.clock()));
    const reglages = await this.optionsPdf(tenant, packet, null);
    const bytes = await packetPdf(packet, derniere ? await this.sketchFiles(tenant, packet) : [], {
      logo: entreprise?.logo ?? null,
      ...reglages,
      ...(choix.modele ? { modele: choix.modele } : {}),
      ...(choix.couleur ? { couleur: choix.couleur } : {}),
    });
    return { filename: "apercu-demande-de-prix.pdf", bytes, exemple: !derniere };
  }

  /** Le PDF « Demande de devis » (§45.3) d'une demande : au nom d'un destinataire quand il est donné. */
  async pdf(tenant: TenantContext, requestId: string, recipientId?: string): Promise<{ filename: string; bytes: Uint8Array }> {
    const request = await this.requests.findById(tenant, requestId);
    if (!request?.packet) throw notFound("PriceRequest");
    const recipient = recipientId ? request.recipients.find((r) => r.id === recipientId) : undefined;
    const sender = await this.requests.sender(tenant, request.projectId);
    const reglages = await this.optionsPdf(tenant, request.packet, recipient?.etiquette ?? null);
    const bytes = await packetPdf(request.packet, await this.sketchFiles(tenant, request.packet), { logo: sender?.logo ?? null, destinataire: recipient?.supplier.name ?? null, ...reglages });
    return { filename: fileName(request.packet.chantier), bytes };
  }

  /** Les fichiers des croquis d'une commande (relus au rendu ; un croquis supprimé depuis est simplement absent). */
  private async sketchFiles(tenant: TenantContext, packet: SupplierPacket): Promise<SketchFile[]> {
    const files: SketchFile[] = [];
    for (const c of packet.croquis ?? []) {
      const content = await this.documents.content(tenant, c.id).catch(() => null);
      if (content) files.push({ id: c.id, mimeType: content.mimeType, bytes: content.bytes });
    }
    return files;
  }

  /**
   * Envoi par le serveur (§43) : le texte des trois blocs dans le corps, le PDF joint. Puis « envoyée ».
   * Sans prestataire d'e-mail, l'artisan envoie depuis sa messagerie : ce chemin répond 409.
   */
  async send(tenant: TenantContext, recipientId: string): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    if (!this.mailer.deliversEmail) throw new DomainError("conflict", "Email delivery is not enabled", { reason: "email_disabled" });
    const request = await this.requests.findByRecipient(tenant, recipientId);
    if (!request) throw notFound("PriceRequestRecipient");
    const recipient = request.recipients.find((r) => r.id === recipientId)!;
    // Déjà parti (ou déjà répondu) : jamais deux fois le même mail. « Envoyer » rappuyé après une panne ne renvoie qu'aux
    // fournisseurs qui n'ont rien reçu (audit avant commercialisation, 2026-10-11).
    if (recipient.status !== "to_send") return this.reload(tenant, request.id);
    if (!request.packet) throw new DomainError("conflict", "This request predates the supplier packet", { reason: "no_packet" });
    // Envoi, renvoi ou négoce ajouté : la liste est relue par le même contrôle, au moment où elle part.
    await this.controleAvantEnvoi(tenant, request.takeoffId, request.itemKeys.length ? request.itemKeys : null);
    const packet = request.packet;
    // L'étiquette d'abord (assistant, point 10) : le PDF imprime l'adresse étiquetée qui sert de « Répondre à ».
    const via = await this.expediteur(tenant.companyId);
    if (via) await this.requests.setEtiquette(tenant, recipientId, via.etiquette);
    const pdf = await this.pdf(tenant, request.id, recipientId);
    await this.verrouCircuit(request.projectId, async () => {
      // Recette du 13 novembre 2026 (G10) : un double appui ou deux onglets attendent ici leur tour ; le second relit l'état
      // et ne renvoie rien si le premier a déjà fait partir le mail.
      const relu = (await this.requests.findByRecipient(tenant, recipientId))?.recipients.find((r) => r.id === recipientId);
      if (relu && relu.status !== "to_send") return;
      // Recette n° 2 du 14 novembre 2026 (lien mort) : le lien « Répondre en ligne » est fabriqué ICI, sous le verrou et
      // juste avant le mail. Fabriqué avant la file, un second appel écrasait le jeton du mail déjà parti (« Introuvable »).
      const complement = await this.complement(request.id, recipientId);
      const lien = complement && "lien" in complement ? complement.lien : null;
      const acces = complement && "lien" in complement ? (complement.acces ?? null) : null;
      const corps = packetMail(packet, { prenomCommercial: recipient.supplier.contactName, lien, acces });
      const texte = complement && "bloc" in complement ? `${corps}\n\n${complement.bloc}` : corps;
      // Le vrai lien de désinscription du négoce (RGPD, en-tête List-Unsubscribe), lu par la mise en page.
      const stop = complement?.stop ? `\n\nNe plus recevoir ces e-mails : ${complement.stop}` : "";
      await this.envoyerSupervise(tenant, recipient.supplier, {
        to: recipient.supplier.email,
        subject: via ? objetAvecRepere(packetSubject(packet), via.etiquette) : packetSubject(packet),
        // Lot final, point 5 : le texte en clair et sa version HTML (le lien en bouton).
        text: `${texte}${stop}`,
        html: mailEnHtml(texte, lien),
        // La réponse du fournisseur revient dans Mobiiz (adresse étiquetée, R7), sinon à l'artisan ; et le mail doit
        // partir, sinon la demande ne passe pas « envoyée ».
        ...(via ? { from: via.from, replyTo: via.replyTo } : (packet.expediteur?.emailReponse ?? packet.expediteur?.email) ? { replyTo: (packet.expediteur?.emailReponse ?? packet.expediteur?.email)! } : {}),
        mustDeliver: true,
        envoi: { companyId: tenant.companyId, sorte: "demande", projectId: request.projectId, recipientId, destinataire: recipient.supplier.name },
        // Le PDF « Demande de devis » (les blocs + les croquis en pages), puis chaque croquis d'origine, pour le zoom.
        attachments: [
          { filename: pdf.filename, contentType: "application/pdf", contentBase64: Buffer.from(pdf.bytes).toString("base64") },
          ...(await this.sketchFiles(tenant, packet)).map((f) => ({
            filename: packet.croquis?.find((c) => c.id === f.id)?.nom ?? "croquis",
            contentType: f.mimeType,
            contentBase64: Buffer.from(f.bytes).toString("base64"),
          })),
        ],
      });
      await this.requests.setStatus(tenant, recipientId, "sent");
    });
    return this.reload(tenant, request.id);
  }

  /**
   * « Exporter la liste en PDF » (§21.3, §45.9) : la liste validée, rendue par LE MÊME générateur que le PDF envoyé au
   * fournisseur (un seul générateur, une seule mise en page, aucun prix) ; pour l'imprimer ou la donner au comptoir.
   */
  async exportPdf(tenant: TenantContext, projectId: string, options: { apercu?: boolean; zones?: ZonePdf[] } = {}): Promise<{ filename: string; bytes: Uint8Array }> {
    const { takeoff, packet, logo } = await this.order(tenant, projectId, { message: null, dueDate: null, apercu: options.apercu === true });
    // Le PDF téléchargé (à donner au comptoir) part aussi chez un négoce : même contrôle ; l'aperçu, lui, se voit toujours.
    if (options.apercu !== true) await this.controleAvantEnvoi(tenant, takeoff.id, null);
    return { filename: fileName(packet.chantier), bytes: await packetPdf(packet, await this.sketchFiles(tenant, packet), { logo, ...(await this.optionsPdf(tenant, packet, null)), ...(options.zones ? { zones: options.zones } : {}) }) };
  }

  /** Le mail tel qu'il partira : le lien de réponse quand le serveur envoie (le vrai, propre au négoce, est créé à l'envoi). */
  private mailApercu(packet: SupplierPacket, prenomCommercial: string | null = null): string {
    return packetMail(packet, { prenomCommercial, lien: this.mailer.deliversEmail ? LIEN_APERCU : null, acces: this.mailer.deliversEmail ? LIEN_ACCES_APERCU : null });
  }

  /**
   * L'APERÇU AVANT ENVOI (§45.9) : le document exactement comme le fournisseur le recevra (même générateur que le PDF),
   * l'objet et le mail. Rien ne part tant que l'artisan n'a pas appuyé sur « Envoyer ».
   */
  async preview(
    tenant: TenantContext,
    projectId: string,
    input: { message: string | null; dueDate: Date | null; destinataire?: string | null; supplierId?: string | null; tutoie?: boolean | null },
  ): Promise<{ subject: string; mail: string; texteLibre: string; tutoie: boolean; mailModifie: boolean; document: PacketDocument; hasLogo: boolean }> {
    // §50.7 : l'aperçu s'ouvre aussi sur une liste en cours (lignes orange comprises) ; rien ne part d'ici.
    // Greg, 12 novembre 2026 : l'aperçu dit la même date que la demande, c'est-à-dire aucune si l'artisan n'en a pas choisi.
    const { packet, logo } = await this.order(tenant, projectId, { ...input, apercu: true });
    // Lot final, point 4 : « Voici ce que ton négoce va recevoir », adressé au prénom de SON commercial.
    const fournisseur = input.supplierId ? await this.suppliers.findById(tenant, input.supplierId) : null;
    return {
      subject: packetSubject(packet),
      mail: this.mailApercu(packet, fournisseur?.contactName ?? null),
      texteLibre: packet.message?.trim() || texteLibreParDefaut(packet),
      tutoie: !!packet.tutoie,
      mailModifie: !!packet.mail,
      document: packetDocument(packet, { destinataire: input.destinataire ?? fournisseur?.name ?? null, reponse: (await this.optionsPdf(tenant, packet, null)).reponse }),
      hasLogo: !!logo,
    };
  }

  /** « Modifier l'e-mail » dans l'aperçu (Greg, 24 décembre 2026) : gardé pour ce chantier ; vide, le texte de Mobiiz revient. */
  async modifierMail(tenant: TenantContext, projectId: string, texte: string | null) {
    assertCanWrite(tenant);
    const { packet } = await this.order(tenant, projectId, { message: null, dueDate: null, apercu: true });
    await this.requests.saveMail(tenant, projectId, texte?.trim() ? modeleDuMail(packet, texte) : null);
    return this.preview(tenant, projectId, { message: null, dueDate: null });
  }

  /** Ce qui part chez le fournisseur : les lignes de la demande et le document (§45), depuis la liste validée. */
  private async order(tenant: TenantContext, projectId: string, input: { message: string | null; dueDate: Date | null; articles?: readonly string[]; apercu?: boolean; tutoie?: boolean | null }) {
    // §48.5 : une SÉLECTION part sans attendre que toute la liste soit validée (devis multi-lots) ; la liste entière, si.
    const selection = input.articles && input.articles.length > 0 ? new Set(input.articles) : null;
    const takeoff = await this.requests.validatedTakeoff(tenant, projectId, { anyStatus: selection !== null || input.apercu === true });
    if (!takeoff)
      throw validationFailed("Validate the materials list first", {
        reason: "takeoff_not_validated",
      });
    // Ce qui part chez le fournisseur, c'est LA LISTE D'ACHATS : les articles calculés par BatiClair dans leur
    // unité de commande, les quantités écrites telles quelles dans le devis, et ce qui reste à faire chiffrer
    // pour la mesure du devis. Jamais une mesure d'ouvrage présentée comme une quantité d'article.
    const full = await this.reviewedTakeoff(tenant, takeoff.id);
    // Une sélection : seulement ses articles (« quote:<clé> » pour une ligne à faire chiffrer), le reste du document suit.
    const reviewed = selection
      ? {
          ...full,
          purchase: {
            ...full.purchase,
            toBuy: full.purchase.toBuy.filter((b) => selection.has(b.key)),
            toQuote: full.purchase.toQuote.filter((q) => selection.has(`quote:${q.key}`)),
          },
        }
      : full;
    const purchase = reviewed.purchase;
    const byId = new Map(takeoff.lines.map((l) => [l.id, l]));
    const computed: RequestedLine[] = purchase.toBuy
      .filter((b) => b.kind === "computed")
      .map((b) => {
        // « 5 longueurs de 4 m » : l'unité de commande que le fournisseur ne lit pas comme une unité reste dans l'intitulé.
        const known = b.order && parseUnit(b.order.unit) !== null;
        return {
          designation: known || !b.order ? b.label : `${b.label} (${b.order.unit})`,
          quantity: b.order?.count ?? null,
          unit: b.order ? (known ? b.order.unit : "u") : null,
          reference: null,
        };
      });
    const direct = purchase.toBuy
      .filter((b) => b.kind === "direct")
      .map((b) => {
        const line = b.lineIds[0] ? byId.get(b.lineIds[0]) : undefined;
        return { designation: line?.designation ?? b.label, quantity: line?.quantity ? writtenNumber(line.quantity) : null, unit: line?.unit ?? null, reference: line?.reference ?? null, section: line?.section ?? [] };
      });
    // Recette n° 2 du 14 novembre 2026 (B9) : une ligne écrite par l'artisan SANS quantité ne part jamais chez un négoce
    // (elle partait avec « 0 »). L'aperçu, lui, reste lisible. Une ligne « à faire chiffrer » n'est pas concernée.
    const sansQuantite = direct.filter((l) => l.quantity === null || Number(String(l.quantity).replace(",", ".")) === 0).map((l) => l.designation);
    if (sansQuantite.length > 0 && input.apercu !== true) {
      const noms = sansQuantite.slice(0, 3).map((d) => `« ${d} »`).join(", ");
      throw validationFailed("A line has no quantity", {
        reason: "ligne_sans_quantite",
        lignes: sansQuantite,
        message: `Donne d'abord une quantité à ${noms}${sansQuantite.length > 3 ? ` et ${sansQuantite.length - 3} autre${sansQuantite.length > 4 ? "s" : ""}` : ""} : rien n'est parti.`,
      });
    }
    const toQuote: RequestedLine[] = purchase.toQuote.map((q) => {
      const line = q.lineIds[0] ? byId.get(q.lineIds[0]) : undefined;
      return { designation: line?.designation ?? q.label, quantity: line?.quantity ? writtenNumber(line.quantity) : null, unit: line?.unit ?? null, reference: line?.reference ?? null, basis: "work" as const };
    });
    // Le même article répété pièce par pièce part en une seule ligne, avec le total et ses titres communs.
    const grouped = groupIdenticalLines(direct).map(({ mergedFrom, section, ...l }) => ({
      ...l,
      ...(section.length > 0 ? { section } : {}),
      ...(mergedFrom > 1 ? { mergedFrom } : {}),
    }));
    // §49.1 : la demande suit l'ordre du devis, article calculé ou ligne reprise telle quelle (la gouttière d'office à sa ligne).
    const position = (l: RequestedLine) => {
      const item = purchase.toBuy.find((b) => (b.kind === "computed" ? b.label === l.designation || `${b.label} (${b.order?.unit ?? ""})` === l.designation : takeoff.lines.some((t) => b.lineIds.includes(t.id) && t.designation === l.designation)));
      const at = (item?.lineIds ?? []).map((id) => takeoff.lines.findIndex((t) => t.id === id)).filter((x) => x >= 0);
      return at.length > 0 ? Math.min(...at) : Number.MAX_SAFE_INTEGER;
    };
    const lines: RequestedLine[] = [...[...computed, ...grouped].map((l, i) => ({ l, i, at: position(l) })).sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.l), ...toQuote];
    if (lines.length === 0) throw validationFailed("Nothing to order", { reason: "no_material" });
    // §43 : les trois blocs, figés avec la demande (le mail et le PDF en sont deux rendus).
    const sender = await this.requests.sender(tenant, projectId);
    const construit = buildPacket(
      reviewed,
      {
        companyName: sender?.companyName ?? "",
        projectName: sender?.project.name ?? "",
        projectAddress: sender?.project.address ?? null,
        projectId: sender?.project.id ?? projectId,
        projectNotes: sender?.project.siteNotes ?? null,
        prenom: sender?.prenom ?? null,
        trade: sender?.trade ?? null,
        profile: {
          nom: sender?.senderName ?? "",
          adresse: sender?.company.address ?? null,
          siret: sender?.company.siret ?? null,
          telephone: sender?.company.phone ?? null,
          email: sender?.company.email ?? null,
          emailReponse: sender?.company.emailReponse ?? null,
        },
      },
      // Lot final, point 4 : le message modifié devient le modèle de l'artisan ; sans message, son modèle s'applique.
      { date: today(this.clock()), joindreDetail: await this.requests.attachQuoteDetail(tenant), message: input.message ?? sender?.modeleMessage ?? null, dueDate: input.dueDate, tutoie: input.tutoie ?? sender?.tutoie ?? false },
      grouped,
      await this.requests.itemSketches(tenant, projectId),
    );
    const packet: SupplierPacket = sender?.mailNegoce ? { ...construit, mail: sender.mailNegoce } : construit;
    return { takeoff, lines, packet, logo: sender?.logo ?? null, liste: lignesDeVersion(full) };
  }

  /**
   * QUI REÇOIT QUOI, AVANT L'ENVOI (Greg, 14 novembre 2026, recette du 13, B7) : les lignes de la liste triées par métier de
   * chaque négoce choisi (`repartirLaDemande`). Rien n'est créé ni envoyé : l'écran montre le tri, puis crée une demande
   * par groupe de négoces qui reçoivent les mêmes lignes. Les lignes « à faire chiffrer » suivent chaque groupe.
   */
  async repartition(tenant: TenantContext, projectId: string, input: { supplierIds: string[]; articles?: string[] }) {
    const ids = await this.checkSuppliers(tenant, input.supplierIds);
    const selection = input.articles && input.articles.length > 0 ? new Set(input.articles) : null;
    const takeoff = await this.requests.validatedTakeoff(tenant, projectId, { anyStatus: true });
    if (!takeoff) throw validationFailed("Validate the materials list first", { reason: "takeoff_not_validated" });
    const purchase = (await this.reviewedTakeoff(tenant, takeoff.id)).purchase;
    // RÈGLE CHANGÉE (Greg, 7 décembre 2026) : une ligne au groupé part AUSSI chez les négoces (avant, elle en était retirée).
    const aTrier = purchase.toBuy.filter((b) => !selection || selection.has(b.key));
    // Un article pris au catalogue prend le métier de son catalogue (jamais deviné) ; sinon, ses mots, puis le métier de la liste.
    const duCatalogue = await this.metiersDuCatalogue(aTrier.map((b) => b.label)).catch(() => new Map<string, string>());
    const lignes = aTrier.map((b) => ({ cle: b.key, libelle: b.label, specialite: specialiteDeLaLigne(b.label, takeoff.trade, duCatalogue.get(b.label) ?? null) }));
    const aChiffrer = purchase.toQuote.map((q) => `quote:${q.key}`).filter((k) => !selection || selection.has(k));
    const negoces = await this.suppliers.findByIds(tenant, ids);
    const r = repartirLaDemande(lignes, negoces.map((n) => ({ id: n.id, nom: n.name, specialites: n.specialites })));
    const nom = new Map(negoces.map((n) => [n.id, n.name]));
    const libelle = new Map(lignes.map((l) => [l.cle, l.libelle]));
    return {
      toutPourTous: r.toutPourTous,
      groupes: r.groupes.map((g) => ({ supplierIds: g.negoces, negoces: g.negoces.map((id) => nom.get(id) ?? ""), articles: [...g.lignes, ...aChiffrer], lignes: g.lignes.map((k) => libelle.get(k) ?? k) })),
      sansSpecialiste: r.sansSpecialiste.map((l) => ({ libelle: l.libelle, metier: LIBELLES_SPECIALITES[l.specialite] })),
      sansLigne: r.sansLigne.map((id) => nom.get(id) ?? ""),
    };
  }

  async create(
    tenant: TenantContext,
    projectId: string,
    input: {
      supplierIds: string[];
      message: string | null;
      dueDate: Date | null;
      /** §48.5 : les articles choisis (clés de la liste) ; absent : toute la liste, comme toujours. */
      articles?: string[];
      /** Lot final, point 4 : tutoiement choisi dans l'aperçu ; gardé avec le message comme modèle personnel. */
      tutoie?: boolean | null;
      /** Tri par métier : le lot commun des demandes d'un même envoi. */
      lot?: string;
    },
  ): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    this.auPlusCinq(new Set(input.supplierIds).size);
    // Greg, 12 novembre 2026 (dossier de corrections UX, point 5) : la date de réponse n'existe que si l'artisan l'a
    // réellement choisie ; plus de date par défaut à trois jours, donc plus d'échéance pressante non voulue.
    const dueDate = input.dueDate;
    // Recette n° 2 du 14 novembre 2026 : « une date de réponse passée est acceptée ». Elle est refusée, avec une phrase ;
    // sans date, la demande part toujours (la date reste facultative).
    if (dueDate && dueDate.toISOString().slice(0, 10) < today(this.clock()))
      throw validationFailed("Due date in the past", { reason: "date_passee", phrase: "La date de réponse est déjà passée. Choisis une date à venir, ou n'en mets pas.", message: "La date de réponse est déjà passée. Choisis une date à venir, ou n'en mets pas." });
    if (input.message?.trim() || input.tutoie !== undefined) await this.requests.saveModele(tenant, { message: input.message?.trim() || undefined, tutoie: input.tutoie ?? undefined });
    input = { ...input, dueDate };
    const { takeoff, lines, packet: entier, liste } = await this.order(tenant, projectId, input);
    await this.controleAvantEnvoi(tenant, takeoff.id, input.articles && input.articles.length > 0 ? [...new Set(input.articles)] : null);
    const packet = input.lot && input.articles && input.articles.length > 0 ? await this.packetDeSesLignes(tenant, takeoff, entier, input.articles) : entier;
    // LES VERSIONS APRÈS L'ENVOI (Greg, 24 décembre 2026 : « un ajout crée une nouvelle version de la liste, clairement
    // signalée, sans casser la demande déjà envoyée ») : la demande porte sa version et la liste entière du moment. Si la
    // liste s'écarte de celle déjà envoyée, c'est une MISE À JOUR : une nouvelle demande, qui le dit et liste ce qui change
    // (pour une sélection : ce qui change parmi ses lignes). La demande d'avant n'est jamais touchée.
    const etat = etatDeVersion(envoisDeVersion((await this.requests.listByProject(tenant, projectId)).map((r) => ({ takeoffId: r.takeoffId, packet: r.packet, recipients: r.recipients.map((x) => ({ status: x.status, sentAt: x.sentAt, supplierId: x.supplier.id })) })), takeoff.id), liste);
    packet.version = etat.numero;
    packet.liste_figee = liste;
    if (etat.modifieeDepuisEnvoi) {
      const choisis = input.articles && input.articles.length > 0 ? new Set(input.articles) : null;
      const changements = etat.changements.filter((c) => !choisis || choisis.has(c.cle));
      if (changements.length > 0) packet.mise_a_jour = { version: etat.numero, changements: phrasesDesChangements(changements) };
    }
    const supplierIds = await this.checkSuppliers(tenant, input.supplierIds);
    const created = await this.requests.create(tenant, {
      projectId,
      takeoffId: takeoff.id,
      lines,
      message: input.message,
      dueDate: input.dueDate,
      supplierIds,
      packet,
      ...(input.articles && input.articles.length > 0 ? { itemKeys: [...new Set(input.articles)] } : {}),
      ...(input.lot ? { lot: input.lot } : {}),
    });
    return this.view(tenant, created);
  }

  /**
   * LE TRI PAR MÉTIER NE PARLE QUE DE SES LIGNES (recette du 1er janvier 2027). RÈGLE CHANGÉE : avant, un zingueur qui ne
   * recevait que ses deux lignes lisait « Le chantier en bref : Couverture en tuiles et en ardoises » et l'objet « demande
   * de prix couverture ». Une demande triée qui ne porte qu'une partie de la liste dit le métier de SES lignes (objet,
   * e-mail, bref du PDF), jamais le résumé du chantier entier. Qui reçoit toute la liste garde le bref du chantier.
   */
  private async packetDeSesLignes(tenant: TenantContext, takeoff: { id: string; trade: string }, packet: SupplierPacket, articles: readonly string[]): Promise<SupplierPacket> {
    const choisis = new Set(articles);
    const purchase = (await this.reviewedTakeoff(tenant, takeoff.id)).purchase;
    if (purchase.toBuy.every((b) => choisis.has(b.key))) return packet;
    const siens = purchase.toBuy.filter((b) => choisis.has(b.key));
    const duCatalogue = await this.metiersDuCatalogue(siens.map((b) => b.label)).catch(() => new Map<string, string>());
    const compte = new Map<string, number>();
    for (const b of siens) {
      const sp = specialiteDeLaLigne(b.label, takeoff.trade, duCatalogue.get(b.label) ?? null);
      if (sp !== "generaliste" && sp !== "autre") compte.set(sp, (compte.get(sp) ?? 0) + 1);
    }
    // Le métier le plus présent d'abord : « zinguerie », « zinguerie et couverture ».
    const metiers = [...compte.entries()].sort((a, b) => b[1] - a[1]).map(([sp]) => LIBELLES_SPECIALITES[sp as keyof typeof LIBELLES_SPECIALITES].toLowerCase());
    const dit = metiers.length > 1 ? `${metiers.slice(0, -1).join(", ")} et ${metiers.at(-1)}` : (metiers[0] ?? null);
    const { phrase: _phrase, ...sans } = packet;
    void _phrase;
    return { ...sans, famille: dit, resume: [], bref_negoce: dit ? `${dit.charAt(0).toUpperCase()}${dit.slice(1)}.` : null };
  }

  /**
   * JUSQU'À 5 NÉGOCES PAR DEMANDE (Greg, 11 novembre 2026) : pour toutes les formules et tous les parcours. Une limite
   * dite d'une phrase, jamais un paywall ; elle ne vaut que pour les envois à venir.
   */
  private auPlusCinq(negoces: number): void {
    if (negoces > NEGOCES_PAR_DEMANDE) throw validationFailed("Too many suppliers for one request", { reason: "negoces", refus: "negoces", phrase: PHRASE_NEGOCES_PAR_DEMANDE, max: NEGOCES_PAR_DEMANDE });
  }

  async addSuppliers(tenant: TenantContext, requestId: string, supplierIds: string[]): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.requests.findById(tenant, requestId);
    if (!request) throw notFound("PriceRequest");
    const already = new Set(request.recipients.map((r) => r.supplier.id));
    const ids = (await this.checkSuppliers(tenant, supplierIds)).filter((id) => !already.has(id));
    // La limite vaut pour la demande entière : ceux qui l'ont déjà comptent (une ancienne demande n'est jamais modifiée).
    if (ids.length > 0) this.auPlusCinq(already.size + new Set(ids).size);
    if (ids.length > 0) await this.requests.addRecipients(tenant, request.id, ids);
    return this.reload(tenant, request.id);
  }

  async listForProject(tenant: TenantContext, projectId: string): Promise<PriceRequestView[]> {
    const list = await this.requests.listByProject(tenant, projectId);
    return Promise.all(list.map((r) => this.view(tenant, r)));
  }

  /** « Envoyée » est posé quand l'artisan ouvre l'e-mail préparé ; il peut revenir en arrière. */
  async setStatus(tenant: TenantContext, recipientId: string, status: Exclude<RecipientStatus, "received">): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.requests.findByRecipient(tenant, recipientId);
    if (!request) throw notFound("Recipient");
    const recipient = request.recipients.find((r) => r.id === recipientId)!;
    if (recipient.document)
      throw new DomainError("conflict", "A quote was already received", {
        reason: "quote_received",
      });
    // « Envoyée » à la main : le même verrou commun que l'envoi par le serveur.
    if (status === "sent") await this.verrouCircuit(request.projectId, () => this.requests.setStatus(tenant, recipientId, status));
    else await this.requests.setStatus(tenant, recipientId, status);
    return this.reload(tenant, request.id);
  }

  /** Devis PDF reçu d'un fournisseur : rangé dans le chantier et rattaché à sa demande. */
  async attachQuote(
    tenant: TenantContext,
    recipientId: string,
    file: { fileName: string | undefined; bytes: Uint8Array },
  ): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.requests.findByRecipient(tenant, recipientId);
    if (!request) throw notFound("Recipient");
    const recipient = request.recipients.find((r) => r.id === recipientId)!;
    if (recipient.document)
      throw new DomainError("conflict", "A quote was already received", {
        reason: "quote_received",
      });
    const result = await this.documents.upload(tenant, request.projectId, {
      purpose: "supplier_quote",
      ...file,
    });
    const owner = (await this.requests.listByProject(tenant, request.projectId))
      .flatMap((r) => r.recipients)
      .find((r) => r.document?.id === result.document.id);
    if (owner)
      throw new DomainError("conflict", "This PDF is already attached to another supplier", {
        reason: "quote_already_attached",
        supplier: owner.supplier.name,
      });
    await this.requests.attachDocument(tenant, recipientId, result.document.id);
    return this.reload(tenant, request.id);
  }

  /**
   * §47.5 RETOUR FOURNISSEUR : d'un tap, « commandé tel quel » (chaque ligne envoyée confirmée) ou « modifié » avec le
   * bon de commande collé (lu par le code, jamais par l'IA) ; les écarts vont au journal, marqués « bon de commande ».
   * Une seule réponse par demande : le journal ne s'efface pas, une commande ne compte jamais deux fois.
   */
  async recordOrder(tenant: TenantContext, requestId: string, input: { supplierId: string; outcome: "as_is" | "modified"; text?: string | null }): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.orderable(tenant, requestId, input.supplierId);
    let gaps: OrderGap[];
    if (input.outcome === "as_is") {
      gaps = request.lines.map((l, index) => ({ kind: "same", index, designation: l.designation, sent: l.quantity, ordered: l.quantity, unit: l.unit, gapPercent: 0 }));
    } else {
      const ordered = parseOrderText(input.text ?? "");
      if (ordered.length === 0) throw validationFailed("Paste the order lines, one per article, with their quantity", { reason: "order_unreadable" });
      gaps = orderGaps(request.lines, ordered);
    }
    await this.journalOrder(tenant, request.takeoffId, { priceRequestId: request.id, supplierId: input.supplierId, outcome: input.outcome, gaps });
    await this.requests.setOrderFeedback(tenant, request.id, {
      supplierId: input.supplierId,
      outcome: input.outcome,
      source: input.outcome === "as_is" ? "none" : "text",
      gaps,
      at: this.clock().toISOString(),
    });
    return this.reload(tenant, request.id);
  }

  /** §47.5 : le bon de commande photographié (ou en PDF) : gardé, il attend sa lecture (« Lire le bon de commande »). */
  async attachOrderDocument(tenant: TenantContext, requestId: string, supplierId: string, file: { fileName: string | undefined; bytes: Uint8Array }): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.orderable(tenant, requestId, supplierId);
    const result = await this.documents.upload(tenant, request.projectId, { purpose: "supplier_quote", ...file });
    await this.requests.setOrderFeedback(tenant, request.id, {
      supplierId,
      outcome: "modified",
      source: "document",
      documentId: result.document.id,
      pendingReading: true,
      gaps: [],
      at: this.clock().toISOString(),
    });
    return this.reload(tenant, request.id);
  }

  /** §47.5 : la lecture de la photo, faite par le module des devis : écarts calculés par le code, puis au journal. */
  async completeOrderReading(tenant: TenantContext, requestId: string, ordered: OrderedLine[]): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.requests.findById(tenant, requestId);
    if (!request) throw notFound("PriceRequest");
    const feedback = request.orderFeedback;
    if (!feedback?.pendingReading) throw new DomainError("conflict", "No order document waiting to be read", { reason: "no_order_document" });
    const gaps = orderGaps(request.lines, ordered);
    await this.journalOrder(tenant, request.takeoffId, { priceRequestId: request.id, supplierId: feedback.supplierId, outcome: "modified", gaps });
    await this.requests.setOrderFeedback(tenant, request.id, { ...feedback, pendingReading: false, gaps, at: this.clock().toISOString() });
    return this.reload(tenant, request.id);
  }

  private async orderable(tenant: TenantContext, requestId: string, supplierId: string): Promise<PriceRequestRecord> {
    const request = await this.requests.findById(tenant, requestId);
    if (!request) throw notFound("PriceRequest");
    if (!request.recipients.some((r) => r.supplier.id === supplierId)) throw validationFailed("Unknown supplier", { reason: "not_a_recipient" });
    if (request.orderFeedback && !request.orderFeedback.pendingReading)
      throw new DomainError("conflict", "The order was already recorded", { reason: "order_recorded" });
    return request;
  }

  /**
   * « Classé » : l'artisan a fait son choix ; retenir un ou plusieurs
   * fournisseurs est facultatif. `classified: false` rouvre la demande.
   */
  /** Le cycle de vie (§19) : la garde d'une commande seule (branchée par le module ; rien par défaut dans les tests unitaires). */
  /** Lot 6 : la file d'exceptions (branchée par le module ; rien en test unitaire). */
  private signaler: (e: ExceptionSignalee) => Promise<void> = async () => undefined;
  brancherSupervision(f: (e: ExceptionSignalee) => Promise<void>): void {
    this.signaler = f;
  }

  /** Un e-mail qui doit partir : s'il ne part pas, l'admin le voit (échec d'envoi), et l'erreur remonte comme avant. */
  private async envoyerSupervise(tenant: TenantContext, supplier: { id: string; name: string }, mail: Parameters<TransactionalEmailSender["send"]>[0]) {
    try {
      await this.mailer.send(mail);
    } catch (e) {
      if (e instanceof DomainError && e.code === "email_not_sent")
        await this.signaler({ type: "echec_envoi", cle: `${supplier.id}`, titre: `L'e-mail de demande de prix n'est pas parti chez ${supplier.name}`, detail: "Le prestataire d'envoi a refusé ou n'a pas répondu ; l'artisan a vu « réessaie dans un instant ».", companyId: tenant.companyId }).catch(() => undefined);
      throw e;
    }
  }

  /**
   * Le verrou en base d'un chantier autour de l'engagement d'une demande (mail, « envoyée ») : il tient la file des envois
   * (trois à la fois) et attend une confirmation groupée en cours (branché par le module ; sans lui, l'engagement seul).
   * Il ne refuse plus rien depuis le 7 décembre 2026 : une ligne au groupé peut aussi partir chez les négoces.
   */
  private verrouCircuit: <T>(projectId: string, engager: () => Promise<T>) => Promise<T> = (_p, engager) => engager();
  brancherVerrouCircuit(f: <T>(projectId: string, engager: () => Promise<T>) => Promise<T>): void {
    this.verrouCircuit = f;
  }

  /** Le contrôle final avant TOUT envoi (Greg, 29 novembre 2026) : la liste entière ou la partie choisie (branché par le module). */
  private controleAvantEnvoi: (tenant: TenantContext, takeoffId: string, keys: readonly string[] | null) => Promise<void> = async () => undefined;
  brancherControleAvantEnvoi(f: (tenant: TenantContext, takeoffId: string, keys: readonly string[] | null) => Promise<void>): void {
    this.controleAvantEnvoi = f;
  }

  async classify(tenant: TenantContext, requestId: string, classified: boolean, retainedSupplierIds: string[]): Promise<PriceRequestView> {
    assertCanWrite(tenant);
    const request = await this.requests.findById(tenant, requestId);
    if (!request) throw notFound("PriceRequest");
    // Recette n° 2 du 14 novembre 2026 : une vraie commande (bon parti au négoce) ne se défait pas d'un geste.
    if (request.recipients.some((r) => r.commandeLe)) throw new DomainError("conflict", "Already ordered", { reason: "deja_commande" });
    const known = new Set(request.recipients.map((r) => r.supplier.id));
    if (retainedSupplierIds.some((id) => !known.has(id))) throw validationFailed("Unknown supplier", { reason: "not_a_recipient" });
    await this.requests.classify(tenant, request.id, classified ? [...new Set(retainedSupplierIds)] : null);
    return this.reload(tenant, request.id);
  }

  async remove(tenant: TenantContext, requestId: string): Promise<void> {
    assertCanWrite(tenant);
    if (!(await this.requests.delete(tenant, requestId))) throw notFound("PriceRequest");
  }

  private async checkSuppliers(tenant: TenantContext, ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0)
      throw validationFailed("Choose at least one supplier", {
        reason: "no_supplier",
      });
    const found = await this.suppliers.findByIds(tenant, unique);
    if (found.length !== unique.length) throw notFound("Supplier");
    if (found.some((s) => s.archived))
      throw validationFailed("Archived supplier", {
        reason: "supplier_archived",
      });
    return unique;
  }

  private async reload(tenant: TenantContext, id: string): Promise<PriceRequestView> {
    const request = await this.requests.findById(tenant, id);
    if (!request) throw notFound("PriceRequest");
    return this.view(tenant, request);
  }

  private async view(tenant: TenantContext, request: PriceRequestRecord): Promise<PriceRequestView> {
    const sender = await this.requests.sender(tenant, request.projectId);
    const emails = new Map<string, { subject: string; body: string }>();
    for (const r of request.recipients) {
      // Depuis §45 : le mail court, la liste est dans le PDF joint ; les demandes d'avant §43 gardent leur ancien e-mail.
      if (request.packet) {
        emails.set(r.id, { subject: packetSubject(request.packet), body: this.mailApercu(request.packet, r.supplier.contactName) });
        continue;
      }
      emails.set(
        r.id,
        priceRequestEmail({
          companyName: sender?.companyName ?? "",
          senderName: sender?.senderName ?? "",
          projectName: sender?.project.name ?? "",
          projectAddress: sender?.project.address ?? null,
          supplierName: r.supplier.name,
          contactName: r.supplier.contactName,
          lines: request.lines,
          message: request.message,
          dueDate: request.dueDate,
        }),
      );
    }
    return { ...request, emails, version: request.packet?.version ?? null, miseAJour: request.packet?.mise_a_jour ?? null };
  }
}

/**
 * L'exemple de l'aperçu (aucune demande encore préparée) : les vraies coordonnées de l'entreprise, des matériaux
 * d'exemple, et « Exemple » écrit dans le chantier et sa référence, pour qu'il ne passe jamais pour une vraie demande.
 */
function exemplePacket(entreprise: { companyName: string; senderName: string; company: { address: string | null; siret: string | null; phone: string | null; email: string | null; emailReponse?: string | null } } | null, date: string): SupplierPacket {
  return {
    entreprise: entreprise?.companyName ?? "",
    chantier: "Exemple · Rénovation toiture",
    commune: null,
    date,
    articles: [],
    a_chiffrer: [],
    resume: ["Exemple : ta prochaine demande de prix s'affichera ainsi."],
    detail: [],
    joindre_detail: false,
    question_lien: null,
    fournitures: [
      { designation: "Ardoise naturelle 32 × 22", quantite: "900 pièces", precision: null },
      { designation: "Crochets inox", quantite: "1 000 pièces", precision: null },
      { designation: "Liteaux 27 × 38", quantite: "80 m", precision: null },
    ],
    expediteur: { nom: entreprise?.senderName ?? "", adresse: entreprise?.company.address ?? null, siret: entreprise?.company.siret ?? null, telephone: entreprise?.company.phone ?? null, email: entreprise?.company.email ?? null },
    reference: "EXEMPLE",
  };
}


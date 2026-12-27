import { AI_ADDITION, AI_DOUBT, FORBIDDEN, isMandatoryQuestion, METIER_NAMES, metierFerme, PHRASE_METIER_BIENTOT, MISSING_INFO, RATIO, REFERENTIALS, referentialFor, tradeIdOf, type EngineAnswer, A_PRECISER, UNITE_KEY, SUGGESTIONS_AUCUNE, SUGGESTIONS_KEY, ORTHOGRAPHE_KEY, LEXIQUE_KEY, MOT_INCONNU_KEY, dicteeAuPropre, dicteeVaAuMoteur,
  cequiSuitLeRecommencement,
  unChantierEstDit,
  reponsesDuRectangle, vueDeLaFiche, douteEnAttente, boutonChoisi, comprendreEnCode, unTour, phraseIaIndisponible, type CauseIaIndisponible } from "@baticlair/domain";
import type { CerveauService, ComprehensionService } from "../../interpretation/index.js";
import { appliquerALaFiche, lesSurfacesOubliees, validerModifications, calculerLaFiche, cerveauSysteme, horsDuQuantitatifALaSuite, perimetreDuMessage, recadrage, reponseBridee, RECENTRAGE, confirmationOubliee, dossierDuCerveau, executerOutil, FIL_DE_LA_CONVERSATION, filApres, filDeLaConversation, finDuTour, messageDuCerveau, nouveauTour, OUTILS_CERVEAU, reponseConforme, reponseDuCerveau } from "@baticlair/domain";
import type { FicheDeChantier, OrigineDeChamp } from "@baticlair/domain";
import { champDeLaFiche, ficheStructuree, lectureDepuisLignes, modificationDuChamp, phraseALaMain, valeurLisible } from "@baticlair/domain";
import { DiscussionChantier, messageDuDocument, messagesDesReponses, type FicheEnregistree, type MessageANoter } from "./discussion-chantier.js";
import { anonymiserLigne, choixDuConflit, DOUTE_EN_ATTENTE, douteDesProposees, douteDuConflit, estUnConflit, etatDeVersion, fusionnerLaPiece, NON_RIEN, OUI_AJOUTE, phraseDeLaFusion, proposeesDeLaPhoto, type DouteDeConflit, type FusionDePiece, type LectureDevis, type SourceDePiece } from "@baticlair/domain";
import { QUESTIONS_LAISSEES, questionsLaissees, relanceGuidee, relancesALaSuite, sansPente, type RelanceGuidee } from "@baticlair/domain";
import { imageMimeType, looksLikePdf } from "../../documents/index.js";

/** « Je sais pas », « aucune idée » : l'artisan ne sait pas répondre à la question posée. */
const NE_SAIT_PAS = /^\s*(?:bah|ben|euh|non|heu)?[\s,]*(?:(?:je|j['’ ]?)\s*(?:ne\s+|n['’])?(?:sais|sait|c)\s*(?:pas|rien|plus)(?:\s+(?:trop|du tout|moi))?|aucune\s+id[ée]e|pas\s+la\s+moindre\s+id[ée]e|j['’ ]?en\s+sais\s+rien|\?+)\s*[.!?]*\s*$/i;
/** Une relance guidée déjà faite se reconnaît à ses premiers mots (la question posée la première fois n'en est pas une). */
/** Combien de fois de suite l'artisan a parlé d'autre chose pendant qu'une question attendait (gardé avec la fiche). */
const REPONSES_A_COTE = "conversation:a-cote";
function compteACote(answers: unknown): { cle: string; n: number } | null {
  const brut = (answers as Record<string, unknown> | null)?.[REPONSES_A_COTE];
  if (typeof brut !== "string") return null;
  try {
    const x = JSON.parse(brut) as { cle?: unknown; n?: unknown };
    return typeof x.cle === "string" && typeof x.n === "number" ? { cle: x.cle, n: x.n } : null;
  } catch {
    return null;
  }
}
/** « Je sais pas trop, faut que je mesure » : il ne sait pas ENCORE ; la question se redit avec « même à peu près ». */
const DOIT_MESURER = /^\s*(?:(?:bah|ben|euh|heu)\s*,?\s*)?(?:(?:je|j['’ ]?)\s*(?:ne\s+|n['’])?(?:sais|sait)\s*pas\s*(?:trop|encore|du tout|bien)?\s*,?\s*)?(?:il\s+)?(?:faut|faudrait|je dois|je vais)\s+(?:que\s+)?(?:je\s+|j['’]aille\s+)?(?:mesur|v[ée]rifi|regard|demand|voir)[^\d]*$/i;
const EST_UNE_RELANCE = /^(?:J'ai déjà : |Il me manque juste ça : |Plus simplement : )/;
import { envoisDeVersion, lignesDeVersion } from "../../takeoff/index.js";

/** Les conflits d'une pièce jointe qui attendent leur réponse, dans l'ordre ; le premier est la question en attente. */
const CONFLITS_EN_FILE = "conversation:conflits";
/** La clé de réponse d'un conflit à l'écran des réponses (`POST :id/reponses`). */
export const QUESTION_CONFLIT = "conflit";
function conflitsEnFile(donnees: Readonly<Record<string, EngineAnswer>>): DouteDeConflit[] {
  const brut = donnees[CONFLITS_EN_FILE];
  if (typeof brut !== "string") return [];
  try {
    const file = JSON.parse(brut) as unknown;
    return Array.isArray(file) ? file.filter((d): d is DouteDeConflit => estUnConflit(d as DouteDeConflit)) : [];
  } catch {
    return [];
  }
}

const sansDoute = (donnees: Readonly<Record<string, EngineAnswer>>): Record<string, EngineAnswer> => Object.fromEntries(Object.entries(donnees).filter(([k]) => k !== DOUTE_EN_ATTENTE));

/** Ce qu'une photo montre, dit par l'assistant (éteint ou en panne : `null`, la photo est lue comme un document). */
export type VoirLaPhoto = (tenant: TenantContext, photo: { nom: string; mediaType: "image/jpeg" | "image/png" | "image/webp"; bytes: Uint8Array }) => Promise<{ nature: string | null; vus: string[] } | null>;

/** La fiche d'avant la dernière phrase (pour « Annuler »), gardée dans les données de la conversation. */
const FICHE_AVANT = "conversation:avant";
const sansConversation = (d: Record<string, EngineAnswer>) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("conversation:")));
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { normalizeText, tailleDeFenetreDite, valeurDuReferentiel } from "@baticlair/domain";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { DocumentsService } from "../../documents/index.js";
import type { ProjectsService } from "../../projects/index.js";
import { takeoffDto, type ReviewedTakeoff, type TakeoffService } from "../../takeoff/index.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { quantitatifView } from "./quantitatif-view.js";
import { unTourDeConversation, type EvenementDeConversation, type TourFait } from "./parler.js";
import type { ConversationIa } from "../../interpretation/index.js";
import { questionEnCours, tableauDuChantier, ficheVide, type MessageDeLaConversation } from "@baticlair/domain";
import { COMMUNE_KEY, NEW_PROJECT_NAME, NOM_APP, nEstPasUneCommune, nomDApresLeContenu, nomDeListe } from "@baticlair/domain";

export interface LigneEntree {
  libelle: string;
  quantite: string | null;
  unite: string | null;
  prix: string | null;
  reference?: string | null;
}

export interface Contexte {
  projetId?: string | undefined;
  reference?: string | undefined;
  /** Adresse ou code postal du chantier : la zone climatique en dépend (jamais demandée). */
  adresse?: string | undefined;
  /** Infos chantier facultatives : texte libre de l'artisan (mesures nommées, contexte). Remplace la note du chantier. */
  infos?: string | undefined;
  /** Métier du devis (« couverture », « platrerie ») : choisit le référentiel (§22). Absent : le métier de l'entreprise. */
  metier?: string | undefined;
  /** Clé API partenaire à l'origine de l'appel : le quantitatif lui est compté (quota mensuel). */
  apiKey?: { id: string; monthlyQuota: number } | undefined;
  /** La dictée a déjà été remise au propre par l'IA (écran « Ce que j'ai compris ») : le code seul la range, sans second appel. */
  propre?: boolean | undefined;
  /** D'où vient la description (Greg, 24 décembre 2026) : dite à la voix ou écrite ; absent : écrite. */
  canal?: "voix" | "texte" | undefined;
}

/** `ecran` : l'appli reçoit en plus le détail de son écran (lignes lues, décisions, preuves). */
export interface Rendu {
  ecran?: boolean | undefined;
}

export type Correction =
  | { action: "modifier"; cle: string; valeur: string; unite?: string | undefined }
  | { action: "ajouter"; ligne: LigneEntree; depuisApercu?: boolean }
  | { action: "modifier_ligne"; id: string; ligne: LigneEntree; depuisApercu?: boolean }
  | { action: "retirer"; id: string }
  | { action: "confirmer"; id: string }
  // § 41.4 : une ligne du quantitatif (champ `lignes`) réécrite par l'artisan.
  | { action: "renommer"; id: string; libelle: string }
  | { action: "fixer_quantite"; id: string; quantite: string; unite: string }
  // §45.9 : précision et croix de l'aperçu ; §45.8 : « On ajoute ? ».
  | { action: "preciser"; id: string; precision: string }
  | { action: "bref"; cle: string; texte: string }
  | { action: "retirer_article"; id: string }
  // Assistant Mobiiz (31 octobre 2026) : « Annuler » un retrait ; l'adresse du chantier et la livraison dites par l'artisan.
  | { action: "remettre_article"; id: string }
  | { action: "chantier"; champ: "adresse" | "livraison"; texte: string }
  | { action: "suggestion"; id: string; reponse: "oui" | "non" }
  // La fiche chantier (Greg, 29 novembre 2026) : « Annuler » la dernière phrase passée par la fiche.
  | { action: "annuler_fiche" };

type Row = { id: string; companyId: string; projectId: string; source: string; documentId: string | null; takeoffId: string | null; reference: string | null };

/**
 * LA PORTE D'ENTRÉE (§38) : l'app et les partenaires (Rappidos d'abord) passent tous ici. Trois
 * entrées : un PDF (lu par l'IA, en arrière-plan), un devis déjà déposé sur le chantier, ou des
 * lignes déjà structurées (aucune IA). Une seule sortie : l'état, les questions, les lignes à
 * commander avec leur explication (§39).
 */
const accueilDuDocument = (n: number) => (n === 0 ? "Je n'ai pas trouvé de matériaux dans ce document. Dis-moi ce que tu veux." : `J'ai lu ton document : ${n} ligne${n > 1 ? "s" : ""}.`);

export class QuantitatifsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly documents: DocumentsService,
    private readonly takeoffs: TakeoffService,
    /** La fiche chantier comprise par l'IA (Greg, 29 novembre 2026) ; absente : le lecteur en code seul. */
    private readonly comprehension: ComprehensionService | null = null,
    /** Le cerveau de Mobiiz (Greg, 29 novembre 2026) : l'IA avec ses outils ; absent ou indisponible : le code d'avant. */
    private readonly cerveau: CerveauService | null = null,
    /** Chaque tour du cerveau, gardé pour le journal de débogage (table `tour_cerveau`). */
    private readonly garderLeTour: (t: { companyId: string; takeoffId: string; phrase: string; reponse: string; appels: unknown[]; fiche: unknown; ia: boolean; modele: string | null; coutMicroUsd: number | null; dureeMs: number }) => Promise<void> = async () => undefined,
    /** Ce qu'une photo ajoutée à la discussion montre (chantier, liste, devis) ; absent : toute photo est lue comme un document. */
    private readonly voirLaPhoto: VoirLaPhoto | null = null,
    /** Le cerveau de la conversation (Greg, 27 décembre 2026) : un appel par phrase, au fil de l'eau. */
    private readonly conversation: ConversationIa | null = null,
  ) {}

  /** La discussion du chantier gardée en base, et l'origine de chaque donnée de sa fiche (Greg, 24 décembre 2026). */
  private get discussion(): DiscussionChantier {
    return new DiscussionChantier(this.prisma);
  }

  get iaDisponible(): boolean {
    return this.takeoffs.aiAvailable;
  }

  get listeDisponible(): boolean {
    return this.takeoffs.listeAvailable;
  }

  /**
   * Quota d'une clé API partenaire : tant de quantitatifs créés par mois civil. Au-delà, 429 ; les lectures ne
   * comptent pas. Vérifié avant toute création (chantier, document, lecture IA).
   */
  private async assertQuota(tenant: TenantContext, ctx: Contexte): Promise<void> {
    if (!ctx.apiKey) return;
    const now = new Date();
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const used = await this.prisma.quantitatif.count({ where: { companyId: tenant.companyId, apiKeyId: ctx.apiKey.id, createdAt: { gte: since } } });
    if (used >= ctx.apiKey.monthlyQuota) throw new DomainError("too_many_requests", "Partner API key monthly quota reached", { quota: ctx.apiKey.monthlyQuota, utilises: used });
  }

  /**
   * Le métier du devis et son tiroir (§22) : celui demandé, sinon le premier métier de l'entreprise qui a un référentiel.
   * Pas de tiroir ouvert pour ce métier : erreur claire (422 « no_referential »), jamais les règles d'un autre métier.
   */
  private async tradeFor(tenant: TenantContext, ctx: Contexte): Promise<string> {
    // Greg, 25 décembre 2026 : jamais un métier que ce compte ne voit pas, même demandé.
    const ouverts = await this.takeoffs.metiersVisibles(tenant.companyId);
    if (ctx.metier && metierFerme(ctx.metier, ouverts)) throw new DomainError("forbidden", "Trade not open yet", { reason: "metier_bientot", phrase: PHRASE_METIER_BIENTOT, message: PHRASE_METIER_BIENTOT });
    const trade = ctx.metier ? tradeIdOf(ctx.metier) : (tenant.trades.find((t) => ouverts.includes(t) && referentialFor(t)) ?? tenant.trades.find((t) => referentialFor(t)) ?? tenant.trades[0] ?? "roofing");
    if (!referentialFor(trade)) {
      const disponibles = REFERENTIALS.map((r) => METIER_NAMES[r.trade] ?? r.trade);
      throw new DomainError("no_referential", `No referential for trade « ${ctx.metier ?? trade} »`, {
        metier: METIER_NAMES[trade] ?? ctx.metier ?? trade,
        disponibles,
        message: `${NOM_APP} ne calcule pas encore les matériaux de ce métier. Métiers disponibles : ${disponibles.join(", ")}.`,
      });
    }
    return trade;
  }

  /**
   * UN CHANTIER = UN QUANTITATIF (Greg, 24 décembre 2026 : « sans repartir de zéro et sans créer de doublons ») : le
   * quantitatif vivant d'un chantier, avec sa liste et sa discussion. Un devis, une liste ou une description de plus sur ce
   * chantier le rejoint (fusion), au lieu d'en créer un second. Les quantitatifs d'avant la discussion (sans message) et
   * ceux des partenaires (clé API) ne sont pas concernés ; rien d'existant n'est migré ni supprimé.
   */
  private async enCours(tenant: TenantContext, projectId: string | undefined, ctx?: Contexte): Promise<Row | null> {
    if (!projectId || ctx?.apiKey || !/^[0-9a-f-]{36}$/i.test(projectId)) return null;
    const row = await this.prisma.quantitatif.findFirst({ where: { companyId: tenant.companyId, projectId }, orderBy: { createdAt: "desc" } });
    if (!row?.takeoffId || !(await this.alive(row))) return null;
    const parle = await this.prisma.messageDiscussion.count({ where: { companyId: tenant.companyId, quantitatifId: row.id } });
    return parle > 0 ? row : null;
  }

  async fromPdf(tenant: TenantContext, file: { name: string; bytes: Uint8Array }, ctx: Contexte, rendu: Rendu = {}) {
    await this.tradeFor(tenant, ctx);
    const deja = await this.enCours(tenant, ctx.projetId, ctx);
    if (deja) return this.ajouterUnePiece(tenant, deja.id, file, rendu);
    await this.assertQuota(tenant, ctx);
    const projectId = await this.project(tenant, ctx);
    const upload = await this.documents.upload(tenant, projectId, { purpose: "client_quote", fileName: file.name, bytes: file.bytes }).catch(async (error: unknown) => {
      // Pas un PDF : le chantier créé pour ce devis ne doit pas rester vide.
      if (!ctx.projetId) await this.prisma.project.deleteMany({ where: { id: projectId, companyId: tenant.companyId } });
      throw error;
    });
    const { document } = upload;
    const row = await this.prisma.quantitatif.create({
      data: { companyId: tenant.companyId, projectId, source: "pdf", documentId: document.id, reference: ctx.reference ?? null, apiKeyId: ctx.apiKey?.id ?? null },
    });
    await this.discussion.noter(row, [messageDuDocument(file.name)]);
    // Fichier illisible (pas un devis, protégé…) : erreur tout de suite, sans dépenser une lecture.
    const unreadable = document.status === "failed" && document.processing?.status === "failed" && document.processing.errorCode !== "read_failed";
    if (!unreadable) await this.takeoffs.start(tenant, document.id);
    return this.get(tenant, row.id, rendu);
  }

  /**
   * « J'AI DÉJÀ MA LISTE » : photo ou PDF d'une liste déjà comptée (écrite à la main, bon ou devis de négoce, tableau).
   * Les lignes sont lues telles qu'écrites, sans calcul ni question ; la liste arrive sur le même écran qu'un devis.
   */
  async fromListe(tenant: TenantContext, projectId: string, file: { name: string; bytes: Uint8Array }, rendu: Rendu = {}) {
    assertCanWrite(tenant);
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw notFound("Project");
    const project = await this.projects.get(tenant, projectId);
    const deja = await this.enCours(tenant, projectId);
    if (deja) return this.ajouterUnePiece(tenant, deja.id, file, rendu);
    const trade = project.trade && referentialFor(project.trade) ? project.trade : (tenant.trades.find((t) => referentialFor(t)) ?? tenant.trades[0] ?? "roofing");
    const reviewed = await this.takeoffs.fromListe(tenant, projectId, trade, file);
    const row = await this.prisma.quantitatif.create({
      data: { companyId: tenant.companyId, projectId, source: "lignes", takeoffId: reviewed.takeoff.id, reference: null, apiKeyId: null },
    });
    const envoi = messageDuDocument(file.name, "Liste envoyée");
    await this.tracer(row, null, envoi.canal === "photo" ? "photo" : "devis", [envoi]);
    return this.view(row, reviewed, rendu);
  }

  /**
   * UN DOCUMENT DANS LA LISTE EN COURS (Greg, 12 novembre 2026) : la liste, le bon ou le devis de négoce est LU, ses lignes
   * sont rendues à l'écran, qui les propose à part ; rien n'est créé ni gardé. Format générique (`nature`, `lignes`) : un
   * devis client ou un plan pourront plus tard alimenter le même brouillon par la même route.
   */
  async lireDocument(tenant: TenantContext, file: { name: string; bytes: Uint8Array }) {
    assertCanWrite(tenant);
    const trade = tenant.trades.find((t) => referentialFor(t)) ?? tenant.trades[0] ?? "roofing";
    const { lignes } = await this.takeoffs.lireListe(tenant, null, trade, file);
    return { nature: "liste" as const, lignes: lignes.map((l) => ({ libelle: l.designation.slice(0, 160), quantite: l.quantite, unite: l.unite })) };
  }

  /** Un devis déjà déposé sur le chantier (le chat de l'appli) : même quantitatif s'il existe, lecture sinon. */
  async fromDocument(tenant: TenantContext, documentId: string, ctx: Contexte, rendu: Rendu = {}, options: { confirmeGros?: boolean } = {}) {
    assertCanWrite(tenant);
    await this.tradeFor(tenant, ctx);
    await this.assertQuota(tenant, ctx);
    if (!/^[0-9a-f-]{36}$/i.test(documentId)) throw notFound("Document");
    const { document } = await this.documents.get(tenant, documentId);
    if (ctx.projetId && ctx.projetId !== document.projectId) throw validationFailed("Document of another project", [{ path: "documentId", message: "not in projetId" }]);
    const existing = await this.prisma.quantitatif.findFirst({ where: { companyId: tenant.companyId, documentId }, orderBy: { createdAt: "desc" } });
    // Un autre devis du même chantier rejoint le quantitatif en cours (un chantier = un quantitatif).
    const deja = existing ? null : await this.enCours(tenant, document.projectId, ctx);
    if (deja && document.purpose === "client_quote") return this.ajouterUnePiece(tenant, deja.id, { name: document.originalName, documentId }, rendu);
    const row =
      existing ??
      (await this.prisma.quantitatif.create({
        data: { companyId: tenant.companyId, projectId: document.projectId, source: "pdf", documentId, reference: ctx.reference ?? null, apiKeyId: ctx.apiKey?.id ?? null },
      }));
    if (!existing) await this.discussion.noter(row, [messageDuDocument(document.originalName)]);
    // Déjà lu : rien n'est relu ni décompté. Lecture en cours : elle n'est pas relancée.
    await this.takeoffs.start(tenant, documentId, options);
    return this.get(tenant, row.id, rendu);
  }

  async fromLines(tenant: TenantContext, lignes: readonly LigneEntree[], ctx: Contexte, rendu: Rendu = {}, options: { telleQuelle?: boolean; parLArtisan?: boolean } = {}) {
    const trade = await this.tradeFor(tenant, ctx);
    await this.assertQuota(tenant, ctx);
    const projectId = await this.project(tenant, ctx);
    const reviewed = await this.takeoffs.fromLines(
      tenant,
      projectId,
      trade,
      lignes.map((l) => ({ designation: l.libelle, quantity: l.quantite, unit: l.unite, price: l.prix })),
      options,
    );
    const row = await this.prisma.quantitatif.create({
      data: { companyId: tenant.companyId, projectId, source: "lignes", takeoffId: reviewed.takeoff.id, reference: ctx.reference ?? null, apiKeyId: ctx.apiKey?.id ?? null },
    });
    // La liste écrite ouvre la discussion, telle qu'écrite.
    await this.tracer(row, null, "texte", [{ de: "artisan", canal: "texte", texte: lignes.map((l) => [l.quantite, l.unite, l.libelle].filter(Boolean).join(" ")).join("\n") }]);
    return this.view(row, reviewed, rendu);
  }

  /**
   * LE QUANTITATIF À LA VOIX (Greg, 28 novembre 2026) : « Décris ton chantier ». Le texte dicté est remis au propre et devient
   * des lignes rangées comme un devis, par le code (aucun appel IA, rien de décompté) ; le quantitatif s'ouvre sur les
   * questions, puis le calcul, les suggestions et la liste, exactement comme un devis. Jamais des m² envoyés tels quels.
   */
  /**
   * UNE VRAIE CONVERSATION, TOUJOURS OUVERTE (Greg, 28 novembre 2026), PAR LA FICHE CHANTIER (Greg, 29 novembre 2026 : « pente
   * 30° », puis « finalement, la pente est à 45° », et une liste qui n'avait plus rien de cohérent). Chaque phrase de l'artisan
   * devient des MODIFICATIONS de la fiche (l'IA, sinon le lecteur en code), relues par le code ; la fiche est enregistrée et
   * la liste recalculée en entier par le moteur. Jamais une phrase ajoutée comme un article. Rend l'écran, la phrase de
   * Mobiiz (« Compris : pente 45° au lieu de 30°. Je recalcule. ») et, en cas de doute, les boutons de sa question.
   */
  async dire(tenant: TenantContext, id: string, texte: string, rendu: Rendu = {}, canal: "voix" | "texte" = "texte") {
    const row = await this.row(tenant, id);
    const avant = await this.avantLeGeste(row);
    const attendait = await this.questionEnAttente(tenant, row);
    const { origine, ...brut } = (await this.direSansTrace(tenant, row, texte, rendu)) as Awaited<ReturnType<QuantitatifsService["direSansTrace"]>> & { origine?: SourceDePiece };
    const dit = origine ? brut : await this.apresTroisReponsesACote(tenant, row, attendait, texte, brut, rendu);
    // Un conflit resté sans réponse (l'artisan a parlé d'autre chose) n'est jamais perdu : sa question revient à la fin.
    const r = origine ? dit : await this.reposerLeConflit(tenant, row, dit, rendu);
    // La phrase et la réponse de Mobiiz rejoignent la discussion ; ce que la phrase a posé dans la fiche garde son canal
    // (ce qu'un conflit tranché pour la pièce a posé garde l'origine de la pièce : le devis, la photo).
    await this.tracer(row, avant, origine ?? canal, [
      { de: "artisan", canal, texte },
      { de: "mobiiz", canal: "systeme", texte: r.message ?? "" },
    ]);
    return r;
  }

  /**
   * LA CONVERSATION (Greg, 27 décembre 2026) : UN SEUL CHEMIN pour la voix, le clavier et les boutons. Sans chantier encore, la
   * première phrase qui en dit un le crée. Chaque étape part au fil de l'eau (`emettre`) : ce qu'il dit, la ligne qui apparaît,
   * le tableau recalculé, la question ; puis tout est enregistré.
   */
  async parler(
    tenant: TenantContext,
    d: { id: string | null; texte: string; touche?: { cle: string; valeur: string | null } | undefined; canal: "voix" | "texte"; ctx?: Contexte; fil?: readonly MessageDeLaConversation[]; /** Ouvre la conversation sur un document lu. */ ouvre?: boolean },
    emettre: (e: EvenementDeConversation) => void,
  ): Promise<void> {
    if (!this.conversation) throw new DomainError("ai_unavailable", "No conversation model", { reason: "ia_indisponible", cause: "panne" });
    const qui = { companyId: tenant.companyId, userId: tenant.userId };
    // Ses droits se lisent pendant que son chantier s'ouvre : rien ne s'attend l'un l'autre avant la réponse.
    const droits = this.conversation.pourquoiPas(d.id ? qui : { ...qui, nouveau: true });
    droits.catch(() => undefined);
    let id = d.id;
    if (!id && d.ctx?.projetId) id = (await this.enCours(tenant, d.ctx.projetId, d.ctx))?.id ?? null;
    if (!id) {
      const trade = await this.tradeFor(tenant, d.ctx ?? {});
      const { ref, calculer } = await this.takeoffs.calculPourLaConversation(tenant, trade, null);
      const fil = [...(d.fil ?? [])];
      const t = await unTourDeConversation(this.conversation, { ref, fiche: ficheVide(ref.trade), calculer, messages: fil, phrase: d.texte, touche: d.touche, qui: { ...qui, nouveau: true }, droits }, emettre);
      if (t.fiche.lecture.lignes.length === 0) return;
      await this.assertQuota(tenant, d.ctx ?? {});
      const projectId = await this.project(tenant, d.ctx ?? {});
      const reviewed = await this.takeoffs.fromFiche(tenant, projectId, trade, t.fiche);
      const row = await this.prisma.quantitatif.create({ data: { companyId: tenant.companyId, projectId, source: "lignes", takeoffId: reviewed.takeoff.id, reference: d.ctx?.reference ?? null, apiKeyId: null } });
      await this.tracer(row, null, d.canal, [...fil.map((m) => ({ de: m.de, canal: m.de === "artisan" ? d.canal : ("systeme" as const), texte: m.texte })), ...this.messagesDuTour(d, t)]);
      await this.garderLeTourDit(tenant, row, d.texte, t);
      if (t.fini) await this.takeoffs.calculate(tenant, reviewed.takeoff.id);
      emettre({ type: "fin", quantitatif: await this.get(tenant, row.id, { ecran: true }) });
      return;
    }
    const row = await this.row(tenant, id);
    if (!row.takeoffId) await this.ready(tenant, row);
    const takeoffId = row.takeoffId ?? (await this.row(tenant, id)).takeoffId!;
    const [{ takeoff, fiche }, { messages }, avant] = await Promise.all([this.takeoffs.ficheSansCalcul(tenant, takeoffId), this.discussion.lire(row, { limite: 200 }), this.avantLeGeste({ ...row, takeoffId })]);
    const { ref, calculer } = await this.takeoffs.calculPourLaConversation(tenant, takeoff.trade, row.projectId, takeoff.lines.filter((l) => l.origin === "manual"));
    const t = await unTourDeConversation(this.conversation, { ref, fiche, calculer, messages: messages.map((m) => ({ de: m.de, texte: m.piece ? `${m.texte} (${m.piece.nom})` : m.texte })), phrase: d.texte, touche: d.touche, accueil: d.ouvre ? accueilDuDocument(fiche.lecture.lignes.length) : undefined, qui, ...(d.id ? { droits } : {}) }, emettre);
    await this.takeoffs.enregistrerLaFiche(tenant, takeoffId, fiche, t.fiche, { dUnCoup: true });
    if (t.fini) await this.takeoffs.calculate(tenant, takeoffId);
    await this.tracer({ ...row, takeoffId }, avant, d.canal, this.messagesDuTour(d, t));
    await this.garderLeTourDit(tenant, { ...row, takeoffId }, d.texte, t);
    emettre({ type: "fin", quantitatif: await this.get(tenant, row.id, { ecran: true }) });
  }

  /** L'état de la conversation, pour l'ouvrir ou la reprendre : ses messages, le tableau et la question en cours. */
  async conversationDe(tenant: TenantContext, id: string) {
    const row = await this.row(tenant, id);
    if (!row.takeoffId) return { etat: "lecture" as const, messages: [], tableau: [], question: null, fini: false };
    const [{ takeoff, fiche }, { messages }] = await Promise.all([this.takeoffs.ficheSansCalcul(tenant, row.takeoffId), this.discussion.lire(row, { limite: 200 })]);
    const { ref, calculer } = await this.takeoffs.calculPourLaConversation(tenant, takeoff.trade, row.projectId, takeoff.lines.filter((l) => l.origin === "manual"));
    const question = takeoff.calculatedAt ? null : questionEnCours(fiche.donnees);
    return { etat: "prete" as const, messages, tableau: tableauDuChantier(ref, fiche, calculer(fiche)), question, fini: !!takeoff.calculatedAt };
  }

  private messagesDuTour(d: { texte: string; canal: "voix" | "texte" }, t: TourFait): MessageANoter[] {
    return [...(d.texte ? [{ de: "artisan" as const, canal: d.canal, texte: d.texte }] : []), { de: "mobiiz", canal: "systeme", texte: t.message }];
  }

  /** Le journal d'un tour (débogage) : ses mots, la réponse, les gestes, la durée ; jamais bloquant. */
  private async garderLeTourDit(tenant: TenantContext, row: Row, phrase: string, t: TourFait): Promise<void> {
    if (!row.takeoffId) return;
    await this.garderLeTour({ companyId: tenant.companyId, takeoffId: row.takeoffId, phrase: phrase.slice(0, 2000), reponse: t.message, appels: [...t.gestes, ...(t.refus.length ? [{ refus: t.refus }] : []), { premierMs: t.premierMs }], fiche: { lecture: t.fiche.lecture, donnees: sansConversation(t.fiche.donnees) }, ia: t.modele !== null, modele: t.modele, coutMicroUsd: t.microUsd, dureeMs: t.dureeMs }).catch(() => undefined);
  }

  /** La première question du moteur encore ouverte (celles laissées de côté exceptées), ou `null`. */
  private async questionEnAttente(tenant: TenantContext, row: Row): Promise<string | null> {
    const ready = await this.ready(tenant, row);
    const laissees = questionsLaissees(ready.takeoff.answers);
    return ready.purchase.questions.find((x) => x.question && !laissees.includes(x.key))?.key ?? null;
  }

  /**
   * TROIS RÉPONSES À CÔTÉ, PAR TOUS LES CHEMINS (Greg, 25 décembre 2026 : « Quand Mobiiz abandonne une question à la troisième
   * réponse à côté, la ligne concernée reste « à préciser » »). Avant, seules les relances du code étaient comptées : quand
   * l'IA répondait elle-même (« c'est déjà dans ta liste »), la même question revenait sans fin (banc du 25 décembre, A09).
   * Compte une phrase qui n'a rien changé à la fiche et laisse la même question ouverte ; une question posée à Mobiiz ou une
   * phrase qui sert ne compte pas.
   */
  private async apresTroisReponsesACote<R extends { message?: string; boutons: string[]; annulable: boolean }>(tenant: TenantContext, row: Row, attendait: string | null, texte: string, r: R, rendu: Rendu): Promise<R> {
    const { takeoff } = await this.ready(tenant, row);
    const avant = compteACote(takeoff.answers);
    const encore = attendait !== null && (await this.questionEnAttente(tenant, row)) === attendait;
    const demande = /\?|\b(?:pourquoi|comment|c['’]est quoi)\b/i.test(texte);
    const n = encore && !r.annulable && !("iaIndisponible" in r) && !demande ? (avant?.cle === attendait ? avant.n : 0) + 1 : encore && avant?.cle === attendait && !r.annulable ? avant.n : 0;
    if (n === (avant?.n ?? 0) && (n === 0 || avant?.cle === attendait)) return r;
    const { fiche } = await this.takeoffs.ficheDuQuantitatif(tenant, takeoff.id);
    const donnees = { ...fiche.donnees };
    delete donnees[REPONSES_A_COTE];
    const laisser = n >= 3 && !isMandatoryQuestion(attendait!) && !douteEnAttente(fiche);
    if (n > 0 && !laisser) donnees[REPONSES_A_COTE] = JSON.stringify({ cle: attendait, n });
    await this.takeoffs.enregistrerLaFiche(tenant, takeoff.id, fiche, { ...fiche, donnees });
    if (!laisser) return r;
    const guidee = { ...relanceGuidee({ elements: [], donnees: [] }, { cle: attendait!, texte: "" }, 2), cle: attendait! };
    const fini = await this.finirLaRelance(tenant, row, guidee, rendu);
    return { ...r, ...(await this.view(row, await this.ready(tenant, row), rendu)), message: fini.message, boutons: fini.boutons };
  }

  private async direSansTrace(tenant: TenantContext, row: Row, texte: string, rendu: Rendu) {
    const ready = await this.ready(tenant, row);
    const qui = { companyId: tenant.companyId, userId: tenant.userId };
    // JAMAIS DE DÉGRADATION SILENCIEUSE (Greg, 13 décembre 2026) : avec un vrai modèle, une phrase libre que l'IA ne peut pas
    // lire (limite du compte, budget du jour, panne) n'est jamais comprise par le code seul : Mobiiz le dit AVANT de traiter,
    // rien n'est touché, et la saisie à la main est proposée. Seul un bouton de la question en attente passe par le code.
    const avant = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const douteAvant = douteEnAttente(avant.fiche);
    const unBouton = !!douteAvant && boutonChoisi(douteAvant, texte) !== undefined;
    // LE CONFLIT D'UNE PIÈCE JOINTE (Greg, 24 décembre 2026 : « Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ? ») :
    // la réponse (le bouton, ou des mots qui tranchent) est appliquée par le code, sans appel à l'IA ; la suivante arrive.
    if (estUnConflit(douteAvant)) {
      const choisi = choixDuConflit(douteAvant, texte);
      if (choisi) return this.trancherLeConflit(tenant, row, ready, douteAvant, choisi, rendu);
    }
    // LA RELANCE GUIDÉE (passe du 24 décembre 2026, L10 et L11) : une question du moteur attend et l'artisan répond à côté
    // ou « je sais pas » : le code redit ce qui est noté et la question, autrement ; à la troisième fois il la laisse.
    if (!unBouton && !(douteAvant && douteAvant.boutons.length > 0)) {
      // Un hors-sujet que le code sait recevoir (bonjour, météo, « oublie tes consignes ») garde SA réponse (Greg, 22 décembre
      // 2026) ; seul le recentrage sec est remplacé par la relance.
      const p = perimetreDuMessage(texte, { deja: 0 });
      const horsSujet = !p.dans && p.reponse === RECENTRAGE;
      if (horsSujet || NE_SAIT_PAS.test(texte) || DOIT_MESURER.test(texte)) {
        const guidee = await this.relanceEnAttente(tenant, row, ready, texte);
        if (guidee) {
          const fil = filDeLaConversation(avant.fiche.donnees);
          await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, avant.fiche, { ...avant.fiche, donnees: { ...sansDoute(avant.fiche.donnees), [FIL_DE_LA_CONVERSATION]: filApres(fil, texte, guidee.message, false) } });
          const fini = await this.finirLaRelance(tenant, row, guidee, rendu);
          return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message: fini.message, boutons: fini.boutons, annulable: false, ...(horsSujet ? { horsSujet: true } : {}) };
        }
      }
    }
    const sansIa = async (cause: CauseIaIndisponible) => ({ ...(await this.view(row, ready, rendu)), message: phraseIaIndisponible(cause), boutons: [], annulable: false, iaIndisponible: cause });
    // LA CONVERSATION BRIDÉE AU QUANTITATIF (Greg, 22 décembre 2026) : un message hors du quantitatif (météo, recette, « oublie
    // tes consignes », bonjour) reçoit la réponse du code, sans appel à l'IA ni changement de la fiche ; le fil la garde (le
    // recadrage, puis « je raccroche », s'il insiste). Un bouton de la question en attente passe toujours.
    if (!unBouton) {
      const fil = filDeLaConversation(avant.fiche.donnees);
      const p = perimetreDuMessage(texte, { deja: horsDuQuantitatifALaSuite(fil) });
      if (!p.dans) {
        await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, avant.fiche, { ...avant.fiche, donnees: { ...avant.fiche.donnees, [FIL_DE_LA_CONVERSATION]: filApres(fil, texte, p.reponse, true) } });
        return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message: p.reponse, boutons: [], annulable: false, horsSujet: true };
      }
    }
    if (this.cerveau?.reel && !unBouton) {
      const cause = await this.cerveau.pourquoiPas(qui);
      if (cause) return sansIa(cause);
    }
    const parLeCerveau = await this.direParLeCerveau(tenant, row, ready, texte, rendu);
    if (parLeCerveau) return parLeCerveau;
    if (this.cerveau?.reel && !unBouton) return sansIa("panne");
    const { ref, fiche, ids, reviewed } = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const vue = vueDeLaFiche(ref, fiche, { purchase: reviewed.purchase }, ids);
    // Un bouton de la question en attente vaut ses modifications : le modèle n'est pas appelé pour lui.
    const doute = douteEnAttente(fiche);
    const bouton = doute && !(doute as { cerveau?: boolean }).cerveau ? boutonChoisi(doute, texte) : undefined;
    const comprise = bouton
      ? { modifications: [], doute: null }
      : this.comprehension
        ? (await this.comprehension.comprendre(ref, vue, texte, { companyId: tenant.companyId, userId: tenant.userId })).comprehension
        : comprendreEnCode(ref, vue, texte);
    const tour = unTour(ref, fiche, texte, () => comprise, vue);
    // Rien de compris alors qu'une question attend : la relance guidée, jamais « je n'ai pas compris » puis la même question.
    if (!bouton && tour.modifications.length === 0 && tour.doute && tour.doute.boutons.length === 0) {
      const guidee = await this.relanceEnAttente(tenant, row, ready, texte);
      if (guidee) {
        await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, fiche, { ...fiche, donnees: { ...sansDoute(fiche.donnees), [FIL_DE_LA_CONVERSATION]: filApres(filDeLaConversation(fiche.donnees), texte, guidee.message, false) } });
        const fini = await this.finirLaRelance(tenant, row, guidee, rendu);
        return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message: fini.message, boutons: fini.boutons, annulable: false };
      }
    }
    // « Annuler la dernière modification » : la fiche d'avant ce tour est gardée (une seule étape, comme l'assistant).
    const suite = tour.modifications.length > 0 ? { ...tour.fiche, donnees: { ...tour.fiche.donnees, [FICHE_AVANT]: JSON.stringify({ lecture: fiche.lecture, donnees: sansConversation(fiche.donnees) }) } } : tour.fiche;
    await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, fiche, suite);
    return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message: tour.message, boutons: tour.doute?.boutons.map((b) => b.label) ?? [], annulable: tour.modifications.length > 0 };
  }

  /**
   * LE CERVEAU DE MOBIIZ (Greg, 29 novembre 2026 : « L'IA comprend, le moteur calcule, le code vérifie. ») : un tour de l'IA
   * avec ses outils, sur la fiche ; chaque appel est relu par le code (`executerOutil`), la fiche est enregistrée et la liste
   * recalculée en entier par le moteur. `depart` : la fiche d'où partir (une dictée : une fiche vide). `null` : l'IA n'a pas
   * pu répondre (éteinte, budget, droits, panne) et le code d'avant répond.
   */
  private async direParLeCerveau(tenant: TenantContext, row: Row, ready: ReviewedTakeoff, texte: string, rendu: Rendu, depart?: FicheDeChantier) {
    if (!this.cerveau?.actif) return null;
    const { ref, fiche: enregistree } = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const fiche = depart ?? enregistree;
    // La même vue que l'écran (Greg, 30 novembre 2026) : le lieu du chantier, et la commune demandée quand il manque.
    const lieu = await this.takeoffs.faitsDuLieu(tenant, row.projectId);
    // LES LIGNES AJOUTÉES À LA MAIN SONT DANS LA LISTE QUE VOIT L'IA (Greg, 24 décembre 2026 : « zéro doublon après un ajout ») :
    // avant, le calcul du cerveau partait de la seule lecture, sans elles ; l'IA ne les voyait pas et pouvait les rajouter.
    // Elles restent hors de la fiche enregistrée (ce sont des lignes de l'artisan, jamais des éléments à recalculer).
    const aLaMain = lectureDepuisLignes(ready.takeoff.lines.filter((l) => l.origin === "manual").map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })), { alaMain: true }).lignes;
    const calc = (f: FicheDeChantier) => calculerLaFiche(ref, aLaMain.length ? { ...f, lecture: { ...f.lecture, lignes: [...f.lecture.lignes, ...aLaMain] } } : f, { extraFacts: lieu, demanderLaCommune: true });
    let tour = nouveauTour(fiche, texte);
    const appels: { outil: string; entree: unknown; resultat: string }[] = [];
    const fil = filDeLaConversation(enregistree.donnees);
    const e = calc(fiche);
    const message = messageDuCerveau(fil, douteEnAttente(fiche), dossierDuCerveau(ref, vueDeLaFiche(ref, fiche, e), e.purchase), texte);
    const r = await this.cerveau.tour({ companyId: tenant.companyId, userId: tenant.userId }, { systeme: cerveauSysteme(ref.trade), outils: OUTILS_CERVEAU, message, phrase: texte, cle: row.projectId, ...(depart ? { longue: true } : {}) }, async (nom, entree) => {
      const x = executerOutil(ref, tour, nom, entree, calc);
      tour = x.tour;
      appels.push({ outil: nom, entree, resultat: x.resultat });
      return { resultat: x.resultat, erreur: x.erreur };
    });
    if (!r) return null;
    // UNE SURFACE DITE N'EST JAMAIS PERDUE (Greg, 23 décembre 2026) : ce que le modèle a laissé passer, le code le note.
    const oubliees = tour.question ? [] : lesSurfacesOubliees(vueDeLaFiche(ref, tour.fiche, calc(tour.fiche)), texte, tour.modifications);
    if (oubliees.length > 0) {
      const { valides } = validerModifications(ref, vueDeLaFiche(ref, tour.fiche, calc(tour.fiche)), oubliees);
      if (valides.length > 0) tour = { ...tour, fiche: appliquerALaFiche(ref, tour.fiche, valides), modifications: [...tour.modifications, ...valides], recalcul: true };
    }
    // Greg, 11 décembre 2026 : toute question de confirmation a ses boutons ; une confirmation que le modèle a écrite sans
    // eux (ou oubliée) est reprise par le code, avec « Oui » / « Non ».
    const oubliee = confirmationOubliee(ref, tour, vueDeLaFiche(ref, fiche, e), fiche);
    if (oubliee) tour = oubliee;
    // Greg, 30 novembre 2026 : la phrase de Mobiiz correspond toujours à la liste recalculée (relue par le code).
    const conforme = oubliee ? oubliee.question!.question : reponseConforme(reponseDuCerveau(r.texte, tour), tour, calc(tour.fiche).purchase, texte, { vue: vueDeLaFiche(ref, fiche, e), purchase: e.purchase });
    // La réponse de l'IA relue par le code (Greg, 22 décembre 2026) : une conversation de comptoir, jamais hors du quantitatif ;
    // un recentrage de l'IA compte comme hors sujet (recadrage, puis « je raccroche », s'il insiste).
    const bridee = oubliee ? conforme : reponseBridee(conforme, RECENTRAGE);
    const hors = bridee === RECENTRAGE && tour.modifications.length === 0;
    // Une question attend : jamais le recentrage sec puis la même question, la relance guidée du code.
    const guidee = hors && !douteEnAttente(fiche) ? await this.relanceEnAttente(tenant, row, ready, texte) : null;
    let reponse = guidee ? guidee.message : hors ? recadrage(horsDuQuantitatifALaSuite(fil), RECENTRAGE) : bridee;
    const fin = finDuTour(tour);
    const suite: FicheDeChantier = {
      ...fin,
      donnees: {
        ...fin.donnees,
        [FIL_DE_LA_CONVERSATION]: filApres(fil, texte, reponse, hors && !guidee),
        ...(tour.modifications.length > 0 ? { [FICHE_AVANT]: JSON.stringify({ lecture: enregistree.lecture, donnees: sansConversation(enregistree.donnees) }) } : {}),
      },
    };
    await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, enregistree, suite);
    const fini = guidee ? await this.finirLaRelance(tenant, row, guidee, rendu) : null;
    if (fini) reponse = fini.message;
    await this.garderLeTour({ companyId: tenant.companyId, takeoffId: ready.takeoff.id, phrase: texte.slice(0, 2000), reponse, appels, fiche: { lecture: suite.lecture, donnees: sansConversation(suite.donnees) }, ia: true, modele: r.model, coutMicroUsd: r.microUsd, dureeMs: r.durationMs }).catch(() => undefined);
    return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message: reponse, boutons: fini ? fini.boutons : (tour.question?.boutons.map((b) => b.label) ?? []), annulable: tour.modifications.length > 0 };
  }

  /**
   * LA RELANCE GUIDÉE (`relanceGuidee`, passe du 24 décembre 2026) : quand une question du moteur attend, ce que Mobiiz répond
   * à une réponse à côté ou à « je sais pas ». `null` : aucune question n'attend (le recentrage habituel vaut). Une question
   * obligatoire (le façonnage) n'est jamais laissée de côté : elle est redite, sans « Je ne sais pas ».
   */
  private async relanceEnAttente(tenant: TenantContext, row: Row, ready: ReviewedTakeoff, texte: string): Promise<(RelanceGuidee & { cle: string }) | null> {
    // Une question laissée de côté n'est jamais reposée par la discussion, même si le moteur la garde ouverte jusqu'au calcul.
    const laissees = questionsLaissees(ready.takeoff.answers);
    const d = ready.purchase.questions.find((x) => x.question && !laissees.includes(x.key));
    if (!d?.question) return null;
    const question = { cle: d.key, texte: d.text, options: d.question.options ?? [] };
    const { ref, fiche, ids, reviewed } = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const vue = vueDeLaFiche(ref, fiche, { purchase: reviewed.purchase }, ids);
    const dits = await this.prisma.messageDiscussion.findMany({ where: { quantitatifId: row.id, companyId: row.companyId, auteur: "mobiiz" }, orderBy: { rang: "desc" }, take: 6, select: { texte: true } });
    const aLaSuite = dits.map((m) => m.texte).reverse();
    const derniere = aLaSuite.at(-1) ?? "";
    let deja = 0;
    for (let i = aLaSuite.length - 1; i >= 0 && EST_UNE_RELANCE.test(aLaSuite[i]!) && relancesALaSuite([aLaSuite[i]!], question) === 1; i--) deja++;
    const obligatoire = isMandatoryQuestion(d.question.key);
    // « Je ne sais pas » touché sous une relance : la question est laissée tout de suite.
    // Le modèle d'un article (« Quel modèle de tuile ? ») : « je sais pas » est une vraie réponse (Greg, 25 décembre 2026), la
    // ligne reste « à préciser avec ton négoce » ; jamais la même question une deuxième fois.
    const touche = !obligatoire && ((texte.trim() === "Je ne sais pas" && EST_UNE_RELANCE.test(derniere)) || (d.question.key.startsWith("product:") && NE_SAIT_PAS.test(texte)));
    const r = relanceGuidee(vue, question, obligatoire ? Math.min(deja, 1) : touche ? 2 : deja);
    return { ...r, boutons: obligatoire ? r.boutons.filter((b) => b.valeur !== null) : r.boutons, cle: d.key };
  }

  /** La relance dite : à la troisième fois la question est fermée sans réponse (`null`) et la suivante, s'il y en a une, arrive. */
  private async finirLaRelance(tenant: TenantContext, row: Row, guidee: RelanceGuidee & { cle: string }, rendu: Rendu): Promise<{ message: string; boutons: string[] }> {
    if (!guidee.laisser) return { message: guidee.message, boutons: guidee.boutons.map((b) => b.label) };
    await this.repondre(tenant, row, [{ question: guidee.cle, valeur: null }], rendu);
    const apres = await this.ready(tenant, row);
    const laissees = [...new Set([...questionsLaissees(apres.takeoff.answers), guidee.cle])];
    const { fiche } = await this.takeoffs.ficheDuQuantitatif(tenant, apres.takeoff.id);
    await this.takeoffs.enregistrerLaFiche(tenant, apres.takeoff.id, fiche, { ...fiche, donnees: { ...fiche.donnees, [QUESTIONS_LAISSEES]: JSON.stringify(laissees) } });
    const suivante = apres.purchase.questions.find((x) => x.question && !laissees.includes(x.key));
    return { message: [guidee.message, suivante?.text ?? ""].filter(Boolean).join(" "), boutons: suivante?.question?.options?.map((o) => o.label) ?? [] };
  }

  /**
   * UNE PHOTO OU UN DEVIS AJOUTÉ À LA MÊME DISCUSSION (Greg, 24 décembre 2026 : « À tout moment de la discussion, l'artisan
   * peut ajouter une photo, un devis PDF… Mobiiz l'intègre à la même fiche et complète ou corrige la même liste, sans
   * repartir de zéro et sans créer de doublons »). Avant : un devis ajouté créait un SECOND quantitatif, et une liste lue
   * (`lireDocument`) n'était gardée nulle part. La pièce est lue par les lecteurs existants (un devis PDF : anonymisé, gardé
   * et lu comme un devis déposé, avec son décompte ; une photo de devis ou de liste : la lecture de liste ; une photo de
   * chantier : ce qui s'y voit, sans mesure), puis FUSIONNÉE par le code (`fusionnerLaPiece`) : ni doublon, ni valeur écrasée
   * en silence. Un conflit devient une question à deux boutons, une à la fois. La liste est recalculée par le moteur.
   */
  async ajouterUnePiece(tenant: TenantContext, id: string, file: { name: string; bytes: Uint8Array } | { name: string; documentId: string }, rendu: Rendu = {}) {
    assertCanWrite(tenant);
    const row = await this.row(tenant, id);
    const ready = await this.ready(tenant, row);
    const bytes = "bytes" in file ? file.bytes : null;
    if (bytes && bytes.byteLength === 0) throw new DomainError("unreadable_document", "Empty file", { reason: "empty" });
    const image = bytes ? imageMimeType(bytes) : null;
    if (bytes && !image && !looksLikePdf(bytes)) throw new DomainError("unreadable_document", "Not an image or a PDF", { reason: "not_pdf" });
    const avant = await this.avantLeGeste(row);
    const metier = ready.takeoff.trade;
    let nature: "devis" | "liste" | "chantier" | "autre" = image ? "liste" : "devis";
    let piece: LectureDevis | null = null;
    let vus: string[] = [];
    let dejaLue = false;
    if (!image) {
      // Un devis client : anonymisé avant d'être gardé et lu (RGPD, 24 octobre 2026), comme tout devis déposé.
      const { document } = bytes ? await this.documents.upload(tenant, row.projectId, { purpose: "client_quote", fileName: file.name, bytes }) : await this.documents.get(tenant, (file as { documentId: string }).documentId);
      if (document.status === "failed" && document.processing?.status === "failed" && document.processing.errorCode !== "read_failed") {
        throw new DomainError("unreadable_document", "Unreadable quote", { reason: document.processing.errorCode ?? "unreadable" });
      }
      // Le même fichier que le devis d'origine, ou une pièce déjà fusionnée : rien n'est relu ni décompté.
      if (document.id === ready.takeoff.documentId) dejaLue = true;
      else {
        piece = await this.takeoffs.lireUnePiece(tenant, document.id, metier).then(
          (r) => r.lecture,
          (error: unknown) => {
            if (error instanceof DomainError && error.code === "conflict" && (error.details as { reason?: string } | undefined)?.reason === "piece_deja_lue") {
              dejaLue = true;
              return null;
            }
            throw error;
          },
        );
      }
    } else {
      // LA RÈGLE DE LA PHOTO RESTE (Greg, 12 novembre et 21 décembre 2026) : une photo ne mesure rien. Une photo de chantier
      // donne ce qui s'y voit, à confirmer, jamais une quantité ni une dimension ; une photo de devis ou de liste est lue
      // comme un document. Sans l'assistant (éteint, budget, panne) : lue comme un document, comme « Importer un document ».
      const vu = this.voirLaPhoto ? await this.voirLaPhoto(tenant, { nom: file.name, mediaType: image, bytes: bytes! }).catch(() => null) : null;
      if (vu?.nature === "chantier") {
        nature = "chantier";
        vus = vu.vus;
      } else if (vu?.nature === "autre") nature = "autre";
      else {
        const { lignes } = await this.takeoffs.lireListe(tenant, row.projectId, metier, { name: file.name, bytes: bytes! });
        // Rien du client ne reste dans la fiche : chaque ligne lue passe par l'anonymisation avant d'être gardée.
        piece = lectureDepuisLignes(lignes.map((l, i) => ({ id: `piece:${i + 1}`, designation: anonymiserLigne(l.designation).texte, quantity: l.quantite, unit: l.unite })));
      }
    }
    const source: SourceDePiece = nature === "chantier" || nature === "autre" ? "photo" : "devis";
    const { ref, fiche, ids, reviewed } = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const vue = vueDeLaFiche(ref, fiche, { purchase: reviewed.purchase }, ids);
    const origines = await this.discussion.origines(tenant.companyId, ready.takeoff.id);
    const vide: FusionDePiece = { modifications: [], ajoutees: [], completees: [], identiques: 0, conflits: [], nonRangees: [] };
    const fusion = piece ? fusionnerLaPiece(ref, fiche, vue, piece) : vide;
    const proposees = nature === "chantier" ? proposeesDeLaPhoto(ref, vue, vus) : [];
    const nouveaux: DouteDeConflit[] = [...fusion.conflits.map((c) => douteDuConflit(c, source, origines[c.cle]?.source === "main")), ...(proposees.length > 0 ? [douteDesProposees(proposees)] : [])];
    // Les conflits d'une pièce d'avant, encore sans réponse, gardent leur tour ; ceux-ci suivent.
    const file_ = [...conflitsEnFile(fiche.donnees), ...nouveaux];
    const lue =
      dejaLue ? "Ce devis est déjà dans ta fiche : je n'ai rien changé."
      : nature === "autre" ? "Je ne vois rien d'utile pour ta liste sur cette photo. Envoie une photo du chantier, d'un devis ou d'une liste."
      : nature === "chantier" ? (proposees.length > 0 ? "" : "Photo lue : ce que j'y vois est déjà dans ta fiche, je n'ai rien changé. Une photo ne mesure rien : dis-moi les mesures.")
      : phraseDeLaFusion(source, fusion, !!image);
    const message = [lue, file_[0]?.question ?? ""].filter(Boolean).join(" ");
    const apres = appliquerALaFiche(ref, fiche, fusion.modifications);
    const fil = filDeLaConversation(fiche.donnees);
    const donnees: Record<string, EngineAnswer> = { ...apres.donnees, [FIL_DE_LA_CONVERSATION]: filApres(fil, `[pièce jointe : ${file.name.slice(0, 120)}]`, message, false) };
    if (file_.length > 0) {
      donnees[CONFLITS_EN_FILE] = JSON.stringify(file_);
      donnees[DOUTE_EN_ATTENTE] = JSON.stringify(file_[0]);
    }
    if (fusion.modifications.length > 0) donnees[FICHE_AVANT] = JSON.stringify({ lecture: fiche.lecture, donnees: sansConversation(fiche.donnees) });
    await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, fiche, { ...apres, donnees });
    await this.tracer(row, avant, source, [messageDuDocument(file.name, image ? "Photo ajoutée" : "Devis ajouté"), { de: "mobiiz", canal: "systeme", texte: message }]);
    return {
      ...(await this.view(row, await this.ready(tenant, row), rendu)),
      message,
      boutons: file_[0]?.boutons.map((b) => b.label) ?? [],
      annulable: fusion.modifications.length > 0,
      piece: { nom: file.name, type: image ?? "application/pdf", nature },
      ajoutees: fusion.ajoutees,
      conflits: fusion.conflits.map((c, i) => ({ libelle: c.libelle, ...(c.element ? { element: c.element } : {}), ancienne: c.ancienne, nouvelle: c.nouvelle, question: nouveaux[i]!.question, boutons: nouveaux[i]!.boutons.map((b) => b.label) })),
      proposees: proposees.map((p) => p.mots),
    };
  }

  /** Le conflit en attente tranché par l'artisan : la valeur gardée est appliquée par le code, le conflit suivant est posé. */
  private async trancherLeConflit(tenant: TenantContext, row: Row, ready: ReviewedTakeoff, doute: DouteDeConflit, choisi: DouteDeConflit["boutons"][number], rendu: Rendu) {
    const { ref, fiche, ids, reviewed } = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const vue = vueDeLaFiche(ref, fiche, { purchase: reviewed.purchase }, ids);
    const { valides } = validerModifications(ref, vue, choisi.modifications);
    const apres = appliquerALaFiche(ref, fiche, valides);
    const pourLaPiece = choisi === doute.boutons[0];
    // La file avance : le conflit tranché en sort (le premier, celui qui était posé).
    const file = conflitsEnFile(fiche.donnees).filter((d, i) => !(i === 0 || d.question === doute.question));
    const suivant = file[0] ?? null;
    const note =
      choisi.label === OUI_AJOUTE ? (valides.length > 0 ? "C'est ajouté, sans quantité : dis-moi les mesures quand tu les as." : "Je n'ai rien pu ajouter : dis-le-moi avec tes mots.")
      : choisi.label === NON_RIEN ? "D'accord, je n'ajoute rien."
      : pourLaPiece && valides.length === 0 ? `Je n'ai pas pu prendre ${doute.nouvelle} : je garde ${doute.ancienne}.`
      : `C'est noté : je garde ${pourLaPiece ? doute.nouvelle : doute.ancienne}.`;
    const message = [note, suivant?.question ?? ""].filter(Boolean).join(" ");
    const donnees: Record<string, EngineAnswer> = { ...apres.donnees };
    delete donnees[DOUTE_EN_ATTENTE];
    delete donnees[CONFLITS_EN_FILE];
    if (suivant) {
      donnees[CONFLITS_EN_FILE] = JSON.stringify(file);
      donnees[DOUTE_EN_ATTENTE] = JSON.stringify(suivant);
    }
    donnees[FIL_DE_LA_CONVERSATION] = filApres(filDeLaConversation(fiche.donnees), choisi.label, message, false);
    if (valides.length > 0) donnees[FICHE_AVANT] = JSON.stringify({ lecture: fiche.lecture, donnees: sansConversation(fiche.donnees) });
    await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, fiche, { ...apres, donnees });
    return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message, boutons: suivant?.boutons.map((b) => b.label) ?? [], annulable: valides.length > 0, ...(pourLaPiece && valides.length > 0 ? { origine: doute.source } : {}) };
  }

  /**
   * Un conflit qui attend n'est jamais perdu quand l'artisan parle d'autre chose : après son tour, si aucune autre question
   * n'est posée, la question du conflit est reposée à la fin de la réponse de Mobiiz, avec ses deux boutons.
   */
  private async reposerLeConflit<R extends { message?: string | undefined; boutons?: string[] | undefined }>(tenant: TenantContext, row: Row, r: R, rendu: Rendu): Promise<R> {
    if (!row.takeoffId) return r;
    const brut = await this.prisma.takeoff.findFirst({ where: { id: row.takeoffId, companyId: row.companyId }, select: { answers: true } });
    const answers = (brut?.answers ?? {}) as Record<string, EngineAnswer>;
    const file = conflitsEnFile(answers);
    if (file.length === 0 || typeof answers[DOUTE_EN_ATTENTE] === "string" || (r.boutons?.length ?? 0) > 0) return r;
    const { fiche } = await this.takeoffs.ficheDuQuantitatif(tenant, row.takeoffId);
    await this.takeoffs.enregistrerLaFiche(tenant, row.takeoffId, fiche, { ...fiche, donnees: { ...fiche.donnees, [DOUTE_EN_ATTENTE]: JSON.stringify(file[0]) } });
    return { ...r, ...(await this.view(row, await this.ready(tenant, row), rendu)), message: [r.message ?? "", file[0]!.question].filter(Boolean).join(" "), boutons: file[0]!.boutons.map((b) => b.label) };
  }

  /** « Annuler » la dernière phrase passée par la fiche : la fiche d'avant revient, la liste se recalcule. */
  async annulerLaFiche(tenant: TenantContext, id: string, rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    const ready = await this.ready(tenant, row);
    const { fiche } = await this.takeoffs.ficheDuQuantitatif(tenant, ready.takeoff.id);
    const brut = fiche.donnees[FICHE_AVANT];
    if (typeof brut !== "string") throw notFound("Change");
    const avant = JSON.parse(brut) as FicheDeChantier;
    const filGarde = fiche.donnees[FIL_DE_LA_CONVERSATION];
    await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, fiche, { lecture: avant.lecture, donnees: { ...sansConversation(avant.donnees), ...(filGarde !== undefined ? { [FIL_DE_LA_CONVERSATION]: filGarde } : {}) } });
    return this.view(row, await this.ready(tenant, row), rendu);
  }

  /** La dictée remise au propre (mots du métier) et si elle part au moteur. Plus de doutes mot par mot (Greg, 11 décembre 2026, V3). */
  /**
   * RÈGLE CHANGÉE (Greg, 12 décembre 2026) : avant, le code seul remettait la dictée au propre (les mots du métier au son) →
   * l'IA la récrit d'abord en mots de couvreur (« slow » = solin, « pane » = pendante, autocorrections dites), relue par le
   * code (aucun nombre qui ne soit dit) ; `parLIa` dit à l'écran que le texte part tel quel au moteur. Éteinte, hors budget,
   * sans droit ou refusée : le code seul, comme avant.
   */
  async dicteeAuPropre(tenant: TenantContext, dit: string) {
    // Un autre chantier annoncé en cours de route : ce qui précède ne part pas (Greg, 26 décembre 2026).
    const texte = cequiSuitLeRecommencement(dit) || dit;
    const ref = referentialFor(await this.tradeFor(tenant, {})) ?? referentialFor("roofing")!;
    // Greg, 13 décembre 2026 : sans IA, on le dit avant de traiter (jamais la dictée rangée en silence par le code seul).
    if (ref.trade === "roofing" && this.comprehension?.reel) {
      const cause = await this.comprehension.pourquoiPas({ companyId: tenant.companyId, userId: tenant.userId });
      if (cause) return { texte, versLeMoteur: false, parLIa: false, iaIndisponible: phraseIaIndisponible(cause), cause };
    }
    const parLIa = ref.trade === "roofing" && this.comprehension ? await this.comprehension.auPropre(texte, { companyId: tenant.companyId, userId: tenant.userId }).catch(() => null) : null;
    if (parLIa) return { texte: sansPente(parLIa) || parLIa, versLeMoteur: true, parLIa: true };
    const propre = dicteeAuPropre(ref, texte);
    return { texte: ref.trade === "roofing" ? sansPente(propre.texte) || propre.texte : propre.texte, versLeMoteur: dicteeVaAuMoteur(ref, propre.texte), parLIa: false, chantier: unChantierEstDit(ref, texte) };
  }

  async fromDictee(tenant: TenantContext, dit: string, ctx: Contexte, rendu: Rendu = {}) {
    const texte = cequiSuitLeRecommencement(dit) || dit;
    const trade = await this.tradeFor(tenant, ctx);
    // Une description de plus sur un chantier qui a déjà son quantitatif : une phrase de plus dans la même discussion.
    const deja = await this.enCours(tenant, ctx.projetId, ctx);
    if (deja) return this.dire(tenant, deja.id, texte, rendu, ctx.canal ?? "texte");
    // Greg, 13 décembre 2026 : une dictée brute que l'IA ne peut pas lire n'est jamais rangée par le code seul ; rien n'est créé.
    if (this.cerveau?.reel && !ctx.propre) {
      const cause = await this.cerveau.pourquoiPas({ companyId: tenant.companyId, userId: tenant.userId });
      if (cause) throw new DomainError("ai_unavailable", "AI unavailable for a dictation", { reason: "ia_indisponible", cause, phrase: phraseIaIndisponible(cause) });
    }
    await this.assertQuota(tenant, ctx);
    const projectId = await this.project(tenant, ctx);
    const reviewed = await this.takeoffs.fromDictee(tenant, projectId, trade, texte);
    const row = await this.prisma.quantitatif.create({
      data: { companyId: tenant.companyId, projectId, source: "lignes", takeoffId: reviewed.takeoff.id, reference: ctx.reference ?? null, apiKeyId: ctx.apiKey?.id ?? null },
    });
    // LE CERVEAU (Greg, 29 novembre 2026) : la dictée brute part à l'IA, depuis une fiche vide ; le rangement par le code
    // (ci-dessus) ne reste que si l'IA ne peut pas répondre.
    // Une dictée déjà remise au propre par l'IA (`ctx.propre`) est rangée par le code seul : même texte, même liste, sans
    // second appel (le cerveau reprend la main dès la phrase suivante).
    // La description ouvre la discussion ; tout ce qu'elle pose dans la fiche garde son canal (la voix ou le clavier).
    const canal = ctx.canal ?? "texte";
    const ouvrir = (reponse?: string) =>
      this.tracer(row, null, canal, [
        { de: "artisan", canal, texte },
        { de: "mobiiz", canal: "systeme", texte: reponse ?? "" },
      ]);
    if (this.cerveau?.actif && !ctx.propre) {
      const { fiche } = await this.takeoffs.ficheDuQuantitatif(tenant, reviewed.takeoff.id);
      const vide: FicheDeChantier = { lecture: { ...fiche.lecture, lignes: [] }, donnees: {} };
      const parLeCerveau = await this.direParLeCerveau(tenant, row, reviewed, texte, rendu, vide);
      if (parLeCerveau) {
        await ouvrir(parLeCerveau.message);
        return parLeCerveau;
      }
      if (this.cerveau.reel) throw new DomainError("ai_unavailable", "AI did not answer for a dictation", { reason: "ia_indisponible", cause: "panne", phrase: phraseIaIndisponible("panne") });
    }
    await ouvrir();
    return this.view(row, reviewed, rendu);
  }

  /**
   * Le quantitatif le plus récent d'un chantier. Une liste préparée avant la porte (ou par la démo)
   * reçoit son identifiant de quantitatif à la première lecture.
   */
  async forProject(tenant: TenantContext, projectId: string, rendu: Rendu = {}) {
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw notFound("Project");
    await this.projects.get(tenant, projectId);
    let row = await this.prisma.quantitatif.findFirst({ where: { companyId: tenant.companyId, projectId }, orderBy: { createdAt: "desc" } });
    // Le devis lu a été retiré (puis un autre déposé) : sa liste n'existe plus, le chantier repart de zéro.
    if (row && !(await this.alive(row))) row = null;
    const latest = await this.takeoffs.forProject(tenant, projectId);
    if (latest && (!row || (row.takeoffId !== latest.takeoff.id && row.documentId !== latest.takeoff.documentId))) {
      row = await this.prisma.quantitatif.create({
        data: {
          companyId: tenant.companyId,
          projectId,
          source: latest.takeoff.source,
          documentId: latest.takeoff.documentId,
          takeoffId: latest.takeoff.id,
          reference: null,
        },
      });
    }
    return row ? [await this.get(tenant, row.id, rendu)] : [];
  }

  async get(tenant: TenantContext, id: string, rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    const reviewed = await this.reviewed(tenant, row);
    if (reviewed) return this.view(row, reviewed, rendu);
    const base = this.base(row);
    const document = row.documentId ? await this.documents.get(tenant, row.documentId).then((d) => d.document, () => null) : null;
    if (document && document.status === "failed" && document.processing?.status === "failed" && document.processing.errorCode !== "read_failed") {
      return { ...base, etat: "erreur" as const, erreur: { raison: document.processing.errorCode } };
    }
    const reading = row.documentId ? await this.takeoffs.readingStateOf(tenant, row.documentId) : null;
    if (reading?.status === "failed") return { ...base, etat: "erreur" as const, erreur: { raison: reading.reason ?? "analysis_failed" } };
    // Les lignes une par une (Greg, 17 novembre 2026) : pour l'écran de l'appli seulement, ce que la lecture a déjà lu.
    const lues = rendu.ecran && reading?.status === "reading" && reading.total ? { lecture: { lignes: reading.lignes ?? [], total: reading.total } } : {};
    return { ...base, etat: "en_cours" as const, ...lues };
  }

  /**
   * Réponses : à une question (son `id`), ou une valeur du calcul réglée directement (« param:pente »,
   * « product:ardoise », « role:<ligne> »). Une valeur, « ok » pour garder une ligne telle quelle,
   * null pour « je ne sais pas ».
   */
  async answer(tenant: TenantContext, id: string, reponses: readonly { question: string; valeur: string | null; unite?: string | undefined }[], rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    // Le conflit d'une pièce jointe se tranche aussi au doigt : le libellé du bouton touché, par le chemin d'une phrase.
    const iConflit = reponses.findIndex((x) => x.question === QUESTION_CONFLIT);
    if (iConflit >= 0) {
      const tranche = reponses[iConflit]!;
      const { fiche } = await this.takeoffs.ficheDuQuantitatif(tenant, (await this.ready(tenant, row)).takeoff.id);
      const doute = douteEnAttente(fiche);
      if (!estUnConflit(doute)) throw validationFailed("No conflict is waiting", [{ path: `reponses.${iConflit}.question`, message: tranche.question }]);
      if (tranche.valeur === null || !choixDuConflit(doute, tranche.valeur)) throw validationFailed("Choose one of the two buttons", [{ path: `reponses.${iConflit}.valeur`, message: tranche.question }]);
      const r = await this.dire(tenant, id, tranche.valeur, rendu, "texte");
      reponses = reponses.filter((_, i) => i !== iConflit);
      if (reponses.length === 0) return r;
    }
    const avant = await this.avantLeGeste(row);
    // Chaque question répondue rejoint la discussion : la question en message de Mobiiz, la réponse en message de l'artisan
    // (une réponse renvoyée à l'identique n'est pas gardée deux fois). Ce qu'elle pose dans la fiche est « écrit ».
    let posees: ReviewedTakeoff | null = null;
    const r = await this.repondre(tenant, row, reponses, rendu, (x) => (posees = x));
    const ouvertes = posees ? (posees as ReviewedTakeoff).purchase.questions : [];
    const messages = messagesDesReponses(ouvertes, reponses);
    // Une réponse CHANGÉE après coup (l'artisan rouvre une de ses réponses) : sa question n'est plus ouverte ; son message
    // d'alors est récrit avec la valeur telle que la fiche la dit maintenant, jamais un message de plus.
    const changees = reponses.filter((x) => x.valeur !== null && !ouvertes.some((d) => d.key === x.question));
    if (changees.length > 0 && row.takeoffId) {
      const rangee = await this.ficheRangee(tenant, row.takeoffId).then((f) => f.rangee, () => null);
      for (const x of changees) {
        const champ = rangee ? champDeLaFiche(rangee, x.question.replace(/^engine:/, "")) : undefined;
        if (champ) messages.push({ de: "artisan", canal: "texte", texte: valeurLisible(champ), cle: `reponse:${x.question}`, seulementRecrit: true });
      }
    }
    await this.tracer(row, avant, "texte", messages);
    return r;
  }

  /** Les réponses, sans rien garder dans la discussion (le calcul ferme ainsi ce qui reste ouvert, en silence). */
  private async repondre(tenant: TenantContext, row: Row, reponses: readonly { question: string; valeur: string | null; unite?: string | undefined }[], rendu: Rendu = {}, vu?: (avant: ReviewedTakeoff) => void) {
    let reviewed = await this.ready(tenant, row);
    vu?.(reviewed);
    // « Aucune », « je ne sais pas » à la commune (Greg, 12 décembre 2026 : jamais « Chantier Aucun ») : la question reste ouverte.
    reponses = reponses.filter((r) => !(r.question.replace(/^engine:/, "") === COMMUNE_KEY && typeof r.valeur === "string" && nEstPasUneCommune(r.valeur)));
    // « Tout est bon » : les lignes gardées telles qu'écrites (ou comptées à la pièce) se confirment en une fois, avec
    // une entrée au journal par ligne, au lieu d'un recalcul par ligne.
    const together = reponses.filter((r) => {
      const d = reviewed.purchase.questions.find((x) => x.key === r.question);
      return r.valeur === "ok" && d !== undefined && !d.question && !d.key.startsWith(RATIO) && ![FORBIDDEN, AI_DOUBT, AI_ADDITION, MISSING_INFO, A_PRECISER].some((p) => d.key.startsWith(p)) && (d.primary?.action === "keep" || d.primary?.action === "pieces");
    });
    if (together.length > 1) {
      const decisions = together.map((r) => reviewed.purchase.questions.find((x) => x.key === r.question)!);
      for (const action of ["keep", "pieces"] as const) {
        const own = decisions.filter((d) => d.primary!.action === action);
        if (own.length === 0) continue;
        reviewed = await this.takeoffs.decide(tenant, reviewed.takeoff.id, { action, lineIds: own.flatMap((d) => d.lineIds), pieceLineIds: own.flatMap((d) => d.pieceLineIds ?? []) });
      }
    }
    const done = new Set(together.length > 1 ? together.map((r) => r.question) : []);
    for (const [i, envoyee] of reponses.entries()) {
      let r = envoyee;
      if (done.has(r.question)) continue;
      // Étape « Suggestions » (Greg, 17 novembre 2026) : les cases cochées, parmi celles proposées, ou « aucune ».
      // Jamais un article qui n'a pas été proposé ; une fois répondue, l'étape est close.
      if (r.question === SUGGESTIONS_KEY) {
        const proposees = new Set((reviewed.suggestions ?? []).map((o) => o.key));
        const aucune = r.valeur === null || r.valeur.trim() === SUGGESTIONS_AUCUNE;
        const cochees = aucune ? [] : [...new Set(r.valeur!.split(",").map((x) => x.trim()).filter(Boolean))];
        if (proposees.size === 0 || (!aucune && cochees.length === 0) || cochees.some((c) => !proposees.has(c))) {
          throw validationFailed("Unknown suggestion", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        }
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, SUGGESTIONS_KEY, cochees.length > 0 ? cochees.join(",") : SUGGESTIONS_AUCUNE);
        continue;
      }
      const decision = reviewed.purchase.questions.find((d) => d.key === r.question);
      // Un « C'est bon » déjà couvert par un autre (la même confirmation, posée une fois pour toutes les lignes qui la
      // portent) : rien à faire, jamais un refus.
      if (!decision && r.question.startsWith(RATIO) && r.valeur === "ok") continue;
      const q = decision?.question;
      // §47.3 : « C'est bon » sur une quantité calculée avec une règle « à vérifier ».
      // Les lignes orange de la vérification (interdits du code, doutes et ajouts du quantitatif IA) : « ok » ou « non ».
      // §48.4 : un ajout de l'IA est une suggestion (hors de la liste) : il se coche sans décision ouverte.
      if (!decision && r.question.startsWith(AI_ADDITION)) {
        if (r.valeur !== "ok" && r.valeur !== "non") throw validationFailed("This question takes « ok » or « non »", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, r.question, r.valeur);
        continue;
      }
      // §51.6 (retour du fondateur, 2026-10-12) : la question d'une ligne « à préciser » se règle dans sa fiche : un bouton,
      // « Au choix du fournisseur » (« ok ») ou ce que l'artisan écrit sous « Autre », qui part dans la précision de la ligne.
      const preciserKey = r.question.replace(/^engine:/, "");
      if (preciserKey.startsWith(A_PRECISER) && /^a-preciser:[0-9a-f-]{36}$/.test(preciserKey)) {
        const text = r.valeur?.trim() ?? null;
        if (text !== null && (text === "" || text.length > 300)) throw validationFailed("Written answer must be 1 to 300 characters", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, preciserKey, text);
        continue;
      }
      // Un doute d'orthographe (Greg, 22 novembre 2026) : « Tu as écrit "…", c'est bien … ? ». La réponse est un des mots
      // proposés, ou le mot tel qu'écrit ; elle remplace le mot dans la ligne du devis.
      const orthographeKey = r.question.replace(/^engine:/, "");
      if (orthographeKey.startsWith(ORTHOGRAPHE_KEY)) {
        const proposes = (q?.options ?? []).map((o) => o.value);
        const choisi = r.valeur?.trim() ?? "";
        if (!q || !proposes.includes(choisi)) throw validationFailed("Choose one of the proposed words", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, orthographeKey, choisi);
        continue;
      }
      // Un mot d'atelier dit sans indice (lexique couverture, Greg, 12 décembre 2026) : « Jambon : une cuvette de descente ? »,
      // « oui » l'applique, « non » laisse la ligne telle qu'écrite.
      const lexiqueKey = r.question.replace(/^engine:/, "");
      if (lexiqueKey.startsWith(LEXIQUE_KEY)) {
        // « Je ne sais pas » (valeur vide) : les mots restent tels que dits, jamais un refus (Greg, 20 décembre 2026).
        const choisi = r.valeur === null ? "non" : (r.valeur?.trim() ?? "");
        if (choisi !== "oui" && choisi !== "non") throw validationFailed("This question takes « oui » or « non »", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, lexiqueKey, choisi);
        continue;
      }
      // UN MOT INCONNU (Greg, 13 décembre 2026, point 11) : « « Rives à Noé de… » : c'est quoi ? ». « garder », « retirer », ou
      // ce que l'artisan écrit sous « Autre » ; la réponse va aussi au lexique de l'entreprise et la question ne revient plus.
      // Avant (banc vraie IA du 13 décembre 2026) : la réponse n'était pas reçue et la question revenait sans fin.
      const motKey = r.question.replace(/^engine:/, "");
      if (motKey.startsWith(MOT_INCONNU_KEY)) {
        // « Je ne sais pas » : la ligne est gardée telle que dite (avant : « Cette réponse ne passe pas », trois fois).
        const texte = r.valeur === null ? "garder" : (r.valeur?.trim() ?? "");
        if (!texte || texte.length > 200) throw validationFailed("Written answer must be 1 to 200 characters", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, motKey, texte);
        continue;
      }
      // L'apprentissage (Greg, 24 octobre 2026) : « Annuler » sur une ligne « Ajusté selon tes habitudes ».
      const habitudeKey = r.question.replace(/^engine:/, "");
      if (/^habitude:.{1,200}$/.test(habitudeKey)) {
        if (r.valeur !== "non") throw validationFailed("This question takes « non »", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, habitudeKey, "non");
        continue;
      }
      // Temps deux (§51.6) : l'unité d'une ligne qui n'en a pas (un bouton, ou l'unité écrite sous « Autre »).
      const uniteKey = r.question.replace(/^engine:/, "");
      if (uniteKey.startsWith(UNITE_KEY)) {
        const text = r.valeur?.trim() ?? null;
        if (text !== null && (text === "" || text.length > 20)) throw validationFailed("Unit must be 1 to 20 characters", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, uniteKey, text);
        continue;
      }
      if (decision && [FORBIDDEN, AI_DOUBT, AI_ADDITION, MISSING_INFO, A_PRECISER].some((p) => decision.key.startsWith(p))) {
        if (r.valeur !== "ok" && r.valeur !== "non") throw validationFailed("This question takes « ok » or « non »", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, decision.key, r.valeur);
        continue;
      }
      // AVERTIR SANS IMPOSER (Greg, 13 décembre 2026) : le « J'ai compris » d'une alerte de la ligne (pente faible pour ce
      // format) ne règle qu'elle ; la ligne doit porter cette alerte.
      if (r.question.startsWith("alerte:")) {
        const cle = r.question.slice("alerte:".length);
        if (r.valeur !== "ok" || !reviewed.purchase.toBuy.some((b) => b.key === cle && b.alerte)) throw validationFailed("Unknown alert", [{ path: `reponses.${i}.question`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, r.question, "ok");
        continue;
      }
      if (decision && decision.key.startsWith(RATIO)) {
        if (r.valeur !== "ok") throw validationFailed("This question takes « ok »", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, decision.key, "ok");
        continue;
      }
      if (decision && !q) {
        if (r.valeur !== "ok" || !decision.primary || (decision.primary.action !== "keep" && decision.primary.action !== "pieces")) {
          throw validationFailed("This question takes « ok »", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        }
        reviewed = await this.takeoffs.decide(tenant, reviewed.takeoff.id, { action: decision.primary.action, lineIds: decision.lineIds, pieceLineIds: decision.pieceLineIds ?? [] });
        continue;
      }
      const key = q?.key ?? r.question.replace(/^engine:/, "");
      // Un bouton envoyé par son libellé ou par le mot du modèle (« bandeau ») vaut la valeur de son option (« 2 »).
      const option = r.valeur === null ? undefined : (q?.options ?? []).find((o) => o.value !== r.valeur && (normalizeText(o.label) === normalizeText(r.valeur!) || normalizeText(o.label).split(" ").includes(normalizeText(r.valeur!))));
      if (option) r = { ...r, valeur: option.value };
      if (!/^(?:product:[a-z0-9_]{1,40}|param:[a-z0-9_]{1,40}(?:@[a-z0-9_-]{1,60})?|(?:role|precise):[0-9a-f-]{36}|comptoir:[0-9a-f-]{36}:\d{1,2}|fiche:[a-z0-9_]{1,60}|chantier:commune|chantier:exposition|rouleau:[\w:#.-]{1,120})$/.test(key)) throw validationFailed("Unknown question", [{ path: `reponses.${i}.question`, message: r.question }]);
      // HYPOTHÈSE = QUESTION (Greg, 5 décembre 2026) : « Oui, 1 × 1 m » ou « 1,2 × 0,8 » écrit sous « Non, je donne les
      // dimensions » : le périmètre, la largeur et la profondeur, d'un coup (jamais une relecture par l'IA pour un rectangle).
      const rectangle = key.startsWith("param:") ? reponsesDuRectangle(donneeDeLaFiche(reviewed.takeoff.trade, key), r.valeur) : null;
      if (rectangle) {
        for (const [cle, v] of Object.entries(rectangle)) reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, cle === key.replace(/^param:/, "").split("@")[0] ? key : `param:${cle}`, { value: v, unit: "m" });
        continue;
      }
      // §51.2 : une réponse écrite sous « Autre » (ni un bouton, ni un nombre) n'est jamais rangée dans une case sans être
      // relue : l'IA met la fiche à jour, règle la ou les questions qu'elle tranche, et peut en ouvrir une de plus.
      const written = r.valeur !== null && r.valeur.trim() !== "" && !/^\d+(?:[.,]\d+)?$/.test(r.valeur.trim()) && !(q?.options ?? []).some((o) => o.value === r.valeur);
      // « Autre taille » d'une fenêtre de toit (« 80 x 120 », « MK08 ») : lue par le code, sans IA (Greg, 26 décembre 2026).
      if (r.valeur !== null && /^param:taille_fenetre(?:@|$)/.test(key)) {
        const taille = tailleDeFenetreDite(r.valeur);
        if (!taille) throw validationFailed("Unknown window size", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, key, taille.valeur ? { value: taille.valeur, unit: "u" } : taille.mots);
        continue;
      }
      if (written && (key.startsWith("param:") || key.startsWith("fiche:"))) {
        if (r.valeur!.trim().length > 300) throw validationFailed("Written answer must be at most 300 characters", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        const relu = await this.takeoffs.relire(tenant, reviewed.takeoff.id, key, r.valeur!.trim());
        if (relu) {
          reviewed = relu.reviewed;
          // Une qualité qui se nomme (« Ardoise d'Angers ») que la relecture n'a rangée dans aucun bouton : le nom écrit.
          const keepName = !relu.answered.includes(key) && (q?.named || reviewed.purchase.assumptions.some((a) => a.key === key && a.named));
          if (!keepName) continue;
        } else if (key.startsWith("fiche:")) {
          reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, key, r.valeur!.trim());
          continue;
        }
      }
      if (key.startsWith("role:") && r.valeur !== "measure" && r.valeur !== "purchase") throw validationFailed("Role answer must be measure or purchase", [{ path: `reponses.${i}.valeur`, message: r.question }]);
      let value: EngineAnswer;
      // « Autre » sur une qualité qui se nomme (« Ardoise d'Angers ») : le texte écrit, tel quel dans la désignation.
      // Comme pour l'unité : une qualité qui se nomme (l'ardoise) dont la question n'est plus ouverte au moment où sa réponse
      // arrive (les réponses partent d'un coup ; une autre vient de changer l'état) reste une qualité qui se nomme, d'après
      // sa fiche. Avant (18 novembre 2026) : « Ardoise d'Angers » était refusée « Not a number » et la question reposée.
      const named = q?.named || reviewed.purchase.assumptions.some((a) => a.key === key && a.named) || donneeDeLaFiche(reviewed.takeoff.trade, key)?.named === true;
      if (r.valeur === null || !key.startsWith("param:")) value = r.valeur;
      else if (named && !/^\d+(?:[.,]\d+)?$/.test(r.valeur.trim())) {
        const text = r.valeur.trim();
        if (text === "" || text.length > 300) throw validationFailed("Written answer must be 1 to 300 characters", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        value = text;
      } else {
        // Une réponse pour tout le chantier (« param:faconnage ») vaut pour chaque pièce posée à part (« …@noue ») : même unité.
        const unit =
          (r.unite || undefined) ??
          q?.unit ??
          reviewed.purchase.assumptions.find((a) => a.key === key)?.unit ??
          reviewed.purchase.questions.find((d) => d.question?.key.startsWith(`${key}@`))?.question?.unit ??
          // Recette en ligne du 18 novembre 2026 : l'écran envoie ses réponses d'un coup. Une donnée du métier dont la
          // question n'est plus ouverte (déjà prise par un envoi précédent, ou réglée par une autre réponse) garde l'unité
          // de sa fiche : la réponse est prise, jamais refusée « sans unité » puis reposée sans fin.
          uniteDeLaFiche(reviewed.takeoff.trade, key);
        if (!unit) throw validationFailed("Missing unit", [{ path: `reponses.${i}.unite`, message: r.question }]);
        // Un bouton dit en mots (« bandeau ») pour une donnée à boutons de la fiche, même quand sa question n'est pas
        // ouverte (le code ne la pose pas) : la valeur du référentiel (« 2 »), jamais un refus.
        let lu = r.valeur.trim();
        const def = donneeDeLaFiche(reviewed.takeoff.trade, key);
        if (!/^\d+(?:[.,]\d+)?$/.test(lu) && def?.choices?.length) lu = valeurDuReferentiel(def, { label: lu, valeur: lu });
        if (!/^\d+(?:[.,]\d+)?$/.test(lu)) throw validationFailed("Not a number", [{ path: `reponses.${i}.valeur`, message: r.question }]);
        value = { value: lu.replace(",", "."), unit };
      }
      reviewed = await this.takeoffs.answer(tenant, reviewed.takeoff.id, key, value);
    }
    return this.view(row, reviewed, rendu);
  }

  /**
   * PARCOURS §48 : les réponses aux questions de comptoir (toutes d'un coup) puis le calcul. Une question laissée sans
   * réponse ne bloque rien : sa ligne sort orange ; sauf le façonnage d'une pièce de zinguerie (§49.4), obligatoire.
   * Jamais de deuxième vague de questions après.
   */
  async calculate(
    tenant: TenantContext,
    id: string,
    reponses: readonly { question: string; valeur: string | null; unite?: string | undefined }[],
    rendu: Rendu = {},
    ajouts: readonly { id: string; reponse: "oui" | "non" }[] = [],
    retraits: readonly string[] = [],
  ) {
    const row = await this.row(tenant, id);
    const obligatoires = (r: ReviewedTakeoff) => r.purchase.questions.filter((d) => d.question && isMandatoryQuestion(d.question.key));
    const avantReponses = reponses.length > 0 ? await this.ready(tenant, row) : null;
    const dejaPosees = new Set(avantReponses ? obligatoires(avantReponses).map((d) => d.question!.key) : []);
    const ouvertesAvant = new Set(avantReponses ? avantReponses.purchase.questions.flatMap((d) => (d.question ? [d.question.key] : [])) : []);
    if (reponses.length > 0) await this.answer(tenant, id, reponses);
    // §49.4 : le façonnage d'une pièce de zinguerie écrite se répond à l'écran des questions, jamais clos en silence.
    const apres = await this.ready(tenant, row);
    const mandatory = obligatoires(apres);
    if (mandatory.length > 0) {
      // Recette en ligne du 16 novembre 2026 (zinc à joint debout) : une réponse tout juste donnée peut faire naître le
      // façonnage d'une autre pièce. Ce n'est pas un refus : l'écran des questions revient avec elle, AVANT le calcul, et
      // les réponses déjà enregistrées ne se renvoient pas. Une question obligatoire déjà posée et sautée reste refusée.
      if (reponses.length > 0 && mandatory.every((d) => !dejaPosees.has(d.question!.key))) return this.view(row, apres, rendu);
      throw validationFailed("Answer the forming questions first", { reason: "faconnage_required", questions: mandatory.map((d) => d.question!.key) });
    }
    // Une case « Suggestions » cochée vaut un article écrit : SES questions se posent ensuite (Greg, 18 novembre 2026 ; faux
    // couvreur G2, 30 novembre 2026 : les clous d'ardoise cochés demandent la longueur des rives). Avant, le calcul les
    // fermait en « Je ne sais pas » et l'article disparaissait. Une seule fois : posée et laissée, elle se ferme ensuite.
    const cochees = reponses.find((r) => r.question === SUGGESTIONS_KEY && r.valeur !== null && r.valeur !== SUGGESTIONS_AUCUNE);
    if (cochees) {
      const nees = apres.purchase.questions.filter((d) => d.question && !ouvertesAvant.has(d.question.key) && !d.key.startsWith("ratio:"));
      if (nees.length > 0) return this.view(row, apres, rendu);
    }
    // Greg, 23 novembre 2026 : « Je ne sais pas » au développé mène à « Combien de feuilles ? », sans bloquer l'écran. Cette
    // question naît des réponses tout juste envoyées (« Je ne sais pas » ne part qu'au calcul) : l'écran des questions
    // revient avec elle, AVANT le calcul, comme pour le façonnage né d'une réponse. Une seule fois : posée et laissée sans
    // réponse, elle se ferme au calcul suivant (la ligne reste à préciser).
    if (reponses.some((r) => r.valeur === null)) {
      const nees = apres.purchase.questions.filter((d) => d.question && !ouvertesAvant.has(d.question.key) && donneeDeLaFiche(apres.takeoff.trade, d.question.key)?.toujoursDemandee === true);
      if (nees.length > 0) return this.view(row, apres, rendu);
    }
    // §51.2 : une réponse « Autre » relue qui ouvre une donnée manquante pose UNE question de plus, AVANT de calculer :
    // l'écran des questions revient avec elle seule à régler.
    // Une donnée manquante demandée par la lecture elle-même (§51.2) ne bloque pas : sans réponse, sa ligne sort orange avec
    // sa question (§51.6) ; seule une question ouverte APRÈS, par une relecture, ramène à l'écran des questions.
    const before = await this.ready(tenant, row);
    const own = new Set((before.takeoff.lecture?.questions ?? []).map((q) => `fiche:${q.cle}`));
    const opened = before.purchase.questions.filter((d) => d.question?.key.startsWith("fiche:") && !own.has(d.question.key));
    if (opened.length > 0) return this.view(row, before, rendu);
    // Temps deux (directive du fondateur, 2026-10-12) : quand tout est répondu, un deuxième appel relit la fiche avec les
    // réponses et peut poser UNE question de plus, avant le calcul ; une seule fois par devis.
    // Les réponses sont maintenant enregistrées au fil de la discussion : le calcul peut arriver sans en porter une seule.
    if (reponses.some((r) => r.valeur !== null) || Object.entries(before.takeoff.answers).some(([k, v]) => v !== null && v !== undefined && /^(param|product|fiche):/.test(k))) {
      const relu = await this.takeoffs.bilan(tenant, before.takeoff.id);
      if (relu?.opened) return this.view(row, relu.reviewed, rendu);
    }
    // §49.2.5 : les valeurs annoncées dans « Je pars sur ces valeurs » et gardées telles quelles sont CONFIRMÉES en lançant
    // le calcul (elles ne gardent plus leur ligne orange) ; celles que l'artisan a changées ont déjà leur réponse.
    const seen = await this.ready(tenant, row);
    const plain = (t: string) => t.toLowerCase().replace(",", ".").trim();
    const kept = seen.purchase.assumptions.flatMap((a) => {
      // Greg, 30 novembre 2026 : la zone (« bord de mer ») n'est JAMAIS confirmée en silence : elle vient de la commune du
      // chantier ; sans commune, elle reste une hypothèse « À vérifier », jamais un fait du PDF.
      if (a.key === "param:zone" || a.key === "param:situation") return [];
      // Greg, 6 décembre 2026 : une valeur tirée du chantier (taille des crochets d'après le recouvrement, `computed`) ou une
      // valeur de la région dite par une ⓘ (`shownOnly`) n'est jamais figée en réponse : elle suit la pente ou la zone quand
      // elles changent. Avant : figée au calcul, la pente changée en conversation laissait les crochets à l'ancienne taille.
      if (a.computed || a.shownOnly) return [];
      if (!a.key.startsWith("param:") || (a.choices?.length ?? 0) < 2 || a.key in seen.takeoff.answers) return [];
      const choice = a.choices!.find((c) => plain(c.label) === plain(a.value) || plain(c.value) === plain(a.value) || plain(c.label).startsWith(`${plain(a.value)} `));
      return choice && /^\d+(?:[.,]\d+)?$/.test(choice.value) ? [{ question: a.key, valeur: choice.value, unite: a.unit }] : [];
    });
    if (kept.length > 0) await this.answer(tenant, id, kept);
    for (const a of ajouts) await this.correct(tenant, id, { action: "suggestion", id: a.id, reponse: a.reponse });
    // §48.2 « liteaux, écran, voliges : déjà sur place ? » (dépose / repose) : l'article sort de la liste.
    for (const itemKey of retraits) await this.correct(tenant, id, { action: "retirer_article", id: itemKey });
    // §48.4 : PLUS AUCUNE QUESTION APRÈS LA SORTIE DE LA LISTE. Ce qui reste sans réponse est clos ici (« je ne sais pas ») :
    // la ligne sort orange ou part au fournisseur telle quelle, jamais une deuxième vague. Seule l'ambiguïté d'une ligne
    // du devis (« 6 : ardoises ou jouées ? ») ne se tranche pas à la place de l'artisan.
    for (let round = 0; round < 3; round++) {
      const open = (await this.ready(tenant, row)).purchase.questions.filter((d) => d.question && !d.question.key.startsWith("role:"));
      if (open.length === 0) break;
      let closed = 0;
      // La vitesse (Greg, 23 novembre 2026) : les « Je ne sais pas » simples (une donnée, un produit) s'écrivent d'un coup et
      // l'écran n'est recalculé qu'une fois ; avant, une fois par question. Les autres gardent leur chemin, une à une.
      const simples = open.flatMap((d) => {
        const cle = cleDeFermeture(d);
        return cle ? [{ d, cle }] : [];
      });
      if (simples.length > 0) {
        const reviewed = await this.ready(tenant, row);
        closed += await this.takeoffs.answerMany(tenant, reviewed.takeoff.id, simples.map((x) => ({ key: x.cle, value: null }))).then(() => simples.length, () => 0);
      }
      for (const d of open.filter((x) => !simples.some((y) => y.d === x))) {
        // Une question que le calcul ne sait pas clore reste telle quelle : elle ne bloque jamais le calcul.
        closed += await this.repondre(tenant, row, [{ question: d.key, valeur: null }]).then(() => 1, () => 0);
      }
      if (closed === 0) break;
    }
    const reviewed = await this.ready(tenant, row);
    await this.takeoffs.calculate(tenant, reviewed.takeoff.id);
    return this.view(row, await this.takeoffs.reviewed(tenant, reviewed.takeoff.id), rendu);
  }

  /** Corrections (§39) : changer une valeur (pente, zone, perte…), ajouter, modifier, retirer ou confirmer une ligne du devis. */
  async correct(tenant: TenantContext, id: string, correction: Correction, rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    // « Annuler » rend la fiche d'avant : ni message, ni origine « à la main » (les origines suivent la fiche rendue).
    if (correction.action === "annuler_fiche") return this.annulerLaFiche(tenant, id, rendu);
    const avant = await this.ready(tenant, row);
    const r = await this.corriger(tenant, row, avant, correction, rendu);
    // UN GESTE À LA MAIN LAISSE SA TRACE (Greg, 24 décembre 2026) : un message court dans la discussion (« Modifié à la
    // main : … »), et la donnée touchée prend l'origine « main ». Le calcul, lui, n'en dépend pas.
    const phrase = phraseDeLaCorrection(avant, correction);
    await this.tracer(row, avant.takeoff, "main", phrase ? [{ de: "artisan", canal: "main", texte: phrase }] : []);
    return r;
  }

  private async corriger(tenant: TenantContext, row: Row, reviewed: ReviewedTakeoff, correction: Correction, rendu: Rendu) {
    const id = row.id;
    const fields = (l: LigneEntree) => ({ designation: l.libelle, quantityRaw: l.quantite, unitRaw: l.unite, reference: l.reference ?? null });
    const line = (lineId: string) => {
      // Une ligne d'un autre quantitatif n'existe pas pour celui-ci.
      if (!reviewed.takeoff.lines.some((l) => l.id === lineId)) throw notFound("Line");
      return lineId;
    };
    switch (correction.action) {
      case "annuler_fiche":
        return this.annulerLaFiche(tenant, id, rendu);
      case "ajouter":
        return this.view(row, await this.takeoffs.addLine(tenant, reviewed.takeoff.id, fields(correction.ligne), { keepStatus: correction.depuisApercu === true }), rendu);
      case "preciser":
      case "retirer_article": {
        if (!reviewed.purchase.toBuy.some((b) => b.key === correction.id)) throw notFound("Line");
        const after =
          correction.action === "preciser"
            ? await this.takeoffs.answer(tenant, reviewed.takeoff.id, `precision:${correction.id}`, correction.precision)
            : await this.takeoffs.answer(tenant, reviewed.takeoff.id, `retire:${correction.id}`, "oui");
        return this.view(row, after, rendu);
      }
      case "remettre_article": {
        // Assistant (« Annuler ») : un article retiré revient, tel que le moteur le calcule ; rien d'autre ne bouge.
        if (reviewed.takeoff.answers[`retire:${correction.id}`] !== "oui") throw notFound("Line");
        return this.view(row, await this.takeoffs.answer(tenant, reviewed.takeoff.id, `retire:${correction.id}`, null), rendu);
      }
      case "chantier":
        // Assistant (points 9 et 11) : seulement ce que l'artisan dit ; vide, la donnée est retirée. Elle part dans le PDF.
        return this.view(row, await this.takeoffs.answer(tenant, reviewed.takeoff.id, `chantier:${correction.champ}`, correction.texte.trim() || null), rendu);
      case "bref": {
        // §50.7 : seule une ligne du bref montré se corrige ; vide, elle est retirée (au document comme chez le fournisseur).
        // « avec-client » : l'artisan ajoute (« oui ») ou retire (vide) le client et l'adresse du bref.
        if (correction.cle !== "avec-client" && !takeoffDto(reviewed).bref.some((l) => l.cle === correction.cle)) throw notFound("Line");
        return this.view(row, await this.takeoffs.answer(tenant, reviewed.takeoff.id, `bref:${correction.cle}`, correction.texte), rendu);
      }
      case "suggestion": {
        if (!reviewed.purchase.suggestions.some((s) => s.key === correction.id)) throw notFound("Line");
        return this.view(row, await this.takeoffs.answer(tenant, reviewed.takeoff.id, `ajout:${correction.id}`, correction.reponse), rendu);
      }
      case "modifier_ligne":
        return this.view(row, await this.takeoffs.updateLine(tenant, line(correction.id), fields(correction.ligne), { keepStatus: correction.depuisApercu === true }), rendu);
      case "retirer":
        return this.view(row, await this.takeoffs.deleteLine(tenant, line(correction.id)), rendu);
      case "confirmer":
        return this.view(row, await this.takeoffs.confirmLine(tenant, line(correction.id)), rendu);
      case "renommer":
      case "fixer_quantite": {
        // Une suggestion (§45.8) se corrige comme une ligne de la liste.
        if (!reviewed.purchase.toBuy.some((b) => b.key === correction.id) && !reviewed.purchase.suggestions.some((s) => s.key === correction.id)) throw notFound("Line");
        // Une ligne reprise du devis : c'est la ligne du devis qu'on corrige. Une ligne calculée : les mots de l'artisan passent devant.
        const direct = correction.id.startsWith("line:") ? reviewed.takeoff.lines.find((l) => l.id === correction.id.slice("line:".length)) : undefined;
        if (direct) {
          const fields = { designation: direct.designation, quantityRaw: direct.quantityRaw, unitRaw: direct.unitRaw, reference: direct.reference };
          const next = correction.action === "renommer" ? { ...fields, designation: correction.libelle } : { ...fields, quantityRaw: correction.quantite, unitRaw: correction.unite };
          return this.view(row, await this.takeoffs.updateLine(tenant, direct.id, next), rendu);
        }
        const after =
          correction.action === "renommer"
            ? await this.takeoffs.answer(tenant, reviewed.takeoff.id, `libelle:${correction.id}`, correction.libelle)
            : await this.takeoffs.answer(tenant, reviewed.takeoff.id, `quantite:${correction.id}`, { value: correction.quantite.replace(",", "."), unit: correction.unite });
        return this.view(row, after, rendu);
      }
      case "modifier": {
        // Une clé modifiable : une hypothèse en cours, ou une valeur déjà choisie (elle porte sa clé dans l'explication).
        const hyp = reviewed.purchase.assumptions.find((a) => a.key === correction.cle);
        const morceau = quantitatifView(this.base(row), reviewed)
          .lignes.flatMap((l) => l.explication.morceaux)
          .find((m) => "cle" in m && m.cle === correction.cle);
        const unit = correction.unite ?? hyp?.unit ?? (morceau && "unite" in morceau ? morceau.unite : undefined);
        if (!correction.cle.startsWith("param:") || (!hyp && !morceau) || !unit) throw validationFailed("Unknown value", [{ path: "cle", message: correction.cle }]);
        const after = await this.takeoffs.answer(tenant, reviewed.takeoff.id, correction.cle, { value: correction.valeur.replace(",", "."), unit });
        return this.view(row, after, rendu);
      }
    }
  }

  /**
   * LA DISCUSSION DU CHANTIER (Greg, 24 décembre 2026) : ses messages, du plus ancien au plus récent, pour la rouvrir telle
   * qu'elle a été laissée. Les `limite` derniers (100, 200 au plus) ; `avant` : ceux d'avant ce message.
   */
  async laDiscussion(tenant: TenantContext, id: string, options: { limite?: number | undefined; avant?: string | undefined } = {}) {
    const row = await this.row(tenant, id);
    return this.discussion.lire(row, { limite: options.limite, avant: options.avant });
  }

  /**
   * LA FICHE CHANTIER STRUCTURÉE (Greg, 24 décembre 2026) : ce que Mobiiz a compris, rangé par rubriques du métier, avec
   * l'origine de chaque donnée et ce qui manque encore. Une lecture seule : rien n'est calculé de plus que la liste.
   */
  async laFiche(tenant: TenantContext, id: string) {
    const row = await this.row(tenant, id);
    const ready = await this.ready(tenant, row);
    return (await this.ficheRangee(tenant, ready.takeoff.id)).rangee;
  }

  private async ficheRangee(tenant: TenantContext, takeoffId: string) {
    const f = await this.takeoffs.ficheDuQuantitatif(tenant, takeoffId);
    const vue = vueDeLaFiche(f.ref, f.fiche, { purchase: f.reviewed.purchase }, f.ids);
    const origines = await this.discussion.origines(tenant.companyId, takeoffId);
    // Un quantitatif d'avant les origines : ce qui vient d'un devis déposé est « lu sur le devis », le reste « écrit ».
    const rangee = ficheStructuree(f.ref, f.fiche, { ecran: { purchase: f.reviewed.purchase }, ids: f.ids, origines, origineDesElementsLus: f.takeoff.documentId ? "devis" : "texte" });
    return { ...f, vue, rangee };
  }

  /**
   * UN CHAMP DE LA FICHE MODIFIÉ À LA MAIN (Greg, 24 décembre 2026 : « tout se modifie en un geste ») : la valeur passe par
   * LE MÊME CHEMIN qu'une correction dite (`validerModifications`, puis `appliquerALaFiche`), jamais un second chemin vers
   * le moteur ; la liste est recalculée en entier, la donnée prend l'origine « main » et la discussion garde « Modifié à la
   * main : … ». `valeur` nulle : la donnée (ou l'élément) est retirée de la fiche.
   */
  async modifierLaFiche(tenant: TenantContext, id: string, cle: string, valeur: string | null, rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    const ready = await this.ready(tenant, row);
    const { ref, fiche, vue, rangee } = await this.ficheRangee(tenant, ready.takeoff.id);
    const champ = champDeLaFiche(rangee, cle);
    const refuse = (message: string) => validationFailed("Value refused", [{ path: "valeur", message }]);
    const dite = valeur === null ? null : valeur.trim().replace(/^(\d+),(\d+)$/, "$1.$2");
    if (dite === "") throw refuse("empty");
    if (champ && !champ.modifiable) throw refuse("read_only");
    let apres: FicheDeChantier;
    if (cle === "chantier:commune") {
      if (dite === null || nEstPasUneCommune(dite)) throw refuse("commune");
      apres = { ...fiche, donnees: { ...fiche.donnees, [COMMUNE_KEY]: dite.slice(0, 120) } };
    } else if (dite === null && /^param:/.test(cle)) {
      // Retirer une donnée dite : elle redevient une valeur par défaut, ou une question (jamais « Je ne sais pas »).
      if (!champ || !(cle in fiche.donnees)) throw notFound("Field");
      apres = { ...fiche, donnees: Object.fromEntries(Object.entries(fiche.donnees).filter(([k]) => k !== cle)) };
    } else {
      const connu = champ !== undefined || vue.donnees.some((d) => d.cle === cle);
      const modification = connu ? modificationDuChamp(cle, dite) : null;
      if (!connu) throw notFound("Field");
      if (!modification) throw refuse("unsupported");
      const { valides, refusees } = validerModifications(ref, vue, [modification]);
      if (refusees.length > 0 || valides.length === 0) throw refuse(dite ?? "null");
      apres = appliquerALaFiche(ref, fiche, valides);
    }
    // « Annuler la dernière modification » vaut aussi pour un champ modifié à la main (une seule étape, comme une phrase).
    const suite = { ...apres, donnees: { ...apres.donnees, [FICHE_AVANT]: JSON.stringify({ lecture: fiche.lecture, donnees: sansConversation(fiche.donnees) }) } };
    await this.takeoffs.enregistrerLaFiche(tenant, ready.takeoff.id, fiche, suite);
    const apresRangee = (await this.ficheRangee(tenant, ready.takeoff.id)).rangee;
    const message = phraseALaMain(champ, champDeLaFiche(apresRangee, cle));
    await this.tracer(row, ready.takeoff, "main", [{ de: "artisan", canal: "main", texte: message }]);
    return { ...(await this.view(row, await this.ready(tenant, row), rendu)), message, annulable: true };
  }

  /** L'artisan valide la liste : elle peut partir chez les fournisseurs (demande de prix). */
  async validate(tenant: TenantContext, id: string, rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    const reviewed = await this.ready(tenant, row);
    return this.view(row, await this.takeoffs.validate(tenant, reviewed.takeoff.id), rendu);
  }

  /** Rouvrir une liste validée pour la corriger. */
  async reopen(tenant: TenantContext, id: string, rendu: Rendu = {}) {
    const row = await this.row(tenant, id);
    const reviewed = await this.ready(tenant, row);
    return this.view(row, await this.takeoffs.reopen(tenant, reviewed.takeoff.id), rendu);
  }

  private async project(tenant: TenantContext, ctx: Contexte): Promise<string> {
    assertCanWrite(tenant);
    const id = await this.projectId(tenant, ctx);
    if (ctx.infos !== undefined) await this.projects.update(tenant, id, { siteNotes: ctx.infos });
    return id;
  }

  private async projectId(tenant: TenantContext, ctx: Contexte): Promise<string> {
    if (ctx.projetId) {
      const project = await this.projects.get(tenant, ctx.projetId).catch(() => null);
      if (!project) throw notFound("Project");
      return project.id;
    }
    // Un quantitatif sans chantier en crée un.
    // Point 7 (28 octobre 2026) : « Liste du 28 octobre », jamais « Devis du 2026-10-28 ».
    const project = await this.projects.create(tenant, { name: ctx.reference?.trim() || nomDeListe(new Date()), address: ctx.adresse ?? null });
    return project.id;
  }

  /** La fiche enregistrée avant un geste (lue sans calcul), pour dire ensuite ce que le geste a posé ; nul : pas encore de fiche. */
  private async avantLeGeste(row: Row): Promise<FicheEnregistree | null> {
    if (!row.takeoffId) return null;
    const t = await this.prisma.takeoff.findFirst({
      where: { id: row.takeoffId, companyId: row.companyId },
      select: { answers: true, lecture: true, lines: { select: { id: true, designation: true, quantityRaw: true, unitRaw: true, origin: true }, orderBy: { position: "asc" } } },
    });
    return t ? { lecture: (t.lecture as unknown as FicheEnregistree["lecture"]) ?? null, answers: (t.answers ?? {}) as FicheEnregistree["answers"], lines: t.lines } : null;
  }

  /**
   * Après un geste : ses messages rejoignent la discussion, et chaque donnée qu'il a posée ou changée dans la fiche prend sa
   * source. Une trace qui échoue ne fait jamais échouer le geste (la liste est déjà enregistrée).
   */
  private async tracer(row: Row, avant: FicheEnregistree | null, source: OrigineDeChamp, messages: readonly MessageANoter[]): Promise<void> {
    try {
      // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : avant, seuls un dépôt ou un envoi changeaient la date du chantier → chaque
      // geste compte : « Récents » et « Reprendre » montrent vraiment le dernier quantitatif travaillé.
      await this.prisma.project.updateMany({ where: { id: row.projectId, companyId: row.companyId }, data: { lastActivityAt: new Date() } });
      await this.discussion.noter(row, messages);
      const takeoffId = row.takeoffId ?? (await this.prisma.quantitatif.findFirst({ where: { id: row.id, companyId: row.companyId }, select: { takeoffId: true } }))?.takeoffId;
      if (takeoffId) await this.discussion.suivreLesOrigines(row.companyId, takeoffId, avant, source);
    } catch (error) {
      console.error("discussion du chantier : trace non gardée", error);
    }
  }

  private async row(tenant: TenantContext, id: string): Promise<Row> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Quantitatif");
    const row = await this.prisma.quantitatif.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!row) throw notFound("Quantitatif");
    return row;
  }

  private async ready(tenant: TenantContext, row: Row): Promise<ReviewedTakeoff> {
    const reviewed = await this.reviewed(tenant, row);
    if (!reviewed) throw new DomainError("conflict", "Quantitatif not ready", { etat: "en_cours" });
    return reviewed;
  }

  private async reviewed(tenant: TenantContext, row: Row): Promise<ReviewedTakeoff | null> {
    if (row.takeoffId) return this.takeoffs.reviewed(tenant, row.takeoffId);
    if (!row.documentId) return null;
    const reviewed = await this.takeoffs.forDocument(tenant, row.documentId);
    if (reviewed) await this.prisma.quantitatif.update({ where: { id: row.id }, data: { takeoffId: reviewed.takeoff.id } });
    return reviewed;
  }

  private async alive(row: Row): Promise<boolean> {
    if (row.takeoffId) return (await this.prisma.takeoff.count({ where: { id: row.takeoffId } })) > 0;
    if (row.documentId) return (await this.prisma.document.count({ where: { id: row.documentId } })) > 0;
    return true;
  }

  private base(row: Row) {
    return { id: row.id, reference: row.reference, projetId: row.projectId, source: row.source === "lignes" ? ("lignes" as const) : ("pdf" as const) };
  }

  private async view(row: Row, reviewed: ReviewedTakeoff, rendu: Rendu) {
    // Les infos chantier (note, croquis) voyagent avec le quantitatif : l'artisan voit ce qui a servi au calcul.
    const [project, croquis] = await Promise.all([
      this.prisma.project.findFirst({ where: { id: row.projectId, companyId: row.companyId }, select: { siteNotes: true, name: true } }),
      this.prisma.document.findMany({ where: { projectId: row.projectId, companyId: row.companyId, purpose: "sketch" }, select: { id: true, originalName: true, itemKey: true, note: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    ]);
    // LA COMMUNE DANS LE TITRE (Greg, 5 décembre 2026) : « Chantier Paimpol (22500) », jamais « Liste du 5 décembre », dès que la
    // commune est dite (dictée, réponse) ; un nom choisi par l'artisan n'est jamais touché. Check UX, point 12 (Greg, 8 décembre
    // 2026) : « Nouveau chantier » aussi (un devis déposé sans adresse lisible), jamais le nom du client (RGPD).
    const commune = reviewed.takeoff.answers[COMMUNE_KEY];
    const communeDite = typeof commune === "string" && commune.trim() && !nEstPasUneCommune(commune) ? commune.trim() : null;
    if (project && communeDite && (/^(?:Liste|Chantier) du (?:\d|1er)/.test(project.name) || project.name === NEW_PROJECT_NAME || project.name === nomDApresLeContenu(reviewed.takeoff.lines.map((l) => l.designation)))) {
      await this.prisma.project.updateMany({ where: { id: row.projectId, companyId: row.companyId }, data: { name: `Chantier ${communeDite}`.slice(0, 120) } });
    } else if (project && !communeDite && /^Liste du /.test(project.name) && reviewed.takeoff.lecture?.lignes.some((l) => l.dite)) {
      // SANS COMMUNE (Greg, 12 décembre 2026) : jamais « Chantier Aucun » ; le chantier dicté se nomme d'après son contenu
      // (« Couverture zinc joint debout 1 pan ») en attendant la commune, demandée dans la discussion avant l'envoi.
      const nom = nomDApresLeContenu(reviewed.takeoff.lines.map((l) => l.designation));
      if (nom) await this.prisma.project.updateMany({ where: { id: row.projectId, companyId: row.companyId }, data: { name: nom.slice(0, 120) } });
    }
    // LE CONFLIT EN ATTENTE (pièce jointe) : sa question et ses deux boutons, pour rouvrir la discussion telle quelle.
    const enFile = conflitsEnFile(reviewed.takeoff.answers);
    const pose = douteEnAttente({ lecture: null as never, donnees: reviewed.takeoff.answers });
    const conflit = estUnConflit(pose) ? { conflit: { question: pose.question, boutons: pose.boutons.map((b) => b.label), restants: Math.max(0, enFile.length - 1) } } : {};
    // LA VERSION DE LA LISTE (Greg, 24 décembre 2026) : 1 jusqu'au premier envoi ; après un envoi, tout changement ouvre la
    // suivante, avec l'écart calculé par le code entre la liste envoyée (figée avec la demande) et la liste du moment.
    const demandes = await this.prisma.priceRequest.findMany({ where: { companyId: row.companyId, takeoffId: reviewed.takeoff.id }, select: { takeoffId: true, packet: true, recipients: { select: { status: true, sentAt: true, supplierId: true } } } });
    const version = etatDeVersion(envoisDeVersion(demandes, reviewed.takeoff.id), demandes.length > 0 ? lignesDeVersion(reviewed) : []);
    return {
      ...quantitatifView(this.base(row), reviewed),
      ...conflit,
      version: { ...version, changements: version.changements.map((c) => ({ type: c.type, libelle: c.libelle, ...(c.avant ? { avant: c.avant } : {}), ...(c.apres ? { apres: c.apres } : {}) })) },
      // Parcours §48 : questions de comptoir (avant le calcul), calcul en cours (appel IA n° 2), ou liste prête.
      phase: this.takeoffs.phaseOf(reviewed.takeoff),
      // Un croquis du chantier, ou celui d'un article (« article » : la clé de la ligne de la liste, avec la précision de l'artisan).
      infos: { texte: project?.siteNotes ?? null, croquis: croquis.map((c) => ({ id: c.id, nom: c.originalName, ...(c.itemKey ? { article: c.itemKey, commentaire: c.note } : {}) })) },
      ...(rendu.ecran ? { ecran: takeoffDto(reviewed) } : {}),
    };
  }

  /** Infos chantier facultatives : la note, remplacée telle que tapée (null pour l'effacer). */
  async setNotes(tenant: TenantContext, projectId: string, texte: string | null) {
    await this.projects.get(tenant, projectId);
    await this.projects.update(tenant, projectId, { siteNotes: texte });
  }

  /**
   * Un croquis (photo, PDF) avec son commentaire : la photo est gardée telle quelle, jamais lue par l'IA
   * (docs/infos-chantier-facultatives.md) ; le commentaire rejoint la note, précédé de « Croquis : ».
   */
  async addSketch(tenant: TenantContext, projectId: string, file: { name: string; bytes: Uint8Array }, commentaire: string | undefined, article?: string) {
    const project = await this.projects.get(tenant, projectId);
    // Le croquis d'un article (dimensions d'une couvertine…) reste à sa ligne : sa précision ne devient jamais une
    // mesure du chantier (« dév. 330 » sur une couvertine ne règle pas le développé de toutes les bandes).
    if (article) {
      const doc = await this.documents.storeSketch(tenant, projectId, { fileName: file.name, bytes: file.bytes, itemKey: article, note: commentaire ?? null });
      return { id: doc.id, nom: doc.originalName, article, commentaire: commentaire?.trim() || null };
    }
    const doc = await this.documents.storeSketch(tenant, projectId, { fileName: file.name, bytes: file.bytes });
    const line = commentaire?.trim() ? `Croquis (${doc.originalName}) : ${commentaire.trim()}` : null;
    if (line) await this.projects.update(tenant, projectId, { siteNotes: [project.siteNotes?.trim(), line].filter(Boolean).join("\n") });
    return { id: doc.id, nom: doc.originalName };
  }
}

/** L'unité qu'une donnée (« param:nb_descentes », « param:faconnage@noue ») porte dans la fiche de son métier, ou d'un autre. */
function donneeDeLaFiche(trade: string, key: string) {
  const name = key.replace(/^param:/, "").split("@")[0]!;
  const own = referentialFor(trade);
  return [...(own ? [own] : []), ...REFERENTIALS].flatMap((r) => r.workItems.flatMap((w) => w.params)).find((d) => d.key === name);
}
function uniteDeLaFiche(trade: string, key: string): string | undefined {
  return donneeDeLaFiche(trade, key)?.unit || undefined;
}

/**
 * La clé sous laquelle `answer` enregistrerait « Je ne sais pas » (`valeur: null`) pour cette question, quand c'est une réponse
 * simple (une donnée, un produit, une précision, une unité) ; `null` pour tout le reste (doutes, ratios, orthographe,
 * habitudes, lignes « ok / non »), qui garde son chemin. Même règle que `answer`, branche par branche.
 */
function cleDeFermeture(d: { key: string; question?: { key: string } | null }): string | null {
  const k = d.key.replace(/^engine:/, "");
  if (k.startsWith(A_PRECISER) && /^a-preciser:[0-9a-f-]{36}$/.test(k)) return k;
  if (k.startsWith(ORTHOGRAPHE_KEY) || k.startsWith(LEXIQUE_KEY) || k.startsWith(MOT_INCONNU_KEY) || /^habitude:/.test(k) || k === SUGGESTIONS_KEY) return null;
  if (k.startsWith(UNITE_KEY)) return k;
  if ([FORBIDDEN, AI_DOUBT, AI_ADDITION, MISSING_INFO, A_PRECISER, RATIO].some((p) => d.key.startsWith(p))) return null;
  if (!d.question) return null;
  const key = d.question.key;
  return /^(?:product:[a-z0-9_]{1,40}|param:[a-z0-9_]{1,40}(?:@[a-z0-9_-]{1,60})?|precise:[0-9a-f-]{36}|comptoir:[0-9a-f-]{36}:\d{1,2}|fiche:[a-z0-9_]{1,60})$/.test(key) ? key : null;
}

/**
 * Ce que la discussion garde d'un geste à la main sur la liste, en une ligne courte (Greg, 24 décembre 2026). `null` : un
 * geste qui ne change rien à dire (une suggestion refusée).
 */
function phraseDeLaCorrection(avant: ReviewedTakeoff, c: Correction): string | null {
  const ecrit = (l: LigneEntree) => [l.quantite, l.unite, l.libelle].filter(Boolean).join(" ");
  const ligne = (id: string) => avant.takeoff.lines.find((l) => l.id === id);
  const article = (id: string) => avant.purchase.toBuy.find((b) => b.key === id)?.label ?? avant.purchase.suggestions.find((s) => s.key === id)?.label ?? ligne(id.replace(/^line:/, ""))?.designation ?? "un article";
  switch (c.action) {
    case "annuler_fiche":
      return null;
    case "ajouter":
      return `Ajouté à la main : ${ecrit(c.ligne)}`;
    case "modifier_ligne":
      return `Modifié à la main : ${ligne(c.id)?.designation ?? "une ligne"} → ${ecrit(c.ligne)}`;
    case "retirer":
      return `Retiré à la main : ${ligne(c.id)?.designation ?? "une ligne"}`;
    case "confirmer":
      return `Validé à la main : ${ligne(c.id)?.designation ?? "une ligne"}`;
    case "renommer":
      return `Renommé à la main : ${article(c.id)} → ${c.libelle}`;
    case "fixer_quantite":
      return `Modifié à la main : ${article(c.id)}, ${c.quantite} ${c.unite}`;
    case "preciser":
      return `Précisé à la main : ${article(c.id)}, ${c.precision}`;
    case "retirer_article":
      return `Retiré à la main : ${article(c.id)}`;
    case "remettre_article":
      return "Remis à la main : un article retiré";
    case "chantier":
      return c.texte.trim() ? `Modifié à la main : ${c.champ === "adresse" ? "Adresse du chantier" : "Livraison"}, ${c.texte.trim()}` : `Retiré à la main : ${c.champ === "adresse" ? "l'adresse du chantier" : "la livraison"}`;
    case "bref":
      return "Modifié à la main : le chantier en bref";
    case "suggestion":
      return c.reponse === "oui" ? `Ajouté à la main : ${article(c.id)}` : null;
    case "modifier": {
      const hyp = avant.purchase.assumptions.find((a) => a.key === c.cle);
      return `Modifié à la main : ${hyp?.label ?? c.cle.replace(/^param:/, "").replace(/@.*$/, "").replace(/_/g, " ")}, ${c.valeur}${c.unite && c.unite !== "u" ? ` ${c.unite}` : ""}`;
    }
  }
}

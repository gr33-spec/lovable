import {
  emailJetable,
  equivalentLisible,
  PHRASE_GROUPE_FERME,
  departementDeLArtisan,
  departementDuLieu,
  PHRASE_EMAIL_JETABLE,
  PHRASE_QUANTITE_INHABITUELLE,
  quantiteInhabituelle,
  telephoneMasque,
  type VerdictQuantite,
  CASE_PLUSIEURS_LIGNES,
  CASE_UNE_LIGNE,
  classerLigneV1,
  cleProduitV1,
  codePostalDe,
  departement as departementConnu,
  identiteAConfirmer,
  estLotV1,
  lotsComprisV1,
  HABILITATIONS_V1,
  LIBELLES_STATUT_V1,
  manquantesV1,
  lotOuvertV1,
  libelleLot,
  METIER_DU_LOT_V1,
  LIBELLES_METIERS_CATALOGUE,
  type MetiersOuverts,
  completerV1,
  aPreciserPlusTardV1,
  MOTIFS_V1,
  nomProduitV1,
  peutBesoinV1,
  peutCircuit,
  phraseAPreciser,
  PHRASE_BESOIN_IDENTIQUE,
  PHRASE_MODIFICATION_TRANSMISE,
  PHRASE_RETRAIT_TRANSMIS,
  phrasesVolumesV1,
  produitV1,
  PRODUITS_V1,
  quantiteAvecConversion,
  quantiteLisible,
  volumeArrondi,
  RAISONS_NE_CONVIENT_PAS,
  statutAfficheV1,
  transitionV1,
  volumesV1,
  verdictQuantiteGroupe,
  SEUIL_ENTREPRISES_VOLUMES,
  type AffichageV1,
  type EtatAchatV1,
  type EtatBesoinV1,
  type LotV1,
  type MotifV1,
  type ProduitV1,
  referencesDuBesoin,
  referencesPossibles,
  DEPARTEMENTS_GROUPE_BIENTOT,
  LIBELLES_ETAPE_GROUPE,
  PHRASE_RETIRE_DU_GROUPE,
  articleCourt,
  etapeDuGroupe,
  ligneOuvertBientot,
  nomDuDepartement,
  phraseAjoute,
  phraseBientotDans,
  phraseManque,
  phraseParticipants,
  questionDeFin,
  reboursEnvoi,
  dateEnvoi,
  titreDuGroupe,
  unArtisanDuMetier,
  type EtapeGroupe,
  chantierDe,
} from "@baticlair/domain";
import { cleVerrouCircuit, faitsDesLignes } from "../../../platform/cycle/lignes.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { lireLesArtisansReels } from "./artisans-distincts.js";
import type { SessionsGroupeesService } from "./sessions-groupees.service.js";
import type { CodeSmsService } from "./code-sms.service.js";
import type { OuvertureGroupeService } from "./ouverture-groupe.service.js";

/** Ce dont le service a besoin hors de son module : les lignes d'une liste (clé, désignation, quantité, unité). */
export interface PortsAchatsV1 {
  /** L'entreprise a-t-elle un abonnement payé en cours (Pro ou Pro Max) ? Absent : tout est ouvert (abonnement éteint). */
  abonne?(companyId: string): Promise<boolean>;
  lignesDeListe(tenant: TenantContext, projectId: string): Promise<{ nom: string; lignes: { key: string; designation: string; quantite: number | null; unite: string; aRegler: boolean }[] }>;
  /** L'observatoire des prix (Greg, 21 novembre 2026) : l'offre (prix proposé) puis la commande (prix commandé), sans nom. */
  observatoire?: { enregistrer(e: { type: "groupe"; sourceId: string; departement: string | null; statut: "propose" | "commande"; lignes: { designation: string; unite: string; quantite: number | null; prixHt: number }[] }): Promise<number> };
  /** L'annuaire des communes (25 décembre 2026) : un code postal écrit seul est complété quand il n'a qu'une commune. */
  communes?(codePostal: string): Promise<{ nom: string; codePostal: string }[]>;
}

export interface BesoinSaisi {
  type: string;
  attributs: Record<string, string>;
  quantite: number;
  unite: string;
  parUnite: number | null;
  conversionConfirmee: boolean;
  reception: "livraison" | "retrait";
  lieu: string;
  contraintes: string | null;
  dateBesoin: Date;
  /** Rejoindre cet achat (compatible) ; absent : en ouvrir un, seulement s'il n'y en a aucun de compatible. */
  achatId: string | null;
  clotureAttendue?: string | null;
  projectId: string | null;
  articleKey: string | null;
  /** « Quantité inhabituelle : c'est bien ça ? » cochée (Greg, 18 décembre 2026). */
  quantiteInhabituelleConfirmee?: boolean;
}

type Tx = Parameters<Extract<Parameters<PrismaService["$transaction"]>[0], (...a: never[]) => unknown>>[0];
type Db = Tx | PrismaService;
const violationUnique = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
type AchatRow = Awaited<ReturnType<PrismaService["achatGroupeV1"]["findFirstOrThrow"]>>;
type BesoinRow = Awaited<ReturnType<PrismaService["besoinGroupeV1"]["findFirstOrThrow"]>>;

const n = (d: { toString(): string } | number | null | undefined) => (d === null || d === undefined ? null : Number(d));
const jourIso = (d: Date) => d.toISOString().slice(0, 10);
const conflit = (reason: string, message: string, extra: Record<string, unknown> = {}) => new DomainError("conflict", message, { reason, message, ...extra });

/** Un produit hors du catalogue des sessions de son département (Greg, 29 novembre 2026 : catalogue réglé dans l'admin). */
const PHRASE_HORS_CATALOGUE = "Ce produit n'est pas encore au catalogue des achats groupés de ton département : il reste dans ton quantitatif.";


/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026, V5.2 validée). Un achat = un produit précis (clé stricte), le département de
 * l'entreprise, un mode de réception, une période. Isolation : chaque lecture et chaque geste d'un besoin passent par
 * `companyId` ; les autres entreprises ne voient que des totaux (rien sous 5 entreprises), jamais un lieu, un nom ni une
 * quantité individuelle. RÈGLE CHANGÉE le 14 novembre 2026 (Greg, recette n° 2) : à l'offre, l'artisan décide, « Commander à
 * ce prix » (son bon de commande part au fournisseur) ou « Non merci ». Avant : aucune commande, aucune acceptation.
 */
export class AchatsGroupesV1Service {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ports: PortsAchatsV1,
    private readonly email: TransactionalEmailSender,
    private readonly options: { actif: boolean; webAppUrl: string; env: string; /** Lot C : les métiers utilisables (l'interrupteur de l'admin depuis le 8 décembre 2026). */ metiersOuverts?: MetiersOuverts | (() => MetiersOuverts); /** Le lien « Ne plus recevoir ces e-mails » de l'artisan (25 décembre 2026). */ lienStop?: (companyId: string) => string },
    private readonly now: () => Date = () => new Date(),
    /** Les sessions (29 novembre 2026) : seul le catalogue actif de l'admin se groupe (l'ancien parcours libre est supprimé). */
    private readonly sessions: SessionsGroupeesService | null = null,
  ) {}

  private alerte: (message: string) => void = () => undefined;
  brancherAlerte(f: (message: string) => void): void {
    this.alerte = f;
  }

  /* ------------------------------------------------------------- sécurité du groupé (Greg, 18 décembre 2026) */

  private codeSms: CodeSmsService | null = null;
  private alerteSurveillance: (message: string) => void = () => undefined;
  brancherSecurite(codeSms: CodeSmsService, alerte: (message: string) => void): void {
    this.codeSms = codeSms;
    this.alerteSurveillance = alerte;
  }

  /** Le groupé s'ouvre département par département (Greg, 26 décembre 2026) ; sans lui (tests anciens), tout est ouvert. */
  private ouverture?: OuvertureGroupeService;
  brancherOuverture(o: OuvertureGroupeService): void {
    this.ouverture = o;
  }

  private async zoneOuverte(code: string | null | undefined): Promise<boolean> {
    return this.ouverture ? this.ouverture.estOuvert(code) : true;
  }

  /** Le code SMS de validation d'une publication. */
  async envoyerCodeSms(tenant: TenantContext) {
    this.exigerActif();
    assertCanWrite(tenant);
    if (!this.codeSms) throw validationFailed("SMS unavailable", { reason: "sms_indisponible" });
    return this.codeSms.envoyer(tenant, "groupe");
  }

  /** Changer de numéro : le code part au NOUVEAU numéro ; validé, il devient le portable de l'entreprise. */
  async codeNouveauNumero(tenant: TenantContext, telephone: string) {
    assertCanWrite(tenant);
    if (!this.codeSms) throw validationFailed("SMS unavailable", { reason: "sms_indisponible" });
    return this.codeSms.envoyer(tenant, "telephone", telephone);
  }

  async validerNouveauNumero(tenant: TenantContext, code: string) {
    assertCanWrite(tenant);
    if (!this.codeSms) throw validationFailed("SMS unavailable", { reason: "sms_indisponible" });
    const t = await this.codeSms.verifier(tenant, "telephone", code);
    return { telephone: `0${t.slice(3)}`.replace(/(\d{2})(?=\d)/g, "$1 "), verifie: true };
  }

  /**
   * QUANTITÉ D'UN GROUPÉ (25 décembre 2026) : un entier d'au moins 1 pour ce qui se compte (ardoises), 2 décimales au plus
   * pour ce qui se mesure (m, m²), jamais démesurée. Le même contrôle que l'écran (`verdictQuantiteGroupe`), avec sa phrase.
   */
  private exigerQuantite(quantite: number, unite: { code: string; singulier: string; pluriel: string }) {
    const v = verdictQuantiteGroupe(quantite, unite);
    if (!v.ok) throw validationFailed("Quantity not allowed", { reason: "quantite_refusee", motif: v.raison, message: v.phrase });
  }

  /** Quantité inhabituelle ou non, pour chaque ligne (le quantitatif d'origine relu quand la ligne en vient). */
  private async verdictsQuantites(tenant: TenantContext, besoins: readonly BesoinSaisi[]): Promise<VerdictQuantite[]> {
    const seuilM2 = (await this.sessions?.reglages())?.seuilInhabituelM2 ?? 3000;
    const listes = new Map<string, Awaited<ReturnType<PortsAchatsV1["lignesDeListe"]>> | null>();
    return Promise.all(
      besoins.map(async (b) => {
        let quantiteQuantitatif: number | null = null;
        if (b.projectId && b.articleKey && isUuid(b.projectId)) {
          if (!listes.has(b.projectId)) listes.set(b.projectId, await this.ports.lignesDeListe(tenant, b.projectId).catch(() => null));
          const l = listes.get(b.projectId)?.lignes.find((x) => x.key === b.articleKey);
          const p = produitV1(b.type);
          // La même unité seulement (des ardoises avec des ardoises, des m² avec des m²) : jamais une conversion inventée.
          const memeUnite = !!l && !!p && [p.unite.code, p.unite.singulier, p.unite.pluriel].some((u) => l.unite.toLowerCase().replace("²", "2").startsWith(u.toLowerCase().replace("²", "2")));
          quantiteQuantitatif = memeUnite ? (l!.quantite ?? null) : null;
        }
        return quantiteInhabituelle({ type: b.type, attributs: b.attributs, quantite: b.quantite, seuilM2, quantiteQuantitatif });
      }),
    );
  }

  /**
   * « Tu t'apprêtes à valider » : chaque ligne avec sa quantité, son équivalent (seulement s'il est fiable) et son lieu ;
   * la quantité inhabituelle marquée. Rien n'est enregistré.
   */
  async apercuValidation(tenant: TenantContext, besoins: BesoinSaisi[]) {
    this.exigerActif();
    const verdicts = await this.verdictsQuantites(tenant, besoins);
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { phone: true } });
    // Le lieu tel qu'il sera gardé : « Brest (29200) » pour « 29200 ».
    const lieux = await Promise.all(besoins.map((b) => this.lieuComplet(tenant.companyId, b.lieu)));
    return {
      // RÈGLE CHANGÉE (27 décembre 2026) : le code SMS validé vaut 30 jours pour ce numéro ; `actif` dit s'il est à saisir.
      sms: { actif: !!this.codeSms?.actif() && !(await this.codeSms.recent(tenant)), telephone: telephoneMasque(c?.phone) },
      lignes: besoins.map((b, i) => {
        const { p, nom } = this.produitValide(b.type, b.attributs);
        this.exigerQuantite(b.quantite, p.unite);
        return { nom, quantite: b.quantite, unite: b.quantite >= 2 ? p.unite.pluriel : p.unite.singulier, equivalent: equivalentLisible(b.type, b.attributs, b.quantite), lieu: lieux[i]!, inhabituelle: verdicts[i]!.inhabituelle, rapport: verdicts[i]!.rapport };
      }),
    };
  }

  /** La première participation d'une entreprise, et chaque quantité inhabituelle confirmée : Greg est prévenu. */
  private async surveiller(tenant: TenantContext, lignes: { nom: string; quantite: number; unite: { pluriel: string }; verdict: VerdictQuantite }[], maintenant: Date) {
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { name: true, siret: true, phone: true, premiereParticipationGroupeLe: true } });
    const qui = `${c.name || "Entreprise sans nom"} (SIRET ${c.siret ?? "?"}, tél. ${c.phone ?? "non dit"})`;
    const nf = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);
    if (!c.premiereParticipationGroupeLe) {
      const pris = await this.prisma.company.updateMany({ where: { id: tenant.companyId, premiereParticipationGroupeLe: null }, data: { premiereParticipationGroupeLe: maintenant } });
      if (pris.count) this.alerteSurveillance(`Première participation à un groupé : ${qui}. ${lignes.map((l) => `${l.nom} : ${nf(l.quantite)} ${l.unite.pluriel}`).join(" ; ")}.`);
    }
    for (const l of lignes.filter((x) => x.verdict.inhabituelle))
      this.alerteSurveillance(`Quantité inhabituelle confirmée : ${qui}. ${l.nom} : ${nf(l.quantite)} ${l.unite.pluriel}${l.verdict.rapport ? `, soit ${nf(l.verdict.rapport)} fois le quantitatif de ce chantier` : ""}.`);
  }

  /**
   * « PROPOSER UN ARTICLE » (Greg, 7 décembre 2026 : « Mobiiz est tout neuf : le catalogue grandit avec vous ») : quelques
   * mots de l'artisan, gardés pour l'admin (Admin › Articles les plus fréquents) avec le département, jamais le nom de
   * l'entreprise ; une alerte à Greg (sans le texte : jamais de donnée d'un client dans une alerte). 5 propositions par
   * jour et par entreprise au plus ; supprimées 12 mois après (registre RGPD ligne 31).
   */
  async proposerArticle(tenant: TenantContext, texte: string): Promise<{ ok: true }> {
    const propre = texte.replace(/\s+/g, " ").trim();
    if (propre.length < 2) throw new DomainError("validation_failed", "Empty proposal", { reason: "proposition_vide", phrase: "Écris le nom de l'article." });
    const depuis = new Date(this.now().getTime() - 86_400_000);
    const deja = await this.prisma.agPropositionArticle.count({ where: { companyId: tenant.companyId, createdAt: { gte: depuis } } });
    if (deja >= 5) throw new DomainError("too_many_requests", "Too many proposals", { reason: "propositions_du_jour", phrase: "Tu as déjà proposé 5 articles aujourd'hui. Merci ! Reviens demain pour en proposer d'autres." });
    const zone = await this.zone(tenant.companyId);
    await this.prisma.agPropositionArticle.create({ data: { companyId: tenant.companyId, texte: propre.slice(0, 200), departement: zone?.code ?? null } });
    this.alerte(`un artisan${zone ? ` du ${zone.code}` : ""} propose un article pour les achats groupés. À lire dans l'espace admin, Articles les plus fréquents.`);
    return { ok: true };
  }

  /** Toujours allumé depuis le 30 novembre 2026 (le réglage ACHATS_GROUPES_V1 n'est plus lu) ; gardé pour les tests. */
  exigerActif(): void {
    if (!this.options.actif) throw notFound("Route");
  }

  /* --------------------------------------------------------------------------------- l'entreprise */

  private async zone(companyId: string): Promise<{ code: string; nom: string } | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { address: true, departement: true } });
    // RÈGLE CHANGÉE (Greg, 26 décembre 2026 : « le département d'un artisan = celui de l'adresse de son entreprise ») :
    // le code postal de l'adresse d'abord ; sans lui, le département choisi à l'inscription. Avant : le choisi d'abord.
    const code = c ? departementDeLArtisan(c) : null;
    if (!code) return null;
    return { code, nom: departementConnu(code)?.nom ?? code };
  }

  private async verification(tenant: TenantContext) {
    const [c, u] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { name: true, siret: true, siretVerifieLe: true, habilitationAg: true, habilitationAgLe: true, parcoursInscription: true, identiteConfirmeeLe: true } }),
      this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { email: true, emailVerified: true } }),
    ]);
    // Nouvel onboarding (19 novembre 2026) : pour le parcours « essai », le SIRET ne compte qu'une fois l'entreprise confirmée.
    const siretVerifie = !!c.siretVerifieLe && !identiteAConfirmer(c);
    const emailVerifie = !!u?.emailVerified;
    // Sécurité du groupé (Greg, 18 décembre 2026) : une adresse jetable n'entre jamais dans un groupé.
    const jetable = emailJetable(u?.email);
    // « Après un changement important » : un SIRET vérifié après la déclaration redemande la déclaration.
    const habilitation = c.habilitationAg && c.habilitationAgLe && (!c.siretVerifieLe || c.habilitationAgLe >= c.siretVerifieLe) ? c.habilitationAg : null;
    return {
      entreprise: c.name,
      siret: c.siret,
      siretVerifie,
      siretVerifieLe: c.siretVerifieLe?.toISOString() ?? null,
      email: u?.email ?? null,
      emailVerifie,
      emailJetable: jetable,
      habilitation,
      complete: siretVerifie && emailVerifie && !jetable && !!habilitation,
    };
  }

  /**
   * LE LIEU D'UN CHANTIER, TOUJOURS ÉCRIT DE LA MÊME FAÇON (recette du 25 décembre 2026 : « Quimper (29000) » et « 29000 »
   * passaient pour deux livraisons). Un code postal seul est complété : la seule commune de ce code dans l'annuaire, sinon
   * la seule écriture complète de ce code déjà donnée par l'entreprise. Plusieurs communes possibles : rien n'est deviné,
   * l'écran la demande (« Commune du chantier »). Annuaire muet : le lieu reste tel qu'écrit, rien n'est bloqué.
   */
  private async lieuComplet(companyId: string, brut: string): Promise<string> {
    const lieu = brut.trim();
    if (!/^\d{5}$/.test(lieu)) return lieu;
    const communes = (await this.ports.communes?.(lieu).catch(() => [])) ?? [];
    if (communes.length === 1) return `${communes[0]!.nom} (${lieu})`;
    const deja = await this.prisma.besoinGroupeV1.findMany({ where: { companyId, lieu: { endsWith: `(${lieu})` } }, orderBy: { createdAt: "desc" }, take: 20, select: { lieu: true } });
    const ecritures = [...new Set(deja.map((b) => b.lieu.trim()).filter((l) => /^.+ \(\d{5}\)$/.test(l)))];
    return ecritures.length === 1 ? ecritures[0]! : lieu;
  }

  /**
   * Le lieu du chantier déjà connu, pour préremplir le code postal (Greg, 12 décembre 2026) : celui du dernier besoin de
   * l'entreprise qui en porte un, sinon le code postal de son adresse. Jamais celui d'une autre entreprise.
   */
  private async lieuConnu(companyId: string): Promise<string | null> {
    const dernier = await this.prisma.besoinGroupeV1.findMany({ where: { companyId }, orderBy: { createdAt: "desc" }, take: 10, select: { lieu: true } });
    const avecCode = dernier.find((b) => codePostalDe(b.lieu))?.lieu;
    if (avecCode) return avecCode;
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { address: true } });
    return codePostalDe(c?.address);
  }

  async etat(tenant: TenantContext) {
    this.exigerActif();
    const zone = await this.zone(tenant.companyId);
    const catalogue = zone && this.sessions ? await this.sessions.catalogueActif(zone.code) : null;
    const typesActifs = new Set(catalogue?.references.map((r) => r.type));
    const lotsActifs = new Set(PRODUITS_V1.filter((p) => typesActifs.has(p.type)).map((p) => p.lot));
    return {
      actif: true,
      zone,
      // Sessions (29 novembre 2026) : le département a son catalogue ; plus de date de besoin qui fixe une clôture.
      // Greg, 29 novembre 2026 : le groupé se fait TOUJOURS par sessions (plus de date de besoin à choisir, nulle part).
      sessions: true,
      verification: await this.verification(tenant),
      // Ouvert ou « bientôt » dans ce département (Greg, 26 décembre 2026).
      ouverture: this.ouverture ? await this.ouverture.etatPourArtisan(tenant.companyId) : null,
      lieuConnu: await this.lieuConnu(tenant.companyId),
      habilitations: HABILITATIONS_V1,
      // Sessions : un seul regroupement par référence, département et session ; une autre date ou une autre réception ne
      // font plus un autre achat (Greg, 29 novembre 2026). Seule une caractéristique différente change de référence.
      raisons: RAISONS_NE_CONVIENT_PAS.filter((r) => r.id === "produit"),
      motifs: MOTIFS_V1,
      // Lot C : seuls les produits d'un métier ouvert se publient ; un métier fermé ne se voit plus (Greg, 25 décembre 2026 ; avant : « Bientôt »).
      produits: PRODUITS_V1.filter((p) => typesActifs.has(p.type) || this.lotOuvert(p.lot)).map((p) => ({ type: p.type, libelle: p.libelle, lot: p.lot, unite: p.unite, conditionnements: p.conditionnements, caracteristiques: p.caracteristiques.map((c) => ({ attribut: c.attribut, libelle: c.libelle, options: c.options, importance: c.importance ?? "obligatoire" })) })),
      filtres: [...new Set(PRODUITS_V1.map((p) => p.lot))].map((lot) => ({ id: lot, libelle: this.libelleDuLot(lot), ouvert: lotsActifs.has(lot) || this.lotOuvert(lot) })).filter((f) => f.ouvert),
    };
  }

  private lotOuvert(lot: string): boolean {
    const o = this.options.metiersOuverts;
    return lotOuvertV1(lot, (typeof o === "function" ? o() : o) ?? "tous");
  }
  /** Le nom du métier derrière un lot (« Plâtrerie et isolation », « Charpente ») : jamais « Isolation » ni « Bois » seuls. */
  private libelleDuLot(lot: string): string {
    const m = METIER_DU_LOT_V1[lot];
    return m ? LIBELLES_METIERS_CATALOGUE[m] : estLotV1(lot) ? libelleLot(lot) : lot;
  }

  async declarerHabilitation(tenant: TenantContext, role: string) {
    this.exigerActif();
    assertCanWrite(tenant);
    if (!HABILITATIONS_V1.some((h) => h.id === role)) throw validationFailed("Unknown role", { reason: "habilitation_inconnue" });
    await this.prisma.company.update({ where: { id: tenant.companyId }, data: { habilitationAg: role, habilitationAgLe: this.now() } });
    return this.verification(tenant);
  }

  /* --------------------------------------------------------------------- la vue publique d'un achat */

  private affichage(a: Pick<AchatRow, "type" | "conditionnementUnite" | "conditionnementParUnite">): AffichageV1 {
    const p = produitV1(a.type)!;
    const c = a.conditionnementUnite ? p.conditionnements.find((x) => x.unite.code === a.conditionnementUnite) : null;
    const par = n(a.conditionnementParUnite);
    return c && par ? { unite: c.unite, parUnite: par } : { unite: p.unite, parUnite: 1 };
  }

  /**
   * Ce que TOUTE entreprise voit d'un achat : le produit, la zone, la période et des totaux. Greg, 15 novembre 2026 (lots F
   * et H) : le volume total et le nombre d'entreprises (créateur compris) dès la première publication, la date de la
   * dernière évolution réelle, le badge « entreprises vérifiées » ; JAMAIS un nom d'entreprise, ni avant ni après avoir
   * participé (seul l'admin voit l'identité et l'historique).
   */
  private async vuePublique(db: Db, a: AchatRow) {
    const besoins = await db.besoinGroupeV1.findMany({ where: { achatId: a.id }, select: { companyId: true, statut: true, quantite: true, createdAt: true, updatedAt: true } });
    // ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026) : jamais un nom d'entreprise entre artisans ; ni le nom ni l'entreprise
    // ne sont même lus ici.
    // Une même personne ou entreprise ne compte qu'une fois, ici aussi : le volume ne se montre qu'à 3 artisans différents.
    const reels = await lireLesArtisansReels(db, besoins.map((b) => b.companyId));
    const exact = volumesV1(besoins.map((b) => ({ companyId: reels.get(b.companyId) ?? b.companyId, statut: b.statut as EtatBesoinV1, quantite: Number(b.quantite) })), { statut: a.statut as EtatAchatV1 });
    // Le total montré est arrondi : relu après chaque arrivée, un total exact donnerait la quantité du dernier venu.
    const v = { ...exact, confirmes: volumeArrondi(exact.confirmes), reconfirmes: volumeArrondi(exact.reconfirmes), indicatifs: volumeArrondi(exact.indicatifs) };
    const p = produitV1(a.type)!;
    return {
      id: a.id,
      numero: a.numero,
      nom: a.nom,
      type: a.type,
      // Les caractéristiques du PRODUIT (lues dans sa clé), jamais une donnée d'entreprise : pour préremplir « Rejoindre ».
      attributs: Object.fromEntries(a.cle.split("|").slice(1).map((kv) => kv.split("=") as [string, string])),
      lot: a.lot,
      zone: { code: a.departement, nom: departementConnu(a.departement)?.nom ?? a.departement },
      reception: a.reception,
      dateBesoin: jourIso(a.dateBesoin),
      ouvertJusquau: a.ouvertJusquau.toISOString(),
      statut: a.statut,
      conditionnement: a.conditionnementUnite && a.conditionnementParUnite ? { unite: a.conditionnementUnite, parUnite: Number(a.conditionnementParUnite), libelle: `1 ${p.conditionnements.find((c) => c.unite.code === a.conditionnementUnite)?.unite.singulier ?? a.conditionnementUnite} = ${quantiteLisible(Number(a.conditionnementParUnite), p.unite)}` } : null,
      // Sessions : pas de reconfirmation, donc jamais « À reconfirmer avant consultation » (Greg, 29 novembre 2026).
      volumes: ((x) => (a.sessionId && x.sous && /reconfirm/i.test(x.sous) ? { ...x, sous: null } : x))(phrasesVolumesV1(v, { statut: a.statut as EtatAchatV1 }, this.affichage(a))),
      resume: {
        entreprises: v.entreprises,
        // Sous 3 entreprises : aucun volume (« En cours de regroupement »).
        volume: v.visibles && v.confirmes > 0 ? `environ ${quantiteLisible(v.confirmes, p.unite)}` : null,
        regroupement: v.entreprises > 0 && !v.visibles,
        // La dernière évolution RÉELLE : le dernier besoin ajouté, modifié ou retiré ; jamais une date fabriquée.
        derniereEvolution: besoins.length ? new Date(Math.max(...besoins.map((b) => b.updatedAt.getTime()))).toISOString() : null,
        // Un besoin n'entre dans un achat qu'après la vérification de l'entreprise (SIRET, e-mail, qualité).
        verifiees: true,
      },
      aPreciser: aPreciserPlusTardV1(a.type, Object.fromEntries(a.cle.split("|").slice(1).map((kv) => kv.split("=") as [string, string]))).map((x) => x.libelle),
    };
  }

  /** « +750 pièces depuis ta publication » : ce que les AUTRES entreprises ont confirmé après ce besoin. Des totaux seulement. */
  private async depuisMaPublication(b: { id: string; achatId: string; companyId: string; createdAt: Date }, p: ProduitV1) {
    const autres = await this.prisma.besoinGroupeV1.findMany({ where: { achatId: b.achatId, companyId: { not: b.companyId }, createdAt: { gt: b.createdAt }, statut: { in: ["confirme", "reconfirme"] } }, select: { companyId: true, quantite: true } });
    const total = Math.round(autres.reduce((t, x) => t + Number(x.quantite), 0) * 1000) / 1000;
    const total3 = await this.prisma.besoinGroupeV1.findMany({ where: { achatId: b.achatId, statut: { in: ["confirme", "reconfirme"] } }, select: { companyId: true }, distinct: ["companyId"] });
    const reels = await lireLesArtisansReels(this.prisma, [b.companyId, ...total3.map((x) => x.companyId)]);
    const moi = reels.get(b.companyId);
    const entreprises = new Set(autres.map((x) => reels.get(x.companyId)).filter((x) => x !== moi)).size;
    // Jamais la quantité d'UNE entreprise : le total ajouté ne se dit qu'à partir de deux nouvelles entreprises, dans un
    // achat qui en compte au moins trois.
    return { entreprises, quantite: total > 0 && entreprises >= 2 && new Set(reels.values()).size >= SEUIL_ENTREPRISES_VOLUMES ? `+ environ ${quantiteLisible(volumeArrondi(total), p.unite)}` : null };
  }

  /** Les achats ouverts du département de l'entreprise (accueil, filtres par lot). */
  async achatsOuverts(tenant: TenantContext, lot: string | null) {
    this.exigerActif();
    const zone = await this.zone(tenant.companyId);
    if (!zone) return { zone: null, achats: [], sessions: [] };
    // Département fermé (Greg, 26 décembre 2026) : rien ne laisse croire à un groupé actif ; seuls les besoins déjà publiés
    // de cet artisan restent visibles (une fermeture ne retire rien).
    const ouvert = await this.zoneOuverte(zone.code);
    // Greg, 29 novembre 2026 : seuls les regroupements des SESSIONS se rejoignent ; un ancien achat libre n'est plus proposé.
    const visibles = await this.prisma.achatGroupeV1.findMany({
      where: {
        departement: zone.code, statut: "ouvert", sessionId: { not: null }, ouvertJusquau: { gt: this.now() },
        ...(lot && estLotV1(lot) ? { lot: { in: lotsComprisV1(lot) } } : {}),
        // Un groupe en pause reste accessible à ses participants. Le catalogue décide des nouvelles inscriptions.
        OR: [
          ...(ouvert ? [{ reference: { actif: true, famille: { actif: true, departements: { has: zone.code } } } }] : []),
          { besoins: { some: { companyId: tenant.companyId } } },
        ],
      },
      orderBy: { ouvertJusquau: "asc" },
      take: 50,
    });
    // Onglet « Groupés » (Greg, 18 novembre 2026) : un seul bouton par carte, « Rejoindre » ou « Voir » ; « Voir » mène à
    // MON besoin dans cet achat. Seulement l'identifiant de mon propre besoin, jamais celui d'une autre entreprise.
    const miens = visibles.length
      ? await this.prisma.besoinGroupeV1.findMany({ where: { companyId: tenant.companyId, achatId: { in: visibles.map((a) => a.id) } }, select: { id: true, achatId: true }, orderBy: { createdAt: "desc" } })
      : [];
    const monBesoin = new Map<string, string>();
    for (const m of miens) if (m.achatId && !monBesoin.has(m.achatId)) monBesoin.set(m.achatId, m.id);
    return { zone, achats: await Promise.all(visibles.map(async (a) => ({ ...(await this.vuePublique(this.prisma, a)), monBesoinId: monBesoin.get(a.id) ?? null }))), sessions: this.sessions && ouvert ? await this.sessions.catalogueArtisan(zone.code) : [] };
  }

  /* ------------------------------------------------------------------------- la compatibilité */

  private produitValide(type: string, attributs: Record<string, string>): { p: ProduitV1; cle: string; nom: string } {
    const p = produitV1(type);
    if (!p) throw validationFailed("Product not open to group purchases", { reason: "non_ouvert", message: "Ce produit n'est pas encore ouvert aux achats groupés : il reste dans ton quantitatif." });
    // Lot D (15 novembre 2026) : une caractéristique recommandée non dite vaut « à préciser », elle ne bloque jamais.
    const propres = completerV1(type, Object.fromEntries(p.caracteristiques.map((c) => [c.attribut, (attributs[c.attribut] ?? "").trim()]).filter(([, v]) => v)));
    const manquantes = manquantesV1(type, propres);
    if (manquantes.length) throw validationFailed("Missing characteristics", { reason: "a_preciser", manquantes: manquantes.map((m) => m.attribut), message: `${phraseAPreciser(manquantes)}. Précise-les pour rejoindre un achat groupé.` });
    return { p, cle: cleProduitV1(type, propres)!, nom: nomProduitV1(type, propres) };
  }

  /** « Un achat groupé correspond » ou « Aucun achat groupé compatible pour le moment » : rien n'est créé ici. */
  async compatibilite(tenant: TenantContext, b: { type: string; attributs: Record<string, string>; reception: "livraison" | "retrait"; dateBesoin: Date }) {
    this.exigerActif();
    const zone = await this.zone(tenant.companyId);
    if (!zone) throw validationFailed("Company address required", { reason: "zone_inconnue", message: "Indique l'adresse de ton entreprise avec son code postal (Profil) : la zone du groupé est ton département." });
    const { cle, nom } = this.produitValide(b.type, b.attributs);
    // SESSIONS (29 novembre 2026) : un seul groupement par référence, département et session ; la clôture est celle de la
    // session (plus de date choisie par l'artisan), et un produit hors catalogue reste dans le quantitatif.
    // RÈGLE CHANGÉE (Greg, 29 novembre 2026, « l'ancien écran est encore actif ») : plus jamais d'achat groupé libre (date
    // choisie, groupe par article) ; seul le catalogue ACTIF de l'admin se groupe, partout.
    const ou = this.sessions ? await this.sessions.ouVaLeBesoin(this.prisma, zone.code, { type: b.type, attributs: b.attributs }) : null;
    if (!ou?.reference) throw validationFailed("Product not in catalogue", { reason: "non_ouvert", message: PHRASE_HORS_CATALOGUE });
    {
      const maintenant = this.now();
      const s = await this.prisma.agSession.findFirst({ where: { familleId: ou.famille.id, departement: zone.code, statut: "ouverte", clotureLe: { gt: maintenant } }, orderBy: { clotureLe: "asc" } });
      const g = s ? await this.prisma.achatGroupeV1.findFirst({ where: { sessionId: s.id, referenceId: ou.reference.id } }) : null;
      const cloture = (s?.clotureLe ?? await this.sessions!.prochaineClotureDisponible(this.prisma, ou.famille, zone.code, maintenant)).toISOString();
      return {
        produit: { cle, nom },
        zone,
        compatible: g ? await this.vuePublique(this.prisma, g) : null,
        urgent: null,
        ouverture: { possible: true, ouvertJusquau: cloture },
        phraseIdentique: PHRASE_BESOIN_IDENTIQUE,
        session: { famille: ou.famille.nom, reference: ou.reference.libelle, clotureLe: cloture },
      };
    }
  }

  /* -------------------------------------------------------------------- la confirmation des besoins */

  /**
   * « Confirmer mon besoin » / « Confirmer mes 2 besoins » : tout ou rien, dans une transaction. Chaque ligne rejoint
   * l'achat compatible (jamais un second achat identique) ou en ouvre un ; une ligne de quantitatif n'entre que si elle
   * n'est ni commandée ni déjà dans un groupé (elle peut aussi être chez les négoces) ; la conversion de conditionnement est confirmée ; rien n'est dupliqué.
   */
  async confirmer(tenant: TenantContext, input: { besoins: BesoinSaisi[]; confirmation: boolean; cleIdempotence: string; codeSms?: string | null }) {
    this.exigerActif();
    assertCanWrite(tenant);
    if (!input.confirmation) throw validationFailed("Confirmation required", { reason: "case_non_cochee", message: input.besoins.length > 1 ? CASE_PLUSIEURS_LIGNES : CASE_UNE_LIGNE("…") });
    const verif = await this.verification(tenant);
    if (!verif.complete) throw new DomainError("forbidden", "Company verification required", { reason: "verification_requise", verification: verif, ...(verif.emailJetable ? { message: PHRASE_EMAIL_JETABLE } : {}) });
    const zone = await this.zone(tenant.companyId);
    // ZONE AUTOMATIQUE (RÈGLE CHANGÉE, Greg, 27 décembre 2026) : la zone d'une ligne est le département de SON chantier
    // (le code postal du lieu) ; sans lui, celui de l'entreprise. Un chantier dans un autre département ouvert rejoint le
    // groupé de ce département ; un chantier dans un département fermé est refusé, où que soit l'entreprise.
    // Avant : le département de l'entreprise décidait, et son groupé recevait toutes ses lignes.
    const depDe = (b: BesoinSaisi) => departementDuLieu(b.lieu) ?? zone?.code ?? null;
    for (const b of input.besoins) {
      const dep = depDe(b);
      if (!dep) throw validationFailed("Company address required", { reason: "zone_inconnue" });
      if (!(await this.zoneOuverte(dep))) throw new DomainError("forbidden", "Group purchases not open at this place", { reason: "groupe_ferme", departement: dep, message: PHRASE_GROUPE_FERME });
    }
    // Idempotence : la même confirmation renvoyée (double appui, réseau) rend les besoins déjà créés, sans doublon.
    const deja = await this.prisma.besoinGroupeV1.findMany({ where: { companyId: tenant.companyId, cleIdempotence: { startsWith: `${input.cleIdempotence}:` } } });
    if (deja.length) return { besoins: await Promise.all(deja.map((b) => this.vueBesoin(tenant, b.id))) };
    const maintenant = this.now();
    const prepares = input.besoins.map((b) => {
      const { p, cle, nom } = this.produitValide(b.type, b.attributs);
      // RÈGLE CHANGÉE (Greg, 30 novembre 2026 : « palettes de 480 » était faux) : la quantité se dit dans l'unité de base
      // du produit (ardoises, mètres, m², litres), jamais dans un conditionnement écrit par Mobiiz ; le négoce dit le sien.
      if (b.unite !== p.unite.code) throw validationFailed("Unit not allowed", { reason: "unite", message: `La quantité de « ${nom} » doit être en ${p.unite.pluriel}.` });
      this.exigerQuantite(b.quantite, p.unite);
      if (!b.lieu.trim()) throw validationFailed("Delivery place required", { reason: "lieu_requis", message: "Indique le lieu de livraison ou de retrait." });
      return { b, p, cle, nom, quantiteRef: b.quantite };
    });
    // Un code postal écrit seul devient « Commune (code) » : deux écritures du même lieu ne font pas deux livraisons.
    for (const x of prepares) x.b.lieu = await this.lieuComplet(tenant.companyId, x.b.lieu);
    // QUANTITÉS INHABITUELLES (Greg, 18 décembre 2026) : jamais un refus ; une case à cocher, puis Greg est prévenu.
    const verdicts = await this.verdictsQuantites(tenant, prepares.map((x) => x.b));
    const aConfirmer = verdicts.map((v, i) => (v.inhabituelle && !prepares[i]!.b.quantiteInhabituelleConfirmee ? i : -1)).filter((i) => i >= 0);
    if (aConfirmer.length) throw conflit("quantite_inhabituelle", PHRASE_QUANTITE_INHABITUELLE, { lignes: aConfirmer });
    // LE CODE SMS (Greg, 18 décembre 2026) : chaque publication se valide par le code reçu sur le portable de l'entreprise.
    // RÈGLE CHANGÉE (27 décembre 2026, ajout en un toucher) : validé une fois, le code vaut 30 jours pour ce même numéro.
    if (this.codeSms?.actif() && (input.codeSms || !(await this.codeSms.recent(tenant)))) await this.codeSms.verifier(tenant, "groupe", input.codeSms);
    // Deux lignes identiques dans la même confirmation ne divisent pas les volumes : refus, la quantité se met sur une seule.
    const vues = new Set<string>();
    for (const x of prepares) {
      const k = `${x.b.projectId}:${x.b.articleKey}`;
      if (x.b.articleKey && vues.has(k)) throw validationFailed("Same line twice", { reason: "ligne_en_double" });
      vues.add(k);
    }
    const ids: string[] = [];
    let envoiLe: Date | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        // Le verrou de chaque chantier concerné (le même que l'envoi d'une demande), pris d'abord et dans un ordre fixe
        // (jamais d'interblocage) : un envoi de demande individuelle en cours sur ce chantier se termine avant.
        for (const projectId of [...new Set(prepares.map((x) => x.b.projectId).filter((p): p is string => !!p && isUuid(p)))].sort())
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${cleVerrouCircuit(projectId)}))`;
        // Catalogue stable jusqu'à la confirmation, sans bloquer les confirmations d'autres artisans.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('ag-catalogue'))`;
        const routes = await Promise.all(prepares.map(async (x, i) => {
          const dep = depDe(x.b)!;
          const ou = this.sessions ? await this.sessions.ouVaLeBesoin(tx, dep, { type: x.p.type, attributs: x.b.attributs }) : null;
          if (!ou?.reference) throw validationFailed("Product not in catalogue", { reason: "non_ouvert", message: PHRASE_HORS_CATALOGUE });
          return { x, i, dep, famille: ou.famille, reference: ou.reference };
        }));
        // Les verrous de session sont toujours pris dans le même ordre pour les confirmations multi-matériaux.
        routes.sort((a, b) => a.famille.id.localeCompare(b.famille.id) || a.dep.localeCompare(b.dep));
        for (const { i, x, dep, famille, reference } of routes) {
          const { b, nom } = x;
          // Une ligne de quantitatif : elle doit appartenir à l'entreprise et être libre.
          if (b.projectId || b.articleKey) {
            if (!b.projectId || !b.articleKey || !isUuid(b.projectId)) throw validationFailed("Line reference incomplete", { reason: "ligne_invalide" });
            const projet = await tx.project.findFirst({ where: { id: b.projectId, companyId: tenant.companyId }, select: { id: true } });
            if (!projet) throw notFound("Project");
            // Le verrou de la ligne : deux confirmations simultanées ne la font jamais entrer deux fois.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-ligne:${b.projectId}:${b.articleKey}`}))`;
            const f = (await faitsDesLignes(tx as unknown as PrismaService, tenant.companyId, b.projectId, maintenant))(b.articleKey);
            const v = peutCircuit({ demandeEnvoyee: f.demandeEnvoyee, commandee: f.commandeeSeule || f.groupe?.statut === "accepte", enRecherche: false, dansUnAchatGroupe: !!f.groupe }, "rejoindre_achat_groupe", nom);
            if (!v.permis) {
              const r = v as { raison: string; message: string };
              throw conflit(`circuit_${r.raison}`, r.message, { articleKey: b.articleKey });
            }
          }
          const session = await this.sessions!.sessionOuverte(tx, famille, dep);
          const achat: AchatRow = await this.sessions!.groupement(tx, session, reference);
          envoiLe = envoiLe && envoiLe <= session.clotureLe ? envoiLe : session.clotureLe;
          if ((b.achatId && b.achatId !== achat.id) || (b.clotureAttendue && b.clotureAttendue !== session.clotureLe.toISOString()))
            throw conflit("regroupement_modifie", "Ce groupé a changé ou a clôturé. Vérifie le nouvel aperçu avant de confirmer.");
          const besoin = await tx.besoinGroupeV1.create({
            data: {
              achatId: achat.id,
              companyId: tenant.companyId,
              userId: tenant.userId,
              projectId: b.projectId,
              articleKey: b.articleKey,
              designation: nom,
              attributs: b.attributs,
              quantite: x.quantiteRef,
              quantiteSaisie: b.quantite,
              uniteSaisie: b.unite,
              parUnite: null,
              conversionConfirmeeLe: null,
              reception: b.reception,
              lieu: b.lieu.trim(),
              contraintes: b.contraintes?.trim() || null,
              dateBesoin: b.dateBesoin,
              statut: "confirme",
              confirmeLe: maintenant,
              quantiteInhabituelleLe: verdicts[i]?.inhabituelle ? maintenant : null,
              cleIdempotence: `${input.cleIdempotence}:${i}`,
            },
          });
          await tx.historiqueBesoinGroupeV1.create({ data: { besoinId: besoin.id, companyId: tenant.companyId, type: achat.sessionId ? "session" : b.achatId ? "rejoint" : "ouvert", detail: { achat: achat.numero, quantite: x.quantiteRef } } });
          ids[i] = besoin.id;
        }
      });
    } catch (e) {
      // L'index unique partiel (une ligne, un besoin actif) ou la clé d'idempotence : la course perdue se dit, sans doublon.
      if (violationUnique(e)) {
        const deja2 = await this.prisma.besoinGroupeV1.findMany({ where: { companyId: tenant.companyId, cleIdempotence: { startsWith: `${input.cleIdempotence}:` } } });
        if (deja2.length) return { besoins: await Promise.all(deja2.map((b) => this.vueBesoin(tenant, b.id))) };
        throw conflit("circuit_achat_groupe", "Cette ligne est déjà dans un achat groupé : une ligne ne rejoint qu'un seul achat groupé.");
      }
      throw e;
    }
    await this.surveiller(tenant, prepares.map((x, i) => ({ nom: x.nom, quantite: x.quantiteRef, unite: x.p.unite, verdict: verdicts[i]! })), maintenant).catch(() => undefined);
    // Le récapitulatif par e-mail (complémentaire : un échec ne change rien au besoin, ni à « À faire »).
    const date = envoiLe as Date | null;
    await this.envoyer(tenant.companyId, date ? phraseAjoute(date).replace(/\.$/, "") : "Ajouté au groupé", ["Bonjour,", "", `${ids.length > 1 ? `${ids.length} articles sont ajoutés` : "Ton article est ajouté"} au groupé${date ? ` du ${dateEnvoi(date)}` : ""}.`, "Ce n'est pas une commande : tu décides quand tes prix arrivent.", "", `Voir ma part : ${this.options.webAppUrl}/achats-groupes`]).catch(() => undefined);
    // Les alertes du groupé (Greg, 9 décembre 2026) : « un couvreur du 22 vient de s'ajouter », « le groupé part ».
    await this.sessions?.inviterDOffice(tenant.companyId, ids).catch(() => undefined);
    await this.sessions?.apresAjout().catch(() => undefined);
    return { besoins: await Promise.all(ids.map((id) => this.vueBesoin(tenant, id))) };
  }

  /* ---------------------------------------------------------------------- la version finale, simple */

  /** Le lieu d'un chantier : « Paimpol (22500) » lu dans son nom ou son adresse ; sinon son code postal ; sinon rien. */
  private async lieuDuChantier(tenant: TenantContext, projectId: string): Promise<string | null> {
    if (!isUuid(projectId)) throw notFound("Project");
    const p = await this.prisma.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { name: true, address: true } });
    if (!p) throw notFound("Project");
    for (const t of [p.address, p.name]) {
      const m = /([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' -]*?) \((\d{5})\)/.exec((t ?? "").replace(/^Chantier\s+/i, ""));
      if (m) return `${m[1]!.trim()} (${m[2]})`;
    }
    return codePostalDe(p.address) ?? null;
  }

  /** Le département d'un chantier : celui de son lieu ; sans lui, celui de l'entreprise (modifiable au moment d'ajouter). */
  private async zoneDuChantier(tenant: TenantContext, projectId: string): Promise<{ code: string; nom: string } | null> {
    const dep = departementDuLieu(await this.lieuDuChantier(tenant, projectId));
    return dep ? { code: dep, nom: nomDuDepartement(dep) } : this.zone(tenant.companyId);
  }

  /**
   * « AUSSI EN GROUPÉ » (Greg, 27 décembre 2026) : UN toucher sur une ligne ardoise ou bois du quantitatif l'ajoute au
   * groupé du département de son chantier, un second la retire. Le serveur prend la quantité et le produit de la ligne,
   * le lieu du chantier (sinon le dernier lieu connu de l'entreprise). Ce qui manque encore (entreprise à vérifier, code
   * SMS de la première fois, quantité inhabituelle, article à préciser) est dit par sa raison : l'écran ouvre alors
   * « Vérifie et valide », rien n'est ajouté à moitié.
   */
  async basculerLigne(tenant: TenantContext, projectId: string, key: string, input: { groupe: boolean; cleIdempotence: string }) {
    this.exigerActif();
    assertCanWrite(tenant);
    if (!input.groupe) {
      const b = await this.prisma.besoinGroupeV1.findFirst({ where: { companyId: tenant.companyId, projectId, articleKey: key, statut: { in: ["indicatif", "confirme", "reconfirme"] } }, select: { id: true, achatId: true } });
      if (b) {
        const autres = (await this.groupeActif(this.prisma, tenant.companyId, b.achatId)).filter((r) => r.id !== b.id);
        if (autres.length) await this.retirerChantier(tenant, b.id);
        else await this.retirer(tenant, b.id, "annule", null);
      }
      return { groupe: false as const, phrase: PHRASE_RETIRE_DU_GROUPE };
    }
    const { lignes } = await this.lignesDuQuantitatif(tenant, projectId);
    const l = lignes.find((x) => x.key === key);
    if (!l) throw notFound("Line");
    if (l.auGroupe) return { groupe: true as const, envoiLe: l.auGroupe.cloture, phrase: l.auGroupe.cloture ? phraseAjoute(new Date(l.auGroupe.cloture)) : "Ajouté au groupé." };
    if (l.opportunite === "bientot") throw new DomainError("forbidden", "Group purchases not open at this place", { reason: "groupe_ferme", message: PHRASE_GROUPE_FERME });
    if ((l.opportunite !== "rejoindre" && l.opportunite !== "proposer") || !l.produit || !l.quantite || l.quantite.conditionnement) throw conflit("a_preciser", "Précise cet article pour l'ajouter au groupé.");
    const lieu = (await this.lieuDuChantier(tenant, projectId)) ?? (await this.lieuConnu(tenant.companyId));
    if (!lieu) throw validationFailed("Delivery place required", { reason: "lieu_requis", message: "Indique le code postal du chantier." });
    const r = await this.confirmer(tenant, {
      confirmation: true,
      cleIdempotence: input.cleIdempotence,
      codeSms: null,
      besoins: [{ type: l.produit.type, attributs: l.produit.attributs as Record<string, string>, quantite: l.quantite.valeur, unite: l.quantite.unite, parUnite: null, conversionConfirmee: false, reception: "livraison", lieu, contraintes: null, dateBesoin: new Date(this.now().getTime() + 30 * 86_400_000), achatId: null, projectId, articleKey: key }],
    });
    const envoi = r.besoins[0]?.session?.clotureLe ?? null;
    return { groupe: true as const, besoinId: r.besoins[0]?.id ?? null, envoiLe: envoi, phrase: envoi ? phraseAjoute(new Date(envoi)) : "Ajouté au groupé." };
  }

  /**
   * L'ONGLET GROUPÉS (Greg, 27 décembre 2026) : une carte par groupé (département et date d'envoi), avec « Ma part » et
   * « Le groupe ». Jamais « session » ni « clôture », jamais un nom ni la quantité d'un autre : seulement un nombre de
   * participants et, à partir de 3 artisans, un total arrondi par produit.
   */
  async groupe(tenant: TenantContext) {
    this.exigerActif();
    const maintenant = this.now();
    const zone = await this.zone(tenant.companyId);
    const ouverts = this.ouverture ? await this.ouverture.departementsOuverts() : zone ? [zone.code] : [];
    const { aFaire, enCours, termines } = await this.mesBesoins(tenant);
    const miens = [...aFaire, ...enCours].filter((b) => b.session);
    const artisan = "couvreur";
    type Carte = {
      cle: string; departement: { code: string; nom: string }; titre: string; envoiLe: string; envoi: string; rebours: string; etape: EtapeGroupe; etapes: { id: EtapeGroupe; libelle: string }[];
      participants: number; phraseParticipants: string; minimum: number; manque: string | null;
      maPart: { id: string; nom: string; quantite: number; unite: { code: string; singulier: string; pluriel: string }; lisible: string; lieu: string; chantier: string; chantiers: number; modifiable: boolean; retirable: boolean; famille: string; etape: EtapeGroupe; prix: boolean; commande: boolean; manque: string | null; reporte: "pas_assez" | "sans_negoce" | null; projectId: string | null; negoces: string[] }[];
      groupe: { nom: string; total: string | null }[];
      sessions: string[];
    };
    const cartes = new Map<string, Carte>();
    const etapes = (["inscrit", "envoye", "prix"] as const).map((id) => ({ id, libelle: LIBELLES_ETAPE_GROUPE[id] }));
    // Une carte par département, par date d'envoi et par étape : une famille déjà envoyée et une autre encore ouverte à la
    // même date font deux cartes (« Envoyé aux négoces », « Prochain envoi »), jamais une carte qui dirait les deux.
    const carteDe = (dep: string, envoi: Date, etape: EtapeGroupe = "inscrit"): Carte => {
      const cle = `${dep}|${envoi.toISOString()}|${etape}`;
      let c = cartes.get(cle);
      if (!c) {
        c = { cle, departement: { code: dep, nom: nomDuDepartement(dep) }, titre: titreDuGroupe(dep), envoiLe: envoi.toISOString(), envoi: dateEnvoi(envoi), rebours: reboursEnvoi(envoi, maintenant), etape, etapes, participants: 0, phraseParticipants: "", minimum: 3, manque: null, maPart: [], groupe: [], sessions: [] };
        cartes.set(cle, c);
      }
      return c;
    };
    for (const b of miens) {
      const s = b.session!;
      const etape = etapeDuGroupe(s.statut);
      const c = carteDe(b.achat.zone.code, new Date(s.clotureLe), etape);
      c.etape = etape;
      if (!c.sessions.includes(s.id)) c.sessions.push(s.id);
      c.minimum = Math.max(c.minimum, s.minimum);
      const manque = etape === "inscrit" ? phraseManque(s.artisans, s.minimum, artisan) : null;
      c.maPart.push({
        id: b.id, nom: articleCourt(b.nom), quantite: b.quantite.valeur, unite: b.quantite.reference, lisible: quantiteLisible(b.quantite.valeur, b.quantite.reference), lieu: b.lieu, chantier: chantierDe(b.chantiers.length ? b.chantiers.map((x) => x.lieu) : [b.lieu]), chantiers: b.chantiers.length,
        modifiable: b.actions.modifier, retirable: b.actions.retirer, famille: s.famille, etape, prix: !!s.offre || s.reponsesNegoces.length > 0, commande: !!s.commandeDeclaree, manque,
        reporte: etape === "inscrit" && s.reporteDe ? s.reporteDe.motif : null, projectId: b.projectId, negoces: s.invitations.map((i) => i.nom),
      });
    }
    // Le groupé de MON département, même sans part : la date du prochain envoi et le compte des participants.
    if (zone && ouverts.includes(zone.code) && this.sessions) {
      const familles = await this.sessions.catalogueArtisan(zone.code);
      const prochaine = familles.map((f) => new Date(f.prochaineCloture)).sort((a, b) => a.getTime() - b.getTime())[0];
      const dejaPartie = [...cartes.values()].some((c) => c.departement.code === zone.code && c.envoiLe === prochaine?.toISOString());
      if (prochaine && !dejaPartie && ![...cartes.values()].some((c) => c.departement.code === zone.code && c.etape === "inscrit")) carteDe(zone.code, prochaine).etape = "inscrit";
    }
    for (const c of cartes.values()) {
      // Toutes les familles du même département et du même envoi comptent dans la carte (ardoise et bois partent ensemble).
      // Une carte encore ouverte compte tout le groupé ouvert du département à cette date (ardoise et bois partent ensemble).
      if (c.etape === "inscrit") {
        const sessions = await this.prisma.agSession.findMany({ where: { departement: c.departement.code, clotureLe: new Date(c.envoiLe), statut: "ouverte" }, select: { id: true } });
        for (const s of sessions) if (!c.sessions.includes(s.id)) c.sessions.push(s.id);
      }
      const actifs = await this.prisma.besoinGroupeV1.findMany({ where: { achat: { sessionId: { in: c.sessions } }, statut: { in: ["indicatif", "confirme", "reconfirme"] } }, select: { companyId: true }, distinct: ["companyId"] });
      c.participants = new Set((await lireLesArtisansReels(this.prisma, actifs.map((a) => a.companyId))).values()).size;
      c.phraseParticipants = phraseParticipants(c.participants, artisan);
      // Le minimum se compte par famille (l'ardoise et le bois partent chacun à 3 couvreurs) : la carte dit « Il manque… »
      // quand TOUTES mes lignes attendent ; sinon chaque ligne qui attend le dit pour elle (« Bois : il manque 2 couvreurs »).
      const tousAttendent = c.maPart.length > 0 && c.maPart.every((l) => l.manque);
      c.manque = c.etape !== "inscrit" ? null : c.maPart.length ? (tousAttendent ? c.maPart[0]!.manque : null) : phraseManque(c.participants, c.minimum, artisan);
      if (tousAttendent && new Set(c.maPart.map((l) => l.famille)).size === 1) for (const l of c.maPart) l.manque = null;
      const achats = await this.prisma.achatGroupeV1.findMany({ where: { sessionId: { in: c.sessions } }, orderBy: { numero: "asc" } });
      for (const a of achats) {
        const v = await this.vuePublique(this.prisma, a);
        if (v.resume.entreprises > 0) c.groupe.push({ nom: articleCourt(a.nom), total: v.resume.volume });
      }
    }
    const attente = zone && !ouverts.includes(zone.code) && this.ouverture ? (await this.ouverture.etatPourArtisan(tenant.companyId)).attente : false;
    const bientot = DEPARTEMENTS_GROUPE_BIENTOT.filter((c) => !ouverts.includes(c));
    return {
      // Les cartes : ce qui demande un geste d'abord (prix reçus), puis l'envoi le plus proche.
      cartes: [...cartes.values()].map((c) => ({ ...c, sessions: undefined })).sort((a, b) => Number(b.etape === "prix" && b.maPart.some((l) => !l.commande)) - Number(a.etape === "prix" && a.maPart.some((l) => !l.commande)) || a.envoiLe.localeCompare(b.envoiLe)),
      precedents: termines.map((b) => ({ id: b.id, nom: articleCourt(b.nom), lisible: quantiteLisible(b.quantite.valeur, b.quantite.reference), envoi: b.session ? dateEnvoi(new Date(b.session.clotureLe)) : null, issue: b.etat === "retire" ? "Retiré" : b.session?.commandeDeclaree ? "Commandé" : b.statut.libelle })),
      monDepartement: zone ? { ...zone, ouvert: ouverts.includes(zone.code), attente, bientot: ouverts.includes(zone.code) ? null : phraseBientotDans(zone.code) } : null,
      ouverts: ouverts.map((c) => ({ code: c, nom: nomDuDepartement(c) })),
      bientot: bientot.map((c) => ({ code: c, nom: nomDuDepartement(c) })),
      ligneZones: ligneOuvertBientot(ouverts, bientot),
      lieuConnu: await this.lieuConnu(tenant.companyId),
      artisan: unArtisanDuMetier("roofing"),
    };
  }

  /**
   * LE RAPPEL DE LA VEILLE : les entreprises qui ont, dans une liste travaillée depuis 45 jours, une ligne « Dispo en
   * groupé » de cette famille pas encore ajoutée, pour un chantier de ce département. Une ligne par entreprise.
   */
  async lignesDispoNonAjoutees(s: { departement: string; familleId: string }): Promise<{ companyId: string; href: string; article: string }[]> {
    if (!this.sessions) return [];
    const famille = (await this.sessions.catalogueArtisan(s.departement)).find((f) => f.id === s.familleId);
    if (!famille) return [];
    const types = new Set(famille.references.map((r) => r.type));
    const depuis = new Date(this.now().getTime() - 45 * 86_400_000);
    const projets = await this.prisma.project.findMany({ where: { status: "active", demo: false, lastActivityAt: { gte: depuis }, company: { suspenduLe: null } }, orderBy: { lastActivityAt: "desc" }, take: 400, select: { id: true, companyId: true, company: { select: { trades: true, memberships: { take: 1, orderBy: { createdAt: "asc" }, select: { userId: true, role: true } } } } } });
    const sorties: { companyId: string; href: string; article: string }[] = [];
    const vus = new Set<string>();
    for (const p of projets) {
      const m = p.company.memberships[0];
      if (!m || vus.has(p.companyId)) continue;
      const tenant: TenantContext = { companyId: p.companyId, userId: m.userId, role: m.role, trades: p.company.trades };
      try {
        if ((await this.zoneDuChantier(tenant, p.id))?.code !== s.departement) continue;
        const { lignes } = await this.lignesDuQuantitatif(tenant, p.id);
        const l = lignes.find((x) => (x.opportunite === "rejoindre" || x.opportunite === "proposer") && x.produit && types.has(x.produit.type));
        if (!l) continue;
        vus.add(p.companyId);
        sorties.push({ companyId: p.companyId, href: `/chantiers/${p.id}`, article: l.produit!.nom });
      } catch {
        // Une liste illisible ne bloque jamais le rappel des autres.
      }
    }
    return sorties;
  }

  /** La question de fin du quantitatif : les familles de la liste qui peuvent partir, et la date. Rien n'est créé. */
  async questionDuQuantitatif(tenant: TenantContext, projectId: string) {
    const { lignes, familles } = await this.lignesDuQuantitatif(tenant, projectId);
    const libres = lignes.filter((l) => l.opportunite === "rejoindre" || l.opportunite === "proposer");
    if (!libres.length || !this.sessions) return { question: null, cles: [] as string[] };
    const zone = await this.zoneDuChantier(tenant, projectId);
    const catalogue = zone ? await this.sessions.catalogueArtisan(zone.code) : [];
    const prochaine = catalogue.map((f) => new Date(f.prochaineCloture)).sort((a, b) => a.getTime() - b.getTime())[0];
    if (!prochaine) return { question: null, cles: [] as string[] };
    const types = new Set(libres.map((l) => l.produit?.type));
    const noms = catalogue.filter((f) => f.references.some((r) => types.has(r.type))).map((f) => f.nom);
    return { question: questionDeFin(noms.length ? noms : familles, prochaine), cles: libres.map((l) => l.key), envoiLe: prochaine.toISOString(), departement: zone };
  }

  /* ---------------------------------------------------------------------------------- mes besoins */

  private async besoinDe(db: Db, tenant: TenantContext, id: string): Promise<BesoinRow & { achat: AchatRow }> {
    if (!isUuid(id)) throw notFound("Besoin");
    // Isolation stricte : un besoin d'une autre entreprise n'existe pas pour celle-ci (404, jamais 403).
    const b = await db.besoinGroupeV1.findFirst({ where: { id, companyId: tenant.companyId }, include: { achat: true } });
    if (!b) throw notFound("Besoin");
    return b;
  }

  /**
   * UNE LIGNE PAR ARTICLE ET PAR SESSION (Greg, 5 décembre 2026) : les besoins actifs d'une entreprise dans un même
   * groupement sont UNE ligne pour l'artisan (un total, une offre). Chaque chantier garde sa rangée en interne : son lieu
   * de livraison (vu du négoce par commune) et le verrou de sa ligne de quantitatif.
   */
  private groupeActif(db: Db, companyId: string, achatId: string) {
    return db.besoinGroupeV1.findMany({ where: { companyId, achatId, statut: { in: ["indicatif", "confirme", "reconfirme"] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  }

  async vueBesoin(tenant: TenantContext, id: string) {
    const lu = await this.besoinDe(this.prisma, tenant, id);
    const actifs = await this.groupeActif(this.prisma, tenant.companyId, lu.achatId);
    // Une ligne retirée en entier reste UNE ligne (tous ses chantiers) ; un chantier retiré d'une ligne encore active
    // (« Retirer ce chantier », Greg, 5 décembre 2026) se lit comme cette ligne active.
    const groupe = lu.statut !== "retire" || actifs.length ? actifs : await this.prisma.besoinGroupeV1.findMany({ where: { companyId: tenant.companyId, achatId: lu.achatId, statut: "retire" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    // La ligne se lit toujours depuis sa première rangée (celle que suivent les liens et les gestes).
    const b = groupe.length && groupe[0]!.id !== lu.id ? await this.besoinDe(this.prisma, tenant, groupe[0]!.id) : lu;
    const rangees = groupe.length ? groupe : [lu];
    const a = b.achat;
    const p = produitV1(a.type)!;
    const maintenant = this.now();
    const etatA = a.statut as EtatAchatV1;
    const etatB = b.statut as EtatBesoinV1;
    const code = statutAfficheV1({ statut: etatA }, { statut: etatB });
    const peut = (action: Parameters<typeof peutBesoinV1>[2]) => !figeeParLaSession(a, action) && peutBesoinV1({ statut: etatA, reconfirmerAvant: a.reconfirmerAvant }, { statut: etatB }, action, maintenant).permis;
    const quantite = Math.round(rangees.reduce((t, r) => t + Number(r.quantite), 0) * 1000) / 1000;
    const historique = await this.prisma.historiqueBesoinGroupeV1.findMany({ where: { besoinId: { in: rangees.map((r) => r.id) }, companyId: tenant.companyId }, orderBy: { le: "asc" } });
    const projets = new Map(
      (await this.prisma.project.findMany({ where: { id: { in: rangees.map((r) => r.projectId).filter((x): x is string => !!x) }, companyId: tenant.companyId }, select: { id: true, name: true } })).map((x) => [x.id, x.name]),
    );
    const transmis = ["consultation", "offre_a_examiner"].includes(a.statut) && etatB !== "retire";
    const session = this.sessions ? await this.sessions.vuePourBesoin(tenant, b) : null;
    return {
      id: b.id,
      nom: b.designation,
      lot: a.lot,
      // Dans une session, l'étape se dit avec les mots de la session (« Négoces consultés », « Offre disponible »).
      statut: { code, libelle: session && etatB !== "retire" ? session.libelle : LIBELLES_STATUT_V1[code] },
      session,
      etat: etatB,
      quantite: { valeur: quantite, saisie: rangees.length > 1 ? quantite : n(b.quantiteSaisie), unite: b.uniteSaisie, parUnite: rangees.length > 1 ? null : n(b.parUnite), lisible: rangees.length > 1 ? quantiteAvecConversion(p, quantite, null) : quantiteAvecConversion(p, n(b.quantiteSaisie)!, b.parUnite ? { unite: b.uniteSaisie, parUnite: n(b.parUnite)! } : null), reference: p.unite },
      // Le détail par chantier (visible par l'artisan seul) : où livrer quoi.
      chantiers: rangees.map((r) => ({ besoinId: r.id, projectId: r.projectId, nom: r.projectId ? (projets.get(r.projectId) ?? null) : null, quantite: Number(r.quantite), reception: r.reception, lieu: r.lieu })),
      reception: b.reception,
      lieu: b.lieu,
      contraintes: b.contraintes,
      projectId: b.projectId,
      articleKey: b.articleKey,
      achat: await this.vuePublique(this.prisma, a),
      depuisPublication: await this.depuisMaPublication(b, p),
      actions: { modifier: peut("modifier_quantite"), retirer: peut("retirer") },
      avertissements: transmis ? { modification: PHRASE_MODIFICATION_TRANSMISE, retrait: PHRASE_RETRAIT_TRANSMIS } : null,
      retrait: b.retireLe ? { le: b.retireLe.toISOString(), motif: MOTIFS_V1.find((m) => m.id === b.motifRetrait)?.libelle ?? b.motifRetrait, precision: b.precisionRetrait } : null,
      historique: historique.map((h) => ({ type: h.type, le: h.le.toISOString(), transmis: h.transmis, detail: h.detail })),
    };
  }

  async mesBesoins(tenant: TenantContext) {
    this.exigerActif();
    const rows = await this.prisma.besoinGroupeV1.findMany({ where: { companyId: tenant.companyId }, orderBy: { createdAt: "desc" }, select: { id: true }, take: 200 });
    const vues = await Promise.all(rows.map((r) => this.vueBesoin(tenant, r.id)));
    // Une ligne par article et par session : les chantiers d'un même groupement n'en font qu'une ; une rangée retirée
    // d'un groupement encore actif n'est pas une ligne de plus.
    const actifs = new Set(vues.filter((v) => v.etat !== "retire").map((v) => v.achat.id));
    const vus = new Set<string>();
    const besoins = vues.filter((v) => {
      if (vus.has(v.id) || (v.etat === "retire" && actifs.has(v.achat.id))) return false;
      vus.add(v.id);
      return true;
    });
    // À faire : une offre de session à regarder.
    const aFaire = besoins.filter((b) => b.statut.code === "offre_a_examiner" && b.etat !== "retire");
    const enCours = besoins.filter((b) => !aFaire.includes(b) && b.etat !== "retire" && b.statut.code !== "achat_annule");
    const termines = besoins.filter((b) => !aFaire.includes(b) && !enCours.includes(b));
    return { aFaire, enCours, termines };
  }

  /* ------------------------------------------------------------------------- modifier, retirer */

  private async geste(tenant: TenantContext, id: string, action: Parameters<typeof peutBesoinV1>[2], faire: (tx: Tx, b: BesoinRow & { achat: AchatRow }, transmis: boolean) => Promise<void>) {
    this.exigerActif();
    assertCanWrite(tenant);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-besoin:${id}`}))`;
      const initial = await this.besoinDe(tx, tenant, id);
      if (initial.achat.sessionId) {
        const session = await tx.agSession.findUniqueOrThrow({ where: { id: initial.achat.sessionId }, select: { familleId: true, departement: true } });
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-session:${session.familleId}:${session.departement}`}))`;
      }
      // La clôture peut avoir figé ou reporté le besoin pendant l'attente du verrou.
      const b = initial.achat.sessionId ? await this.besoinDe(tx, tenant, id) : initial;
      const v = figeeParLaSession(b.achat, action) ?? peutBesoinV1({ statut: b.achat.statut as EtatAchatV1, reconfirmerAvant: b.achat.reconfirmerAvant }, { statut: b.statut as EtatBesoinV1 }, action, this.now());
      if (!v.permis) {
        const r = v as { raison: string; message: string };
        throw conflit(r.raison, r.message);
      }
      if (v.vers && v.vers !== b.statut && !transitionV1("besoin", b.statut, v.vers)) throw conflit("transition_refusee", "Ce changement n'est pas possible dans cet état.");
      await faire(tx, b, v.transmis);
    });
    return this.vueBesoin(tenant, id);
  }

  /** « Mettre à jour ma quantité » : ne retire jamais le besoin ; après la consultation, transmis aux négoces concernés. */
  async modifierQuantite(tenant: TenantContext, id: string, q: { quantite: number; parUnite: number | null; conversionConfirmee: boolean; quantiteInhabituelleConfirmee?: boolean }) {
    const seuilM2 = (await this.sessions?.reglages())?.seuilInhabituelM2 ?? 3000;
    let inhabituelle: { nom: string; unite: { pluriel: string } } | null = null;
    const vue = await this.geste(tenant, id, "modifier_quantite", async (tx, b, transmis) => {
      this.exigerQuantite(q.quantite, produitV1(b.achat.type)!.unite);
      // QUANTITÉ INHABITUELLE (Greg, 18 décembre 2026) : la même case qu'à la publication, jamais un refus.
      const v = quantiteInhabituelle({ type: b.achat.type, attributs: b.attributs as Record<string, string>, quantite: q.quantite, seuilM2 });
      if (v.inhabituelle && !q.quantiteInhabituelleConfirmee) throw conflit("quantite_inhabituelle", PHRASE_QUANTITE_INHABITUELLE, { lignes: [0] });
      if (v.inhabituelle) {
        inhabituelle = { nom: b.designation, unite: produitV1(b.achat.type)!.unite };
        await tx.besoinGroupeV1.update({ where: { id: b.id }, data: { quantiteInhabituelleLe: this.now() } });
      }
      // Unité de base seulement (30 novembre 2026) : la quantité saisie est la quantité.
      // Greg, 5 décembre 2026 : la quantité dite est le TOTAL de la ligne ; les autres chantiers gardent la leur.
      const autres = (await this.groupeActif(tx, b.companyId, b.achatId)).filter((r) => r.id !== b.id).reduce((t, r) => t + Number(r.quantite), 0);
      const quantite = Math.round((q.quantite - autres) * 1000) / 1000;
      if (quantite <= 0)
        throw validationFailed("Below other sites", { reason: "autres_chantiers", message: `Tes autres chantiers en comptent déjà ${quantiteLisible(autres, produitV1(b.achat.type)!.unite)} : la ligne ne descend pas en dessous.` });
      const avant = { quantite: Number(b.quantite), saisie: Number(b.quantiteSaisie) };
      await tx.besoinGroupeV1.update({ where: { id: b.id }, data: { quantite, quantiteSaisie: quantite, parUnite: null } });
      if (transmis && b.achat.volumeTransmis !== null) await tx.achatGroupeV1.update({ where: { id: b.achatId }, data: { volumeTransmis: { increment: quantite - avant.quantite } } });
      await tx.historiqueBesoinGroupeV1.create({ data: { besoinId: b.id, companyId: b.companyId, type: "quantite_modifiee", transmis, detail: { avant: avant.saisie, apres: q.quantite, motif: "quantite" } } });
    });
    const i = inhabituelle as { nom: string; unite: { pluriel: string } } | null;
    if (i) await this.surveiller(tenant, [{ nom: i.nom, quantite: q.quantite, unite: i.unite, verdict: { inhabituelle: true, raisons: ["seuil"], rapport: null } }], this.now()).catch(() => undefined);
    return vue;
  }

  /** « Confirmer le retrait » : le besoin sort des totaux ; après la consultation, retrait tardif (volumes transmis modifiés). */
  retirer(tenant: TenantContext, id: string, motif: MotifV1, precision: string | null) {
    if (!MOTIFS_V1.some((m) => m.id === motif && m.geste === "retirer")) throw validationFailed("Unknown withdrawal reason", { reason: "motif_inconnu" });
    return this.geste(tenant, id, "retirer", async (tx, b, transmis) => {
      // La ligne entière (tous ses chantiers) sort des totaux.
      for (const r of await this.groupeActif(tx, b.companyId, b.achatId)) {
        await tx.besoinGroupeV1.update({ where: { id: r.id }, data: { statut: "retire", retireLe: this.now(), motifRetrait: motif, precisionRetrait: precision?.trim() || null, retraitTardif: transmis } });
        if (transmis && b.achat.volumeTransmis !== null) await tx.achatGroupeV1.update({ where: { id: b.achatId }, data: { volumeTransmis: { decrement: Number(r.quantite) } } });
        await tx.historiqueBesoinGroupeV1.create({ data: { besoinId: r.id, companyId: b.companyId, type: "retire", transmis, detail: { motif, precision: precision?.trim() || null, quantite: Number(r.quantite) } } });
      }
    });
  }

  /**
   * « Retirer ce chantier » (Greg, 5 décembre 2026) : dans une ligne de plusieurs chantiers, un seul chantier sort ; la
   * quantité totale baisse d'autant, les autres chantiers gardent la leur. Le dernier chantier se retire par « Retirer ».
   */
  async retirerChantier(tenant: TenantContext, id: string) {
    let reste: string | null = null;
    await this.geste(tenant, id, "retirer", async (tx, b, transmis) => {
      const autres = (await this.groupeActif(tx, b.companyId, b.achatId)).filter((r) => r.id !== b.id);
      if (!autres.length) throw conflit("dernier_chantier", "C'est ton seul chantier sur cette ligne : utilise « Retirer » pour retirer le besoin.");
      reste = autres[0]!.id;
      await tx.besoinGroupeV1.update({ where: { id: b.id }, data: { statut: "retire", retireLe: this.now(), motifRetrait: "autre", precisionRetrait: "Chantier retiré de la ligne", retraitTardif: transmis } });
      if (transmis && b.achat.volumeTransmis !== null) await tx.achatGroupeV1.update({ where: { id: b.achatId }, data: { volumeTransmis: { decrement: Number(b.quantite) } } });
      await tx.historiqueBesoinGroupeV1.create({ data: { besoinId: b.id, companyId: b.companyId, type: "retire", transmis, detail: { motif: "autre", precision: "Chantier retiré de la ligne", quantite: Number(b.quantite), chantier: true } } });
    });
    return this.vueBesoin(tenant, reste ?? id);
  }

  /* --------------------------------------------------------------------- depuis un quantitatif */

  /** Les lignes d'un quantitatif classées par lot, avec leur mention et sa raison ; rien n'est coché d'office. */
  async lignesDuQuantitatif(tenant: TenantContext, projectId: string) {
    this.exigerActif();
    if (!isUuid(projectId)) throw notFound("Project");
    const { nom, lignes } = await this.ports.lignesDeListe(tenant, projectId);
    const faits = await faitsDesLignes(this.prisma, tenant.companyId, projectId, this.now());
    const lots = await this.prisma.lotLigneV1.findMany({ where: { projectId, companyId: tenant.companyId } });
    const lotDe = new Map(lots.map((l) => [l.articleKey, l.lot as LotV1]));
    // RÈGLE CHANGÉE (Greg, 29 novembre 2026, capture iPhone : « c'est l'ancien groupé ») : avant, toute ligne d'un produit
    // connu était proposée (tuiles, gouttières…), avec « À préciser » ; maintenant SEULES les lignes qui peuvent entrer dans
    // le catalogue ACTIF du département (familles activées dans l'admin) apparaissent. Une ligne dont il manque une valeur
    // de la référence est « À préciser » : elle ne se coche qu'après « Préciser » (le choix d'une référence du catalogue).
    // Tout le reste n'apparaît pas : il reste dans le quantitatif, pour les négoces. Rien n'est écrit en dur.
    // ZONE AUTOMATIQUE (27 décembre 2026) : le département du chantier (son lieu) ; sans lui, celui de l'entreprise.
    const zone = await this.zoneDuChantier(tenant, projectId);
    // Département fermé (Greg, 26 décembre 2026) : les lignes que le catalogue d'un département ouvert grouperait disent
    // « Groupé bientôt dans ton département » (discret, rien à toucher) ; rien n'est proposé à rejoindre.
    const bientot = !!zone && !(await this.zoneOuverte(zone.code));
    // Le catalogue d'un département fermé : celui du premier département ouvert QUI EN A UN (un département ouvert sans
    // famille activée ne dit rien de ce qui se groupera ; avant, seul le premier ouvert était regardé).
    let catalogue: Awaited<ReturnType<SessionsGroupeesService["catalogueActif"]>> = { familles: [], references: [] };
    if (this.sessions) {
      for (const dep of bientot ? ((await this.ouverture?.departementsOuverts()) ?? []) : zone ? [zone.code] : []) {
        catalogue = await this.sessions.catalogueActif(dep);
        if (catalogue.references.length) break;
      }
    }
    const maintenant = this.now();
    const referencesActives = catalogue.references.map((r) => r.id);
    const achats = zone && !bientot && referencesActives.length ? await this.prisma.achatGroupeV1.findMany({
      where: { departement: zone.code, statut: "ouvert", ouvertJusquau: { gt: maintenant }, referenceId: { in: referencesActives }, session: { statut: "ouverte", clotureLe: { gt: maintenant } } },
      select: { referenceId: true },
    }) : [];
    const groupesOuverts = new Set(achats.map((g) => g.referenceId));
    // « Aussi dans le groupé du [date] » (Greg, 7 décembre 2026) : la clôture de la session où la ligne est déjà.
    const tenues = await this.prisma.besoinGroupeV1.findMany({
      where: { companyId: tenant.companyId, projectId, articleKey: { not: null }, statut: { not: "retire" }, achat: { statut: { not: "annule" } } },
      select: { articleKey: true, achat: { select: { ouvertJusquau: true, session: { select: { clotureLe: true } } } } },
    });
    const clotureDe = new Map(tenues.map((t) => [t.articleKey!, (t.achat.session?.clotureLe ?? t.achat.ouvertJusquau)?.toISOString() ?? null]));
    const sorties = [];
    for (const l of lignes) {
      const f = faits(l.key);
      const c = classerLigneV1({ designation: l.designation, quantite: l.quantite ?? 0, unite: l.unite, lotChoisi: lotDe.get(l.key) ?? null, faits: { demandeEnvoyee: f.demandeEnvoyee, commandee: f.commandeeSeule || f.groupe?.statut === "accepte", enRecherche: false, dansUnAchatGroupe: !!f.groupe } });
      if (!c.produit) continue;
      const attributs = (c.produit.attributs ?? {}) as Record<string, string>;
      const correspondances = referencesDuBesoin(catalogue.references, { type: c.produit.type, attributs });
      if (correspondances.length > 1) continue;
      const ref = correspondances[0];
      // Les références que cette ligne peut encore devenir : même produit, aucune valeur écrite qui la contredit.
      const possibles = ref ? [] : referencesPossibles(catalogue.references, { type: c.produit.type, attributs });
      if (!ref && !possibles.length) continue;
      // Une ligne encore à régler dans la liste (question, quantité à vérifier) : à préciser d'abord.
      const aRegler = l.aRegler && c.selectionnable ? { mention: "a_preciser" as const, texte: "À préciser : ligne à régler dans ta liste", pourquoi: "Réponds d'abord à la question de cette ligne dans ta liste.", selectionnable: false } : {};
      const aChoisir = !ref && c.mention !== "deja_groupe" && c.mention !== "commandee" ? { mention: "a_preciser" as const, texte: "À préciser", pourquoi: "Précise l'article : choisis la référence du prochain achat groupé.", selectionnable: false } : {};
      // Une ligne déjà envoyée aux négoces peut aussi rejoindre le groupé (RÈGLE CHANGÉE, 7 décembre 2026).
      const libre = !f.commandeeSeule && !f.groupe;
      const opportunite = !libre ? null : bientot ? "bientot" : aRegler.mention || aChoisir.mention || c.mention === "a_preciser"
        ? "preciser"
        : ref && c.selectionnable ? (groupesOuverts.has(ref.id) ? "rejoindre" : "proposer") : null;
      sorties.push({ key: l.key, designation: l.designation, quantiteListe: l.quantite, unite: l.unite, ...c, ...aRegler, ...aChoisir, opportunite, auGroupe: f.groupe ? { cloture: clotureDe.get(l.key) ?? null } : null, references: possibles.map((r) => ({ libelle: r.libelle, attributs: r.attributs })) });
    }
    return { projectId, nom, zone, ...(bientot && zone ? { bientotDans: phraseBientotDans(zone.code) } : {}), familles: bientot ? [] : catalogue.familles, lignes: bientot ? sorties.filter((l) => l.opportunite === "bientot").map((l) => ({ ...l, selectionnable: false, references: [] })) : sorties, ...(bientot ? { bientot: true } : {}) };
  }

  /** « Lot : Couverture ▾ » : la correction d'UNE ligne, sans déplacer les autres. */
  async corrigerLot(tenant: TenantContext, projectId: string, key: string, lot: string) {
    this.exigerActif();
    assertCanWrite(tenant);
    if (!estLotV1(lot)) throw validationFailed("Unknown lot", { reason: "lot_inconnu" });
    if (!isUuid(projectId) || !(await this.prisma.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { id: true } }))) throw notFound("Project");
    await this.prisma.lotLigneV1.upsert({ where: { projectId_articleKey: { projectId, articleKey: key } }, create: { projectId, articleKey: key, companyId: tenant.companyId, lot }, update: { lot } });
    return { key, lot };
  }

  /* ---------------------------------------------------------------------------------- l'admin */

  /* ------------------------------------------------------------------- les alertes des participants */

  /* ------------------------------------------------------------------------ les rappels (tâche) */

  /**
   * La tâche planifiée des sessions (clôture, relance, analyse), puis les alertes du groupé du jour. RÈGLE CHANGÉE (Greg,
   * 9 décembre 2026) : « Plus que N jours avant la clôture » est remplacé par « Clôture dans 48 h » (alertes du groupé).
   */
  async rappels() {
    if (!this.options.actif) return { alertes: 0, sessions: null };
    const sessions = this.sessions ? await this.sessions.traiter() : null;
    // Le seuil d'ouverture d'un département (Greg, 26 décembre 2026) : prévenir, jamais ouvrir.
    const seuils = this.ouverture ? await this.ouverture.verifierSeuils().catch(() => []) : [];
    return { alertes: 0, sessions, seuils };
  }


  /** Un e-mail à l'entreprise ; false s'il n'est pas parti (jamais une exception qui casserait le parcours). */
  /**
   * LA CLOCHE À CHAQUE ÉTAPE (Greg, 18 novembre 2026 : « alerté à chaque étape d'un regroupement que j'ai rejoint ») :
   * reconfirmation, clôture, offre reçue, commande, annulation. Une alerte par fait (`cle`), jamais un nom d'entreprise.
   */
  private async alerter(companyId: string, a: { titre: string; detail: string; action: string; href: string; cle: string; genre?: "action" | "information" }) {
    await ecrireAlerte(this.prisma, companyId, { categorie: "groupe", genre: a.genre ?? "information", titre: a.titre, detail: a.detail.slice(0, 120), action: a.action, href: a.href, cle: a.cle }).catch(() => false);
  }

  private async envoyer(companyId: string, objet: string, lignes: string[]): Promise<boolean> {
    // Réglages de notification (Greg, 18 novembre 2026) : « Achats groupés » ou les e-mails coupés, rien ne part (et rien
    // n'est à réessayer : vrai). Avant : seule l'opposition en un clic était lue.
    const reglage = await this.prisma.reglageAlertes.findUnique({ where: { companyId } }).catch(() => null);
    if (reglage && (!reglage.groupe || !reglage.email)) return true;
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { emailsCoupesLe: true, contactEmail: true, memberships: { take: 1, orderBy: { createdAt: "asc" }, select: { user: { select: { email: true } } } } } });
    if (!c || c.emailsCoupesLe) return false;
    const to = c.contactEmail ?? c.memberships[0]?.user.email;
    if (!to) return false;
    try {
      // Une alerte à l'artisan porte sa désinscription en un clic, comme les autres (25 décembre 2026 ; avant : « Gérer tes e-mails »).
      const stop = this.options.lienStop ? ["", `Ne plus recevoir ces e-mails : ${this.options.lienStop(companyId)}`] : [];
      await this.email.send({ to, subject: objet, text: [...lignes.filter((l, i, t) => l || t[i - 1]), "", "Mobiiz", ...stop].join("\n") });
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * SESSIONS (Greg, 29 novembre 2026) : à la clôture, les quantités partent aux négoces et l'offre de chaque artisan se
 * calcule sur elles : ensuite on ne les modifie plus (le retrait reste toujours possible, l'artisan n'est jamais engagé).
 */
function figeeParLaSession(a: { sessionId: string | null; statut: string }, action: string): { permis: false; raison: string; message: string } | null {
  if (!a.sessionId) return null;
  // Pas de date dans une session (Greg, 29 novembre 2026) : « modifier la date » n'existe plus.
  if (action === "modifier_date") return { permis: false, raison: "session", message: "Pas de date à choisir dans une session : la clôture est la même pour tous." };
  if (a.statut === "ouvert" || !action.startsWith("modifier")) return null;
  return { permis: false, raison: "session_close", message: "La session est close : ta quantité est partie aux négoces. Tu peux encore retirer ton besoin." };
}

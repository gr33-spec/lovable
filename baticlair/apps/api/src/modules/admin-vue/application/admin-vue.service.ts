import { articlesLesPlusFrequents, formuleDe, type ArticleFrequent } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

/**
 * L'ESPACE ADMIN, VUE GLOBALE (Greg, 14 novembre 2026 : « ultra simple et intuitive, pas une usine à gaz […] un écran
 * d'accueil, tout accessible en 3 clics maximum »). LECTURE SEULE : ce service ne modifie rien. RGPD : seulement ce qui sert
 * au service (entreprise, formule, activité en NOMBRES, connexions) ; jamais le détail d'un chantier (ni ligne, ni client, ni
 * prix) ; chaque consultation d'une liste ou d'une fiche est journalisée par le contrôleur.
 */
const JOUR = 86_400_000;
const debutDuMois = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const moisAvant = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
/** Abonné : actif, ou en attente d'un renouvellement refusé. Un premier paiement refusé n'est pas un abonné (26 décembre 2026). */
const PAYANT = [{ statut: "actif" }, { statut: "echec", periodeFin: { not: null } }];
const estPayant = (a: { statut: string; periodeFin: Date | null }) => a.statut === "actif" || (a.statut === "echec" && !!a.periodeFin);

/** Le département lu dans l'adresse (code postal), sinon rien : jamais deviné. */
export function departementDe(adresse: string | null | undefined): string | null {
  const m = /\b(\d{2})\d{3}\b/.exec(adresse ?? "");
  return m ? m[1]! : null;
}

/** La ville lue dans l'adresse (après le code postal), sinon rien. */
export function villeDe(adresse: string | null | undefined): string | null {
  const m = /\b\d{5}\s+([^,\n]+)/.exec(adresse ?? "");
  return m ? m[1]!.trim() : null;
}

interface ChiffreDuMois {
  cle: "inscrits" | "payants" | "gratuit" | "revenus" | "inscriptions_semaine" | "negoces";
  valeur: number;
  /** La valeur de comparaison (début du mois, mois dernier ou semaine dernière) et ce qu'elle est. */
  avant: number;
  reference: string;
  lien: string;
}
export interface Probleme {
  type: "signalement" | "paiement_refuse" | "erreur_serveur" | "negoce_a_verifier" | "erreur_artisan" | "groupe_a_valider" | "quantite_inhabituelle";
  nombre: number;
  lien: string;
}

export interface FiltresArtisans {
  q?: string | undefined;
  metier?: string | undefined;
  departement?: string | undefined;
  formule?: string | undefined;
  promo?: string | undefined;
}

/** Une forme de correction : le geste, la ligne proposée et la ligne corrigée les plus vues, combien de fois, chez combien d'entreprises. */
export interface CorrectionFrequente {
  geste: string;
  cause: string | null;
  metier: string | null;
  fois: number;
  entreprises: number;
  proposee: string | null;
  corrigee: string | null;
  dernierLe: string;
}

export class AdminVueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Les comptes de visite de la démonstration ne comptent jamais. */
  private readonly vrais = { NOT: { memberships: { some: { user: { email: { endsWith: "@demo.mobiiz.fr" } } } } } };

  /**
   * LES CORRECTIONS LES PLUS FRÉQUENTES (Greg, 16 novembre 2026 : « enregistre les corrections que les artisans font sur
   * les listes (ligne proposée, ligne corrigée), pour améliorer les règles et le prompt. Montre-moi les corrections les
   * plus fréquentes dans l'admin »). Le journal existe déjà (`correction_event`, jamais réécrit) ; ici, ses gestes des 90
   * derniers jours sont rangés par forme (`patternKey` : le geste, sa cause, la famille, les premiers mots), avec la ligne
   * proposée et la ligne corrigée les plus souvent vues. Des matériaux seulement : jamais le nom d'une entreprise, d'un
   * chantier ni d'un client (les lignes sont anonymisées à la lecture). Les confirmations (« C'est bon ») ne comptent pas.
   */
  async correctionsFrequentes(maintenant = new Date()): Promise<{ depuis: string; total: number; corrections: CorrectionFrequente[] }> {
    const depuis = new Date(maintenant.getTime() - 90 * 86_400_000);
    const gestes = await this.prisma.correctionEvent.findMany({
      where: { createdAt: { gte: depuis }, action: { in: ["edit", "delete", "add"] } },
      select: { companyId: true, action: true, cause: true, before: true, after: true, context: true, patternKey: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });
    const ligne = (x: unknown): string | null => {
      const l = x as { designation?: string; quantity?: string | null; unit?: string | null } | null;
      if (!l?.designation) return null;
      return [l.designation.slice(0, 120), [l.quantity, l.unit].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
    };
    const formes = new Map<string, { action: string; cause: string | null; metier: string | null; fois: number; entreprises: Set<string>; paires: Map<string, { proposee: string | null; corrigee: string | null; fois: number }>; dernierLe: Date }>();
    for (const g of gestes) {
      const f = formes.get(g.patternKey) ?? { action: g.action, cause: g.cause, metier: ((g.context as { metier?: string } | null)?.metier ?? null) as string | null, fois: 0, entreprises: new Set<string>(), paires: new Map(), dernierLe: g.createdAt };
      f.fois++;
      f.entreprises.add(g.companyId);
      const [proposee, corrigee] = [ligne(g.before), ligne(g.after)];
      const cle = `${proposee ?? ""}→${corrigee ?? ""}`;
      const paire = f.paires.get(cle) ?? { proposee, corrigee, fois: 0 };
      paire.fois++;
      f.paires.set(cle, paire);
      formes.set(g.patternKey, f);
    }
    const corrections = [...formes.values()]
      .sort((a, b) => b.fois - a.fois || b.entreprises.size - a.entreprises.size)
      .slice(0, 40)
      .map((f) => {
        const exemple = [...f.paires.values()].sort((a, b) => b.fois - a.fois)[0]!;
        return { geste: f.action, cause: f.cause, metier: f.metier, fois: f.fois, entreprises: f.entreprises.size, proposee: exemple.proposee, corrigee: exemple.corrigee, dernierLe: f.dernierLe.toISOString() };
      });
    return { depuis: depuis.toISOString(), total: gestes.length, corrections };
  }

  /**
   * LES ARTICLES LES PLUS FRÉQUENTS (Greg, 29 novembre 2026 : « pour que je choisisse le prochain article à mettre en
   * groupé »). Tirés des listes que les artisans ont envoyées à leurs négoces ces 12 derniers mois (la copie figée de
   * chaque demande) : un article compte une fois par chantier. Chantiers de démonstration et comptes de visite exclus.
   * Des comptes seulement : jamais un nom d'entreprise, de chantier ni de client, ni une quantité, ni un prix.
   */
  async articlesFrequents(maintenant = this.now()): Promise<{ depuis: string; listes: number; articles: ArticleFrequent[]; propositions: { texte: string; departement: string | null; le: string }[] }> {
    const depuis = new Date(maintenant.getTime() - 365 * JOUR);
    const [demandes, references, propositions] = await Promise.all([
      this.prisma.priceRequest.findMany({
        where: { createdAt: { gte: depuis }, project: { demo: false }, company: this.vrais },
        select: { projectId: true, companyId: true, lines: true },
        orderBy: { createdAt: "desc" },
        take: 20_000,
      }),
      this.prisma.agReference.findMany({ select: { type: true, attributs: true, actif: true, famille: { select: { actif: true } } } }),
      // « Proposer un article » (Greg, 7 décembre 2026) : les mots de l'artisan et son département, jamais son nom.
      this.prisma.agPropositionArticle.findMany({ where: { createdAt: { gte: depuis } }, select: { texte: true, departement: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    ]);
    const r = articlesLesPlusFrequents(
      demandes.map((d) => ({
        chantier: d.projectId,
        entreprise: d.companyId,
        lignes: (Array.isArray(d.lines) ? (d.lines as { designation?: unknown }[]) : []).map((l) => ({ designation: typeof l?.designation === "string" ? l.designation : "" })),
      })),
      references.map((x) => ({ type: x.type, attributs: (x.attributs ?? {}) as Record<string, string>, active: x.actif && x.famille.actif })),
    );
    return { depuis: depuis.toISOString(), ...r, propositions: propositions.map((x) => ({ texte: x.texte, departement: x.departement, le: x.createdAt.toISOString() })) };
  }

  /**
   * Le bandeau « À regarder » de la vue d'ensemble : seulement les problèmes. RÈGLE CHANGÉE (Greg, 9 décembre 2026) : les
   * six cartes du 14 novembre (inscrits, payants, gratuit, revenus, inscriptions de la semaine, négoces) sont remplacées par
   * la vue d'ensemble (`TableauDeBordService`, `GET /v1/admin/vue/tableau`).
   */
  async accueil(): Promise<{ problemes: Probleme[] }> {
    const maintenant = this.now();
    const p = this.prisma;
    const [signalements, echecs, erreurs, aVerifier, erreursArtisans, groupeAValider, inhabituelles] = await Promise.all([
      p.signalement.count({ where: { statut: "nouveau" } }),
      p.abonnement.count({ where: { statut: "echec" } }),
      p.exceptionSupervision.count({ where: { statut: "ouverte", dernierLe: { gte: new Date(maintenant.getTime() - JOUR) } } }),
      p.compteNegoce.count({ where: { inscritLe: { not: null }, verification: "a_verifier" } }),
      // Centre de pilotage (Greg, 18 décembre 2026) : les erreurs techniques d'un artisan pas encore regardées, et les
      // sessions du groupé dont les offres attendent la validation de l'admin.
      p.erreurArtisan.count({ where: { statut: "nouveau" } }),
      p.agSession.count({ where: { statut: "analyse" } }),
      // Greg, 18 décembre 2026 : les quantités inhabituelles confirmées d'un groupé encore ouvert.
      p.besoinGroupeV1.count({ where: { quantiteInhabituelleLe: { not: null }, statut: { notIn: ["retire"] }, achat: { session: { statut: "ouverte" } } } }),
    ]);
    const problemes: Probleme[] = (
      [
        { type: "signalement", nombre: signalements, lien: "/admin/signalements" },
        { type: "erreur_artisan", nombre: erreursArtisans, lien: "/admin/signalements?vue=erreurs" },
        { type: "groupe_a_valider", nombre: groupeAValider, lien: "/admin/sessions-groupees" },
        { type: "paiement_refuse", nombre: echecs, lien: "/admin/artisans?formule=echec" },
        { type: "erreur_serveur", nombre: erreurs, lien: "/admin/supervision" },
        { type: "negoce_a_verifier", nombre: aVerifier, lien: "/admin/negoces?verifie=non" },
        { type: "quantite_inhabituelle", nombre: inhabituelles, lien: "/admin/sessions-groupees?onglet=sessions" },
      ] as Probleme[]
    ).filter((x) => x.nombre > 0);
    return { problemes };
  }

  /** Les chiffres du mois (inscrits, payants, revenus…) que lit « Pose ta question » ; plus affichés en cartes depuis le 9 décembre 2026. */
  private async chiffresDuMois(): Promise<{ cartes: ChiffreDuMois[]; problemes: Probleme[] }> {
    const maintenant = this.now();
    const mois = debutDuMois(maintenant);
    const moisDernier = moisAvant(maintenant);
    const semaine = new Date(maintenant.getTime() - 7 * JOUR);
    const semaineAvant = new Date(maintenant.getTime() - 14 * JOUR);
    const p = this.prisma;
    const [inscrits, inscritsAvant, payants, payantsAvant, revenus, revenusAvant, inscSemaine, inscSemaineAvant, negoces, negocesAvant, signalements, echecs, erreurs, aVerifier] = await Promise.all([
      p.company.count({ where: this.vrais }),
      p.company.count({ where: { ...this.vrais, createdAt: { lt: mois } } }),
      p.abonnement.count({ where: { OR: PAYANT } }),
      // Les abonnés d'avant ce mois : ceux qui ont payé une facture le mois dernier.
      p.factureAbonnement.findMany({ where: { emiseLe: { gte: moisDernier, lt: mois }, companyId: { not: null } }, distinct: ["companyId"], select: { companyId: true } }).then((x) => x.length),
      p.factureAbonnement.aggregate({ where: { emiseLe: { gte: mois } }, _sum: { montantHtCentimes: true } }).then((x) => (x._sum.montantHtCentimes ?? 0) / 100),
      p.factureAbonnement.aggregate({ where: { emiseLe: { gte: moisDernier, lt: mois } }, _sum: { montantHtCentimes: true } }).then((x) => (x._sum.montantHtCentimes ?? 0) / 100),
      p.company.count({ where: { ...this.vrais, createdAt: { gte: semaine } } }),
      p.company.count({ where: { ...this.vrais, createdAt: { gte: semaineAvant, lt: semaine } } }),
      p.compteNegoce.count({ where: { inscritLe: { not: null } } }),
      p.compteNegoce.count({ where: { inscritLe: { not: null, lt: mois } } }),
      p.signalement.count({ where: { statut: "nouveau" } }),
      p.abonnement.count({ where: { statut: "echec" } }),
      p.exceptionSupervision.count({ where: { statut: "ouverte", dernierLe: { gte: new Date(maintenant.getTime() - JOUR) } } }),
      p.compteNegoce.count({ where: { inscritLe: { not: null }, verification: "a_verifier" } }),
    ]);
    const cartes: ChiffreDuMois[] = [
      { cle: "inscrits", valeur: inscrits, avant: inscritsAvant, reference: "depuis le début du mois", lien: "/admin/artisans" },
      { cle: "payants", valeur: payants, avant: payantsAvant, reference: "par rapport au mois dernier", lien: "/admin/artisans?formule=payant" },
      { cle: "gratuit", valeur: Math.max(0, inscrits - payants), avant: Math.max(0, inscritsAvant - payantsAvant), reference: "depuis le début du mois", lien: "/admin/artisans?formule=gratuit" },
      { cle: "revenus", valeur: revenus, avant: revenusAvant, reference: "par rapport au mois dernier", lien: "/admin/artisans?formule=payant" },
      { cle: "inscriptions_semaine", valeur: inscSemaine, avant: inscSemaineAvant, reference: "par rapport à la semaine d'avant", lien: "/admin/artisans?recents=1" },
      { cle: "negoces", valeur: negoces, avant: negocesAvant, reference: "depuis le début du mois", lien: "/admin/negoces" },
    ];
    const problemes: Probleme[] = (
      [
        { type: "signalement", nombre: signalements, lien: "/admin/signalements" },
        { type: "paiement_refuse", nombre: echecs, lien: "/admin/artisans?formule=echec" },
        { type: "erreur_serveur", nombre: erreurs, lien: "/admin/supervision" },
        { type: "negoce_a_verifier", nombre: aVerifier, lien: "/admin/negoces?verifie=non" },
      ] as Probleme[]
    ).filter((x) => x.nombre > 0);
    return { cartes, problemes };
  }

  private async dernieresConnexions(companyIds: string[]): Promise<Map<string, Date>> {
    if (companyIds.length === 0) return new Map();
    const membres = await this.prisma.membership.findMany({ where: { companyId: { in: companyIds } }, select: { companyId: true, userId: true } });
    const sessions = await this.prisma.session.groupBy({ by: ["userId"], where: { userId: { in: membres.map((m) => m.userId) } }, _max: { updatedAt: true } });
    const parUser = new Map(sessions.map((s) => [s.userId, s._max.updatedAt]));
    const sortie = new Map<string, Date>();
    for (const m of membres) {
      const d = parUser.get(m.userId);
      if (d && (!sortie.has(m.companyId) || sortie.get(m.companyId)! < d)) sortie.set(m.companyId, d);
    }
    return sortie;
  }

  /**
   * LES DERNIÈRES CONNEXIONS (Greg, 14 décembre 2026 : « voir qui s'est connecté ») : les 100 dernières connexions des
   * artisans (comptes de démonstration exclus), la plus récente d'abord ; qui (prénom et e-mail), quelle entreprise, quand,
   * vu pour la dernière fois, et l'appareil en un mot. Jamais l'adresse IP ni la chaîne brute du navigateur.
   */
  async connexions(limite = 100) {
    const sessions = await this.prisma.session.findMany({
      where: { user: { NOT: { email: { endsWith: "@demo.mobiiz.fr" } }, memberships: { some: {} } } },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limite, 1), 200),
      select: { createdAt: true, updatedAt: true, userAgent: true, user: { select: { name: true, email: true, memberships: { take: 1, orderBy: { createdAt: "asc" }, select: { company: { select: { id: true, name: true } } } } } } },
    });
    return {
      items: sessions.map((s) => {
        const c = s.user.memberships[0]?.company ?? null;
        return { le: s.createdAt.toISOString(), vuLe: s.updatedAt.toISOString(), personne: s.user.name || null, email: s.user.email, companyId: c?.id ?? null, entreprise: c?.name || null, appareil: appareilDe(s.userAgent) };
      }),
    };
  }

  /**
   * LA LISTE DES ARTISANS (Greg, 9 décembre 2026 : « pour aider un artisan au téléphone ») : une recherche sur le nom, l'e-mail,
   * le téléphone, le SIRET et la ville ; des filtres Pro / gratuit, département et date d'inscription.
   */
  async artisans(f: FiltresArtisans & { recents?: boolean; inscrit?: string | undefined; tri?: string | undefined } = {}) {
    const jours = f.recents ? 7 : f.inscrit === "7j" ? 7 : f.inscrit === "30j" ? 30 : f.inscrit === "90j" ? 90 : null;
    const lignes = await this.prisma.company.findMany({
      where: { ...this.vrais, ...(jours ? { createdAt: { gte: new Date(this.now().getTime() - jours * JOUR) } } : f.inscrit === "plus" ? { createdAt: { lt: new Date(this.now().getTime() - 90 * JOUR) } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 2000,
      select: { id: true, name: true, trades: true, address: true, siret: true, phone: true, contactEmail: true, departement: true, createdAt: true, siretVerifieLe: true, suspenduLe: true, abonnement: { select: { statut: true, periodeFin: true, formule: true, periodicite: true, codePromo: true } }, memberships: { select: { user: { select: { email: true } } } } },
    });
    const connexions = await this.dernieresConnexions(lignes.map((l) => l.id));
    const q = (f.q ?? "").trim().toLowerCase();
    const chiffres = q.replace(/\D/g, "");
    const items = lignes
      .map((c) => {
        const payant = !!c.abonnement && estPayant(c.abonnement);
        const emails = [...new Set([c.contactEmail, ...c.memberships.map((m) => m.user.email)].filter((e): e is string => !!e).map((e) => e.toLowerCase()))];
        return {
          id: c.id,
          entreprise: c.name,
          metiers: c.trades,
          departement: departementDe(c.address) ?? c.departement ?? null,
          ville: villeDe(c.address),
          email: emails[0] ?? null,
          telephone: c.phone,
          formule: payant ? formuleDe(c.abonnement!.formule) : "gratuit",
          paiementRefuse: c.abonnement?.statut === "echec",
          codePromo: c.abonnement?.codePromo ?? null,
          inscritLe: c.createdAt.toISOString(),
          derniereConnexion: connexions.get(c.id)?.toISOString() ?? null,
          verifie: c.siretVerifieLe !== null,
          suspendu: c.suspenduLe !== null,
          _cherche: [c.name, c.address ?? "", c.siret ?? "", c.abonnement?.codePromo ?? "", ...emails].join(" ").toLowerCase(),
          _chiffres: [c.phone ?? "", c.siret ?? ""].join(" ").replace(/\D/g, ""),
        };
      })
      .filter((c) => !q || c._cherche.includes(q) || (c.departement ?? "") === q || (chiffres.length >= 4 && (c._chiffres.includes(chiffres) || c._chiffres.includes(chiffres.replace(/^33/, "0")))))
      .filter((c) => !f.metier || c.metiers.includes(f.metier))
      .filter((c) => !f.departement || c.departement === f.departement)
      .filter((c) => !f.promo || (c.codePromo ?? "").toLowerCase() === f.promo.toLowerCase())
      .filter((c) => !f.formule || (f.formule === "payant" ? c.formule !== "gratuit" : f.formule === "echec" ? c.paiementRefuse : c.formule === f.formule))
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- les deux champs de recherche ne sortent pas
      .map(({ _cherche, _chiffres, ...c }) => c);
    // « Trier par dernière connexion » (Greg, 14 décembre 2026) : les plus récents d'abord, les jamais connectés à la fin.
    if (f.tri === "connexion") items.sort((a, b) => (b.derniereConnexion ?? "").localeCompare(a.derniereConnexion ?? ""));
    return { total: items.length, items: items.slice(0, 500) };
  }

  /** Les demandes de prix reçues par un négoce (par son e-mail, dans les carnets des artisans) et celles où il a répondu. */
  private async reponsesParEmail(emails: string[]): Promise<Map<string, { recues: number; repondues: number }>> {
    const sortie = new Map<string, { recues: number; repondues: number }>();
    if (emails.length === 0) return sortie;
    const fiches = await this.prisma.supplier.findMany({ where: { email: { in: emails, mode: "insensitive" } }, select: { id: true, email: true } });
    const parFiche = new Map(fiches.map((s) => [s.id, s.email.toLowerCase()]));
    const envois = await this.prisma.priceRequestRecipient.findMany({ where: { supplierId: { in: fiches.map((s) => s.id) }, sentAt: { not: null } }, select: { supplierId: true, status: true, reponduLe: true } });
    for (const e of envois) {
      const email = parFiche.get(e.supplierId)!;
      const x = sortie.get(email) ?? { recues: 0, repondues: 0 };
      x.recues++;
      if (e.reponduLe || e.status === "received") x.repondues++;
      sortie.set(email, x);
    }
    return sortie;
  }

  async negoces(f: { q?: string | undefined; verifie?: string | undefined; famille?: string | undefined } = {}) {
    const comptes = await this.prisma.compteNegoce.findMany({ where: { inscritLe: { not: null } }, orderBy: { inscritLe: "desc" }, take: 2000, select: { id: true, enseigne: true, email: true, familles: true, generaliste: true, departements: true, verification: true, derniereConnexionLe: true, inscritLe: true } });
    const reponses = await this.reponsesParEmail(comptes.map((c) => c.email));
    const q = (f.q ?? "").trim().toLowerCase();
    const items = comptes
      .map((c) => {
        const r = reponses.get(c.email.toLowerCase()) ?? { recues: 0, repondues: 0 };
        return {
          id: c.id,
          nom: c.enseigne,
          familles: c.generaliste ? ["generaliste", ...c.familles] : c.familles,
          zone: c.departements,
          verifie: (c.verification ?? "valide") === "valide",
          demandesRecues: r.recues,
          tauxReponse: r.recues > 0 ? Math.round((r.repondues / r.recues) * 100) : null,
          derniereConnexion: c.derniereConnexionLe?.toISOString() ?? null,
          inscritLe: c.inscritLe?.toISOString() ?? null,
        };
      })
      .filter((c) => !q || c.nom.toLowerCase().includes(q) || c.zone.includes(q))
      .filter((c) => !f.verifie || (f.verifie === "oui") === c.verifie)
      .filter((c) => !f.famille || c.familles.includes(f.famille));
    return { total: items.length, items: items.slice(0, 500) };
  }

  /**
   * LA FICHE D'UN ARTISAN EN UN ÉCRAN (Greg, 9 décembre 2026 : pour l'aider au téléphone) : son entreprise, son abonnement
   * (état, dates, factures), son site, ses derniers quantitatifs et demandes aux négoces (titre, date, nombre de négoces et
   * de réponses : jamais une ligne ni un prix), ses participations au groupé, sa dernière connexion, toutes ses remontées
   * (signalements et erreurs), la note interne de l'admin, les e-mails et alertes que Mobiiz lui a envoyés, et le journal
   * des gestes de support. JAMAIS ses messages avec les négoces ni ses clients.
   */
  async ficheArtisan(id: string) {
    const c = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true, name: true, trades: true, address: true, departement: true, siret: true, siretVerifieLe: true, phone: true, contactEmail: true, prenom: true, createdAt: true, suspenduLe: true, abonnement: { select: { statut: true, formule: true, periodicite: true, periodeFin: true, echecLe: true, resiliationDemandeeLe: true, codePromo: true, createdAt: true } }, memberships: { orderBy: { createdAt: "asc" }, select: { role: true, user: { select: { id: true, name: true, email: true, emailVerified: true, motDePasseChoisi: true, createdAt: true } } } } },
    });
    if (!c) return null;
    const userIds = c.memberships.map((m) => m.user.id);
    const [listes, demandes, demandesEnvoyees, besoinsGroupes, negoces, factures, sessions, page, projets, envois, besoins, signalements, erreurs, note, emails, cloche, gestes] = await Promise.all([
      this.prisma.project.count({ where: { companyId: id } }),
      this.prisma.priceRequest.count({ where: { companyId: id } }),
      this.prisma.priceRequestRecipient.count({ where: { priceRequest: { companyId: id }, sentAt: { not: null } } }),
      this.prisma.besoinGroupeV1.count({ where: { companyId: id } }),
      this.prisma.supplier.count({ where: { companyId: id, archivedAt: null } }),
      this.prisma.factureAbonnement.findMany({ where: { companyId: id }, orderBy: { emiseLe: "desc" }, take: 12, select: { numero: true, emiseLe: true, montantHtCentimes: true, formule: true } }),
      this.prisma.session.findMany({ where: { userId: { in: userIds } }, orderBy: { updatedAt: "desc" }, take: 15, select: { createdAt: true, updatedAt: true } }),
      this.prisma.pageEntreprise.findUnique({ where: { companyId: id }, select: { adresse: true, visible: true, publieLe: true, masqueeLe: true, publie: true } }),
      this.prisma.project.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, createdAt: true, status: true } }),
      // Le nom d'un chantier porte souvent celui du client : l'admin ne le lit plus (26 décembre 2026).
      this.prisma.priceRequest.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, createdAt: true, recipients: { select: { sentAt: true, reponduLe: true, status: true } } } }),
      this.prisma.besoinGroupeV1.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, designation: true, quantite: true, statut: true, createdAt: true, retireLe: true, achat: { select: { session: { select: { clotureLe: true } } } } } }),
      this.prisma.signalement.findMany({ where: { OR: [{ companyId: id }, ...(userIds.length ? [{ userId: { in: userIds } }] : [])] }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, createdAt: true, statut: true, page: true, message: true, prevenuLe: true } }),
      this.prisma.erreurArtisan.findMany({ where: { companyId: id }, orderBy: { derniereLe: "desc" }, take: 30, select: { id: true, sorte: true, page: true, message: true, nombre: true, premiereLe: true, derniereLe: true, statut: true } }),
      this.prisma.noteAdminArtisan.findUnique({ where: { companyId: id } }),
      this.prisma.emailMobiiz.findMany({ where: { companyId: id }, orderBy: { envoyeLe: "desc" }, take: 30, select: { objet: true, envoyeLe: true } }),
      this.prisma.alerteCourte.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" }, take: 30, select: { titre: true, createdAt: true } }),
      this.prisma.journalAdmin.findMany({ where: { cible: id, action: { startsWith: "support:" } }, orderBy: { createdAt: "desc" }, take: 30, select: { action: true, email: true, createdAt: true } }),
    ]);
    const payant = !!c.abonnement && estPayant(c.abonnement);
    const principal = c.memberships[0]?.user ?? null;
    const messages = [...emails.map((e) => ({ canal: "email" as const, objet: e.objet, le: e.envoyeLe.toISOString() })), ...cloche.map((a) => ({ canal: "cloche" as const, objet: a.titre, le: a.createdAt.toISOString() }))].sort((x, y) => y.le.localeCompare(x.le)).slice(0, 40);
    const remontees = [
      ...signalements.map((x) => ({ id: x.id, type: "signalement" as const, le: x.createdAt.toISOString(), page: x.page, texte: x.message.slice(0, 300), nombre: 1, etat: x.prevenuLe ? "prevenu" : x.statut === "corrige" ? "regle" : x.statut, prevenuLe: x.prevenuLe?.toISOString() ?? null })),
      ...erreurs.map((x) => ({ id: x.id, type: "erreur" as const, sorte: x.sorte, le: x.derniereLe.toISOString(), premiereLe: x.premiereLe.toISOString(), page: x.page, texte: x.message, nombre: x.nombre, etat: x.statut, prevenuLe: null })),
    ].sort((x, y) => y.le.localeCompare(x.le));
    return {
      id: c.id,
      infos: { entreprise: c.name, metiers: c.trades, departement: departementDe(c.address) ?? c.departement ?? null, adresse: c.address, siret: c.siret, verifie: c.siretVerifieLe !== null, telephone: c.phone, email: c.contactEmail ?? principal?.email ?? null, prenom: c.prenom, inscritLe: c.createdAt.toISOString(), comptes: c.memberships.map((m) => ({ nom: m.user.name, email: m.user.email, role: m.role })) },
      compte: { email: principal?.email ?? null, emailConfirme: principal?.emailVerified ?? false, motDePasseChoisi: principal?.motDePasseChoisi ?? true, suspenduLe: c.suspenduLe?.toISOString() ?? null, derniereConnexion: sessions[0]?.updatedAt.toISOString() ?? null },
      abonnement: {
        formule: payant ? formuleDe(c.abonnement!.formule) : "gratuit",
        periodicite: payant ? c.abonnement!.periodicite : null,
        statut: c.abonnement?.statut ?? "aucun",
        depuis: c.abonnement?.createdAt.toISOString() ?? null,
        periodeFin: c.abonnement?.periodeFin?.toISOString() ?? null,
        paiementRefuseLe: c.abonnement?.statut === "echec" ? (c.abonnement.echecLe?.toISOString() ?? null) : null,
        resiliationDemandeeLe: c.abonnement?.resiliationDemandeeLe?.toISOString() ?? null,
        codePromo: c.abonnement?.codePromo ?? null,
        factures: factures.map((x) => ({ numero: x.numero, emiseLe: x.emiseLe.toISOString(), ht: x.montantHtCentimes / 100, formule: x.formule })),
      },
      site: page ? { adresse: page.adresse, enLigne: page.visible && !!page.publie && !page.masqueeLe, publieUneFois: !!page.publie, publieLe: page.publieLe?.toISOString() ?? null, masque: !!page.masqueeLe } : null,
      activite: { listes, demandes, demandesEnvoyees, besoinsGroupes, negoces },
      quantitatifs: projets.map((x) => ({ id: x.id, titre: "Quantitatif", le: x.createdAt.toISOString(), archive: x.status === "archived" })),
      demandesNegoces: envois.map((x) => ({ id: x.id, titre: "Demande de prix", le: x.createdAt.toISOString(), negoces: x.recipients.filter((r) => r.sentAt).length, reponses: x.recipients.filter((r) => r.reponduLe || r.status === "received").length })),
      groupe: besoins.map((x) => ({ id: x.id, article: x.designation, quantite: Number(x.quantite), statut: x.retireLe ? "retire" : x.statut, le: x.createdAt.toISOString(), session: x.achat.session?.clotureLe.toISOString() ?? null })),
      remontees,
      note: note ? { texte: note.texte, modifieLe: note.modifieLe.toISOString(), modifiePar: note.modifiePar } : null,
      messages,
      gestes: gestes.map((g) => ({ action: g.action.replace(/^support:/, ""), par: g.email, le: g.createdAt.toISOString() })),
      connexions: sessions.map((x) => ({ debut: x.createdAt.toISOString(), derniereActivite: x.updatedAt.toISOString() })),
    };
  }

  async ficheNegoce(id: string) {
    const c = await this.prisma.compteNegoce.findUnique({ where: { id }, select: { id: true, enseigne: true, email: true, siret: true, telephone: true, raisonSociale: true, familles: true, generaliste: true, departements: true, verification: true, inscritLe: true, invitationLe: true, conditionsAccepteesLe: true, conditionsVersion: true, derniereConnexionLe: true, desabonneLe: true, valideParAdminLe: true } });
    if (!c) return null;
    const r = (await this.reponsesParEmail([c.email])).get(c.email.toLowerCase()) ?? { recues: 0, repondues: 0 };
    const carnets = await this.prisma.supplier.count({ where: { email: { equals: c.email, mode: "insensitive" }, archivedAt: null } });
    return {
      id: c.id,
      infos: { nom: c.enseigne, raisonSociale: c.raisonSociale, email: c.email, telephone: c.telephone, siret: c.siret, familles: c.generaliste ? ["generaliste", ...c.familles] : c.familles, zone: c.departements, verifie: (c.verification ?? "valide") === "valide", verification: c.verification ?? "valide", inscritLe: c.inscritLe?.toISOString() ?? null, inviteLe: c.invitationLe?.toISOString() ?? null, conditions: c.conditionsAccepteesLe ? { le: c.conditionsAccepteesLe.toISOString(), version: c.conditionsVersion } : null, desabonneLe: c.desabonneLe?.toISOString() ?? null },
      abonnement: { formule: "gratuit" },
      activite: { demandesRecues: r.recues, reponses: r.repondues, tauxReponse: r.recues > 0 ? Math.round((r.repondues / r.recues) * 100) : null, artisansQuiLOnt: carnets },
      connexions: c.derniereConnexionLe ? [{ debut: c.derniereConnexionLe.toISOString(), derniereActivite: c.derniereConnexionLe.toISOString() }] : [],
    };
  }



  /**
   * LES CHIFFRES DE L'ASSISTANT « POSE TA QUESTION » : des agrégats seulement (jamais un nom d'artisan, jamais un chantier).
   * Les négoces qui ne répondent jamais sont nommés : ce sont des entreprises, et c'est la question posée.
   */
  async chiffres() {
    const maintenant = this.now();
    const { cartes, problemes } = await this.chiffresDuMois();
    const v = (cle: ChiffreDuMois["cle"]) => cartes.find((c) => c.cle === cle)!;
    const mois: { mois: string; inscriptions: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const de = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - i, 1));
      const a = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - i + 1, 1));
      mois.push({ mois: de.toISOString().slice(0, 7), inscriptions: await this.prisma.company.count({ where: { ...this.vrais, createdAt: { gte: de, lt: a } } }) });
    }
    const negoces = (await this.negoces()).items;
    const muets = negoces.filter((n) => n.demandesRecues >= 2 && n.tauxReponse === 0).map((n) => ({ nom: n.nom, demandesRecues: n.demandesRecues }));
    const [listes, demandes, besoinsGroupes, parFormule] = await Promise.all([
      this.prisma.project.count({ where: { createdAt: { gte: debutDuMois(maintenant) } } }),
      this.prisma.priceRequest.count({ where: { createdAt: { gte: debutDuMois(maintenant) } } }),
      this.prisma.besoinGroupeV1.count({ where: { createdAt: { gte: debutDuMois(maintenant) } } }),
      this.prisma.abonnement.groupBy({ by: ["formule"], where: { OR: PAYANT }, _count: { _all: true } }),
    ]);
    const recues = negoces.reduce((s, n) => s + n.demandesRecues, 0);
    const repondues = negoces.reduce((s, n) => s + (n.tauxReponse === null ? 0 : Math.round((n.tauxReponse * n.demandesRecues) / 100)), 0);
    const croissance = v("inscrits").avant > 0 ? Math.round(((v("inscrits").valeur - v("inscrits").avant) / v("inscrits").avant) * 1000) / 10 : null;
    return {
      date: maintenant.toISOString().slice(0, 10),
      artisans: { inscrits: v("inscrits").valeur, inscritsAuDebutDuMois: v("inscrits").avant, inscritsCeMois: v("inscrits").valeur - v("inscrits").avant, croissanceDuMoisPct: croissance, inscriptions7Jours: v("inscriptions_semaine").valeur, inscriptions7JoursDAvant: v("inscriptions_semaine").avant, inscriptionsParMois: mois },
      abonnements: { payants: v("payants").valeur, payantsLeMoisDernier: v("payants").avant, enGratuit: v("gratuit").valeur, parFormule: parFormule.reduce<Record<string, number>>((t, x) => ({ ...t, [formuleDe(x.formule)]: (t[formuleDe(x.formule)] ?? 0) + x._count._all }), {}), revenusDuMoisHt: v("revenus").valeur, revenusDuMoisDernierHt: v("revenus").avant, paiementsRefuses: problemes.find((x) => x.type === "paiement_refuse")?.nombre ?? 0 },
      negoces: { inscrits: v("negoces").valeur, aVerifier: problemes.find((x) => x.type === "negoce_a_verifier")?.nombre ?? 0, demandesRecues: recues, tauxDeReponsePct: recues > 0 ? Math.round((repondues / recues) * 100) : null, quiNeRepondentJamais: muets },
      activiteDuMois: { listesCreees: listes, demandesDePrix: demandes, besoinsEnAchatGroupe: besoinsGroupes },
      aTraiter: { bugsSignales: problemes.find((x) => x.type === "signalement")?.nombre ?? 0, erreursServeur24h: problemes.find((x) => x.type === "erreur_serveur")?.nombre ?? 0 },
    };
  }
}

export type ChiffresAdmin = Awaited<ReturnType<AdminVueService["chiffres"]>>;

const n = (x: number) => x.toLocaleString("fr-FR");
/**
 * LA RÉPONSE SANS MODÈLE (éteint, plafond atteint ou panne) : le code reconnaît le sujet de la question et donne les chiffres
 * correspondants. Jamais une réponse inventée : hors sujet connu, il le dit et liste ce qu'il sait.
 */
export function repondreParLeCode(question: string, c: ChiffresAdmin): string {
  const q = question.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const morceaux: string[] = [];
  if (/repond|muet|silenc/.test(q) && /negoc/.test(q)) {
    const m = c.negoces.quiNeRepondentJamais;
    morceaux.push(m.length ? `${m.length} négoce${m.length > 1 ? "s" : ""} n'${m.length > 1 ? "ont" : "a"} jamais répondu (au moins 2 demandes reçues) : ${m.map((x) => `${x.nom} (${x.demandesRecues} demandes)`).join(", ")}.` : "Aucun négoce avec au moins 2 demandes reçues n'est resté sans réponse.");
    if (c.negoces.tauxDeReponsePct !== null) morceaux.push(`Taux de réponse de l'ensemble des négoces inscrits : ${c.negoces.tauxDeReponsePct} %.`);
  } else if (/negoc/.test(q)) morceaux.push(`${n(c.negoces.inscrits)} négoce${c.negoces.inscrits > 1 ? "s" : ""} inscrit${c.negoces.inscrits > 1 ? "s" : ""}, dont ${n(c.negoces.aVerifier)} à vérifier. ${n(c.negoces.demandesRecues)} demandes reçues${c.negoces.tauxDeReponsePct !== null ? `, ${c.negoces.tauxDeReponsePct} % de réponses` : ""}.`);
  if (/croissan|evolu|progress/.test(q)) morceaux.push(c.artisans.croissanceDuMoisPct === null ? `Pas de croissance calculable : aucun inscrit au début du mois. ${n(c.artisans.inscritsCeMois)} inscription${c.artisans.inscritsCeMois > 1 ? "s" : ""} ce mois.` : `Croissance des inscrits ce mois : ${c.artisans.croissanceDuMoisPct.toLocaleString("fr-FR")} % (${n(c.artisans.inscritsAuDebutDuMois)} au début du mois, ${n(c.artisans.inscrits)} aujourd'hui).`);
  if (/inscri|artisan|compte/.test(q) && !/negoc/.test(q)) morceaux.push(`${n(c.artisans.inscritsCeMois)} inscription${c.artisans.inscritsCeMois > 1 ? "s" : ""} ce mois, ${n(c.artisans.inscriptions7Jours)} sur 7 jours. ${n(c.artisans.inscrits)} artisans inscrits en tout.`);
  if (/payant|abonn|formule|gratuit|\bpro\b|pro max/.test(q)) morceaux.push(`${n(c.abonnements.payants)} abonné${c.abonnements.payants > 1 ? "s" : ""} payant${c.abonnements.payants > 1 ? "s" : ""} (${Object.entries(c.abonnements.parFormule).map(([f, x]) => `${f} : ${x}`).join(", ") || "aucun"}), ${n(c.abonnements.enGratuit)} en Gratuit.`);
  if (/revenu|argent|chiffre d'affaires|\bca\b|gagn|euro/.test(q)) morceaux.push(`Revenus du mois : ${n(c.abonnements.revenusDuMoisHt)} € HT (mois dernier : ${n(c.abonnements.revenusDuMoisDernierHt)} € HT).`);
  if (/paiement|refus|impay/.test(q)) morceaux.push(`${n(c.abonnements.paiementsRefuses)} paiement${c.abonnements.paiementsRefuses > 1 ? "s" : ""} refusé${c.abonnements.paiementsRefuses > 1 ? "s" : ""} en cours.`);
  if (/bug|signal|erreur|probleme/.test(q)) morceaux.push(`${n(c.aTraiter.bugsSignales)} bug${c.aTraiter.bugsSignales > 1 ? "s" : ""} signalé${c.aTraiter.bugsSignales > 1 ? "s" : ""} à traiter, ${n(c.aTraiter.erreursServeur24h)} erreur${c.aTraiter.erreursServeur24h > 1 ? "s" : ""} serveur sur 24 heures.`);
  if (/liste|demande|activit|groupe/.test(q) && morceaux.length === 0) morceaux.push(`Ce mois : ${n(c.activiteDuMois.listesCreees)} listes créées, ${n(c.activiteDuMois.demandesDePrix)} demandes de prix, ${n(c.activiteDuMois.besoinsEnAchatGroupe)} besoins en achat groupé.`);
  if (morceaux.length === 0) return "Je n'ai pas de chiffre pour cette question. Je sais répondre sur : les inscrits et leur croissance, les abonnés et les revenus, les paiements refusés, les négoces et leur taux de réponse, l'activité du mois, les bugs signalés.";
  return morceaux.join(" ");
}

/** L'appareil en un mot, d'après le navigateur (jamais la chaîne brute). */
export function appareilDe(ua: string | null): string {
  if (!ua) return "Inconnu";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "Android" : "Tablette Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "PC Windows";
  if (/Linux/i.test(ua)) return "Ordinateur (Linux)";
  return "Autre";
}

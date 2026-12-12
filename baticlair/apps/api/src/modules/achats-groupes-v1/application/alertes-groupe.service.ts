import {
  actionDeLAlerte,
  CANAUX_GROUPE_DEFAUT,
  choisirDuJour,
  debutDuJourAParis,
  departement as departementConnu,
  emailDuJour,
  encoreUtile,
  estTypeAlerteGroupe,
  heurePermise,
  lendemainPermis,
  lireCanauxGroupe,
  peutRecevoirAjout,
  prochainCreneau,
  texteAlerteGroupe,
  TYPES_DANS_L_EMAIL,
  zoneDuCodePostal,
  type CanauxGroupe,
  type DonneesAlerteGroupe,
  type TypeAlerteGroupe,
} from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { notFound } from "../../../platform/errors/domain-error.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import type { PushSender } from "../../../platform/push/push.port.js";

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HEURES = 3_600_000;

/** Une session telle que les alertes la lisent : son département, sa clôture, sa famille (nom et métier). */
export interface SessionPourAlerte {
  id: string;
  departement: string;
  clotureLe: Date;
  famille: { nom: string; metier: string };
}

/** Ce qu'une vignette montre : une seule à la fois, la plus récente, tant qu'elle a un sens et n'est pas fermée. */
export interface VignetteGroupe {
  id: string;
  type: TypeAlerteGroupe;
  titre: string;
  texte: string;
  href: string;
  action: "Ajouter" | "Voir";
  clotureLe: string | null;
}

/**
 * LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026). Chaque alerte est d'abord POSÉE (une ligne par entreprise et par fait :
 * jamais deux fois), prévue au prochain créneau permis ; puis DISTRIBUÉE : au plus une par jour et par artisan, la plus
 * utile d'abord, sur le téléphone (Web Push) et dans l'appli (la cloche et la vignette) selon sa grille de réglages. L'e-mail
 * ne part qu'une fois par jour, à 7 h 30 : « Ton groupé du jour » reprend l'ouverture, le rappel 48 h et l'offre.
 * Jamais un nom d'entreprise ni un volume. Un envoi qui échoue n'arrête rien.
 */
export class AlertesGroupeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushSender,
    private readonly email: TransactionalEmailSender,
    private readonly options: { webAppUrl: string; lienStop?: (companyId: string) => string; adresseDe?: (companyId: string) => Promise<string | null>; /** Faux : rien n'est posé (`ALERTES_GROUPE=off`), sauf par la route de test. */ actif?: boolean },
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Faux quand `ALERTES_GROUPE=off` : rien n'est posé ni annoncé (les sessions ne sont pas ouvertes d'avance). */
  get actif(): boolean {
    return this.options.actif !== false;
  }

  /* ---------------------------------------------------------------------------------- qui, et comment */

  private async reglage(companyId: string): Promise<{ groupe: boolean; push: boolean; email: boolean; canaux: CanauxGroupe }> {
    const r = await this.prisma.reglageAlertes.findUnique({ where: { companyId } }).catch(() => null);
    return { groupe: r?.groupe ?? true, push: r?.push ?? true, email: r?.email ?? true, canaux: r ? lireCanauxGroupe(r.groupeCanaux) : CANAUX_GROUPE_DEFAUT };
  }

  /**
   * Les artisans du métier dans le département (zone des achats groupés : le département choisi, sinon le code postal de
   * l'adresse), avec leur dernière venue dans Mobiiz (le plus récent des membres).
   */
  async artisansDuDepartement(metier: string, departement: string): Promise<{ id: string; derniereVisite: Date | null }[]> {
    const cs = await this.prisma.company.findMany({
      where: { trades: { has: metier } },
      select: { id: true, departement: true, address: true, memberships: { select: { user: { select: { lastSeenAt: true } } } } },
    });
    return cs
      .filter((c) => (departementConnu(c.departement)?.code ?? zoneDuCodePostal(c.address)) === departement)
      .map((c) => {
        const t = Math.max(0, ...c.memberships.map((m) => m.user.lastSeenAt?.getTime() ?? 0));
        return { id: c.id, derniereVisite: t ? new Date(t) : null };
      });
  }

  /**
   * POSER une alerte pour une entreprise : rien si elle a coupé les achats groupés ou tous les canaux de ce type ; jamais
   * deux fois le même fait (`cle`). Prévue tout de suite, ou au prochain créneau permis (7 h 30, pas le dimanche).
   */
  async poser(companyId: string, type: TypeAlerteGroupe, session: SessionPourAlerte, a: { cle: string; href: string; article?: string | null; artisans?: number; essai?: boolean }): Promise<boolean> {
    if (this.options.actif === false && !a.essai) return false;
    const r = await this.reglage(companyId);
    if (!r.groupe) return false;
    const c = r.canaux[type];
    if (!(c.telephone && r.push) && !c.appli && !(c.email && r.email)) return false;
    const maintenant = this.now();
    const d: DonneesAlerteGroupe = { departement: session.departement, famille: session.famille.nom, metier: session.famille.metier, cloture: session.clotureLe, article: a.article ?? null, ...(a.artisans ? { artisans: a.artisans } : {}) };
    const { titre, texte } = texteAlerteGroupe(type, d, maintenant);
    const fait = await this.prisma.alerteGroupe.createMany({ data: [{ companyId, type, sessionId: session.id, cle: a.cle.slice(0, 200), titre, texte, href: a.href.slice(0, 500), prevueLe: a.essai ? maintenant : prochainCreneau(maintenant) }], skipDuplicates: true });
    return fait.count === 1;
  }

  /** « Un artisan vient de s'ajouter » : au plus deux par session, et seulement à qui est venu depuis 60 jours. */
  async peutRecevoirAjout(companyId: string, sessionId: string, derniereVisite: Date | null): Promise<boolean> {
    const deja = await this.prisma.alerteGroupe.count({ where: { companyId, sessionId, type: "ajout", perdueLe: null } });
    return peutRecevoirAjout({ ajoutsDejaRecusDansLaSession: deja, derniereVisite, maintenant: this.now() });
  }

  /* ----------------------------------------------------------------------------------- la distribution */

  /**
   * DISTRIBUER ce qui est dû (toutes les entreprises, ou celles données) : au plus une alerte par jour et par artisan ; une
   * alerte d'une session close entre-temps est jetée ; l'offre en trop attend le lendemain. Rend le nombre d'alertes parties.
   */
  async distribuer(companyIds?: readonly string[], essai = false): Promise<number> {
    const maintenant = this.now();
    if (!essai && !heurePermise(maintenant)) return 0;
    const dues = await this.prisma.alerteGroupe.findMany({ where: { envoyeeLe: null, perdueLe: null, prevueLe: { lte: maintenant }, ...(companyIds ? { companyId: { in: [...companyIds] } } : {}) }, distinct: ["companyId"], select: { companyId: true } });
    let parties = 0;
    for (const { companyId } of dues) parties += await this.distribuerA(companyId).catch(() => 0);
    return parties;
  }

  private async distribuerA(companyId: string): Promise<number> {
    const maintenant = this.now();
    const choisie = await this.prisma.$transaction(async (tx) => {
      // Deux distributions au même instant : une seule décide (verrou par entreprise, relu sous le verrou).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-alerte:${companyId}`}))`;
      const dues = await tx.alerteGroupe.findMany({ where: { companyId, envoyeeLe: null, perdueLe: null, prevueLe: { lte: maintenant } }, include: { session: { select: { statut: true, clotureLe: true } } }, orderBy: { createdAt: "asc" } });
      const utiles = dues.filter((a) => estTypeAlerteGroupe(a.type) && encoreUtile(a.type, a.session, maintenant));
      const inutiles = dues.filter((a) => !utiles.includes(a));
      if (inutiles.length) await tx.alerteGroupe.updateMany({ where: { id: { in: inutiles.map((a) => a.id) } }, data: { perdueLe: maintenant } });
      if (!utiles.length) return null;
      const deja = (await tx.alerteGroupe.count({ where: { companyId, envoyeeLe: { gte: debutDuJourAParis(maintenant) } } })) > 0;
      const choix = choisirDuJour(utiles.map((a) => ({ id: a.id, type: a.type as TypeAlerteGroupe })), deja);
      if (choix.reporter.length) await tx.alerteGroupe.updateMany({ where: { id: { in: choix.reporter } }, data: { prevueLe: lendemainPermis(maintenant) } });
      if (choix.jeter.length) await tx.alerteGroupe.updateMany({ where: { id: { in: choix.jeter } }, data: { perdueLe: maintenant } });
      if (!choix.envoyer) return null;
      await tx.alerteGroupe.update({ where: { id: choix.envoyer }, data: { envoyeeLe: maintenant } });
      return utiles.find((a) => a.id === choix.envoyer)!;
    });
    if (!choisie) return 0;
    const type = choisie.type as TypeAlerteGroupe;
    const r = await this.reglage(companyId);
    const c = r.canaux[type];
    let telephone = 0;
    if (c.telephone && r.push) {
      const membres = await this.prisma.membership.findMany({ where: { companyId }, select: { userId: true } });
      const appareils = await this.prisma.pushSubscription.findMany({ where: { userId: { in: membres.map((m) => m.userId) } } });
      for (const a of appareils) {
        const envoi = await this.push.send(a, { title: choisie.titre, body: choisie.texte, url: choisie.href, tag: `groupe-${choisie.id}` }).catch(() => "failed" as const);
        if (envoi === "gone") await this.prisma.pushSubscription.deleteMany({ where: { endpoint: a.endpoint } });
        if (envoi === "sent") telephone++;
      }
    }
    if (c.appli) {
      await ecrireAlerte(this.prisma, companyId, { categorie: "groupe", genre: type === "offre" ? "action" : "information", titre: choisie.titre, detail: choisie.texte.slice(0, 120), action: actionDeLAlerte(type), href: choisie.href, cle: `agal:${choisie.id}` }).catch(() => false);
    }
    await this.prisma.alerteGroupe.update({ where: { id: choisie.id }, data: { canaux: { telephone: telephone > 0, appli: c.appli } } });
    return 1;
  }

  /* --------------------------------------------------------------------------------- l'e-mail du matin */

  /**
   * « Ton groupé du jour » (Greg : UNIQUEMENT le récapitulatif du jour, à 7 h 30) : les alertes parties depuis le dernier
   * e-mail parmi l'ouverture, le rappel 48 h et l'offre, si leur case « E-mail » est cochée. Une fois par jour au plus ;
   * un échec de l'envoi laisse les alertes pour le prochain matin. `force` : le bouton de l'admin du site de test.
   */
  async emailDuMatin(force = false): Promise<number> {
    const maintenant = this.now();
    if (!force && !heurePermise(maintenant)) return 0;
    const lignes = await this.prisma.alerteGroupe.findMany({
      where: { envoyeeLe: { not: null, gte: new Date(maintenant.getTime() - 48 * HEURES) }, emailLe: null, type: { in: [...TYPES_DANS_L_EMAIL] } },
      include: { session: { select: { statut: true, clotureLe: true } } },
      orderBy: { envoyeeLe: "asc" },
    });
    const parEntreprise = new Map<string, typeof lignes>();
    for (const l of lignes) parEntreprise.set(l.companyId, [...(parEntreprise.get(l.companyId) ?? []), l]);
    let envoyes = 0;
    for (const [companyId, ls] of parEntreprise) {
      // Une fois par jour : un e-mail déjà parti aujourd'hui (à Paris) fait attendre le matin suivant.
      if (!force && (await this.prisma.alerteGroupe.count({ where: { companyId, emailLe: { gte: debutDuJourAParis(maintenant) } } }))) continue;
      const r = await this.reglage(companyId);
      const coupe = (await this.prisma.company.findUnique({ where: { id: companyId }, select: { emailsCoupesLe: true } }))?.emailsCoupesLe;
      const gardees = ls.filter((l) => estTypeAlerteGroupe(l.type) && r.canaux[l.type].email && encoreUtile(l.type, l.session, maintenant));
      // Pris d'abord (jamais deux e-mails pour les mêmes alertes), remis si l'envoi échoue.
      const prises = await this.prisma.alerteGroupe.updateMany({ where: { id: { in: ls.map((l) => l.id) }, emailLe: null }, data: { emailLe: maintenant } });
      if (prises.count !== ls.length || !gardees.length || !r.groupe || !r.email || coupe) continue;
      const to = this.options.adresseDe ? await this.options.adresseDe(companyId) : null;
      if (!to) continue;
      const lien = (h: string) => `${this.options.webAppUrl}${h}`;
      const m = emailDuJour(gardees.map((l) => ({ titre: l.titre, texte: l.texte, href: l.href })), lien);
      const stop = this.options.lienStop ? `\n\nNe plus recevoir ces e-mails : ${this.options.lienStop(companyId)}` : "";
      const p = (t: string) => `<p style="margin:0 0 14px">${t}</p>`;
      const html = [
        p("Bonjour,"),
        ...gardees.map((l) => `<div style="margin:0 0 16px;padding:12px 14px;border-left:3px solid #FED206;background:#FBFAF6"><strong>${echapper(l.titre)}</strong><br>${echapper(l.texte)}</div>`),
        `<p style="margin:0 0 16px"><a class="m-bouton" href="${echapper(m.bouton.url)}" style="display:inline-block;padding:13px 24px;border-radius:12px;background:#FED206;color:#141414;font-weight:800;text-decoration:none">${echapper(m.bouton.libelle)}</a></p>`,
      ].join("");
      try {
        await this.email.send({ to, subject: m.objet, text: `${m.texte}${stop}`, html });
        envoyes++;
      } catch {
        await this.prisma.alerteGroupe.updateMany({ where: { id: { in: ls.map((l) => l.id) } }, data: { emailLe: null } });
      }
    }
    return envoyes;
  }

  /* ------------------------------------------------------------------------------------- la vignette */

  /** La vignette du haut de l'accueil et de l'onglet Groupés : la dernière alerte « appli », pas fermée, encore utile. */
  async vignette(companyId: string): Promise<VignetteGroupe | null> {
    // Le site de test n'a pas de tâche planifiée : ouvrir l'appli distribue ce qui attend (aux heures permises).
    await this.distribuer([companyId]).catch(() => 0);
    const maintenant = this.now();
    const ls = await this.prisma.alerteGroupe.findMany({
      where: { companyId, envoyeeLe: { not: null, gte: new Date(maintenant.getTime() - 7 * 24 * HEURES) }, vignetteFermeeLe: null },
      include: { session: { select: { statut: true, clotureLe: true } } },
      orderBy: { envoyeeLe: "desc" },
      take: 5,
    });
    const l = ls.find((x) => estTypeAlerteGroupe(x.type) && (x.canaux as { appli?: boolean }).appli === true && encoreUtile(x.type, x.session, maintenant));
    if (!l) return null;
    const type = l.type as TypeAlerteGroupe;
    return { id: l.id, type, titre: l.titre, texte: l.texte, href: l.href, action: actionDeLAlerte(type), clotureLe: type === "offre" ? null : l.session.clotureLe.toISOString() };
  }

  /** ✕ : la vignette ne revient pas pour la même alerte. */
  async fermerVignette(companyId: string, id: string): Promise<{ ok: true }> {
    const fait = await this.prisma.alerteGroupe.updateMany({ where: { id, companyId }, data: { vignetteFermeeLe: this.now() } });
    // L'alerte d'une autre entreprise n'existe pas pour celle-ci (404, jamais « ok »).
    if (!fait.count) throw notFound("Alerte");
    return { ok: true };
  }
}

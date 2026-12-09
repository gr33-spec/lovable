import { adresseNue, alertePropositionNegoce, lireCanauxGroupe, REGLAGES_ALERTES_DEFAUT, type ElementBoite, type ReglagesAlertes } from "@baticlair/domain";
import { memeExpediteur } from "../../adresse-mobiiz/index.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { NotificationsMessagesService } from "../../../platform/notifications/notifications-messages.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import type { MissionsService } from "./missions.service.js";

/** Ce qui est parti au nom de l'artisan, en mots simples. */
const LIBELLE_ENVOI: Record<string, string> = { demande: "Demande de prix", commande: "Bon de commande", reponse: "Ta réponse", relance: "Relance automatique", prevenir: "Autres négoces prévenus" };

const nomExpediteur = (de: string) => /^\s*"?([^"<]+?)"?\s*</.exec(de)?.[1]?.trim() || de.replace(/[<>]/g, "").trim();

/**
 * « MESSAGES ET RÉPONSES » ET LA CLOCHE (Greg, 10 novembre 2026). L'interface est commune, les circuits restent SÉPARÉS : une
 * conversation Missions vient de `conversation_mission` ; une réponse de négoce vient de `email_recu_artisan` (e-mail reçu
 * sur l'adresse Mobiiz) ou de la réponse saisie par le lien d'une demande (`PriceRequestRecipient`). Aucune table commune,
 * aucune écriture croisée : cette classe ne fait que LIRE les deux et les présenter côte à côte, par entreprise.
 */
export class BoiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly missions: MissionsService,
    private readonly missionsActives: () => Promise<boolean>,
    /** L'e-mail unique de notification : ouvrir sa messagerie annule les e-mails qui attendaient (déjà vus). */
    private readonly notificationsMessages: NotificationsMessagesService | null = null,
    private readonly domaineInterne: string | null = null,
  ) {}

  async boite(t: TenantContext): Promise<{ items: ElementBoite[]; missions: boolean }> {
    const missions = await this.missionsActives();
    const [conversations, emails, reponses, lues, alertes, site] = await Promise.all([
      missions ? this.missions.conversations(t, "toutes").then((r) => r.items) : [],
      this.prisma.emailRecuArtisan.findMany({
        // Les indésirables n'entrent jamais dans la boîte (Greg, 22 novembre 2026).
        // Une réponse de client vit dans le fil de sa demande (« Client »), jamais parmi les négoces.
        where: { companyId: t.companyId, indesirable: false, messageSiteId: null },
        orderBy: { recuLe: "desc" },
        take: 150,
        select: { id: true, de: true, objet: true, texte: true, recuLe: true, luLe: true, projectId: true, fichiers: { select: { nom: true } }, recipient: { select: { supplier: { select: { name: true } }, priceRequest: { select: { project: { select: { name: true } } } } } } },
      }),
      this.prisma.priceRequestRecipient.findMany({
        where: { priceRequest: { companyId: t.companyId }, reponduLe: { not: null } },
        orderBy: { reponduLe: "desc" },
        take: 100,
        select: { id: true, reponduLe: true, commandeLe: true, supplier: { select: { name: true } }, priceRequest: { select: { projectId: true, project: { select: { name: true } } } } },
      }),
      this.prisma.lectureBoite.findMany({ where: { companyId: t.companyId }, select: { cle: true } }),
      // Lot G (Greg, 15 novembre 2026) : les messages de Mobiiz (achats groupés, conseils) entrent dans la même boîte, avec
      // le MÊME état lu que la cloche (`lu_le`). Les alertes « prix » et « missions » n'y sont pas : leur réponse ou leur
      // conversation y figure déjà, on ne la montre pas deux fois.
      this.prisma.alerteCourte.findMany({ where: { companyId: t.companyId, supprimeeLe: null, categorie: { in: ["groupe", "conseils"] } }, orderBy: { createdAt: "desc" }, take: 60 }),
      // Greg, 17 novembre 2026 : les demandes de devis reçues sur « Mon site ».
      this.prisma.messageSite.findMany({
        where: { companyId: t.companyId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, nom: true, commune: true, message: true, createdAt: true, luLe: true, recus: { where: { indesirable: false }, orderBy: { recuLe: "desc" }, select: { texte: true, recuLe: true, luLe: true } } },
      }),
    ]);
    const dejaLues = new Set(lues.map((l) => l.cle));
    const items: ElementBoite[] = [
      ...conversations.map((c) => ({ cle: `mission:${c.id}`, sorte: "mission" as const, titre: c.entreprise.nom, sujet: c.sujet, extrait: c.extrait, le: c.le, nonLu: c.nonLu, href: `/messages/${c.id}` })),
      ...emails.map((e) => {
        const chantier = e.recipient?.priceRequest.project.name ?? null;
        const pieces = e.fichiers.length;
        return {
          cle: `negoce:${e.id}`,
          sorte: "negoce" as const,
          titre: e.recipient?.supplier.name ?? nomExpediteur(e.de),
          sujet: chantier ? `Nouvelle proposition · ${chantier}` : e.objet || "E-mail reçu",
          extrait: pieces > 0 ? `${pieces > 1 ? `${pieces} pièces jointes` : e.fichiers[0]!.nom}` : (e.texte ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "Sans texte",
          le: e.recuLe.toISOString(),
          nonLu: !e.luLe,
          href: `/messages/negoce/${e.id}`,
          // Greg, 12 novembre 2026 : une réponse non reconnue se dit « à classer » ; une réponse reconnue est déjà dans son quantitatif.
          aClasser: !e.recipient,
        };
      }),
      ...reponses.map((r) => ({
        cle: `reponse:${r.id}`,
        sorte: "negoce" as const,
        titre: r.supplier.name,
        sujet: `Prix donnés par le négoce · ${r.priceRequest.project.name}`,
        extrait: "Réponse chiffrée ligne par ligne, à comparer dans le quantitatif.",
        le: r.reponduLe!.toISOString(),
        // Recette du 18 novembre 2026 : une réponse dont l'artisan a ouvert la demande, ou chez qui il a commandé, est lue.
        nonLu: !dejaLues.has(`reponse:${r.id}`) && !r.commandeLe,
        href: `/chantiers/${r.priceRequest.projectId}#fournisseurs`,
      })),
      // Greg, 6 décembre 2026 : une demande de client et les réponses du client forment UN fil ; il remonte à sa dernière
      // réponse et reste non lu tant qu'une réponse n'est pas lue.
      ...site.map((m) => {
        const derniere = m.recus[0] ?? null;
        return {
          cle: `site:${m.id}`,
          sorte: "site" as const,
          titre: m.nom,
          sujet: m.commune ? `Demande de devis · ${m.commune}` : "Demande de devis",
          extrait: (derniere?.texte ?? m.message).replace(/\s+/g, " ").trim().slice(0, 120),
          le: (derniere?.recuLe ?? m.createdAt).toISOString(),
          nonLu: !m.luLe || m.recus.some((r) => !r.luLe),
          href: `/messages/site/${m.id}`,
        };
      }),
      ...alertes.map((a) => ({ cle: `alerte:${a.id}`, sorte: "mobiiz" as const, titre: "Mobiiz", sujet: a.titre, extrait: a.detail, le: a.createdAt.toISOString(), nonLu: !a.luLe, href: a.href })),
    ];
    return { items, missions };
  }

  /**
   * LA MESSAGERIE, COMME GMAIL (Greg, 22 novembre 2026) : « Reçus » regroupe les réponses des négoces PAR CHANTIER (un
   * négoce une seule fois, « 3 réponses sur 5 », ceux qui n'ont pas répondu « En attente »), puis les autres messages
   * (Missions si Mission est ouverte, Mon site, Mobiiz, réponses à classer). « Envoyés » : tout ce qui est parti au nom de
   * l'artisan. Les indésirables n'y sont jamais.
   */
  async messagerie(t: TenantContext) {
    // L'artisan ouvre sa messagerie : les e-mails de notification qui attendaient n'ont plus lieu d'être (Greg, 6 décembre 2026).
    await this.notificationsMessages?.vu(t.companyId).catch(() => undefined);
    const [boite, destinataires, emails, envoyes, lues] = await Promise.all([
      this.boite(t),
      this.prisma.priceRequestRecipient.findMany({
        where: { priceRequest: { companyId: t.companyId }, status: { not: "to_send" } },
        orderBy: { createdAt: "desc" },
        take: 400,
        select: { id: true, status: true, sentAt: true, createdAt: true, reponduLe: true, commandeLe: true, refuseLe: true, refusMotif: true, supplierId: true, supplier: { select: { name: true } }, priceRequest: { select: { projectId: true, project: { select: { name: true } } } } },
      }),
      this.prisma.emailRecuArtisan.findMany({
        where: { companyId: t.companyId, indesirable: false, recipientId: { not: null } },
        orderBy: { recuLe: "desc" },
        take: 400,
        select: { id: true, recipientId: true, texte: true, recuLe: true, luLe: true, fichiers: { select: { nom: true } } },
      }),
      this.prisma.messageEnvoye.count({ where: { companyId: t.companyId } }),
      this.prisma.lectureBoite.findMany({ where: { companyId: t.companyId, cle: { startsWith: "reponse:" } }, select: { cle: true } }),
    ]);
    const dejaLues = new Set(lues.map((l) => l.cle));
    const parDestinataire = new Map<string, typeof emails>();
    for (const e of emails) parDestinataire.set(e.recipientId!, [...(parDestinataire.get(e.recipientId!) ?? []), e]);
    type Negoce = { recipientId: string; negoce: string; etat: "repondu" | "attente" | "commande" | "refuse"; le: string; extrait: string; pdf: boolean; nonLu: boolean; href: string | null };
    const chantiers = new Map<string, { projectId: string; nom: string; negoces: Map<string, Negoce> }>();
    for (const r of destinataires) {
      const projet = r.priceRequest.projectId;
      const c = chantiers.get(projet) ?? { projectId: projet, nom: r.priceRequest.project.name, negoces: new Map<string, Negoce>() };
      chantiers.set(projet, c);
      const recus = parDestinataire.get(r.id) ?? [];
      const dernier = recus[0];
      const repondu = !!dernier || !!r.reponduLe || r.status === "received";
      const refuse = !r.commandeLe && !repondu && !!r.refuseLe;
      const le = (dernier?.recuLe ?? r.reponduLe ?? r.refuseLe ?? r.sentAt ?? r.createdAt).toISOString();
      const n: Negoce = {
        recipientId: r.id,
        negoce: r.supplier.name,
        etat: r.commandeLe ? "commande" : repondu ? "repondu" : refuse ? "refuse" : "attente",
        le,
        extrait: dernier ? (dernier.texte ?? "").replace(/\s+/g, " ").trim().slice(0, 140) || (dernier.fichiers[0]?.nom ?? "") : r.reponduLe ? "Prix donnés ligne par ligne." : repondu ? "Devis reçu." : refuse ? `Ne peut pas chiffrer${r.refusMotif ? ` : ${r.refusMotif.replace(/\s+/g, " ").trim().slice(0, 110)}` : "."}` : "En attente",
        pdf: recus.some((e) => e.fichiers.some((f) => /\.pdf$/i.test(f.nom))),
        nonLu: recus.some((e) => !e.luLe) || (!!r.reponduLe && !dejaLues.has(`reponse:${r.id}`) && !r.commandeLe),
        href: dernier ? `/messages/negoce/${dernier.id}` : r.reponduLe || repondu || refuse ? `/chantiers/${projet}#fournisseurs` : null,
      };
      // Un négoce une seule fois par chantier (plusieurs demandes d'un même lot) : on garde son état le plus avancé.
      const deja = c.negoces.get(r.supplierId);
      const rang = (x: Negoce) => (x.etat === "commande" ? 3 : x.etat === "repondu" ? 2 : x.etat === "refuse" ? 1 : 0);
      if (!deja || rang(n) > rang(deja) || (rang(n) === rang(deja) && n.le > deja.le)) c.negoces.set(r.supplierId, deja ? { ...n, nonLu: n.nonLu || deja.nonLu } : n);
      else if (n.nonLu) deja.nonLu = true;
    }
    const liste = [...chantiers.values()]
      .map((c) => {
        const negoces = [...c.negoces.values()].sort((a, b) => (a.etat === "attente" ? 1 : 0) - (b.etat === "attente" ? 1 : 0) || b.le.localeCompare(a.le));
        return {
          projectId: c.projectId,
          nom: c.nom,
          sujet: `Négoce · ${c.nom}`,
          consultes: negoces.length,
          repondus: negoces.filter((n) => n.etat !== "attente").length,
          le: negoces.reduce((m, n) => (n.le > m ? n.le : m), ""),
          nonLu: negoces.some((n) => n.nonLu),
          negoces,
        };
      })
      .sort((a, b) => b.le.localeCompare(a.le))
      .slice(0, 60);
    // Les autres messages : tout sauf les réponses déjà rangées sous leur chantier.
    const autres = boite.items.filter((i) => !(i.sorte === "negoce" && !i.aClasser) && !i.cle.startsWith("reponse:"));
    return { chantiers: liste, autres, missions: boite.missions, envoyes };
  }

  /** « Envoyés » : du plus récent au plus ancien, avec le chantier. */
  async envoyes(t: TenantContext) {
    const liste = await this.prisma.messageEnvoye.findMany({ where: { companyId: t.companyId }, orderBy: { envoyeLe: "desc" }, take: 200 });
    const projets = await this.prisma.project.findMany({ where: { companyId: t.companyId, id: { in: [...new Set(liste.map((m) => m.projectId).filter((x): x is string => !!x))] } }, select: { id: true, name: true } });
    const nom = new Map(projets.map((p) => [p.id, p.name]));
    return { items: liste.map((m) => ({ id: m.id, sorte: m.sorte, libelle: LIBELLE_ENVOI[m.sorte] ?? "E-mail envoyé", destinataire: m.destinataire, objet: m.objet, extrait: m.texte.replace(/\s+/g, " ").trim().slice(0, 140), le: m.envoyeLe.toISOString(), projectId: m.projectId, chantier: m.projectId ? (nom.get(m.projectId) ?? null) : null, pieces: m.pieces })) };
  }

  async envoye(t: TenantContext, id: string) {
    if (!isUuid(id)) throw notFound("Message");
    const m = await this.prisma.messageEnvoye.findFirst({ where: { id, companyId: t.companyId } });
    if (!m) throw notFound("Message");
    const p = m.projectId ? await this.prisma.project.findFirst({ where: { id: m.projectId, companyId: t.companyId }, select: { name: true } }) : null;
    return { id: m.id, sorte: m.sorte, libelle: LIBELLE_ENVOI[m.sorte] ?? "E-mail envoyé", destinataire: m.destinataire, objet: m.objet, texte: m.texte, le: m.envoyeLe.toISOString(), projectId: m.projectId, chantier: p?.name ?? null, pieces: m.pieces, repondA: m.repondA };
  }

  /** Le fil avec un négoce (comme une conversation Gmail) : ses messages reçus et ce qui lui est parti, dans l'ordre. */
  async fil(t: TenantContext, recipientId: string) {
    if (!isUuid(recipientId)) throw notFound("Fil");
    const r = await this.prisma.priceRequestRecipient.findFirst({ where: { id: recipientId, priceRequest: { companyId: t.companyId } }, select: { id: true, instantane: true, supplier: { select: { name: true, email: true } }, priceRequest: { select: { projectId: true, project: { select: { name: true } } } } } });
    if (!r) throw notFound("Fil");
    // Un message rattaché à la main qui ne vient pas du négoce (saboteur, 27 novembre 2026) garde le nom de son VRAI expéditeur.
    const figee = (r.instantane as { email?: unknown } | null)?.email;
    const adresseNegoce = typeof figee === "string" && figee.includes("@") ? figee : r.supplier.email;
    // Même règle que « Répondre » : l'adresse ou le domaine privé du négoce ; un message non authentifié garde son expéditeur.
    const duNegoce = (de: string, authentifie: boolean) => authentifie && memeExpediteur(adresseNue(de), adresseNegoce);
    const [recus, partis] = await Promise.all([
      this.prisma.emailRecuArtisan.findMany({ where: { companyId: t.companyId, recipientId, indesirable: false }, orderBy: { recuLe: "asc" }, take: 100, select: { id: true, de: true, authentifie: true, objet: true, texte: true, recuLe: true, fichiers: { select: { id: true, nom: true, type: true } } } }),
      this.prisma.messageEnvoye.findMany({ where: { companyId: t.companyId, recipientId }, orderBy: { envoyeLe: "asc" }, take: 100 }),
    ]);
    const items = [
      ...recus.map((e) => ({ sens: "recu" as const, id: e.id, libelle: duNegoce(e.de, e.authentifie) ? r.supplier.name : nomExpediteur(e.de), objet: e.objet, texte: e.texte ?? "", le: e.recuLe.toISOString(), fichiers: e.fichiers.map((f) => ({ id: f.id, nom: f.nom, type: f.type })) })),
      ...partis.map((m) => ({ sens: "envoye" as const, id: m.id, libelle: LIBELLE_ENVOI[m.sorte] ?? "Envoyé", objet: m.objet, texte: m.texte, le: m.envoyeLe.toISOString(), fichiers: m.pieces.map((nom) => ({ id: null, nom, type: null })) })),
    ].sort((a, b) => a.le.localeCompare(b.le));
    return { recipientId: r.id, negoce: r.supplier.name, projectId: r.priceRequest.projectId, chantier: r.priceRequest.project.name, items };
  }

  /** Marquer lu un élément de MA boîte. La clé dit le circuit ; un identifiant d'une autre entreprise répond 404. */
  async marquerLu(t: TenantContext, cle: string) {
    const [sorte, id] = cle.split(":");
    if (!id || !isUuid(id)) throw notFound("Élément");
    if (sorte === "negoce") {
      const r = await this.prisma.emailRecuArtisan.updateMany({ where: { id, companyId: t.companyId, luLe: null }, data: { luLe: new Date() } });
      if (r.count === 0 && !(await this.prisma.emailRecuArtisan.count({ where: { id, companyId: t.companyId } }))) throw notFound("Élément");
    } else if (sorte === "reponse") {
      if (!(await this.prisma.priceRequestRecipient.count({ where: { id, priceRequest: { companyId: t.companyId } } }))) throw notFound("Élément");
      await this.prisma.lectureBoite.createMany({ data: [{ companyId: t.companyId, cle }], skipDuplicates: true });
    } else if (sorte === "site") {
      const r = await this.prisma.messageSite.updateMany({ where: { id, companyId: t.companyId, luLe: null }, data: { luLe: new Date() } });
      if (r.count === 0 && !(await this.prisma.messageSite.count({ where: { id, companyId: t.companyId } }))) throw notFound("Élément");
      await this.prisma.emailRecuArtisan.updateMany({ where: { messageSiteId: id, companyId: t.companyId, luLe: null }, data: { luLe: new Date() } });
    } else if (sorte === "alerte") {
      const r = await this.prisma.alerteCourte.updateMany({ where: { id, companyId: t.companyId, luLe: null }, data: { luLe: new Date() } });
      if (r.count === 0 && !(await this.prisma.alerteCourte.count({ where: { id, companyId: t.companyId } }))) throw notFound("Élément");
    } else throw notFound("Élément");
    return { lu: true };
  }

  /**
   * Une demande reçue d'un client (Greg, 6 décembre 2026) : le message entier, ses coordonnées, la photo jointe et le fil
   * (les réponses de l'artisan parties de son adresse Mobiiz, les réponses du client). L'ouvrir marque tout lu.
   */
  async messageSite(t: TenantContext, id: string) {
    if (!isUuid(id)) throw notFound("Message");
    const m = await this.prisma.messageSite.findFirst({
      where: { id, companyId: t.companyId },
      select: { id: true, nom: true, telephone: true, email: true, commune: true, message: true, createdAt: true, luLe: true, photo: { select: { largeur: true, hauteur: true } } },
    });
    if (!m) throw notFound("Message");
    const maintenant = new Date();
    if (!m.luLe) await this.prisma.messageSite.update({ where: { id }, data: { luLe: maintenant } });
    const [envoyes, recus] = await Promise.all([
      this.prisma.messageEnvoye.findMany({ where: { companyId: t.companyId, messageSiteId: id }, orderBy: { envoyeLe: "asc" }, select: { id: true, texte: true, envoyeLe: true } }),
      this.prisma.emailRecuArtisan.findMany({ where: { companyId: t.companyId, messageSiteId: id, indesirable: false }, orderBy: { recuLe: "asc" }, select: { id: true, texte: true, recuLe: true, luLe: true, fichiers: { select: { id: true, nom: true, type: true } } } }),
    ]);
    if (recus.some((r) => !r.luLe)) await this.prisma.emailRecuArtisan.updateMany({ where: { messageSiteId: id, companyId: t.companyId, luLe: null }, data: { luLe: maintenant } });
    // Le texte envoyé porte la citation du message du client : seul ce que l'artisan a écrit se lit dans le fil.
    const sansCitation = (x: string) => x.replace(/\n\n[^\n]*\n\nLe .{5,80}, vous avez écrit :\n[\s\S]*$/, "").trim();
    const fil = [
      ...envoyes.map((e) => ({ sens: "envoye" as const, id: e.id, texte: sansCitation(e.texte), le: e.envoyeLe.toISOString(), fichiers: [] as { id: string; nom: string; type: string }[] })),
      ...recus.map((r) => ({ sens: "recu" as const, id: r.id, texte: (r.texte ?? "").trim(), le: r.recuLe.toISOString(), fichiers: r.fichiers })),
    ].sort((a, b) => a.le.localeCompare(b.le));
    return { id: m.id, nom: m.nom, telephone: m.telephone, email: m.email, commune: m.commune, message: m.message, le: m.createdAt.toISOString(), photo: m.photo ? { largeur: m.photo.largeur, hauteur: m.photo.hauteur } : null, fil };
  }

  /** La photo jointe à une demande de client : seulement pour l'entreprise qui l'a reçue. */
  async photoSite(t: TenantContext, id: string): Promise<{ type: string; octets: Uint8Array }> {
    if (!isUuid(id)) throw notFound("Photo");
    const p = await this.prisma.messageSitePhoto.findFirst({ where: { messageId: id, message: { companyId: t.companyId } }, select: { type: true, contenu: true } });
    if (!p) throw notFound("Photo");
    return { type: p.type, octets: new Uint8Array(p.contenu) };
  }

  /** La tâche de production (toutes les 5 minutes) : les récapitulatifs de messages dont les 15 minutes sont passées. */
  async envoyerRecapitulatifs() {
    return this.notificationsMessages ? this.notificationsMessages.envoyerEchus() : { entreprises: 0, messages: 0 };
  }

  /* --------------------------------------------------------------------------------------------- La cloche */

  async alertes(t: TenantContext) {
    const liste = await this.prisma.alerteCourte.findMany({ where: { companyId: t.companyId, supprimeeLe: null }, orderBy: { createdAt: "desc" }, take: 60 });
    return { nonLues: liste.filter((a) => !a.luLe).length, items: liste.map((a) => ({ id: a.id, categorie: a.categorie, genre: a.genre, titre: a.titre, detail: a.detail, action: a.action, href: a.href, lue: !!a.luLe, le: a.createdAt.toISOString() })) };
  }

  async lire(t: TenantContext, id: string) {
    if (!isUuid(id)) throw notFound("Alerte");
    const r = await this.prisma.alerteCourte.updateMany({ where: { id, companyId: t.companyId }, data: { luLe: new Date() } });
    if (r.count === 0) throw notFound("Alerte");
    return { lue: true };
  }

  async toutLire(t: TenantContext, avant: Date) {
    const r = await this.prisma.alerteCourte.updateMany({ where: { companyId: t.companyId, luLe: null, createdAt: { lte: avant } }, data: { luLe: new Date() } });
    return { lues: r.count };
  }

  /**
   * Retirer une alerte de MA liste, ou la remettre (« Annuler »). Seule l'alerte disparaît : la demande, la liste ou la
   * conversation qu'elle désigne ne bougent pas. L'alerte d'une autre entreprise répond 404.
   */
  async supprimerAlerte(t: TenantContext, id: string, supprimee: boolean) {
    if (!isUuid(id)) throw notFound("Alerte");
    const r = await this.prisma.alerteCourte.updateMany({ where: { id, companyId: t.companyId }, data: supprimee ? { supprimeeLe: new Date(), luLe: new Date() } : { supprimeeLe: null } });
    if (r.count === 0) throw notFound("Alerte");
    return { supprimee };
  }

  /** L'état des actions « À faire » de la cloche : celles déjà vues (pastille éteinte) et celles retirées de la liste. */
  async etatsAFaire(t: TenantContext) {
    const e = await this.prisma.etatAFaire.findMany({ where: { companyId: t.companyId }, orderBy: { createdAt: "desc" }, take: 500 });
    return { vues: e.filter((x) => x.vuLe).map((x) => x.cle), masquees: e.filter((x) => x.masqueLe).map((x) => x.cle) };
  }

  /** Vu (la pastille s'éteint), retiré de la liste, ou remis. Rejouer la même demande ne change rien. */
  async marquerAFaire(t: TenantContext, cles: string[], geste: "vu" | "masquer" | "restaurer") {
    const maintenant = new Date();
    for (const cle of [...new Set(cles)]) {
      const data = geste === "vu" ? { vuLe: maintenant } : geste === "masquer" ? { masqueLe: maintenant, vuLe: maintenant } : { masqueLe: null };
      await this.prisma.etatAFaire.upsert({ where: { companyId_cle: { companyId: t.companyId, cle } }, create: { companyId: t.companyId, cle, ...data }, update: geste === "vu" ? {} : data });
    }
    return this.etatsAFaire(t);
  }

  async reglages(t: TenantContext): Promise<ReglagesAlertes> {
    const r = await this.prisma.reglageAlertes.findUnique({ where: { companyId: t.companyId } });
    return r ? { prix: r.prix, site: r.site, groupe: r.groupe, missions: r.missions, conseils: r.conseils, email: r.email, push: r.push, emailsMessages: r.emailsMessages, adresseNotifications: r.adresseNotifications, groupeCanaux: lireCanauxGroupe(r.groupeCanaux) } : REGLAGES_ALERTES_DEFAUT;
  }

  async reglerAlertes(t: TenantContext, r: ReglagesAlertes): Promise<ReglagesAlertes> {
    assertCanWrite(t);
    // Jamais une adresse Mobiiz (l'e-mail reviendrait dans Mobiiz : une boucle).
    if (r.adresseNotifications && this.domaineInterne && r.adresseNotifications.toLowerCase().endsWith(`@${this.domaineInterne}`)) {
      throw validationFailed("Internal address", { reason: "adresse_mobiiz", phrase: "Choisis ta propre adresse e-mail, pas une adresse Mobiiz.", fautes: [{ champ: "adresseNotifications", message: "Choisis ta propre adresse e-mail, pas une adresse Mobiiz." }] });
    }
    const data = { ...r, groupeCanaux: lireCanauxGroupe(r.groupeCanaux) as object };
    await this.prisma.reglageAlertes.upsert({ where: { companyId: t.companyId }, create: { companyId: t.companyId, ...data }, update: data });
    return this.reglages(t);
  }
}

export { alertePropositionNegoce };

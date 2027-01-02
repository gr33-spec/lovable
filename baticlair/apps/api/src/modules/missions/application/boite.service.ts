import { adresseNue, apercuEmail, sansPrefixeMobiiz, alertePropositionNegoce, lireCanauxGroupe, REGLAGES_ALERTES_DEFAUT, type ElementBoite, type ReglagesAlertes } from "@baticlair/domain";
import { memeExpediteur } from "../../adresse-mobiiz/index.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { sansLiensDuNegoce } from "../../../platform/email/liens-du-negoce.js";
import { notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { NotificationsMessagesService } from "../../../platform/notifications/notifications-messages.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import type { MissionsService } from "./missions.service.js";

/** Ce qui est parti au nom de l'artisan, en mots simples. */
/** Une pièce gardée d'un message envoyé (jamais son contenu dans une liste). */
const FICHIER_ENVOYE = { id: true, nom: true, type: true, taille: true } as const;
/** Les pièces d'un message envoyé dans un fil : celle qui est gardée s'ouvre (son identifiant), les autres ne disent que leur nom. */
function piecesEnvoyees(noms: readonly string[], gardees: readonly { id: string; nom: string; type: string; taille: number }[]) {
  const restantes = [...gardees];
  return noms.map((nom) => {
    const i = restantes.findIndex((f) => f.nom === nom);
    const f = i >= 0 ? restantes.splice(i, 1)[0]! : null;
    return { id: f?.id ?? null, nom, type: f?.type ?? null, taille: f?.taille ?? null };
  });
}

const LIBELLE_ENVOI: Record<string, string> = { demande: "Demande de prix", commande: "Bon de commande", reponse: "Ta réponse", relance: "Relance automatique", prevenir: "Autres négoces prévenus", transfert: "Message transféré", client: "Ta réponse au client" };

/** La corbeille garde un fil 30 jours (Greg, 11 décembre 2026), puis il disparaît de la messagerie. */
export const JOURS_CORBEILLE = 30;
export const GESTES_FIL = ["supprimer", "restaurer", "archiver", "desarchiver", "epingler", "desepingler", "lu", "nonlu", "vu", "indesirable"] as const;
export type GesteFil = (typeof GESTES_FIL)[number];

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
        select: { id: true, de: true, objet: true, texte: true, recuLe: true, luLe: true, projectId: true, simpleMessage: true, fichiers: { select: { nom: true } }, recipient: { select: { supplier: { select: { name: true } }, priceRequest: { select: { project: { select: { name: true } } } } } } },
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
          sujet: chantier ? `Nouvelle proposition · ${chantier}` : sansPrefixeMobiiz(e.objet).trim() || "E-mail reçu",
          extrait: pieces > 0 ? `${pieces > 1 ? `${pieces} pièces jointes` : e.fichiers[0]!.nom}` : apercuEmail(e.texte, 120) || "Sans texte",
          le: e.recuLe.toISOString(),
          nonLu: !e.luLe,
          href: `/messages/negoce/${e.id}`,
          // Greg, 12 novembre 2026 : une réponse non reconnue se dit « à classer » ; une réponse reconnue est déjà dans son quantitatif.
          // Greg, 11 décembre 2026 : « Aucune, c'est un simple message » retire la pastille « ? », le message reste.
          aClasser: !e.recipient && !e.simpleMessage,
          rattache: !!e.recipient,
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
          extrait: (derniere ? apercuEmail(derniere.texte, 120) : "") || m.message.replace(/\s+/g, " ").trim().slice(0, 120),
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
    // RÉPONDU, LA PETITE FLÈCHE D'OUTLOOK (Greg, 12 décembre 2026) : l'artisan a répondu depuis Mobiiz APRÈS le dernier
    // message reçu du fil (négoce : `reponse` sur la même demande ; client : réponse à sa demande).
    const mesReponses = await this.prisma.messageEnvoye.findMany({
      where: { companyId: t.companyId, OR: [{ sorte: "reponse", recipientId: { not: null } }, { sorte: "client", messageSiteId: { not: null } }] },
      select: { recipientId: true, messageSiteId: true, envoyeLe: true },
    });
    const derniereReponse = new Map<string, string>();
    for (const m of mesReponses) {
      const cle = m.messageSiteId ? `site:${m.messageSiteId}` : `negoce:${m.recipientId}`;
      const le = m.envoyeLe.toISOString();
      if ((derniereReponse.get(cle) ?? "") < le) derniereReponse.set(cle, le);
    }
    const aRepondu = (cle: string, le: string) => (derniereReponse.get(cle) ?? "") > le;
    const dejaLues = new Set(lues.map((l) => l.cle));
    const parDestinataire = new Map<string, typeof emails>();
    for (const e of emails) parDestinataire.set(e.recipientId!, [...(parDestinataire.get(e.recipientId!) ?? []), e]);
    type Negoce = { recipientId: string; negoce: string; etat: "repondu" | "attente" | "commande" | "refuse"; le: string; extrait: string; pdf: boolean; nonLu: boolean; repondu: boolean; href: string | null };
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
        extrait: dernier ? apercuEmail(dernier.texte, 140) || (dernier.fichiers[0]?.nom ?? "") : r.reponduLe ? "Prix donnés ligne par ligne." : repondu ? "Devis reçu." : refuse ? `Ne peut pas chiffrer${r.refusMotif ? ` : ${r.refusMotif.replace(/\s+/g, " ").trim().slice(0, 110)}` : "."}` : "En attente",
        pdf: recus.some((e) => e.fichiers.some((f) => /\.pdf$/i.test(f.nom))),
        nonLu: recus.some((e) => !e.luLe) || (!!r.reponduLe && !dejaLues.has(`reponse:${r.id}`) && !r.commandeLe),
        repondu: aRepondu(`negoce:${r.id}`, le),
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
          // La flèche sur le chantier quand le dernier échange du chantier est une réponse de l'artisan.
          repondu: negoces.some((n) => n.repondu && n.le === negoces.reduce((m, x) => (x.le > m ? x.le : m), "")),
          negoces,
        };
      })
      .sort((a, b) => b.le.localeCompare(a.le))
      .slice(0, 60);
    // Les autres messages : tout sauf les réponses déjà rangées sous leur chantier.
    const autres = boite.items.filter((i) => !(i.sorte === "negoce" && i.rattache) && !i.cle.startsWith("reponse:")).map((i) => ({ ...i, repondu: i.sorte === "site" && aRepondu(i.cle, i.le) }));
    return { chantiers: liste, autres, missions: boite.missions, envoyes };
  }

  /** « Envoyés » : du plus récent au plus ancien, avec le chantier. */
  async envoyes(t: TenantContext) {
    const liste = await this.prisma.messageEnvoye.findMany({ where: { companyId: t.companyId }, orderBy: { envoyeLe: "desc" }, take: 200 });
    const projets = await this.prisma.project.findMany({ where: { companyId: t.companyId, id: { in: [...new Set(liste.map((m) => m.projectId).filter((x): x is string => !!x))] } }, select: { id: true, name: true } });
    const nom = new Map(projets.map((p) => [p.id, p.name]));
    return { items: liste.map((m) => ({ id: m.id, sorte: m.sorte, libelle: LIBELLE_ENVOI[m.sorte] ?? "E-mail envoyé", destinataire: m.destinataire, objet: sansPrefixeMobiiz(m.objet).trim(), extrait: apercuEmail(sansLiensDuNegoce(m.texte), 140), le: m.envoyeLe.toISOString(), projectId: m.projectId, chantier: m.projectId ? (nom.get(m.projectId) ?? null) : null, pieces: m.pieces })) };
  }

  async envoye(t: TenantContext, id: string) {
    if (!isUuid(id)) throw notFound("Message");
    const m = await this.prisma.messageEnvoye.findFirst({ where: { id, companyId: t.companyId }, include: { fichiers: { select: FICHIER_ENVOYE } } });
    if (!m) throw notFound("Message");
    const p = m.projectId ? await this.prisma.project.findFirst({ where: { id: m.projectId, companyId: t.companyId }, select: { name: true } }) : null;
    // Recette du 1er janvier 2027 : jamais un lien personnel du négoce dans la copie (les copies d'avant sont nettoyées ici,
    // à l'affichage) ; le bon de commande gardé s'ouvre (`fichiers`), les autres pièces ne disent que leur nom.
    return { id: m.id, sorte: m.sorte, libelle: LIBELLE_ENVOI[m.sorte] ?? "E-mail envoyé", destinataire: m.destinataire, objet: m.objet, texte: sansLiensDuNegoce(m.texte), le: m.envoyeLe.toISOString(), projectId: m.projectId, chantier: p?.name ?? null, pieces: m.pieces, fichiers: m.fichiers, repondA: m.repondA };
  }

  /** Une pièce gardée d'un message envoyé (le bon de commande), pour l'entreprise qui l'a envoyé seulement. */
  async fichierEnvoye(t: TenantContext, id: string, fichierId: string): Promise<{ nom: string; type: string; contenu: Uint8Array }> {
    if (!isUuid(id) || !isUuid(fichierId)) throw notFound("Fichier");
    const f = await this.prisma.messageEnvoyeFichier.findFirst({ where: { id: fichierId, messageId: id, message: { companyId: t.companyId } }, select: { nom: true, type: true, contenu: true } });
    if (!f) throw notFound("Fichier");
    return { nom: f.nom, type: f.type, contenu: new Uint8Array(f.contenu) };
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
      this.prisma.emailRecuArtisan.findMany({ where: { companyId: t.companyId, recipientId, indesirable: false }, orderBy: { recuLe: "asc" }, take: 100, select: { id: true, de: true, authentifie: true, objet: true, texte: true, recuLe: true, fichiers: { select: { id: true, nom: true, type: true, taille: true } } } }),
      this.prisma.messageEnvoye.findMany({ where: { companyId: t.companyId, recipientId }, orderBy: { envoyeLe: "asc" }, take: 100, include: { fichiers: { select: FICHIER_ENVOYE } } }),
    ]);
    const items = [
      ...recus.map((e) => ({ sens: "recu" as const, id: e.id, libelle: duNegoce(e.de, e.authentifie) ? r.supplier.name : nomExpediteur(e.de), objet: e.objet, texte: e.texte ?? "", le: e.recuLe.toISOString(), fichiers: e.fichiers.map((f) => ({ id: f.id, nom: f.nom, type: f.type, taille: f.taille })) })),
      ...partis.map((m) => ({ sens: "envoye" as const, id: m.id, libelle: LIBELLE_ENVOI[m.sorte] ?? "Envoyé", objet: m.objet, texte: sansLiensDuNegoce(m.texte), le: m.envoyeLe.toISOString(), fichiers: piecesEnvoyees(m.pieces, m.fichiers) })),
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

  /* ----------------------------------------------------------------- Les fils, façon Outlook (Greg, 11 décembre 2026) */

  /**
   * L'état de chaque fil de MA messagerie : épinglé, archivé, à la corbeille (avec sa date), remis non lu. Un fil à la
   * corbeille depuis plus de 30 jours est « effacé » : il ne se montre plus nulle part, recherche comprise.
   */
  async etatsFils(t: TenantContext, maintenant = new Date()) {
    const e = await this.prisma.etatFil.findMany({ where: { companyId: t.companyId }, orderBy: { createdAt: "desc" }, take: 2000 });
    return {
      fils: e.map((x) => ({
        cle: x.cle,
        epingle: !!x.epingleLe,
        archive: !!x.archiveLe,
        supprimeLe: x.supprimeLe?.toISOString() ?? null,
        efface: !!x.supprimeLe && maintenant.getTime() - x.supprimeLe.getTime() >= JOURS_CORBEILLE * 86_400_000,
        nonLu: !!x.nonLuLe,
      })),
    };
  }

  /**
   * Un geste sur un ou plusieurs fils. SUPPRIMER met à la corbeille (30 jours), SAUF un fil lié à une commande ou à un achat
   * groupé en cours : celui-là est archivé (« Lié à une commande, archivé »), jamais effacé. Une clé qui n'est pas à moi
   * répond 404 et rien ne bouge.
   */
  async gesteFils(t: TenantContext, cles: string[], geste: GesteFil) {
    assertCanWrite(t);
    const uniques = [...new Set(cles)];
    const infos = await Promise.all(uniques.map((c) => this.filDeMoi(t, c)));
    const maintenant = new Date();
    const resultats: { cle: string; resultat: string }[] = [];
    for (const f of infos) {
      const ecrire = (data: { epingleLe?: Date | null; archiveLe?: Date | null; supprimeLe?: Date | null; nonLuLe?: Date | null }) =>
        this.prisma.etatFil.upsert({ where: { companyId_cle: { companyId: t.companyId, cle: f.cle } }, create: { companyId: t.companyId, cle: f.cle, ...data }, update: data });
      if (geste === "supprimer") {
        if (f.protege) {
          await ecrire({ archiveLe: maintenant, supprimeLe: null });
          resultats.push({ cle: f.cle, resultat: "archive_lie" });
        } else {
          await ecrire({ supprimeLe: maintenant, epingleLe: null });
          resultats.push({ cle: f.cle, resultat: "supprime" });
        }
      } else if (geste === "restaurer") {
        await ecrire({ supprimeLe: null, archiveLe: null });
        resultats.push({ cle: f.cle, resultat: "restaure" });
      } else if (geste === "archiver") {
        await ecrire({ archiveLe: maintenant, supprimeLe: null });
        resultats.push({ cle: f.cle, resultat: "archive" });
      } else if (geste === "desarchiver") {
        await ecrire({ archiveLe: null });
        resultats.push({ cle: f.cle, resultat: "desarchive" });
      } else if (geste === "epingler" || geste === "desepingler") {
        await ecrire({ epingleLe: geste === "epingler" ? maintenant : null });
        resultats.push({ cle: f.cle, resultat: geste === "epingler" ? "epingle" : "desepingle" });
      } else if (geste === "nonlu") {
        await ecrire({ nonLuLe: maintenant });
        resultats.push({ cle: f.cle, resultat: "nonlu" });
      } else if (geste === "vu") {
        // Le fil est ouvert : « non lu » remis à la main s'éteint, rien d'autre ne change.
        await this.prisma.etatFil.updateMany({ where: { companyId: t.companyId, cle: f.cle }, data: { nonLuLe: null } });
        resultats.push({ cle: f.cle, resultat: "vu" });
      } else if (geste === "lu") {
        await this.prisma.etatFil.updateMany({ where: { companyId: t.companyId, cle: f.cle }, data: { nonLuLe: null } });
        await this.marquerFilLu(t, f.cle);
        resultats.push({ cle: f.cle, resultat: "lu" });
      } else {
        // Signaler indésirable : seul un e-mail reçu se range dans Indésirables (rien n'est supprimé).
        if (!f.cle.startsWith("negoce:")) throw validationFailed("Not an email", { reason: "indesirable_impossible", phrase: "Seul un e-mail reçu peut être signalé indésirable." });
        await this.prisma.emailRecuArtisan.updateMany({ where: { id: f.cle.slice(7), companyId: t.companyId }, data: { indesirable: true, indesirablePar: "artisan" } });
        resultats.push({ cle: f.cle, resultat: "indesirable" });
      }
    }
    return { resultats, ...(await this.etatsFils(t, maintenant)) };
  }

  /** « Lu » sur un fil : un chantier marque lues toutes ses réponses de négoces ; un autre fil suit `marquerLu`. */
  private async marquerFilLu(t: TenantContext, cle: string) {
    const [sorte, id] = cle.split(":") as [string, string];
    if (sorte === "chantier") {
      const maintenant = new Date();
      await this.prisma.emailRecuArtisan.updateMany({ where: { companyId: t.companyId, luLe: null, recipient: { priceRequest: { projectId: id, companyId: t.companyId } } }, data: { luLe: maintenant } });
      const reponses = await this.prisma.priceRequestRecipient.findMany({ where: { priceRequest: { companyId: t.companyId, projectId: id }, reponduLe: { not: null } }, select: { id: true } });
      if (reponses.length) await this.prisma.lectureBoite.createMany({ data: reponses.map((r) => ({ companyId: t.companyId, cle: `reponse:${r.id}` })), skipDuplicates: true });
    } else if (sorte === "negoce" || sorte === "site" || sorte === "alerte") {
      await this.marquerLu(t, cle);
    }
    // mission : la conversation se lit en l'ouvrant ; envoye : toujours lu.
  }

  /** Le fil existe et il est à moi ; « protégé » s'il est lié à une commande ou à un achat groupé en cours. */
  private async filDeMoi(t: TenantContext, cle: string): Promise<{ cle: string; protege: boolean }> {
    const [sorte, id, reste] = cle.split(":");
    if (!sorte || !id || reste !== undefined || !isUuid(id)) throw notFound("Fil");
    const c = t.companyId;
    if (sorte === "chantier") {
      if (!(await this.prisma.project.count({ where: { id, companyId: c } }))) throw notFound("Fil");
      return { cle, protege: await this.projetEngage(c, id) };
    }
    if (sorte === "negoce") {
      const e = await this.prisma.emailRecuArtisan.findFirst({ where: { id, companyId: c }, select: { projectId: true, recipient: { select: { commandeLe: true, priceRequest: { select: { projectId: true } } } } } });
      if (!e) throw notFound("Fil");
      const projet = e.recipient?.priceRequest.projectId ?? e.projectId;
      return { cle, protege: !!e.recipient?.commandeLe || (!!projet && (await this.projetEngage(c, projet))) };
    }
    if (sorte === "envoye") {
      const m = await this.prisma.messageEnvoye.findFirst({ where: { id, companyId: c }, select: { sorte: true, projectId: true } });
      if (!m) throw notFound("Fil");
      return { cle, protege: m.sorte === "commande" || (!!m.projectId && (await this.projetEngage(c, m.projectId))) };
    }
    if (sorte === "site") {
      if (!(await this.prisma.messageSite.count({ where: { id, companyId: c } }))) throw notFound("Fil");
      return { cle, protege: false };
    }
    if (sorte === "mission") {
      if (!(await this.prisma.conversationMission.count({ where: { id, OR: [{ annonceurId: c }, { autreId: c }] } }))) throw notFound("Fil");
      return { cle, protege: false };
    }
    if (sorte === "alerte") {
      const a = await this.prisma.alerteCourte.findFirst({ where: { id, companyId: c }, select: { categorie: true } });
      if (!a) throw notFound("Fil");
      // Un message des achats groupés suit un groupé : il ne part jamais à la corbeille.
      return { cle, protege: a.categorie === "groupe" };
    }
    throw notFound("Fil");
  }

  /** Une commande passée chez un négoce, ou un besoin actif dans un achat groupé qui n'est ni annulé ni clos. */
  private async projetEngage(companyId: string, projectId: string) {
    const [commandes, groupes] = await Promise.all([
      this.prisma.priceRequestRecipient.count({ where: { commandeLe: { not: null }, priceRequest: { companyId, projectId } } }),
      this.prisma.besoinGroupeV1.count({ where: { companyId, projectId, statut: { not: "retire" }, achat: { statut: { notIn: ["annule", "annulee", "clos", "termine"] } } } }),
    ]);
    return commandes + groupes > 0;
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
      this.prisma.messageEnvoye.findMany({ where: { companyId: t.companyId, messageSiteId: id, sorte: "client" }, orderBy: { envoyeLe: "asc" }, select: { id: true, texte: true, envoyeLe: true } }),
      this.prisma.emailRecuArtisan.findMany({ where: { companyId: t.companyId, messageSiteId: id, indesirable: false }, orderBy: { recuLe: "asc" }, select: { id: true, texte: true, recuLe: true, luLe: true, fichiers: { select: { id: true, nom: true, type: true, taille: true } } } }),
    ]);
    if (recus.some((r) => !r.luLe)) await this.prisma.emailRecuArtisan.updateMany({ where: { messageSiteId: id, companyId: t.companyId, luLe: null }, data: { luLe: maintenant } });
    // Le texte envoyé porte la citation du message du client : seul ce que l'artisan a écrit se lit dans le fil.
    const sansCitation = (x: string) => x.replace(/\n\n[^\n]*\n\nLe .{5,80}, vous avez écrit :\n[\s\S]*$/, "").trim();
    const fil = [
      ...envoyes.map((e) => ({ sens: "envoye" as const, id: e.id, texte: sansCitation(e.texte), le: e.envoyeLe.toISOString(), fichiers: [] as { id: string; nom: string; type: string; taille: number }[] })),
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

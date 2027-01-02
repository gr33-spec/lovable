import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { empreinteEmail, exclure } from "./exclusion.js";
import { jourAParis } from "@baticlair/domain";

/**
 * LES PURGES DU REGISTRE (RGPD, Greg, 24 octobre 2026), lancées chaque nuit par la tâche `purge-inactive` : chaque
 * durée de `docs/groupe/RGPD-REGISTRE.md` appliquée par le code, par paquets (une passe ne dépasse jamais la durée d'une
 * fonction). Les comptes artisans inactifs depuis 3 ans sont effacés à part (`AccountData.purgeInactive`).
 */
export const DUREES = {
  /** La mesure d'audience anonyme : compteurs gardés 25 mois (sels et empreintes : effacés chaque nuit). */
  audienceMois: 25,
  /** Comptes négoces sans connexion depuis 3 ans. */
  negoceInactifAns: 3,
  /** Négoces invités jamais inscrits : 3 rappels, puis un mois de délai ; ou 12 mois après l'invitation. */
  inviteMois: 12,
  /** Le fichier d'origine d'un devis client (le texte, anonymisé, reste) : 30 jours, le temps de le relire. */
  fichierDevisJours: 30,
  /** Les journaux techniques en base : 12 mois. */
  journauxMois: 12,
  /** Les signalements de bugs : 12 mois, puis suppression automatique (Greg, 15 novembre 2026). */
  signalementsMois: 12,
  /** Les commandes archivées sans nom : 10 ans. */
  archivesAns: 10,
  /** Les preuves d'acceptation : 5 ans après la fin du compte. */
  preuvesAns: 5,
  /** L'observatoire des prix (Greg, 22 novembre 2026) : l'empreinte de la source effacée 12 mois après la clôture, la ligne supprimée à 3 ans. */
  empreintePrixMois: 12,
  lignePrixAns: 3,
  /** Les offres des négoces d'une session d'achats groupés et leurs devis PDF : 12 mois après la fin de la session (Greg, 29 novembre 2026). */
  offresSessionMois: 12,
  /** La liste d'attente (Greg, 6 décembre 2026, ligne 24 du registre) : 12 mois après l'e-mail d'ouverture ou après la désinscription. */
  listeAttenteMois: 12,
  /** « Proposer un article » des achats groupés (Greg, 7 décembre 2026, ligne 31 du registre) : 12 mois. */
  propositionsArticleMois: 12,
  /** Les e-mails reçus sur une adresse Mobiiz inconnue, et les e-mails bloqués (Greg, 24 décembre 2026, registre ligne 36) : 30 jours, puis effacés. */
  misDeCoteJours: 30,
} as const;

const PAQUET = 200;
const ilYa = (maintenant: Date, d: { ans?: number; mois?: number; jours?: number }) => {
  const x = new Date(maintenant);
  if (d.ans) x.setFullYear(x.getFullYear() - d.ans);
  if (d.mois) x.setMonth(x.getMonth() - d.mois);
  if (d.jours) x.setDate(x.getDate() - d.jours);
  return x;
};

/**
 * Supprimer un compte négoce (RGPD) : la preuve d'acceptation gardée 5 ans, le négoce mis sur la liste d'exclusion, ses
 * lignes arrêtées et leur e-mail effacé, le compte (dépôts, paliers) effacé. Les grilles et commandes restent sous l'enseigne.
 */
export async function supprimerCompteNegoce(prisma: PrismaService, compteId: string, maintenant: Date, source: "suppression_compte" | "opposition"): Promise<boolean> {
  const c = await prisma.compteNegoce.findUnique({ where: { id: compteId } });
  if (!c) return false;
  await exclure(prisma, { email: c.email, siret: c.siret }, source);
  await prisma.$transaction(async (tx) => {
    if (c.conditionsAccepteesLe && c.conditionsVersion) {
      await tx.preuveAcceptation.create({ data: { sorte: "conditions_negoce", version: c.conditionsVersion, accepteLe: c.conditionsAccepteesLe, email: empreinteEmail(c.email), finCompteLe: maintenant } });
    }
    const lignes = await tx.negoce.findMany({ where: { OR: [{ compteId }, { email: c.email }] }, select: { id: true } });
    for (const l of lignes) await tx.negoce.update({ where: { id: l.id }, data: { stopLe: maintenant, compteId: null, email: `efface-${l.id}@invalid.baticlair.fr` } });
    await tx.compteNegoce.delete({ where: { id: compteId } });
  });
  return true;
}

export interface BilanPurge {
  /** Connexions expirées dont l'adresse IP (tout de suite) ou le navigateur (12 mois après) vient d'être effacé. */
  connexions: number;
  codesSms: number;
  negocesInactifs: number;
  invitesEffaces: number;
  fichiersDevis: number;
  documentsAnciens: number;
  journaux: number;
  signalements: number;
  propositionsArticle: number;
  archives: number;
  preuves: number;
  reprises: number;
  evenementsWebhook: number;
  empreintesPrix: number;
  lignesPrix: number;
  offresSessions: number;
  listeAttente: number;
  audience: number;
  misDeCote: number;
  bloques: number;
}

export async function purgerSelonLeRegistre(prisma: PrismaService, maintenant = new Date()): Promise<BilanPurge> {
  // Négoces inscrits sans connexion depuis 3 ans : comme une suppression demandée.
  const inactifs = await prisma.compteNegoce.findMany({ where: { inscritLe: { not: null }, OR: [{ derniereConnexionLe: { lt: ilYa(maintenant, { ans: DUREES.negoceInactifAns }) } }, { derniereConnexionLe: null, inscritLe: { lt: ilYa(maintenant, { ans: DUREES.negoceInactifAns }) } }] }, select: { id: true }, take: PAQUET });
  for (const c of inactifs) await supprimerCompteNegoce(prisma, c.id, maintenant, "suppression_compte");

  // Négoces invités jamais inscrits : après 3 rappels (et un mois), ou 12 mois après l'invitation. Le compte (la trace de
  // la prospection) est effacé ; la ligne reste dans la liste de l'artisan qui l'a ajouté, arrêtée : plus aucun envoi.
  const invites = await prisma.compteNegoce.findMany({
    where: { inscritLe: null, OR: [{ rappels: { gte: 3 }, invitationLe: { lt: ilYa(maintenant, { jours: 30 }) } }, { createdAt: { lt: ilYa(maintenant, { mois: DUREES.inviteMois }) } }] },
    select: { id: true },
    take: PAQUET,
  });
  for (const c of invites) {
    await prisma.$transaction([prisma.negoce.updateMany({ where: { compteId: c.id }, data: { stopLe: maintenant, compteId: null } }), prisma.compteNegoce.delete({ where: { id: c.id } })]);
  }

  // Le fichier d'origine d'un devis client, après 30 jours : seul le texte anonymisé reste (RGPD, point 3).
  const fichiers = await prisma.documentBlob.deleteMany({ where: { document: { purpose: "client_quote", createdAt: { lt: ilYa(maintenant, { jours: DUREES.fichierDevisJours }) } } } });

  // Le texte anonymisé des devis et les e-mails reçus vivent autant que le compte (Greg, 26 octobre 2026 : « e-mails et
  // devis : durée du compte ») ; ils partent avec lui (suppression demandée, ou 3 ans sans connexion). Avant : 3 ans.

  // Journaux techniques en base : 12 mois.
  const limiteJournaux = ilYa(maintenant, { mois: DUREES.journauxMois });
  const j1 = await prisma.journalGroupe.deleteMany({ where: { createdAt: { lt: limiteJournaux } } });
  const j2 = await prisma.idempotencyRecord.deleteMany({ where: { createdAt: { lt: limiteJournaux } } });
  const j3 = await prisma.aiExecution.updateMany({ where: { createdAt: { lt: limiteJournaux }, userId: { not: null } }, data: { userId: null } });
  // Le journal du pilotage admin (24 octobre 2026) : 12 mois, comme les autres journaux.
  const j5 = await prisma.journalAdmin.deleteMany({ where: { createdAt: { lt: limiteJournaux } } });
  // Le journal des e-mails entrants (Greg, 22 novembre 2026) : 12 mois, comme les autres journaux.
  const j6 = await prisma.emailEntrant.deleteMany({ where: { recuLe: { lt: limiteJournaux } } });
  // Le support de l'admin (Greg, 9 décembre 2026) : erreurs techniques rattachées et e-mails de Mobiiz notés, 12 mois ;
  // le regroupement des alertes, 30 jours (il ne sert qu'à l'heure en cours).
  const j7 = await prisma.erreurArtisan.deleteMany({ where: { derniereLe: { lt: limiteJournaux } } });
  const j8 = await prisma.emailMobiiz.deleteMany({ where: { envoyeLe: { lt: limiteJournaux } } });
  const j9 = await prisma.alerteEnvoyee.deleteMany({ where: { derniereLe: { lt: ilYa(maintenant, { jours: 30 }) } } });
  // Les signalements de bugs (message, e-mail, capture d'écran) : 12 mois, puis suppression (Greg, 15 novembre 2026).
  const signalements = await prisma.signalement.deleteMany({ where: { createdAt: { lt: ilYa(maintenant, { mois: DUREES.signalementsMois }) } } });
  // « Proposer un article » (Greg, 7 décembre 2026) : 12 mois, puis suppression.
  const propositionsArticle = await prisma.agPropositionArticle.deleteMany({ where: { createdAt: { lt: ilYa(maintenant, { mois: DUREES.propositionsArticleMois }) } } });
  const j4 = await prisma.parametreGroupe.deleteMany({ where: { misAJourLe: { lt: limiteJournaux }, OR: ["ajouts:", "reponses:", "rappels-cloture:", "alerte:", "report:"].map((p) => ({ cle: { startsWith: p } })) } });

  // LES CONNEXIONS EXPIRÉES (2 janvier 2027, RGPD). RÈGLE CHANGÉE : avant, l'adresse IP et le navigateur restaient jusqu'à la
  // déconnexion ou la fin du compte → l'IP part dès que la connexion ne vaut plus, le navigateur 12 mois après. La ligne (sa date
  // seule) reste avec le compte : elle dit la dernière connexion, et c'est elle qui compte les 3 ans d'inactivité.
  const ip = await prisma.session.updateMany({ where: { expiresAt: { lt: maintenant }, ipAddress: { not: null } }, data: { ipAddress: null } });
  const navigateur = await prisma.session.updateMany({ where: { expiresAt: { lt: limiteJournaux }, userAgent: { not: null } }, data: { userAgent: null } });

  // Les factures d'abonnement (obligation comptable) : 10 ans après leur émission.
  const factures = await prisma.factureAbonnement.deleteMany({ where: { emiseLe: { lt: ilYa(maintenant, { ans: DUREES.archivesAns }) } } });
  const archives = await prisma.archiveCommande.deleteMany({ where: { archiveLe: { lt: ilYa(maintenant, { ans: DUREES.archivesAns }) } } });
  // La file de reprise (30 jours après sa fin) et les événements de webhook déjà traités (90 jours), revue du 26 octobre.
  const reprises = await prisma.reprise.deleteMany({ where: { finiLe: { lt: ilYa(maintenant, { jours: 30 }) } } });
  const evenements = await prisma.evenementTraite.deleteMany({ where: { recuLe: { lt: ilYa(maintenant, { jours: 90 }) } } });
  const preuves = await prisma.preuveAcceptation.deleteMany({ where: { finCompteLe: { lt: ilYa(maintenant, { ans: DUREES.preuvesAns }) } } });

  // L'observatoire des prix (Greg, 22 novembre 2026, ligne 23 du registre) : la date d'une ligne est celle de la réponse
  // ou de l'offre, qui suit la clôture. 12 mois après, l'empreinte de la source est remplacée par une valeur qui ne mène
  // plus au dossier d'origine (la ligne reste, pseudonymisée sans retour possible) ; à 3 ans, la ligne est supprimée.
  const lignesPrix = await prisma.observationPrix.deleteMany({ where: { le: { lt: ilYa(maintenant, { ans: DUREES.lignePrixAns }) } } });
  const empreintesPrix = await prisma.$executeRaw`UPDATE "observations_prix" SET "source" = 'efface:' || "id" WHERE "le" < ${ilYa(maintenant, { mois: DUREES.empreintePrixMois })} AND "source" NOT LIKE 'efface:%'`;

  // Sessions d'achats groupés (Greg, 29 novembre 2026, ligne 26 du registre) : 12 mois après la fin d'une session (offre
  // transmise, aucune offre, annulée), les consultations des négoces sont supprimées avec leurs offres et leurs devis PDF,
  // et la copie de l'offre gardée sur le besoin de chaque artisan est effacée. La session elle-même (sans prix) reste.
  const finSession = ilYa(maintenant, { mois: DUREES.offresSessionMois });
  const sessionsFinies = await prisma.agSession.findMany({
    where: { statut: { in: ["transmise", "sans_offre", "annulee"] }, OR: [{ transmisLe: { lt: finSession } }, { transmisLe: null, analyseLe: { lt: finSession } }, { transmisLe: null, analyseLe: null, clotureLe: { lt: finSession } }] },
    select: { id: true },
    take: PAQUET,
  });
  let offresSessions = 0;
  for (const s of sessionsFinies) {
    const [offres] = await prisma.$transaction([
      prisma.agOffre.deleteMany({ where: { consultation: { sessionId: s.id } } }),
      prisma.agConsultation.deleteMany({ where: { sessionId: s.id } }),
      prisma.$executeRaw`UPDATE "besoin_groupe_v1" SET "offre_session" = NULL WHERE "offre_session" IS NOT NULL AND "achat_id" IN (SELECT "id" FROM "achat_groupe_v1" WHERE "session_id" = ${s.id}::uuid)`,
    ]);
    offresSessions += offres.count;
  }

  // La liste d'attente (ligne 24 du registre) : une inscription est EFFACÉE DÈS QUE L'E-MAIL D'OUVERTURE EST PARTI, à la
  // nuit qui suit (Greg, 12 décembre 2026 ; RÈGLE CHANGÉE : avant, gardée encore 12 mois après l'ouverture) ; 12 mois au
  // plus sans ouverture (voir plus bas) ; une désinscription 12 mois (pour ne pas réinscrire sans un nouveau choix), puis effacée.
  // Le journal de son e-mail d'ouverture part avec elle (cascade). Avec le compte : effacée avec l'entreprise (cascade).
  const finAttente = ilYa(maintenant, { mois: DUREES.listeAttenteMois });
  // Sans ouverture (Greg, 6 décembre 2026 ; RÈGLE CHANGÉE : avant, gardée sans limite) : 12 mois après le début de la
  // période (l'inscription, ou le dernier clic « garde-moi sur la liste » de l'e-mail du 11e mois), puis effacée.
  const listeAttente = await prisma.listeAttenteMetier.deleteMany({
    where: {
      OR: [
        { prevenuLe: { not: null } },
        { desinscritLe: { lt: finAttente } },
        { prevenuLe: null, desinscritLe: null, OR: [{ gardeDepuis: { lt: finAttente } }, { gardeDepuis: null, createdAt: { lt: finAttente } }] },
      ],
    },
  });

  // Les e-mails mis de côté (adresse Mobiiz inconnue, Greg, 24 décembre 2026) : 30 jours après leur arrivée, effacés, qu'ils
  // aient été réattribués (la copie vit alors dans la messagerie de l'artisan) ou non.
  const misDeCote = await prisma.emailMisDeCote.deleteMany({ where: { recuLe: { lt: ilYa(maintenant, { jours: DUREES.misDeCoteJours }) } } });
  // Les e-mails BLOQUÉS (suspects, Greg, 24 décembre 2026) : 30 jours aussi. La copie encore bloquée chez l'artisan (ses
  // pièces partent avec elle) et la ligne de l'admin ; un e-mail débloqué est un message normal, il reste.
  const finBloques = ilYa(maintenant, { jours: DUREES.misDeCoteJours });
  const bloquesArtisans = await prisma.emailRecuArtisan.deleteMany({ where: { indesirable: true, indesirablePar: "mobiiz", recuLe: { lt: finBloques } } });
  const bloquesAdmin = await prisma.emailEntrant.deleteMany({ where: { suspect: true, recuLe: { lt: finBloques } } });

  // Les codes SMS du groupé (Greg, 18 décembre 2026) : 30 jours, puis effacés (registre ligne 35).
  const codesSms = await prisma.codeSms.deleteMany({ where: { envoyeLe: { lt: ilYa(maintenant, { jours: 30 }) } } });

  // Les appareils des comptes sans e-mail confirmé (Greg, 27 décembre 2026) : 30 jours (registre ligne 41).
  await prisma.appareilEssai.deleteMany({ where: { createdAt: { lt: ilYa(maintenant, { jours: 30 }) } } });

  // La mesure d'audience (Greg, 18 décembre 2026) : sels et empreintes d'avant aujourd'hui effacés chaque nuit ; les
  // compteurs (des nombres, rien sur personne) gardés 25 mois.
  const aujourdhui = new Date(`${jourAParis(maintenant)}T00:00:00Z`);
  const sels = await prisma.visiteSel.deleteMany({ where: { jour: { lt: aujourdhui } } });
  const empreintesVisites = await prisma.visiteEmpreinte.deleteMany({ where: { jour: { lt: aujourdhui } } });
  const visitesAnciennes = await prisma.visiteJour.deleteMany({ where: { jour: { lt: ilYa(maintenant, { mois: DUREES.audienceMois }) } } });

  return {
    codesSms: codesSms.count,
    misDeCote: misDeCote.count,
    bloques: bloquesArtisans.count + bloquesAdmin.count,
    audience: sels.count + empreintesVisites.count + visitesAnciennes.count,
    listeAttente: listeAttente.count,
    offresSessions,
    empreintesPrix,
    lignesPrix: lignesPrix.count,
    negocesInactifs: inactifs.length,
    invitesEffaces: invites.length,
    fichiersDevis: fichiers.count,
    documentsAnciens: 0,
    reprises: reprises.count,
    evenementsWebhook: evenements.count,
    connexions: ip.count + navigateur.count,
    journaux: j1.count + j2.count + j3.count + j4.count + j5.count + j6.count + j7.count + j8.count + j9.count,
    signalements: signalements.count,
    propositionsArticle: propositionsArticle.count,
    archives: archives.count + factures.count,
    preuves: preuves.count,
  };
}

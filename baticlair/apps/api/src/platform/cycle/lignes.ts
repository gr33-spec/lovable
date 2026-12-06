import { etatLigne, LIBELLES_ETAT_LIGNE, peut, type ActionLigne, type EtatLigne, type FaitsLigne, type Verdict } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";
import { DomainError } from "../errors/domain-error.js";


type Refus = Extract<Verdict, { permis: false }>;
/**
 * LE CYCLE DE VIE CÔTÉ SERVEUR (Greg, 6 novembre 2026, prompt maître §7, §9, §19) : les faits de chaque ligne d'une liste
 * (demande partie, offre acceptée, recherche, achat groupé), lus en base, puis le verdict du domaine (`peut`). Partagé par
 * la demande individuelle, la classification, le rapprochement et l'achat groupé : une seule règle, partout.
 */
export interface FaitsServeur extends FaitsLigne {
  /** Les lignes d'achat groupé actives qui tiennent cette ligne de liste. */
  lignesGroupe: { id: string; besoinId: string }[];
}

type Prisma = Pick<PrismaService, "priceRequest" | "besoinGroupeV1">;

/**
 * Les faits de chaque ligne du chantier ; une demande sans `itemKeys` vaut pour toute la liste (`toutes`). Seuls restent
 * les demandes de prix et le groupé par sessions : l'ancien rapprochement, l'achat groupé d'octobre et la commande du mois
 * sont supprimés depuis le 30 novembre 2026.
 */
export async function faitsDesLignes(prisma: Prisma, companyId: string, projectId: string, maintenant = new Date()) {
  void maintenant;
  const [demandes, v1] = await Promise.all([
    prisma.priceRequest.findMany({
      where: { companyId, projectId },
      select: { itemKeys: true, retainedSupplierIds: true, recipients: { select: { sentAt: true, commandeLe: true } } },
    }),
    // Un besoin actif du groupé tient sa ligne (« une ligne, un seul circuit »).
    prisma.besoinGroupeV1.findMany({ where: { companyId, projectId, articleKey: { not: null }, statut: { not: "retire" }, achat: { statut: { not: "annule" } } }, select: { articleKey: true, achat: { select: { nom: true } } } }),
  ]);
  const envoyees = demandes.filter((d) => d.recipients.some((r) => r.sentAt));
  const commandees = demandes.filter((d) => d.retainedSupplierIds.length > 0 || d.recipients.some((r) => r.commandeLe));
  const couvre = (ds: typeof demandes, key: string) => ds.some((d) => d.itemKeys.length === 0 || d.itemKeys.includes(key));
  const parCleV1 = new Map(v1.map((b) => [b.articleKey!, b.achat.nom]));
  return (key: string): FaitsServeur => ({
    demandeEnvoyee: couvre(envoyees, key),
    commandeeSeule: couvre(commandees, key),
    enRecherche: false,
    groupe: parCleV1.has(key) ? { titre: parCleV1.get(key)!, statut: "declare", avantCloture: true } : null,
    lignesGroupe: [],
    achatGroupeV1: parCleV1.has(key),
  });
}

/**
 * ACHATS GROUPÉS V1 (V5.2, « Une ligne, un seul circuit ») : avant de créer ou d'envoyer une demande individuelle, aucune
 * de ses lignes n'est tenue par un besoin d'achat groupé actif ; sinon un refus qui nomme les lignes (jamais en silence).
 * `keys` null = toute la liste.
 */
/**
 * Les lignes d'un chantier tenues par un achat groupé (Greg, 5 décembre 2026) : « Oui, les ajouter » au clic sur
 * « Demander les prix » met ces lignes au groupé ; le reste part chez les négoces, sans elles.
 */
export async function lignesTenuesParUnGroupe(prisma: Pick<PrismaService, "besoinGroupeV1">, companyId: string, projectId: string): Promise<Set<string>> {
  const tenues = await prisma.besoinGroupeV1.findMany({
    where: { companyId, projectId, articleKey: { not: null }, statut: { not: "retire" }, achat: { statut: { not: "annule" } } },
    select: { articleKey: true },
  });
  return new Set(tenues.map((t) => t.articleKey!).filter(Boolean));
}

export async function gardeDemandeIndividuelle(prisma: Pick<PrismaService, "besoinGroupeV1">, companyId: string, projectId: string, keys: string[] | null): Promise<void> {
  const tenues = await prisma.besoinGroupeV1.findMany({
    where: { companyId, projectId, articleKey: keys ? { in: keys } : { not: null }, statut: { not: "retire" }, achat: { statut: { not: "annule" } } },
    select: { articleKey: true, designation: true },
  });
  if (tenues.length === 0) return;
  const noms = tenues.map((t) => `« ${t.designation} »`);
  throw new DomainError("conflict", "Lines held by a group purchase", {
    reason: "dans_un_achat_groupe",
    lignes: tenues.map((t) => ({ key: t.articleKey, designation: t.designation })),
    message:
      tenues.length === 1
        ? `${noms[0]} est dans un achat groupé : elle ne part pas en même temps en demande individuelle. Retire d'abord ton besoin de l'achat groupé, ou envoie les autres lignes.`
        : `${tenues.length} lignes sont dans un achat groupé (${noms.join(", ")}) : elles ne partent pas en même temps en demande individuelle. Envoie les autres lignes, ou retire d'abord ces besoins de l'achat groupé.`,
  });
}

/** Refuse le geste d'après le domaine, avec la phrase et, s'il existe, le geste explicite qui débloque. */
export function exiger(f: FaitsLigne, action: ActionLigne, designation: string): void {
  const v = peut(f, action, designation);
  if (v.permis) return;
  // `Refus` explicite : la compilation de Vercel (mode non strict) ne rétrécit pas l'union sur `permis`.
  const r = v as Refus;
  throw new DomainError("conflict", "Line state forbids this action", { reason: r.raison, message: r.message, ...(r.deblocage ? { deblocage: r.deblocage } : {}) });
}

/** L'état de chaque ligne d'un chantier, pour les écrans (Suivi, carte de recherche). */
export async function etatsDuChantier(prisma: PrismaService, companyId: string, projectId: string, lignes: { key: string; designation: string }[], maintenant = new Date()) {
  const faits = await faitsDesLignes(prisma, companyId, projectId, maintenant);
  return lignes.map((l) => {
    const f = faits(l.key);
    const etat: EtatLigne = etatLigne(f);
    const actions = (["envoyer_demande", "chercher", "rejoindre_groupe", "commander_seul"] as const).filter((a) => peut(f, a).permis);
    return { key: l.key, designation: l.designation, etat, libelle: LIBELLES_ETAT_LIGNE[etat], groupe: f.groupe ? { titre: f.groupe.titre, avantCloture: f.groupe.avantCloture } : null, actions };
  });
}

/** La clé du verrou commun d'un chantier : demande individuelle ET achat groupé la prennent avant d'engager une ligne. */
export const cleVerrouCircuit = (projectId: string) => `circuit:${projectId}`;

/**
 * LE VERROU COMMUN « UNE LIGNE, UN SEUL CIRCUIT » (Greg, 7 novembre 2026 : « une protection atomique côté base de
 * données… une simple lecture avant écriture ne suffit pas »). Un verrou de transaction PostgreSQL par chantier
 * (`pg_advisory_xact_lock`), pris AVANT la vérification et gardé jusqu'à ce que l'engagement soit écrit : l'envoi d'une
 * demande individuelle le garde pendant l'envoi du mail et la marque « envoyée » ; la confirmation d'un besoin d'achat
 * groupé le prend au début de sa transaction. L'un attend l'autre, puis voit son résultat validé et refuse.
 */
export async function avecVerrouCircuit<T>(prisma: PrismaService, companyId: string, projectId: string, keys: string[] | null, engager: () => Promise<T>): Promise<T> {
  await prendrePlace();
  try {
    return await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${cleVerrouCircuit(projectId)}))`;
        await gardeDemandeIndividuelle(tx, companyId, projectId, keys);
        return engager();
      },
      { maxWait: 20_000, timeout: 120_000 },
    );
  } finally {
    rendrePlace();
  }
}

/**
 * JAMAIS TOUTES LES CONNEXIONS PRISES PAR LE VERROU (recette du 13 novembre 2026, B6) : le verrou garde UNE connexion à la
 * base pendant tout l'envoi, et l'envoi (`engager`) en demande d'autres pour écrire. Une douzaine d'envois au même instant
 * prenaient toutes les connexions : chacun attendait l'autre, le serveur ne répondait plus à personne pendant deux minutes.
 * Les envois passent donc par une file : `VERROUS_SIMULTANES` à la fois, les suivants attendent leur tour (quelques
 * dixièmes de seconde), le reste des connexions sert aux écritures et aux autres écrans.
 */
export const VERROUS_SIMULTANES = 3;
let placesPrises = 0;
const fileDAttente: (() => void)[] = [];
function prendrePlace(): Promise<void> {
  if (placesPrises < VERROUS_SIMULTANES) {
    placesPrises += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => fileDAttente.push(resolve));
}
function rendrePlace(): void {
  const suivant = fileDAttente.shift();
  // La place passe directement au suivant : le compte ne bouge pas.
  if (suivant) suivant();
  else placesPrises -= 1;
}

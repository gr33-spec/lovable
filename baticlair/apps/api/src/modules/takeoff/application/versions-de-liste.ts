import type { EnvoiDeVersion, LigneDeVersion } from "@baticlair/domain";

/**
 * LES VERSIONS APRÈS L'ENVOI (Greg, 24 décembre 2026 : « Après l'envoi aux négoces, un ajout crée une nouvelle version de la
 * liste, clairement signalée, sans casser la demande déjà envoyée. »). La liste du moment, ligne par ligne, telle qu'elle
 * se compare à la liste figée avec chaque demande ; et les envois déjà partis d'un quantitatif, lus sur ses demandes.
 */
export function lignesDeVersion(reviewed: {
  purchase: { toBuy: readonly { key: string; label: string; quantity: string | null; order: { count: string; unit: string } | null }[]; toQuote: readonly { key: string; label: string }[] };
}): LigneDeVersion[] {
  return [
    ...reviewed.purchase.toBuy.map((b) => ({ cle: b.key, libelle: b.label, quantite: b.order?.count ?? b.quantity ?? null, unite: b.order?.unit ?? null })),
    ...reviewed.purchase.toQuote.map((q) => ({ cle: `quote:${q.key}`, libelle: q.label, quantite: null, unite: null })),
  ];
}

/** Ce qu'une demande de prix garde pour les versions, dans son contenu figé (`packet`). */
export interface VersionFigee {
  version?: number;
  liste_figee?: LigneDeVersion[];
}

/**
 * Les envois PARTIS d'un quantitatif (au moins un négoce servi), du plus ancien au plus récent. Une demande d'avant les
 * versions n'a pas de liste figée entière : elle compte pour la version 1, sans rien à comparer.
 */
export function envoisDeVersion(
  demandes: readonly { takeoffId: string; packet: unknown; recipients: readonly { status: string; sentAt: Date | null; supplierId: string }[] }[],
  takeoffId: string,
): EnvoiDeVersion[] {
  const out: EnvoiDeVersion[] = [];
  for (const d of demandes) {
    if (d.takeoffId !== takeoffId) continue;
    const partis = d.recipients.filter((r) => r.status === "sent" || r.status === "received");
    if (partis.length === 0) continue;
    const p = (d.packet && typeof d.packet === "object" ? d.packet : {}) as VersionFigee;
    const dates = partis.map((r) => r.sentAt?.toISOString()).filter((x): x is string => !!x).sort();
    out.push({
      numero: typeof p.version === "number" ? p.version : null,
      envoyeeLe: dates[0] ?? new Date(0).toISOString(),
      lignes: typeof p.version === "number" && Array.isArray(p.liste_figee) ? p.liste_figee : null,
      negoces: partis.map((r) => r.supplierId),
    });
  }
  return out.sort((a, b) => a.envoyeeLe.localeCompare(b.envoyeeLe));
}

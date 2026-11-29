import { codeInvitationValide } from "../../../../packages/domain/src/inscription/liste-attente";
import { codeGardeValable } from "../../../../packages/domain/src/inscription/parrainage";
import { api } from "@/lib/api";

/**
 * LE CODE D'UN LIEN D'INVITATION, GARDÉ 30 JOURS SUR L'APPAREIL (Greg, 29 novembre 2026 ; avant : le temps de l'onglet,
 * et seulement sur `/commencer`). Le lien `/invitation/<code>` le pose ; chaque inscription (`/commencer`, `/inscription`,
 * `/bienvenue`) le lit et le remet au serveur, qui ne le compte que pour une entreprise toute neuve. Stockage du site
 * lui-même (jamais un script ni un cookie tiers), oublié après 30 jours ou une fois suivi. Navigation privée : rien
 * n'est gardé, l'inscription marche quand même.
 */
const CLE = "mobiiz.invitation.gardee";
/** L'ancienne clé (le temps de l'onglet) : relue une fois, puis effacée. */
const ANCIENNE_CLE = "mobiiz.invitation";

export function garderInvitation(code: string): void {
  const c = code.trim().toLowerCase();
  if (!codeInvitationValide(c)) return;
  try {
    localStorage.setItem(CLE, JSON.stringify({ code: c, le: Date.now() }));
  } catch {
    /* navigation privée : l'invitation n'est pas suivie */
  }
}

export function invitationGardee(): string | null {
  try {
    const garde = codeGardeValable(localStorage.getItem(CLE), Date.now());
    if (garde) return garde;
    const ancien = sessionStorage.getItem(ANCIENNE_CLE)?.trim().toLowerCase() ?? null;
    return ancien && codeInvitationValide(ancien) ? ancien : null;
  } catch {
    return null;
  }
}

export function oublierInvitation(): void {
  try {
    localStorage.removeItem(CLE);
    sessionStorage.removeItem(ANCIENNE_CLE);
  } catch {
    /* rien à faire */
  }
}

/** Juste après la création de l'entreprise : remet le code gardé au serveur, puis l'oublie. Jamais une erreur. */
export async function suivreInvitationGardee(): Promise<void> {
  const code = invitationGardee();
  if (!code) return;
  await api("/v1/communaute/invitation", { method: "POST", body: { code } }).catch(() => undefined);
  oublierInvitation();
}

import { api, ApiError, type PriceRequest } from "@/lib/api";

/** L'écran qui explique (`components/envoi-en-attente.tsx`) s'ouvre à ce signal, où que l'artisan soit. */
export const EVENEMENT_EMAIL_A_CONFIRMER = "mobiiz:email-a-confirmer";

/**
 * L'ENVOI D'UNE DEMANDE À CHACUN DE SES NÉGOCES (Greg, 26 décembre 2026) : sans e-mail confirmé, le serveur garde la demande
 * et la fait partir toute seule dès la confirmation. Ce n'est donc pas une erreur : `enAttente`, et l'écran le dit.
 */
export async function envoyerATous(demande: PriceRequest): Promise<{ demande: PriceRequest; enAttente: boolean }> {
  let courante = demande;
  for (const r of demande.recipients) {
    try {
      courante = await api<PriceRequest>(`/v1/price-request-recipients/${r.id}/send`, { method: "POST" });
    } catch (e) {
      if (!(e instanceof ApiError) || e.reason !== "email_a_confirmer") throw e;
      window.dispatchEvent(new Event(EVENEMENT_EMAIL_A_CONFIRMER));
      // Le serveur a mis en attente TOUTE la demande : inutile d'essayer les autres négoces.
      return { demande: courante, enAttente: true };
    }
  }
  return { demande: courante, enAttente: false };
}

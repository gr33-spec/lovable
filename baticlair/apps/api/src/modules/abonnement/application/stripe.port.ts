import type { Formule, Periodicite, TarifPro } from "@baticlair/domain";

/** Le port de paiement Stripe (Checkout, portail, passage à Pro, résiliation) ; l'adapter HTTP est dans `infrastructure/stripe.ts`. */
export interface StripeClient {
  /**
   * `tarif` : le tarif Pro (offre de lancement ou prix normal). `codeFondateur` (10 décembre 2026) : le code à usage unique
   * de l'artisan, posé d'office sur le paiement (Pro au mois, prix de lancement) ; Stripe offre les mois et démarre seul le
   * prélèvement à la fin.
   */
  checkout(c: { companyId: string; customerId: string | null; email: string | null; formule: Formule; periodicite?: Periodicite; tarif?: TarifPro; codeFondateur?: { code: string; stripePromoId: string }; succes: string; annulation: string }): Promise<{ id: string; url: string }>;
  portail(customerId: string, retour: string): Promise<{ url: string }>;
  /** Le passage de Pro à Pro Max : le prix de l'abonnement change, Stripe facture tout de suite Pro Max moins ce qui reste du mois. */
  passerProMax(subscriptionId: string): Promise<void>;
  resilierEnFinDePeriode(subscriptionId: string): Promise<void>;
  /** Suppression du compte : l'abonnement s'arrête tout de suite, plus aucun prélèvement. Facultatif (doubles de test). */
  resilierToutDeSuite?(subscriptionId: string): Promise<void>;
  /** « Annuler la résiliation » : cancel_at_period_end = false. */
  reprendre(subscriptionId: string): Promise<void>;
  /** La formule d'un identifiant de prix Stripe (webhooks) ; null pour un prix inconnu. */
  formuleDuPrix(priceId: string | null): Formule | null;
  /** La périodicité d'un identifiant de prix Stripe ; null pour un prix inconnu. */
  periodiciteDuPrix(priceId: string | null): Periodicite | null;
  /** Les deux prix annuels sont-ils configurés ? Sans eux, l'annuel n'est pas proposé au paiement (rien n'est créé chez Stripe). */
  annuelDisponible(): boolean;
  /** Le tarif Pro d'un identifiant de prix (« lancement » ou « normal ») ; null pour un prix inconnu ou Pro Max. Facultatif (doubles de test). */
  tarifDuPrix?(priceId: string | null): TarifPro | null;
  /** Les prix de l'offre de lancement sont-ils configurés pour cette périodicité ? Facultatif (doubles de test : oui). */
  lancementDisponible?(periodicite: Periodicite): boolean;
  /**
   * CODES FONDATEURS (10 décembre 2026) : un code promotionnel Stripe limité à UNE utilisation, sur le coupon « 100 % pendant
   * X mois » (créé s'il manque). Rend l'identifiant du code chez Stripe. Facultatif (doubles de test).
   */
  creerCodePromo?(c: { code: string; mois: number }): Promise<string>;
  /** Désactive un code promotionnel chez Stripe : plus aucun paiement ne peut le prendre. */
  desactiverCodePromo?(id: string): Promise<void>;
}

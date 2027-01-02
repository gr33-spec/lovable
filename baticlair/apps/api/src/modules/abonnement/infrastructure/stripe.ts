import { createHmac, timingSafeEqual } from "node:crypto";
import { PHRASE_PRIX_GARANTI, type Formule, type Periodicite, type TarifPro } from "@baticlair/domain";
import type { StripeClient } from "../application/stripe.port.js";

/**
 * STRIPE, PRÊT MAIS ÉTEINT (Greg, 24 octobre 2026 : « Stripe branché à la fin sans rien refaire ») : les appels de
 * l'API REST (Checkout en abonnement, Pro ou Pro Max ; portail client ; passage à Pro Max au prorata ; résiliation en
 * fin de période) et la vérification de la signature
 * des webhooks, sans dépendance (aucune nouvelle bibliothèque sans l'accord du fondateur). Allumé par `PAIEMENT=stripe`
 * et les variables de `docs/groupe/STRIPE.md`.
 */

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Les paramètres de formulaire de Stripe (`a[b][0][c]=…`). */
function formulaire(params: Record<string, string | number | boolean | null | undefined>): string {
  return Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
}

export class HttpStripeClient implements StripeClient {
  constructor(
    private readonly cfg: { secretKey: string; prix: { pro: string; promax: string | null }; /** Les prix annuels (Greg, 12 novembre 2026) : facultatifs ; absents, l'annuel n'est pas proposé. */ prixAnnuel?: { pro: string | null; promax: string | null } | null; /** L'offre de lancement (28 novembre 2026). */ prixLancement?: { mensuel: string | null; annuel: string | null } | null; taxRateId: string | null },
    private readonly fetcher: Fetch = fetch as unknown as Fetch,
  ) {}

  private async appel<T>(chemin: string, params: Record<string, string | number | boolean | null | undefined>, method: "POST" | "GET" | "DELETE" = "POST"): Promise<T> {
    const corpsForm = formulaire(params);
    const res = await this.fetcher(`https://api.stripe.com/v1/${chemin}${method === "GET" && corpsForm ? `?${corpsForm}` : ""}`, {
      method,
      headers: { Authorization: `Bearer ${this.cfg.secretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
      ...(method === "GET" ? {} : { body: corpsForm }),
    });
    const corps = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok) throw new Error(`Stripe ${chemin} : ${res.status} ${corps.error?.message ?? ""}`.trim());
    return corps;
  }

  formuleDuPrix(priceId: string | null): Formule | null {
    if (!priceId) return null;
    const a = this.cfg.prixAnnuel;
    const l = this.cfg.prixLancement;
    if ((!!this.cfg.prix.promax && priceId === this.cfg.prix.promax) || (!!a?.promax && priceId === a.promax)) return "promax";
    return priceId === this.cfg.prix.pro || (!!a?.pro && priceId === a.pro) || (!!l?.mensuel && priceId === l.mensuel) || (!!l?.annuel && priceId === l.annuel) ? "pro" : null;
  }

  periodiciteDuPrix(priceId: string | null): Periodicite | null {
    if (!priceId) return null;
    const a = this.cfg.prixAnnuel;
    const l = this.cfg.prixLancement;
    if ((!!a?.promax && priceId === a.promax) || (!!a?.pro && priceId === a.pro) || (!!l?.annuel && priceId === l.annuel)) return "annuel";
    return (!!this.cfg.prix.promax && priceId === this.cfg.prix.promax) || priceId === this.cfg.prix.pro || (!!l?.mensuel && priceId === l.mensuel) ? "mensuel" : null;
  }

  tarifDuPrix(priceId: string | null): TarifPro | null {
    if (!priceId) return null;
    const l = this.cfg.prixLancement;
    if ((!!l?.mensuel && priceId === l.mensuel) || (!!l?.annuel && priceId === l.annuel)) return "lancement";
    return priceId === this.cfg.prix.pro || (!!this.cfg.prixAnnuel?.pro && priceId === this.cfg.prixAnnuel.pro) ? "normal" : null;
  }

  lancementDisponible(periodicite: Periodicite): boolean {
    return !!(periodicite === "annuel" ? this.cfg.prixLancement?.annuel : this.cfg.prixLancement?.mensuel);
  }

  annuelDisponible(): boolean {
    return !!this.cfg.prixAnnuel?.pro && !!this.cfg.prixAnnuel?.promax;
  }

  async checkout(c: { companyId: string; customerId: string | null; email: string | null; formule: Formule; periodicite?: Periodicite; tarif?: TarifPro; codeFondateur?: { code: string; stripePromoId: string }; succes: string; annulation: string }) {
    const annuel = c.periodicite === "annuel";
    const lancement = c.formule === "pro" && c.tarif === "lancement";
    const prix = lancement ? (annuel ? this.cfg.prixLancement?.annuel : this.cfg.prixLancement?.mensuel) : annuel ? this.cfg.prixAnnuel?.[c.formule] : this.cfg.prix[c.formule];
    // Jamais un autre prix à la place : sans le prix demandé (annuel, offre de lancement), rien n'est demandé à Stripe.
    if (!prix) throw new Error(lancement ? "Stripe : prix de l'offre de lancement non configuré" : "Stripe : prix annuel non configuré");
    const s = await this.appel<{ id: string; url: string }>("checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": prix,
      "metadata[periodicite]": annuel ? "annuel" : "mensuel",
      "subscription_data[metadata][periodicite]": annuel ? "annuel" : "mensuel",
      "line_items[0][quantity]": 1,
      ...(this.cfg.taxRateId ? { "line_items[0][tax_rates][0]": this.cfg.taxRateId } : {}),
      client_reference_id: c.companyId,
      "metadata[companyId]": c.companyId,
      "subscription_data[metadata][companyId]": c.companyId,
      "metadata[formule]": c.formule,
      "subscription_data[metadata][formule]": c.formule,
      ...(c.formule === "pro" && c.tarif ? { "metadata[tarif]": c.tarif, "subscription_data[metadata][tarif]": c.tarif } : {}),
      // Greg, 28 novembre 2026 : la garantie du prix de lancement se dit aussi au paiement, au-dessus du bouton de Stripe.
      ...(lancement ? { "custom_text[submit][message]": PHRASE_PRIX_GARANTI } : {}),
      ...(c.customerId ? { customer: c.customerId, "customer_update[name]": "auto", "customer_update[address]": "auto" } : { customer_email: c.email }),
      // Le n° de TVA de l'artisan (facultatif) et son adresse, écrits sur la facture.
      "tax_id_collection[enabled]": true,
      billing_address_collection: "required",
      // Toujours en euros, le prix des CGU (recette en ligne du 25 octobre 2026 : la conversion automatique de Stripe
      // affichait des dollars à un navigateur situé hors de France).
      "adaptive_pricing[enabled]": false,
      // CODE FONDATEUR À USAGE UNIQUE (Greg, 10 décembre 2026) : posé d'office, jamais tapé dans la page de Stripe ; Pro au
      // mois seulement (le serveur refuse le reste). Avant : la case « code promotionnel » ouverte par le lien `/abonnement?code`.
      ...(c.codeFondateur && c.formule === "pro" && !annuel ? { "discounts[0][promotion_code]": c.codeFondateur.stripePromoId, "metadata[codeFondateur]": c.codeFondateur.code, "subscription_data[metadata][codeFondateur]": c.codeFondateur.code } : {}),
      locale: "fr",
      success_url: c.succes,
      cancel_url: c.annulation,
    });
    return { id: s.id, url: s.url };
  }

  async portail(customerId: string, retour: string) {
    const s = await this.appel<{ url: string }>("billing_portal/sessions", { customer: customerId, return_url: retour, locale: "fr" });
    return { url: s.url };
  }

  async passerProMax(subscriptionId: string) {
    const abo = await this.appel<{ items?: { data?: { id: string }[] } }>(`subscriptions/${encodeURIComponent(subscriptionId)}`, {}, "GET");
    const item = abo.items?.data?.[0]?.id;
    if (!item) throw new Error("Stripe : abonnement sans ligne de prix");
    if (!this.cfg.prix.promax) throw new Error("Stripe : le prix Pro Max n'est pas réglé (Pro Max masqué)");
    // De Pro à Pro Max : Stripe recommence la période le jour même, déduit ce qui reste du mois et facture tout de suite.
    await this.appel(`subscriptions/${encodeURIComponent(subscriptionId)}`, {
      "items[0][id]": item,
      "items[0][price]": this.cfg.prix.promax,
      proration_behavior: "always_invoice",
      billing_cycle_anchor: "now",
      payment_behavior: "error_if_incomplete",
      "metadata[formule]": "promax",
      // Un code fondateur ne vaut que pour le Pro : passer à Pro Max arrête les mois offerts.
      discounts: "",
    });
  }

  /**
   * CODES FONDATEURS (10 décembre 2026) : le coupon « 100 % pendant X mois » (un par durée, créé la première fois), puis le
   * code promotionnel limité à une seule utilisation. Stripe refuse lui-même une seconde utilisation.
   */
  async creerCodePromo(c: { code: string; mois: number }): Promise<string> {
    const coupon = `MOBIIZ_FONDATEUR_${c.mois}M`;
    try {
      await this.appel(`coupons/${coupon}`, {}, "GET");
    } catch {
      await this.appel("coupons", { id: coupon, percent_off: 100, duration: "repeating", duration_in_months: c.mois, name: `Code fondateur : ${c.mois} mois offerts` });
    }
    const p = await this.appel<{ id: string }>("promotion_codes", { "promotion[type]": "coupon", "promotion[coupon]": coupon, code: c.code, max_redemptions: 1, "metadata[source]": "mobiiz_code_fondateur" });
    return p.id;
  }

  async desactiverCodePromo(id: string): Promise<void> {
    await this.appel(`promotion_codes/${encodeURIComponent(id)}`, { active: false });
  }

  async resilierEnFinDePeriode(subscriptionId: string) {
    await this.appel(`subscriptions/${encodeURIComponent(subscriptionId)}`, { cancel_at_period_end: true });
  }

  /** Le compte est supprimé (RGPD) : l'abonnement s'arrête tout de suite chez Stripe, plus aucun prélèvement. */
  async resilierToutDeSuite(subscriptionId: string) {
    await this.appel(`subscriptions/${encodeURIComponent(subscriptionId)}`, {}, "DELETE");
  }

  /** « Annuler la résiliation » : l'abonnement continue tel quel (même prix, aucun nouveau paiement). */
  async reprendre(subscriptionId: string) {
    await this.appel(`subscriptions/${encodeURIComponent(subscriptionId)}`, { cancel_at_period_end: false });
  }
}

/** La signature d'un webhook Stripe (`Stripe-Signature: t=…,v1=…`) : HMAC-SHA256 de « t.corps », 5 minutes de tolérance. */
export function signatureStripeValide(secret: string, entete: string | undefined, corps: Buffer, maintenant = Date.now(), toleranceS = 300): boolean {
  if (!entete) return false;
  const morceaux = entete.split(",").map((p) => p.trim().split("="));
  const t = morceaux.find(([k]) => k === "t")?.[1];
  const signatures = morceaux.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!t || signatures.length === 0 || !/^\d+$/.test(t)) return false;
  if (Math.abs(maintenant / 1000 - Number(t)) > toleranceS) return false;
  const attendu = createHmac("sha256", secret).update(`${t}.${corps.toString("utf8")}`).digest();
  return signatures.some((s) => {
    const donne = Buffer.from(s, "hex");
    return donne.length === attendu.length && timingSafeEqual(donne, attendu);
  });
}

/** Pour les tests : l'en-tête qu'enverrait Stripe pour ce corps. */
export function signerCommeStripe(secret: string, corps: string, t = Math.floor(Date.now() / 1000)): string {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${corps}`).digest("hex")}`;
}

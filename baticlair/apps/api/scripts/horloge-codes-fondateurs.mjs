#!/usr/bin/env node
/**
 * CODES FONDATEURS, ÉPREUVE CHEZ STRIPE (Greg, 10 décembre 2026). STRIPE DE TEST SEULEMENT : refuse une clé de production.
 *
 *   STRIPE_SECRET_KEY=sk_test_… node scripts/horloge-codes-fondateurs.mjs
 *
 * Pour un code de 3 mois et un code de 12 mois, créés comme l'admin les crée (coupon « 100 % pendant X mois », code
 * promotionnel limité à UNE utilisation, `HttpStripeClient.creerCodePromo`) :
 * 1. un client sur une HORLOGE DE TEST Stripe, la carte 4242 (`pm_card_visa`), l'abonnement Pro au prix de lancement
 *    (19,90 € HT par mois) avec le code, comme le fait le paiement (Checkout pose le même code) ;
 * 2. l'horloge avance jusqu'à la fin des mois offerts (par pas de deux mois, la limite de Stripe) : chaque facture des
 *    mois offerts est à 0 €, la première facture à 19,90 € HT part, payée, le jour où finissent les mois offerts ;
 * 3. le même code, sur un second client : refusé par Stripe ; un code désactivé : refusé aussi.
 * Tout ce qui est créé est rangé à la fin (horloges supprimées, codes désactivés). Aucun e-mail, aucun paiement réel.
 */
const K = process.env.STRIPE_SECRET_KEY ?? "";
if (!/^(sk|rk)_test_/.test(K)) {
  console.error("Clé Stripe de TEST obligatoire (sk_test_…). Rien n'est fait.");
  process.exit(2);
}

async function appel(chemin, params = {}, method = "POST") {
  const corps = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  const r = await fetch(`https://api.stripe.com/v1/${chemin}${method !== "POST" && corps ? `?${corps}` : ""}`, {
    method,
    headers: { Authorization: `Bearer ${K}`, "Content-Type": "application/x-www-form-urlencoded" },
    ...(method === "POST" ? { body: corps } : {}),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${chemin} : ${j.error?.message ?? r.status}`);
  return j;
}
const attendre = async (id) => {
  for (let i = 0; i < 120; i++) {
    const c = await appel(`test_helpers/test_clocks/${id}`, {}, "GET");
    if (c.status === "ready") return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("l'horloge de test ne répond plus");
};
const jour = (s) => new Date(s * 1000).toISOString().slice(0, 10);
/** Le même jour, X mois plus tard (comme `finPeriodeOfferte`). */
const plusMois = (s, m) => {
  const d = new Date(s * 1000);
  const j = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + m);
  d.setUTCDate(Math.min(j, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return Math.floor(d.getTime() / 1000);
};

/** Exactement les appels de `HttpStripeClient.creerCodePromo`. */
async function creerCode(mois) {
  const coupon = `MOBIIZ_FONDATEUR_${mois}M`;
  await appel(`coupons/${coupon}`, {}, "GET").catch(() => appel("coupons", { id: coupon, percent_off: 100, duration: "repeating", duration_in_months: mois, name: `Code fondateur : ${mois} mois offerts` }));
  const code = `MBZ-${Array.from({ length: 6 }, () => "23456789ABCDEFGHJKMNPQRSTUVWXYZ"[Math.floor(Math.random() * 31)]).join("")}`;
  const p = await appel("promotion_codes", { "promotion[type]": "coupon", "promotion[coupon]": coupon, code, max_redemptions: 1, "metadata[source]": "epreuve_horloge" });
  return { code, id: p.id };
}

const prixLancement = process.env.STRIPE_PRIX_PRO_LANCEMENT ?? (await appel("prices", { limit: 50, active: true }, "GET")).data.find((p) => p.unit_amount === 1990 && p.recurring?.interval === "month")?.id;
if (!prixLancement) throw new Error("prix de lancement à 19,90 € par mois introuvable");

let echecs = 0;
const verifier = (ok, texte) => {
  console.log(`${ok ? "OK " : "ÉCHEC"}  ${texte}`);
  if (!ok) echecs++;
};
const horloges = [];
const codes = [];

try {
  for (const mois of [3, 12]) {
    console.log(`\n— Code de ${mois} mois`);
    const c = await creerCode(mois);
    codes.push(c);
    verifier(/^MBZ-[2-9A-HJKMNP-Z]{6}$/.test(c.code), `code créé chez Stripe : ${c.code}, une seule utilisation`);
    const debut = Math.floor(Date.UTC(2027, 0, 15, 9) / 1000);
    const horloge = await appel("test_helpers/test_clocks", { frozen_time: debut, name: `Mobiiz code fondateur ${mois} mois` });
    horloges.push(horloge.id);
    const client = await appel("customers", { test_clock: horloge.id, email: `epreuve-${mois}@example.test` });
    const carte = await appel("payment_methods/pm_card_visa/attach", { customer: client.id });
    await appel(`customers/${client.id}`, { "invoice_settings[default_payment_method]": carte.id });
    await appel("subscriptions", { customer: client.id, "items[0][price]": prixLancement, "discounts[0][promotion_code]": c.id, "metadata[codeFondateur]": c.code });
    const fin = plusMois(debut, mois);
    // L'horloge avance par pas de 55 jours au plus (Stripe : deux périodes à la fois), jusqu'au lendemain de la fin.
    for (let t = debut; t < fin + 86400; ) {
      t = Math.min(t + 55 * 86400, fin + 86400);
      await appel(`test_helpers/test_clocks/${horloge.id}/advance`, { frozen_time: t });
      await attendre(horloge.id);
    }
    const factures = (await appel("invoices", { customer: client.id, limit: 20 }, "GET")).data.sort((a, b) => a.created - b.created);
    const offertes = factures.filter((f) => f.total === 0);
    const payees = factures.filter((f) => f.total > 0);
    verifier(offertes.length === mois && offertes.every((f) => f.subtotal === 1990 && f.status === "paid"), `${offertes.length} facture(s) à 0 € pendant les ${mois} mois offerts`);
    const premiere = payees[0];
    verifier(!!premiere && premiere.subtotal === 1990 && premiere.status === "paid", `premier prélèvement : ${premiere ? (premiere.subtotal / 100).toFixed(2) : "?"} € HT, ${premiere?.status ?? "absent"}`);
    verifier(!!premiere && jour(premiere.created) === jour(fin), `à la bonne date : ${premiere ? jour(premiere.created) : "?"} (attendu ${jour(fin)})`);
    // Le même code sur un second client : Stripe le refuse.
    const autre = await appel("customers", { test_clock: horloge.id, email: `epreuve-${mois}-b@example.test` });
    const refus = await appel("subscriptions", { customer: autre.id, "items[0][price]": prixLancement, "discounts[0][promotion_code]": c.id, payment_behavior: "default_incomplete" }).then(
      () => null,
      (e) => e.message,
    );
    verifier(!!refus, `même code sur un second compte : refusé (${refus ?? "accepté !"})`);
  }

  console.log("\n— Code désactivé");
  const d = await creerCode(3);
  codes.push(d);
  await appel(`promotion_codes/${d.id}`, { active: false });
  const client = await appel("customers", { email: "epreuve-desactive@example.test" });
  const refus = await appel("subscriptions", { customer: client.id, "items[0][price]": prixLancement, "discounts[0][promotion_code]": d.id, payment_behavior: "default_incomplete" }).then(
    () => null,
    (e) => e.message,
  );
  verifier(!!refus, `code désactivé : refusé (${refus ?? "accepté !"})`);
  await appel(`customers/${client.id}`, {}, "DELETE");
} finally {
  for (const h of horloges) await appel(`test_helpers/test_clocks/${h}`, {}, "DELETE").catch(() => undefined);
  for (const c of codes) await appel(`promotion_codes/${c.id}`, { active: false }).catch(() => undefined);
}
console.log(echecs ? `\n${echecs} échec(s).` : "\nTout est bon.");
process.exit(echecs ? 1 : 0);

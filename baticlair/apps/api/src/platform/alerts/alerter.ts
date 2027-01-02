import type { TransactionalEmailSender } from "../email/email.port.js";
import type { AppLogger } from "../logging/logger.js";
import { NOM_APP } from "@baticlair/domain";

/**
 * ALERTES (audit de lancement, B5) : quand la production casse, quelqu'un le sait sans attendre
 * qu'un artisan appelle. Deux canaux, au choix : un webhook (Slack, Discord, ntfy…) et un e-mail.
 * Au plus une alerte par sorte toutes les 10 minutes (une panne ne noie pas la messagerie) ;
 * jamais de donnée de client dans le message (pas de devis, pas de nom de chantier).
 */
export type AlertKind = "server_error" | "ai_reading_failed" | "client_error" | "commande_commune" | "reprise_echouee" | "stockage" | "paiement_refuse" | "negoce_a_verifier" | "conso_ia" | "email_entrant" | "sauvegarde_echec" | "sauvegarde_info" | "parrainage" | "article_propose" | "depot_devis_negoce" | "groupe_surveillance" | "groupe_ouverture" | "credit_ia";

export interface Alerter {
  readonly enabled: boolean;
  /** `cle` : ce qui rend deux erreurs « identiques » (une route, un écran) ; sans elle, le message. */
  alert(kind: AlertKind, message: string, options?: { cle?: string }): void;
  /** Les alertes encore en route (elles ne sont jamais attendues par la requête) : seuls les tests les attendent. */
  enRoute?(): Promise<void>;
}

/**
 * LES ERREURS IMPORTANTES (Greg, 9 décembre 2026 : « une seule alerte par type et par heure, pas 50 e-mails ») : une erreur
 * identique (même sorte, même `cle`) ne part qu'une fois par heure, la suivante dit combien ont été tues. Les autres sortes
 * gardent leur règle : une alerte toutes les 10 minutes.
 */
export const SORTES_ERREUR: readonly AlertKind[] = ["server_error", "client_error", "reprise_echouee", "ai_reading_failed"];
export const ERREUR_QUIET_MS = 60 * 60 * 1000;

/** Le regroupement gardé en base, partagé par toutes les copies du serveur : envoyer maintenant, et combien ont été tues. */
export type GardeAlertes = (cle: string, calmeMs: number, maintenant: Date) => Promise<{ envoyer: boolean; sautees: number }>;

const TITLES: Record<AlertKind, string> = {
  server_error: "Erreur serveur",
  ai_reading_failed: "Lecture de devis échouée",
  client_error: "Écran en erreur chez un artisan",
  /** Espace négoce (23 octobre 2026) : aucun négoce inscrit, aucune réponse à 48 h, grille retenue trop « non garantie ». */
  commande_commune: "Regroupement à surveiller",
  /** Revue du 26 octobre 2026 : une action rejouée trois fois sans succès (e-mail, lecture IA). */
  reprise_echouee: "Action abandonnée après 3 essais",
  /** Revue du 26 octobre 2026 : la base approche de la limite du plan Neon. */
  stockage: "Espace de la base",
  /** Greg, 15 novembre 2026 : un compte consomme anormalement des analyses, ou un abonné a atteint son plafond du mois. */
  conso_ia: "Consommation d'analyses à surveiller",
  /** Greg, 14 novembre 2026 : un paiement d'abonnement refusé, un négoce inscrit qui attend sa vérification. */
  paiement_refuse: "Paiement refusé",
  negoce_a_verifier: "Négoce en attente de vérification",
  /** Greg, 22 novembre 2026 : une adresse (contact@ ou une adresse Mobiiz) reçoit un volume anormal d'e-mails. */
  email_entrant: "E-mails entrants à surveiller",
  /** Greg, 28 novembre 2026 : la sauvegarde nocturne a échoué (export, test de restauration, chiffrement), ou ne dit plus rien. */
  sauvegarde_echec: "Sauvegarde échouée",
  /** Un essai de l'alerte, ou la sauvegarde rétablie après un échec : une sorte à part, pour ne jamais retarder un vrai échec. */
  sauvegarde_info: "Sauvegarde de la base",
  /** Greg, 29 novembre 2026 : un paiement ou un remboursement d'un filleul n'a pas pu être noté au registre du parrainage. */
  parrainage: "Registre du parrainage",
  /** Greg, 7 décembre 2026 : un artisan propose un article pour le catalogue des achats groupés. */
  article_propose: "Article proposé pour les achats groupés",
  /** Greg, 12 décembre 2026 : le dépôt d'un devis par un négoce a échoué (il ne réessaiera pas : le rappeler). */
  depot_devis_negoce: "Dépôt de devis négoce échoué",
  /** Greg, 18 décembre 2026 : première participation à un groupé, quantité inhabituelle confirmée, SIRET refusé. */
  groupe_surveillance: "Achats groupés : à regarder",
  groupe_ouverture: "Achats groupés : un département atteint le seuil",
  /** Greg, 27 décembre 2026 : le compte chez Anthropic ou OpenAI est vide. */
  credit_ia: "Crédit IA épuisé",
};

export const ALERT_QUIET_MS = 10 * 60 * 1000;

export class ChannelAlerter implements Alerter {
  private last = new Map<string, number>();
  private readonly enCours = new Set<Promise<unknown>>();
  private skipped = new Map<string, number>();

  constructor(
    private readonly channels: { webhookUrl?: string; email?: string; env: string },
    private readonly emailSender: TransactionalEmailSender,
    private readonly logger: AppLogger,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = () => Date.now(),
    /** L'adresse réglée dans l'admin (Greg, 14 novembre 2026) ; absente : l'adresse fixe de la configuration. */
    private readonly adresse: (() => Promise<string | null>) | null = null,
    /** Une adresse d'alerte est-elle connue (réglée dans l'admin, ou de repli) ? Dit par la route de santé. */
    private readonly adresseConnue: () => boolean = () => false,
    /** Greg, 9 décembre 2026 : chaque alerte part aussi à contact@mobiiz.fr. */
    private readonly copie: string | null = null,
    private readonly garde: GardeAlertes | null = null,
  ) {}

  get enabled(): boolean {
    return Boolean(this.channels.webhookUrl || this.channels.email || this.adresseConnue());
  }

  alert(kind: AlertKind, message: string, options: { cle?: string } = {}): void {
    // Avec l'adresse réglée dans l'admin, on essaie toujours : elle se lit en base au moment de l'envoi.
    if (!this.enabled && !this.adresse && !this.copie) return;
    const erreur = SORTES_ERREUR.includes(kind);
    const cle = erreur ? `${kind}:${(options.cle ?? message).slice(0, 300)}` : kind;
    const calme = erreur ? ERREUR_QUIET_MS : ALERT_QUIET_MS;
    // Une alerte qui échoue ne fait jamais tomber la requête : elle est seulement journalisée.
    const job = this.decider(cle, calme)
      .then((d) => {
        if (!d.envoyer) return;
        const text = `${NOM_APP} (${this.channels.env}) — ${TITLES[kind]} : ${message}${d.sautees > 0 ? ` (+${d.sautees} autre${d.sautees > 1 ? "s" : ""} depuis la dernière alerte)` : ""}`;
        // L'objet de l'e-mail (Greg, 28 novembre 2026 : l'essai de l'alerte arrivé dans les indésirables Hotmail) : court,
        // la sorte d'alerte seule, jamais le message coupé en plein mot.
        const objet = `${NOM_APP} (${this.channels.env}) · ${TITLES[kind]}`;
        return this.send(text, objet);
      })
      .catch((err: unknown) => this.logger.warn({ err }, "alerte non envoyée"))
      .finally(() => this.enCours.delete(job));
    this.enCours.add(job);
  }

  async enRoute(): Promise<void> {
    while (this.enCours.size) await Promise.all([...this.enCours]);
  }

  /** En base quand c'est possible (toutes les copies du serveur), sinon en mémoire. */
  private async decider(cle: string, calme: number): Promise<{ envoyer: boolean; sautees: number }> {
    const at = this.now();
    if (this.garde) {
      try {
        return await this.garde(cle, calme, new Date(at));
      } catch (err) {
        this.logger.warn({ err }, "regroupement des alertes indisponible : en mémoire");
      }
    }
    const previous = this.last.get(cle);
    if (previous !== undefined && at - previous < calme) {
      this.skipped.set(cle, (this.skipped.get(cle) ?? 0) + 1);
      return { envoyer: false, sautees: 0 };
    }
    const sautees = this.skipped.get(cle) ?? 0;
    this.last.set(cle, at);
    this.skipped.set(cle, 0);
    return { envoyer: true, sautees };
  }

  private async send(text: string, objet: string): Promise<void> {
    const jobs: Promise<unknown>[] = [];
    if (this.channels.webhookUrl) {
      // « text » (Slack, ntfy) et « content » (Discord) : un même message pour les trois.
      jobs.push(
        this.fetchImpl(this.channels.webhookUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }) }),
      );
    }
    const email = this.adresse ? await this.adresse().catch(() => this.channels.email ?? null) : (this.channels.email ?? null);
    for (const to of destinatairesDesAlertes(email, this.copie)) jobs.push(this.emailSender.send({ to, subject: objet, text }));
    await Promise.all(jobs);
  }
}

/** L'adresse des alertes ET contact@ (Greg, 9 décembre 2026), sans doublon. */
export function destinatairesDesAlertes(adresse: string | null, copie: string | null): string[] {
  return [...new Set([adresse, copie].filter((a): a is string => !!a).map((a) => a.trim().toLowerCase()))];
}

export const NO_ALERTS: Alerter = { enabled: false, alert: () => {} };

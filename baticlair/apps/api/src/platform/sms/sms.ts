/**
 * L'ENVOI DES SMS (Greg, 18 décembre 2026) : les codes de validation des achats groupés. Fournisseur français : Brevo
 * (`BREVO_API_KEY`, posée par Greg au lancement). Sans clé : aucun SMS ne part, le code est écrit dans les journaux
 * (jamais en production : sans clé, la production refuse d'envoyer un code). Aucune dépense sur le site de test.
 */
import type { AppLogger } from "../logging/logger.js";

export interface SmsSender {
  /** Vrai seulement quand un SMS part pour de bon (clé Brevo posée). */
  readonly reel: boolean;
  envoyer(telephoneE164: string, texte: string): Promise<boolean>;
}

type HttpPost = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number }>;

/** Brevo, SMS transactionnel (API v3). Expéditeur alphanumérique « Mobiiz » (11 caractères au plus). */
export class BrevoSms implements SmsSender {
  readonly reel = true;
  constructor(
    private readonly apiKey: string,
    private readonly logger: AppLogger | null,
    private readonly expediteur = "Mobiiz",
    private readonly post: HttpPost = fetch as unknown as HttpPost,
  ) {}
  async envoyer(telephoneE164: string, texte: string): Promise<boolean> {
    try {
      const r = await this.post("https://api.brevo.com/v3/transactionalSMS/sms", {
        method: "POST",
        headers: { "api-key": this.apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender: this.expediteur, recipient: telephoneE164.replace(/^\+/, ""), content: texte, type: "transactional", unicodeEnabled: false }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) this.logger?.warn({ statut: r.status }, "SMS refusé par Brevo");
      return r.ok;
    } catch {
      this.logger?.warn("SMS : Brevo injoignable");
      return false;
    }
  }
}

/** Sans clé : rien ne part ; le texte (et donc le code) est écrit dans les journaux du site de test. */
export class JournalSms implements SmsSender {
  readonly reel = false;
  readonly envoyes: { telephone: string; texte: string }[] = [];
  constructor(private readonly logger: AppLogger | null) {}
  async envoyer(telephoneE164: string, texte: string): Promise<boolean> {
    this.envoyes.push({ telephone: telephoneE164, texte });
    this.logger?.info(`SMS NON ENVOYÉ (pas de clé Brevo) : ${texte.split("\n")[0]}`);
    return true;
  }
}

/**
 * CE QUI PART DÈS QUE L'E-MAIL EST CONFIRMÉ (Greg, 26 décembre 2026) : le module qui envoie les demandes s'y branche, le
 * module d'identité la déclenche. Une panne ne retient jamais la confirmation : l'écran de l'artisan relance l'envoi.
 */
export class ApresConfirmationEmail {
  private suite: ((userId: string) => Promise<unknown>) | null = null;
  brancher(f: (userId: string) => Promise<unknown>): void {
    this.suite = f;
  }
  async jouer(userId: string): Promise<void> {
    await this.suite?.(userId).catch(() => undefined);
  }
}

/** La règle est toujours active ; seuls les tests d'avant la coupent (`EMAIL_CONFIRME_ENVOI=off`), jamais hors des tests. */
export const emailConfirmeExige = () => !(process.env.NODE_ENV === "test" && process.env.EMAIL_CONFIRME_ENVOI === "off");

export const PHRASE_EMAIL_POUR_ENVOYER = "Confirme ton e-mail pour envoyer (lien envoyé). Dès que c'est fait, ta demande part toute seule.";
export const PHRASE_EMAIL_A_CONFIRMER = "Confirme d'abord ton e-mail : Profil, puis « Renvoyer l'e-mail de confirmation ».";

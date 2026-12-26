/**
 * Port d'envoi d'e-mails transactionnels (vérification, mot de passe…).
 * Adapters : Resend (réel), désactivé (en ligne sans clé), console (dev),
 * capture (tests). Changer de prestataire = écrire un adapter.
 */
export interface TransactionalEmail {
  to: string;
  subject: string;
  text: string;
  /** Le même corps en HTML quand une mise en forme compte (la phrase de commission en gras, parcours groupé) ; le texte reste la référence. */
  html?: string;
  /** Pièces jointes (le PDF de commande fournisseur, §43) : contenu en base64. */
  attachments?: { filename: string; contentType: string; contentBase64: string }[];
  /** Adresse de réponse : « Répondre » écrit à l'artisan, pas à l'adresse d'envoi de BatiClair. */
  replyTo?: string;
  /**
   * Le mail DOIT partir (une demande au fournisseur) : un refus ou une panne du prestataire lève `email_not_sent`, au lieu
   * d'être seulement journalisé comme pour un mail de compte (inscription, mot de passe), qu'on peut redemander.
   */
  mustDeliver?: boolean;
  /**
   * Un message EXTERNE renvoyé (Greg, 22 novembre 2026) : jamais habillé en Mobiiz. La mise en page ne pose ni logo, ni
   * pied, ni lien : un bandeau gris et le texte tel quel (ses liens déjà rendus non cliquables).
   */
  externe?: boolean;
  /**
   * Un e-mail DE COMPTE (validation de l'inscription, mot de passe oublié) : sur le site de test, il part
   * à la personne elle-même, jamais détourné (Greg, 23 novembre 2026 : « il valide son inscription dans sa propre boîte
   * mail tout seul, comme le jour où on lancera »). Tous les autres e-mails, ceux des négoces d'abord, restent détournés.
   */
  compte?: boolean;
  /**
   * Un e-mail AU CLIENT de l'artisan (un particulier ; Greg, 11 décembre 2026) : c'est l'artisan qui écrit. En tête, son logo
   * et son nom ; Mobiiz seulement tout en bas, discret (« Envoyé via Mobiiz ») ; vouvoiement ; jamais le slogan des artisans.
   * `logo` : l'adresse du logo public de son site (`/v1/public/pages/…/logo`), ou null.
   */
  client?: { nom: string; logo: string | null };
  /**
   * Un e-mail À UN NÉGOCE (25 décembre 2026) : son pied ne renvoie jamais aux réglages de l'artisan (`/compte`). Sans lien
   * « Ne plus recevoir ces e-mails » écrit par le service, le pied mène à l'espace négoce.
   */
  negoce?: boolean;
  /**
   * Un destinataire SANS COMPTE Mobiiz (25 décembre 2026 : le visiteur qui signale un problème, l'expéditeur d'un e-mail à une
   * adresse inconnue) : il n'a aucun réglage à gérer, le pied ne porte ni « Gérer tes e-mails » ni en-tête List-Unsubscribe.
   */
  sansCompte?: boolean;
  /** Vouvoiement du pied (« Gérer vos e-mails ») : un e-mail à un négoce ou à un client. Absent : deviné (`vouvoie`). */
  vous?: boolean;
  /** En-têtes ajoutés par la mise en page (List-Unsubscribe, List-Unsubscribe-Post). */
  headers?: Record<string, string>;
  /**
   * R7 : l'expéditeur de cet e-mail quand il n'est pas celui de l'application (« Toitures Martin via Mobiiz
   * <toitures-martin@mobiiz.fr> », une demande de prix). Toujours sur le domaine de l'application.
   */
  from?: string;
  /**
   * « Envoyés » (Greg, 22 novembre 2026) : cet e-mail part AU NOM de l'artisan (demande de prix, bon de commande, réponse,
   * relance, « prévenir les autres négoces »). Une fois parti pour de vrai, il est noté dans son dossier « Envoyés ».
   */
  envoi?: EnvoiAuNomDe;
}

export type SorteEnvoi = "demande" | "commande" | "reponse" | "relance" | "prevenir" | "client" | "transfert";
export interface EnvoiAuNomDe {
  companyId: string;
  sorte: SorteEnvoi;
  projectId?: string | null;
  recipientId?: string | null;
  repondA?: string | null;
  /** La réponse à une demande de client reçue sur le site (Greg, 6 décembre 2026). */
  messageSiteId?: string | null;
  /** Le nom lisible du destinataire (« Point P Lannion »). */
  destinataire?: string | null;
}

export interface TransactionalEmailSender {
  send(email: TransactionalEmail): Promise<void>;
}

/** Indique si des e-mails partent réellement (l'interface l'affiche honnêtement). */
export interface EmailCapability {
  readonly deliversEmail: boolean;
}

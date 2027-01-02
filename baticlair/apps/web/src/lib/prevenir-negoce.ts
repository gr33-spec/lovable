/** « Préviens ton négoce » et « Prix observés dans ton secteur » (Mes prix). */

export interface APrevenir {
  titre: string;
  sms: string;
  /** `sms` : le lien « sms: » (app Messages, texte rempli) ; `texte` : le message, avec le lien direct de réponse. */
  negoces: { supplierId: string; nom: string; telephone: string | null; sms: string; texte: string }[];
}

export interface PrixDuSecteur {
  departement: string | null;
  articles: { libelle: string; unite: string; environ: number }[];
}

export const prixFr = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 })} €`;

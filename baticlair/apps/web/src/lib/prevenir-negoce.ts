/** « Préviens ton négoce » et « Prix observés dans ton secteur » (Mes prix). */

export interface APrevenir {
  titre: string;
  sms: string;
  negoces: { supplierId: string; nom: string; telephone: string | null; tel: string | null; sms: string }[];
}

export interface PrixDuSecteur {
  departement: string | null;
  articles: { libelle: string; unite: string; environ: number }[];
}

export const prixFr = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 })} €`;

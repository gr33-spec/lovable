
import { de } from "../shared/elision.js";

/**
 * LES NOTIFICATIONS DE L'ARTISAN (parcours groupé, étape 8 ; section 3 du document), en code pur : quatre messages par
 * lot, push iPhone + e-mail, courts, sans jamais nommer les autres artisans, aucun rappel ; plus l'avertissement après un
 * désistement (décision du fondateur, 2026-10-20). Les textes suivent le tableau de la section 3 mot pour mot.
 */
export interface MessageArtisan {
  titre: string;
  corps: string;
  /** Où le tap mène dans l'application. */
  url: string;
  /** Même étiquette = une seule notification. */
  etiquette: string;
}

const nombre = (q: string) => Number(q).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

/**
 * 1. « Vos 31 bacs sont dans le groupé Côtes-d'Armor. Prochaine commande groupée lundi. » (section 3). Revue à froid du 21 octobre : l'app
 * tutoie partout, et « 1 250 pièces » sans dire de quoi ne se comprend pas ; le message dit donc « Tes 1 250 pièces de
 * tuile romane… ».
 */
export const quantiteDite = (q: { quantite: string; unite: string; designation: string }): string => `${nombre(q.quantite)} ${q.unite} ${de(q.designation)}`;

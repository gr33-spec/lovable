import { PACK_CHARPENTE } from "./charpente/pack.js";
import { PACK_ELECTRICITE } from "./electricite/pack.js";
import { PACK_ISOLATION_PLAQUISTE } from "./isolation-plaquiste/pack.js";
import { PACK_MACONNERIE } from "./maconnerie/pack.js";
import { PACK_MENUISERIE } from "./menuiserie/pack.js";
import type { PackMetier } from "./modele.js";
import { PACK_PEINTURE } from "./peinture/pack.js";
import { PACK_PLOMBERIE } from "./plomberie/pack.js";
import { PACK_ZINGUERIE } from "./zinguerie/pack.js";

/**
 * LE REGISTRE DES PACKS. Ajouter un métier = écrire `packs/<metier>/pack.ts` et l'ajouter ici. Rien d'autre à toucher :
 * la conversation, le calcul, l'écran et l'interrupteur lisent ce registre.
 * L'ordre est celui de la préparation (Greg, 24 décembre 2026).
 */
export const PACKS: readonly PackMetier[] = [PACK_ZINGUERIE, PACK_CHARPENTE, PACK_ISOLATION_PLAQUISTE, PACK_MENUISERIE, PACK_MACONNERIE, PACK_PEINTURE, PACK_PLOMBERIE, PACK_ELECTRICITE];

export const packParId = (id: string): PackMetier | null => PACKS.find((p) => p.id === id) ?? null;

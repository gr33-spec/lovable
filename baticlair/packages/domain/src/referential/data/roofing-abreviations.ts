import type { AbreviationDeMetier } from "../abreviations.js";

/**
 * LES ABRÉVIATIONS DU COUVREUR (passe du 24 décembre 2026, L05 : « 2 pans 8 par 6, ardoise 32 22 crochet inox, gout zinc 16
 * dév 25, 2 DEP » ; Greg : le jargon brut se lit aussi par le code). Ce que l'artisan écrit en abrégé, et le mot du comptoir
 * qui le remplace AVANT le rangement. Données du métier seulement : aucun calcul, aucun article, aucune quantité.
 *  - « gout », « goutt » : gouttière (jamais « égout », jamais « goutte ») ;
 *  - « dév », « dev » devant un nombre : développé (« dév 25 » ; jamais « devis ») ;
 *    un nombre nu juste avant est la longueur en mètres (« gout zinc 16 dév 25 » : 16 m, comme au comptoir) ;
 *  - « DEP », « EP » après un nombre : descentes d'eaux pluviales (« 2 DEP ») ; « ep 0,65 » reste une épaisseur, « dep »
 *    dans un mot (« dépose ») n'est jamais lu.
 */
export const ROOFING_ABREVIATIONS: readonly AbreviationDeMetier[] = [
  { formes: ["gout", "goutt"], mot: "gouttière", pluriel: "gouttières" },
  { formes: ["dév", "dev", "dvp"], mot: "dév.", place: "avant-nombre", mesureAvant: "m" },
  { formes: ["dep", "ep"], mot: "descente", pluriel: "descentes", place: "apres-nombre" },
  { formes: ["DEP"], mot: "descentes", casse: true },
];

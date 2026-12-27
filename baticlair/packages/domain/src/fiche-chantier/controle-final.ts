import type { Referential } from "../referential/model.js";
import { CLE_DEMANDE_PERDUE, texteDuChoix } from "../lecture/rien-ne-se-perd.js";
import { normalizeText } from "../trades/trade-profile.js";
import { vueDeLaFiche, type DouteDeFiche, type EcranDeLaFiche, type FicheDeChantier, type Modification } from "./fiche-de-chantier.js";

/**
 * LE CONTRÔLE FINAL, AVANT TOUT ENVOI (Greg, 29 novembre 2026 : « unités fausses, articles en double, phrase dictée envoyée
 * brute au négoce »). La liste ne part que si :
 *  1. aucune ligne n'est une phrase dite (« Finalement la pente est à 45° ») ;
 *  2. les unités sont justes : des ardoises, des tuiles, des crochets se comptent en pièces, jamais en m² ;
 *  3. aucun article n'est en double ;
 *  4. (retiré le 13 décembre 2026 : une pente faible avertit, elle ne bloque plus) ;
 *  5. une couverture n'a qu'une surface.
 *  6. rien de ce qu'il a demandé ne manque (Greg, 26 décembre 2026 : « bandes porte-solin » dites, absentes du PDF).
 * Chaque défaut revient aux questions : une question à boutons, dont chaque bouton vaut des modifications de la fiche.
 */
export interface ProblemeDeControle {
  code: "texte_brut" | "unite" | "doublon" | "deux_surfaces" | "demande_perdue";
  texte: string;
  doute: DouteDeFiche;
}

const n = (t: string) => normalizeText(t);
/** Une phrase dite, pas un article : un mot qui parle à quelqu'un, ou une phrase trop longue pour un comptoir. */
const PARLE = /\b(?:je|j|tu|il me faut|il faut|finalement|en fait|enleve|enlever|ajoute|ajouter|retire|retirer|mets|mettre|pas besoin|svp|merci|comme d habitude|est a|c est|ca fait|on a|j ai)\b/;
/** Ce qui se commande en pièces, jamais en m² (§40, test du fournisseur). */
const EN_PIECES = /^(?:ardoise|tuile|crochet|chatiere|faitiere|closoir|velux|fenetre)/;

export function controleFinal(
  ref: Referential,
  fiche: FicheDeChantier,
  ecran: EcranDeLaFiche,
  ids?: ReadonlyMap<string, string>,
  /** « Envoyer une partie » (§48.5) : seulement les articles choisis (clés de la liste, « quote:<clé> » pour une ligne à chiffrer). */
  selection?: ReadonlySet<string> | null,
): ProblemeDeControle[] {
  const problemes: ProblemeDeControle[] = [];
  const vue = vueDeLaFiche(ref, fiche, ecran, ids);
  const p = selection
    ? { ...ecran.purchase, toBuy: ecran.purchase.toBuy.filter((b) => selection.has(b.key)), toQuote: ecran.purchase.toQuote.filter((q) => selection.has(`quote:${q.key}`)) }
    : ecran.purchase;
  const elementsChoisis = selection ? new Set(vue.articles.filter((a) => selection.has(a.cle) || selection.has(`quote:${a.cle}`)).map((a) => a.element).filter(Boolean)) : null;
  const garde = (cle: string) => fiche.donnees[`controle:${cle}`] === "garder";
  // Doublons et surfaces : seulement ce que l'artisan a dit (dictée, phrase). Les lignes d'un devis se retranscrivent telles
  // qu'écrites (§49.1 : jamais fusionnées ; deux lignes identiques qui se suivent ont déjà leur question, DUPLICATE_LINE).
  const DIT = /^(?:voix|dit\d+):/;
  // Un article dit au cerveau de la conversation a son propre repère (« ia3:1 »). RÈGLE CHANGÉE (27 décembre 2026) : avant, il
  // échappait au contrôle des doublons, alors que tout passe maintenant par la conversation. Deux toits dits à part restent deux surfaces.
  const DIT_OU_IA = /^(?:voix|dit\d+|ia\d+):/;
  const refDe = (lineId: string) => vue.elements.find((e) => (ids?.get(e.id) ?? e.id) === lineId || (ids && [...ids].some(([r, id]) => id === lineId && r.split(".")[0] === e.id)))?.id ?? lineId;
  const dit = (lineIds: readonly string[]) => lineIds.some((l) => DIT_OU_IA.test(refDe(l)));
  const retirerLigne = (cle: string, _lineIds: readonly string[]): Modification => {
    const e = vue.articles.find((a) => a.cle === cle)?.element;
    return e ? { type: "retirer", element: e } : { type: "retirer_article", article: cle };
  };

  // 1. Une phrase dite n'est jamais un article.
  // AJOUT À LA MAIN (Greg, 13 décembre 2026) : une ligne écrite par l'artisan part telle qu'écrite (le négoce appellera).
  const parLArtisan = (b: { parLArtisan?: true }) => b.parLArtisan === true;
  for (const b of [...p.toBuy.filter((x) => !parLArtisan(x)), ...p.toQuote]) {
    const t = n(b.label);
    if (!PARLE.test(t) && t.split(" ").length <= 14) continue;
    problemes.push({
      code: "texte_brut",
      texte: `« ${b.label} » est une phrase, pas un article.`,
      doute: { question: `« ${b.label} » : ce n'est pas un article que le négoce peut chiffrer. Je la retire ?`, boutons: [{ label: "Oui, retire-la", modifications: [retirerLigne(b.key, b.lineIds)] }] },
    });
  }
  // 4. (Retiré le 13 décembre 2026, Greg : « Mobiiz ne vérifie jamais la pente ni les règles de pose ».)
  // 2. Des pièces comptées en m² (un article calculé, ou un article à chiffrer dont on n'a que la surface).
  for (const b of p.toBuy) {
    if (parLArtisan(b)) continue;
    const unite = b.order?.unit ?? "";
    // Faux couvreur G2 (4 décembre 2026) : « crochets de rive · 11 ml » ; au mètre non plus.
    const enMetres = /^(?:ml|m)$/.test(unite) && !/^closoir/.test(n(b.label));
    if (EN_PIECES.test(n(b.label)) && (/^(?:m2|m²)$/.test(unite) || enMetres) && !garde(`unite:${b.key}`)) {
      const dit = enMetres ? "en mètres" : "en m²";
      problemes.push({
        code: "unite",
        texte: `« ${b.label} » est compté ${dit} : le négoce attend un nombre de pièces.`,
        doute: { question: `« ${b.label} » est compté ${dit}. Ça se commande en pièces : je le retire, et tu me dis le nombre ?`, boutons: [{ label: "Oui, retire-le", modifications: [retirerLigne(b.key, b.lineIds)] }] },
      });
    }
  }
  for (const b of p.toQuote) {
    if (/trop faible pour cet ouvrage/i.test(b.reason) || /calcul impossible tant que/i.test(b.reason)) continue;
    if (EN_PIECES.test(n(b.label)) && /m²|m2/.test(b.measure ?? "") && !garde(`unite:${b.key}`)) {
      problemes.push({
        code: "unite",
        texte: `« ${b.label} » n'est connu qu'en m² (${b.measure}) : le négoce attend un nombre de pièces.`,
        doute: { question: `Pour « ${b.label} », je n'ai que la surface (${b.measure}). ${b.reason} Tu veux le retirer de la liste ?`, boutons: [{ label: "Oui, retire-le", modifications: [retirerLigne(b.key, b.lineIds)] }] },
      });
    }
  }
  // 3. Un article en double (même nom, même unité).
  const vus = new Map<string, (typeof p.toBuy)[number]>();
  for (const b of p.toBuy) {
    const k = `${n(b.label)}|${b.order?.unit ?? ""}`;
    const avant = vus.get(k);
    if (!avant) {
      vus.set(k, b);
      continue;
    }
    if (garde(`doublon:${n(b.label)}`) || !(dit(b.lineIds) || dit(avant.lineIds))) continue;
    problemes.push({
      code: "doublon",
      texte: `« ${b.label} » est deux fois dans la liste.`,
      doute: {
        question: `« ${b.label} » est deux fois dans ta liste (${avant.quantity} et ${b.quantity}). C'est le même ?`,
        boutons: [
          { label: "Oui, une seule ligne", modifications: [retirerLigne(b.key, b.lineIds)] },
          { label: "Non, les deux", modifications: [{ type: "donnee", cle: `controle:doublon:${n(b.label)}`, valeur: "garder", unite: null }] },
        ],
      },
    });
  }
  // 5. Une couverture, une surface : deux éléments du même ouvrage principal mesurés en m².
  const parOuvrage = new Map<string, typeof vue.elements>();
  for (const e of vue.elements) {
    const w = ref.workItems.find((x) => x.id === e.ouvrage);
    if (!w || w.section !== "principal" || e.unite !== "m²" || !e.quantite) continue;
    parOuvrage.set(w.id, [...(parOuvrage.get(w.id) ?? []), e]);
  }
  for (const [, es] of parOuvrage) {
    if (elementsChoisis && !es.some((e) => elementsChoisis.has(e.id))) continue;
    if (es.length < 2 || !es.some((e) => DIT.test(e.id)) || garde(`surfaces:${es.map((e) => e.id).join("+")}`)) continue;
    const total = es.reduce((s, e) => s + Number(e.quantite!.replace(",", ".")), 0);
    const enM2 = (x: number | string) => `${String(x).replace(".", ",")} m²`;
    problemes.push({
      code: "deux_surfaces",
      texte: `« ${es[0]!.mots} » a ${es.length} surfaces (${es.map((e) => enM2(e.quantite!)).join(", ")}).`,
      doute: {
        question: `Tu m'as donné ${es.length} surfaces pour la même couverture (${es.map((e) => enM2(e.quantite!)).join(" et ")}). C'est quoi, la bonne ?`,
        boutons: [
          { label: `En tout (${enM2(Math.round(total * 100) / 100)})`, modifications: [{ type: "mesure" as const, element: es[0]!.id, quantite: String(Math.round(total * 100) / 100), unite: "m²" }, ...es.slice(1).map((e): Modification => ({ type: "retirer", element: e.id }))] },
          ...es.map((garde) => ({ label: `Seulement ${enM2(garde.quantite!)}`, modifications: es.filter((e) => e !== garde).map((e): Modification => ({ type: "retirer", element: e.id })) })),
        ].slice(0, 4),
      },
    });
  }
  // 6. Un article demandé (voix, texte, photo, devis) qui n'est ni dans la liste, ni en question : dit avant l'envoi. Un envoi
  // d'une partie ne porte que sur ce que l'artisan a choisi.
  for (const d of selection ? [] : (ecran.purchase.demandesPerdues ?? [])) {
    if (["garder", "ajouter"].includes(texteDuChoix(fiche.donnees[`${CLE_DEMANDE_PERDUE}${d.ref}`]) ?? "")) continue;
    const choix = (valeur: string): Modification[] => [{ type: "donnee", cle: `${CLE_DEMANDE_PERDUE}${d.ref}`, valeur, unite: null }];
    problemes.push({
      code: "demande_perdue",
      texte: `Tu as demandé « ${d.mots} » : ce n'est pas dans ta liste.`,
      doute: { question: `Tu as demandé « ${d.mots} » : ce n'est pas dans ta liste. Je l'ajoute ?`, boutons: [{ label: "Oui, ajoute-le", modifications: choix("ajouter") }, { label: "Non, pas dans la liste", modifications: choix("garder") }] },
    });
  }
  return problemes;
}

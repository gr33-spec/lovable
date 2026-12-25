import { tradeIdOf } from "../referential/registry.js";
import { libelleDuMetier } from "./lots.js";
import type { LectureDevis } from "./lecture.js";

/**
 * L'ANCIEN MOTEUR NE CALCULE PLUS UN MÉTIER FERMÉ (Greg, 25 décembre 2026 : « à la place, un message simple : Ce métier
 * arrive bientôt sur Mobiiz »). RÈGLE CHANGÉE : avant, un devis d'électricité déposé par un couvreur était calculé avec les
 * vieilles fiches de l'électricité. Code pur ; `ouverts` : les métiers que ce compte voit (`tradesVisibles`).
 */

/** Ce qu'un couvreur pose avec sa couverture : ces lignes restent chez lui, calculées par la couverture ou telles qu'écrites. */
const AVEC_LA_COUVERTURE: readonly string[] = ["roofing", "carpentry", "waterproofing", "cladding"];

/** Tout est ouvert (« Autre métier » ne l'est qu'avec « tous ») : aucun nom de lot, même inconnu, n'est fermé. */
const toutOuvert = (ouverts: readonly string[]): boolean => ouverts.includes("other");

/** Un métier que ce compte n'a pas le droit de faire calculer. */
export const metierFerme = (metier: string, ouverts: readonly string[]): boolean => {
  if (toutOuvert(ouverts)) return false;
  const id = tradeIdOf(metier);
  return id !== "general" && !ouverts.includes(id) && !AVEC_LA_COUVERTURE.includes(id);
};

/** Le métier du compte pour lire un devis : le premier qui est ouvert, sinon la couverture. */
export const metierDeLecture = (trades: readonly string[], ouverts: readonly string[]): string => trades.find((t) => ouverts.includes(t)) ?? "roofing";

/** Les lignes d'un lot fermé sortent de la liste (jamais calculées, jamais envoyées) ; l'écran dit lequel. Le reste ne bouge pas. */
export function sansLesMetiersFermes(lecture: LectureDevis, ouverts: readonly string[]): LectureDevis {
  if (toutOuvert(ouverts)) return lecture;
  const fermes = lecture.lots.filter((l) => metierFerme(l.metier, ouverts));
  if (fermes.length === 0) {
    // Les lots voisins (charpente, étanchéité) sans leur métier ouvert : une seule liste, celle de la couverture.
    const voisins = lecture.lots.some((l) => !ouverts.includes(tradeIdOf(l.metier)));
    return voisins ? { ...lecture, metier: metierDeLecture(lecture.lots.map((l) => tradeIdOf(l.metier)), ouverts), lots: lecture.lots.filter((l) => ouverts.includes(tradeIdOf(l.metier))) } : lecture;
  }
  const sorties = new Set(fermes.flatMap((l) => l.lignes));
  const dehors = (ref: string) => sorties.has(ref) || sorties.has(ref.split(/[.:]/)[0]!);
  const lots = lecture.lots.filter((l) => ouverts.includes(tradeIdOf(l.metier)));
  return {
    ...lecture,
    metier: metierDeLecture(lots.map((l) => tradeIdOf(l.metier)), ouverts),
    lots,
    // La ligne reste (l'ordre et le compte du devis ne changent pas), sans fourniture : elle est repliée, jamais envoyée.
    lignes: lecture.lignes.map((l) => (dehors(l.ref) ? { ...l, fournitures: [] } : l)),
    questions: lecture.questions.filter((q) => !q.ligne || !dehors(q.ligne)),
    lotsNonLus: [...(lecture.lotsNonLus ?? []), ...fermes.map((l) => ({ metier: l.metier, libelle: l.libelle || libelleDuMetier(l.metier), ferme: true as const }))],
  };
}

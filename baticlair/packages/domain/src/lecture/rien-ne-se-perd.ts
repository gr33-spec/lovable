import { normalizeText } from "../trades/trade-profile.js";
import { articleDuMetier } from "./mots-du-metier.js";
import type { EcranDeLecture } from "./lecture.js";

/**
 * RIEN DE DEMANDÉ NE SE PERD (Greg, 26 décembre 2026 : des bandes porte-solin dites à la voix, absentes du PDF). Chaque ligne
 * que l'artisan a dite ou que son devis commande, et chaque article du métier nommé dans une ligne, doit se retrouver : dans la
 * liste, à chiffrer, en question, ou dit « déjà compté ». Sinon il est signalé, et le contrôle final le demande avant l'envoi.
 */
export const CLE_DEMANDE_PERDUE = "controle:perdu:";
export function texteDuChoix(a: unknown): string | null {
  const v = a && typeof a === "object" && "value" in a ? (a as { value: unknown }).value : a;
  return typeof v === "string" ? v : null;
}
const mots = (t: string) => normalizeText(t).replace(/[^a-z0-9]+/g, " ").trim();
/** Où un second article peut commencer : après une virgule, un « et », ou un mot qui n'est pas un lien (« descente dauphins »). */
const COUPES = /\s*[,;]\s*|\s+(?:avec|et|plus)\s+|(?<!(?:^|\s)(?:de|d'|d’|du|des|pour|sur|sous|en|à|a|au|la|le|les|chaque|jeu|jeux|\d+))\s+(?=(?:les\s+)?(?:dauphins?|jambons?|crapaudines?|noquets?|moignons?|besaces?|pointes|pattes|habillages?|closoirs?|talons?|colliers?|coudes?)(?!\p{L}))/iu;
const racine = (w: string) => w.replace(/(?:s|x)$/, "");

export function avecLesDemandesPerdues(e: EcranDeLecture, metier: string | null | undefined): EcranDeLecture {
  const p = e.purchase;
  const ids = new Set([...p.toBuy, ...p.toQuote, ...p.questions].flatMap((x) => x.lineIds));
  const noms = mots([...p.toBuy.map((b) => `${b.label} ${(b.hypotheses ?? []).join(" ")} ${b.precision ?? ""}`), ...p.toQuote.map((q) => q.label), ...p.questions.map((q) => q.text), ...(e.dejaComptes ?? []).map((d) => d.texte)].join(" , ")).split(" ").map(racine);
  const presents = new Set(noms);
  const comptes = new Set(mots(p.toBuy.flatMap((b) => (b.postes ?? []).map((x) => x.texte)).join(" ")).split(" ").map(racine));
  const perdues: { ref: string; mots: string }[] = [];
  const parLigne = new Map<string, string[]>();
  for (const l of e.lignes) if (l.ligne.role === "fourniture" || l.ligne.role === "fourniture_et_pose") parLigne.set(l.ligne.ref, [...(parLigne.get(l.ligne.ref) ?? []), l.id]);
  const vues = new Set<string>();
  for (const l of e.lignes) {
    const ligne = l.ligne;
    const siens = parLigne.get(ligne.ref);
    if (!siens || vues.has(ligne.ref)) continue;
    vues.add(ligne.ref);
    if (!siens.some((id) => ids.has(id))) {
      // Comptée dans le calcul d'un autre article (« dont 26 ardoises pour 13 m d'arêtiers ») : elle est là.
      const nom = mots(ligne.designation).split(" ").map(racine).find((w) => w.length >= 4 && !/^\d/.test(w));
      if (nom && (presents.has(nom) || comptes.has(nom))) continue;
      if (ligne.dite || ligne.role === "fourniture") perdues.push({ ref: ligne.ref, mots: ligne.designation });
      continue;
    }
    if (!ligne.dite) continue;
    // Un article nommé en plus sur la ligne d'un autre (« gouttière 12 m, crapaudines ») : son nom doit se lire quelque part.
    for (const [i, morceau] of ligne.designation.split(COUPES).entries()) {
      const nom = morceau.replace(/^\d+(?:[.,]\d+)?\s*(?:ml|m²|m2|m)?\s*(?:de\s+|d['’])?/iu, "");
      if (i === 0 || !articleDuMetier(metier, nom)) continue;
      const tete = mots(nom).split(" ").map(racine).find((w) => w.length >= 4);
      if (tete && !presents.has(tete)) perdues.push({ ref: `${ligne.ref}#${i}`, mots: morceau });
    }
  }
  return perdues.length ? { ...e, purchase: { ...p, demandesPerdues: perdues } } : e;
}

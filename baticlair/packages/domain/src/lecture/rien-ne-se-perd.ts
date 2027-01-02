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

/**
 * « Y COMPRIS NAISSANCES, COLLIERS ET COUDES » (vérificateur, 2 janvier 2027, D05 et D06) : un accessoire du métier que le devis écrit
 * à la suite d'un autre article (« y compris … », « compris … », entre parenthèses) et que le calcul ne sort pas reste dans la liste,
 * sous son nom, sans nombre inventé : « à préciser avec ton négoce ». Jamais pour une dictée (elle a sa question avant l'envoi).
 */
const ACCESSOIRES_ABREGES = ["naissances", "talons", "coudes", "colliers", "dauphins", "cuvettes", "crapaudines", "noquets"];
const enEntier = (nom: string) =>
  nom.replace(/^([a-zéèêî]{4,})\.(?=\s|$)/iu, (tout, debut: string) => {
    const n = ACCESSOIRES_ABREGES.filter((a) => a.startsWith(mots(debut)));
    return n.length === 1 ? n[0]! : tout;
  });
function avecLesAccessoiresEcrits(e: EcranDeLecture, metier: string | null | undefined): EcranDeLecture {
  const p = e.purchase;
  const presents = new Set(mots([...p.toBuy.map((b) => b.label), ...p.toQuote.map((q) => q.label), ...p.questions.map((q) => q.text)].join(" , ")).split(" ").map(racine));
  const ajoutes: EcranDeLecture["purchase"]["toQuote"] = [];
  const vues = new Set<string>();
  for (const l of e.lignes) {
    const ligne = l.ligne;
    if (ligne.dite || ligne.alaMain || vues.has(ligne.ref) || (ligne.role !== "fourniture" && ligne.role !== "fourniture_et_pose")) continue;
    vues.add(ligne.ref);
    // Seulement « y compris … », « compris … », ou une courte liste entre parenthèses qui ferme la ligne : jamais un long descriptif.
    const suite = /\b(?:y\s+)?compris\s+([^.()]{3,80})\)?\s*$/iu.exec(ligne.designation)?.[1] ?? /\(([^()]{3,60})\)\s*$/u.exec(ligne.designation)?.[1];
    if (!suite) continue;
    for (const [i, morceau] of suite.split(/\s*[,;]\s*|\s+et\s+/u).entries()) {
      const nom = enEntier(morceau.trim().replace(/^(?:les|des|la|le)\s+/iu, ""));
      if (!nom || /\d/.test(nom) || !articleDuMetier(metier, nom)) continue;
      const tete = mots(nom).split(" ").map(racine).find((w) => w.length >= 4);
      // Un nom abrégé au devis (« vis autoperc. ») est le même article que son nom entier dans la liste.
      if (!tete || presents.has(tete) || [...presents].some((x) => x.length >= 4 && (x.startsWith(tete) || tete.startsWith(x)))) continue;
      presents.add(tete);
      ajoutes.push({ key: `ecrit:${ligne.ref}#${i}`, label: nom.charAt(0).toUpperCase() + nom.slice(1), measure: "", reason: "À préciser avec ton négoce", lineIds: [l.id], manque: "quantité" });
    }
  }
  return ajoutes.length ? { ...e, purchase: { ...p, toQuote: [...p.toQuote, ...ajoutes] } } : e;
}

export function avecLesDemandesPerdues(ecran: EcranDeLecture, metier: string | null | undefined): EcranDeLecture {
  const e = avecLesAccessoiresEcrits(ecran, metier);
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

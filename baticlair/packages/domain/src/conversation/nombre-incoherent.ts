import type { FicheDeChantier, Modification } from "../fiche-chantier/fiche-de-chantier.js";
import type { LectureLigne } from "../lecture/lecture.js";
import { nombreEcrit, nombresDits } from "../lecture/nombres-dits.js";

/**
 * UN NOMBRE QUI NE TIENT PAS AVEC LE CHANTIER SE FAIT CONFIRMER (Greg, 27 décembre 2026 : « quatre-vingts » transcrit « 4 m² » pour un
 * toit de dix mètres). RÈGLE CHANGÉE : avant, il était calculé tel quel → il n'est pas utilisé, une phrase à deux boutons le demande, une
 * seule fois. Très large exprès : un petit toit, une grande longère ou une réparation ne déclenchent rien.
 */
const COUVERTURE = /^(?:couverture|toit|toiture|ardoises?|tuiles?|bac acier|zinc|bacs?|joint debout)/i;
const PARTIEL = /r[ée]par|repris|rempla|cass[ée]|auvent|lucarne|jou[ée]e|appentis|porche|marquise|terrasson|partie|bout de/i;
/** Ce que l'oreille confond : « quatre » et « quatre-vingts », « treize » et « trente ». */
const CONFONDUS: Record<string, number[]> = { "4": [80, 40], "420": [80], "410": [90], "2": [20], "3": [30], "5": [50], "6": [60], "13": [30], "14": [40], "15": [50], "16": [60], "7": [70], "9": [90] };
const lu = (q: string | null) => (q ? Number(String(q).replace(/\s/g, "").replace(",", ".")) : NaN);
const m2 = (l: LectureLigne) => /^m ?(?:2|²)$/i.test(l.unite ?? "");
const ml = (l: LectureLigne) => /^ml?$/i.test(l.unite ?? "");

function tient(surface: number, longueur: number, rampant: number): boolean {
  // La longueur dite peut être celle d'un pan, ou des deux côtés mis bout à bout.
  if (longueur > 0 && rampant > 0) return surface >= (longueur * rampant * 0.5) / 2.5 && surface <= longueur * rampant * 2 * 2.5;
  if (longueur > 0) return (2 * surface) / longueur >= 1.2 && surface / (2 * longueur) <= 15;
  return surface / rampant >= 1.5 && surface / rampant <= 100;
}

export function nombreIncoherent(avant: FicheDeChantier, fiche: FicheDeChantier): { fiche: FicheDeChantier; question: string; boutons: { label: string; modifications: Modification[] }[] } | null {
  const lignes = fiche.lecture.lignes;
  const toits = lignes.filter((l) => m2(l) && COUVERTURE.test(l.designation) && lu(l.quantite) > 0);
  const l = toits[0];
  if (toits.length !== 1 || !l || PARTIEL.test(l.designation)) return null;
  const surface = lu(l.quantite);
  const longueurs = lignes.filter((x) => ml(x) && /^(?:goutti|fa[iî]t)/i.test(x.designation)).map((x) => lu(x.quantite)).filter((x) => x >= 3);
  const longueur = longueurs.length ? Math.max(...longueurs) : 0;
  const r = fiche.donnees["param:longueur_rampant"];
  const rampant = r && typeof r === "object" && "value" in r ? Number(r.value) || 0 : 0;
  // Rien de neuf sur ces mesures : elles ont déjà été acceptées.
  const meme = (f: FicheDeChantier) => JSON.stringify([f.lecture.lignes.filter((x) => m2(x) || ml(x)).map((x) => x.quantite), f.donnees["param:longueur_rampant"] ?? null]);
  if ((!longueur && !rampant) || meme(avant) === meme(fiche) || tient(surface, longueur, rampant)) return null;
  const autre = (CONFONDUS[String(surface)] ?? []).find((x) => tient(x, longueur, rampant));
  const s = `${nombreEcrit(surface)} m²`;
  const mesure = (x: number): Modification[] => [{ type: "mesure", element: l.ref, quantite: String(x), unite: "m²" }];
  const sans = { ...fiche, lecture: { ...fiche.lecture, lignes: lignes.map((x) => (x.ref === l.ref ? { ...x, quantite: null } : x)) } };
  return autre
    ? { fiche: sans, question: `Ton toit fait ${nombreEcrit(autre)} ou ${s} ?`, boutons: [{ label: `${nombreEcrit(autre)} m²`, modifications: mesure(autre) }, { label: s, modifications: mesure(surface) }] }
    : { fiche: sans, question: `${s} pour ${longueur ? `${nombreEcrit(longueur)} m de long` : `${nombreEcrit(rampant)} m de rampant`}, c'est bien ça ?`, boutons: [{ label: `Oui, ${s}`, modifications: mesure(surface) }, { label: "Non", modifications: [] }] };
}

/**
 * LA SURFACE DITE CONTRE LES COTES DITES DANS LA MÊME PHRASE (banc vocal B37 et B38, 1er janvier 2027 : « deux pans de dix mètres de
 * long et quatre mètres de rampant, ça fait quatre mètres carrés »). Selon le tour, le cerveau corrigeait de lui-même (80 m², sans
 * rien demander) ou posait sa propre phrase. RÈGLE : quand la surface dite ne tient pas avec longueur × rampant × pans, le CODE pose
 * la confirmation, toujours la même, courte, à deux boutons, une fois ; la surface attend la réponse.
 */
export function surfaceDiteIncoherente(fiche: FicheDeChantier, phrase: string): { fiche: FicheDeChantier; question: string; boutons: { label: string; modifications: Modification[] }[] } | null {
  const dites = [...nombresDits(phrase).matchAll(/(?<![\d,.])(\d+(?:[.,]\d+)?)\s*(?:m ?(?:2|²)|m[èe]tres? carr[ée]s?)(?![a-z0-9])/giu)].map((m) => Number(m[1]!.replace(",", ".")));
  const lignes = fiche.lecture.lignes;
  const toits = lignes.filter((l) => COUVERTURE.test(l.designation) && l.role !== "pose" && (!l.quantite || m2(l)));
  const l = toits[0];
  if (dites.length !== 1 || toits.length !== 1 || !l || PARTIEL.test(l.designation) || PARTIEL.test(phrase)) return null;
  const val = (cle: string) => {
    const d = fiche.donnees[cle];
    return d && typeof d === "object" && "value" in d ? Number(d.value) || 0 : 0;
  };
  const [longueur, rampant, pans] = [val("param:longueur_toit"), val("param:longueur_rampant"), val("param:nb_pans") || 1];
  const dite = dites[0]!;
  const calcul = Math.round(longueur * rampant * pans * 100) / 100;
  if (!longueur || !rampant || !(dite > 0) || calcul === dite || (dite >= calcul / 2.5 && dite <= calcul * 2.5)) return null;
  const mesure = (x: number): Modification[] => [{ type: "mesure", element: l.ref, quantite: String(x), unite: "m²" }];
  const sans = { ...fiche, lecture: { ...fiche.lecture, lignes: lignes.map((x) => (x.ref === l.ref ? { ...x, quantite: null } : x)) } };
  return { fiche: sans, question: `Ton toit fait ${nombreEcrit(calcul)} ou ${nombreEcrit(dite)} m² ?`, boutons: [{ label: `${nombreEcrit(calcul)} m²`, modifications: mesure(calcul) }, { label: `${nombreEcrit(dite)} m²`, modifications: mesure(dite) }] };
}

/** « Quatre-vingts », « c'est 80 » : le bouton qui porte ce nombre, quand un seul le porte. */
export function boutonDuNombre<B extends { label: string }>(boutons: readonly B[], phrase: string): B | undefined {
  if (phrase.trim().split(/\s+/).length > 8) return undefined;
  const nombres = (t: string) => [...nombresDits(t).matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", ".")));
  const dits = new Set(nombres(phrase));
  const oui = boutons.filter((b) => nombres(b.label).some((x) => dits.has(x)));
  return dits.size === 1 && oui.length === 1 ? oui[0] : undefined;
}

import { lectureDeLaDictee } from "../lecture/dictee.js";
import type { LectureDevis } from "../lecture/lecture.js";
import type { Referential } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import { boutonChoisi, validerModifications, vueDeLaFiche, type DouteDeFiche, type FicheDeChantier, type Modification, type VueDeFiche } from "./fiche-de-chantier.js";

/**
 * UNE PIÈCE AJOUTÉE À LA MÊME FICHE (Greg, 24 décembre 2026 : « À tout moment de la discussion, l'artisan peut ajouter une
 * photo, un devis PDF… Mobiiz l'intègre à la même fiche et complète ou corrige la même liste, sans repartir de zéro et sans
 * créer de doublons (s'il y a un conflit, il demande : « Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ? ») »).
 *
 * Tout est fait par le CODE, sur les données de la fiche, sans un mot de métier dans ce fichier :
 *  - un élément déjà dans la fiche (même ouvrage, ou mêmes mots quand il n'a pas d'ouvrage) n'est jamais ajouté deux fois ;
 *  - même valeur : rien ;
 *  - une donnée qui manquait (la mesure, le format) est COMPLÉTÉE ;
 *  - même donnée, autre valeur (format, mesure, matière de l'ouvrage principal, donnée du chantier) : un CONFLIT, rien n'est
 *    écrasé ; chaque conflit devient une question à deux boutons (`douteDuConflit`), posée une à la fois ;
 *  - le reste est ajouté, par le même chemin qu'un ajout dit (`Modification` relue par `validerModifications`).
 */
export type SourceDePiece = "devis" | "photo";

export interface ConflitDeFiche {
  /** La donnée en conflit : `mots:<élément>`, `mesure:<élément>`, `param:…`, `matiere:<élément>`. */
  cle: string;
  libelle: string;
  /** Les mots de l'élément concerné, quand c'en est un. */
  element?: string;
  /** Ce que la fiche dit (gardé tant que l'artisan n'a pas tranché). */
  ancienne: string;
  /** Ce que la pièce dit. */
  nouvelle: string;
  /** Les modifications que vaut « je garde la pièce » (déjà relues par le code). */
  modifications: Modification[];
}

export interface FusionDePiece {
  /** Ce qui s'applique tout de suite : les ajouts et ce qui complète (déjà relu par le code). */
  modifications: Modification[];
  ajoutees: { libelle: string; quantite: string | null; unite: string | null }[];
  completees: { libelle: string; valeur: string }[];
  /** Les éléments de la pièce déjà dans la fiche, à l'identique. */
  identiques: number;
  conflits: ConflitDeFiche[];
  /** Les lignes de la pièce que le code n'a pas su ranger (une phrase, des mots trop longs) : dites à l'artisan, jamais perdues en silence. */
  nonRangees: string[];
}

const n = (t: string) => normalizeText(t);
const num = (t: string) => t.trim().replace(",", ".");
const FORMAT = /(\d+(?:[.,]\d+)?)\s*([x×*])\s*(\d+(?:[.,]\d+)?)/g;
const formats = (t: string) => [...t.matchAll(FORMAT)].map((m) => `${num(m[1]!)}×${num(m[3]!)}`);
/** Les mots d'un élément sans ses nombres, au singulier, sans ordre : ce qui le nomme. */
const motsCles = (t: string) =>
  [...new Set(n(t.replace(FORMAT, " ")).replace(/-/g, " ").split(/\s+/).filter((m) => m.length > 2 && !/\d/.test(m)).map((m) => m.replace(/(?:s|x)$/, "")))].sort().join(" ");
/** La famille d'une unité : deux mesures ne se comparent que dans la même. */
function famille(u: string | null): string {
  const x = n(u ?? "").replace(/\s+/g, "");
  if (u === "m²" || /^(?:m2|m²|metrescarres?)$/.test(x)) return "m2";
  if (/^(?:m|ml|metres?|metreslineaires?)$/.test(x)) return "m";
  if (x === "" || /^(?:u|pieces?|pces?|pcs?|unites?)$/.test(x)) return "u";
  return x;
}
const uniteDite = (u: string | null) => (famille(u) === "m2" ? "m²" : famille(u) === "m" ? "m" : famille(u) === "u" ? "" : (u ?? ""));
const mesureDite = (q: string, u: string | null) => `${num(q).replace(".", ",")}${uniteDite(u) ? ` ${uniteDite(u)}` : ""}`;
const nomDeLaMesure = (u: string | null) => (famille(u) === "m2" ? "Surface" : famille(u) === "m" ? "Longueur" : famille(u) === "u" ? "Nombre" : "Quantité");
const pareil = (a: string, b: string) => Number(num(a)) === Number(num(b));

type Element = VueDeFiche["elements"][number];

/**
 * La pièce lue (les lignes d'un devis ou d'une liste, ce qui se voit sur une photo) rapprochée de la fiche. `vue` : la vue
 * de la fiche en cours ; `piece` : la lecture de la pièce (ses lignes de fourniture seulement) ; `donnees` : les données du
 * chantier que la pièce dit (clé du moteur → valeur), quand elle en dit.
 */
export function fusionnerLaPiece(ref: Referential, fiche: FicheDeChantier, vue: VueDeFiche, piece: LectureDevis, donnees: Readonly<Record<string, EngineAnswer>> = {}): FusionDePiece {
  const out: FusionDePiece = { modifications: [], ajoutees: [], completees: [], identiques: 0, conflits: [], nonRangees: [] };
  // Des notes manuscrites écrivent le nombre dans les mots (« 2 descentes zinc Ø80 de 3 m », sans colonne de quantité) : la
  // ligne se lit comme si elle était dite. Avant (banc du 25 décembre 2026, L12 et A09) : « c'est quoi ? ».
  const utiles = piece.lignes
    .filter((l) => l.role !== "hors_quantitatif" && l.fournitures.length > 0)
    .map((l) => {
      if (l.quantite !== null || !/^\s*\d{1,3}\s+\p{L}{3,}/u.test(l.designation)) return l;
      const dites = lectureDeLaDictee(ref, l.designation).lignes;
      return dites.length === 1 && dites[0]!.quantite !== null ? { ...dites[0]!, ref: l.ref } : l;
    });
  const vuePiece = vueDeLaFiche(ref, { lecture: { ...piece, lignes: utiles }, donnees: {} });
  const principal = (ouvrage: string | null) => !!ouvrage && ref.workItems.find((w) => w.id === ouvrage)?.section === "principal";
  const valide = (m: Modification) => validerModifications(ref, vue, [m]).valides;
  const dejaAjoutes = new Set<string>();
  const conflit = (c: ConflitDeFiche) => {
    const relues = c.modifications.flatMap((m) => valide(m));
    if (relues.length === c.modifications.length && !out.conflits.some((x) => x.cle === c.cle)) out.conflits.push({ ...c, modifications: relues });
  };

  for (const [i, b] of vuePiece.elements.entries()) {
    const ligne = utiles[i]!;
    const a = memeElement(vue.elements, b);
    if (a) {
      let touche = false;
      // Le format (« 33×23 ») : complété s'il manquait, en conflit s'il diffère.
      const fa = formats(a.mots);
      const fb = formats(b.mots);
      if (fb.length === 1 && fa.length === 0) {
        const mots = `${a.mots} ${fb[0]!.replace("×", "x")}`;
        const m = valide({ type: "mots", element: a.id, mots });
        if (m.length) {
          out.modifications.push(...m);
          out.completees.push({ libelle: a.mots, valeur: fb[0]! });
          touche = true;
        }
      } else if (fb.length === 1 && fa.length === 1 && fa[0] !== fb[0]) {
        const [x, y] = fb[0]!.split("×") as [string, string];
        let fait = false;
        const mots = a.mots.replace(FORMAT, (tout, _a: string, sep: string) => (fait ? tout : ((fait = true), `${x.replace(".", ",")}${sep}${y.replace(".", ",")}`)));
        conflit({ cle: `mots:${a.id}`, libelle: "Format", element: a.mots, ancienne: fa[0]!.replace(/\./g, ","), nouvelle: fb[0]!.replace(/\./g, ","), modifications: [{ type: "mots", element: a.id, mots }] });
        touche = true;
      }
      // La mesure : complétée si elle manquait, en conflit si elle diffère dans la même unité ; une autre unité ne se compare pas.
      if (b.quantite !== null && /^\d+(?:[.,]\d+)?$/.test(b.quantite.trim())) {
        if (a.quantite === null) {
          if (a.unite === null || famille(a.unite) === famille(b.unite)) {
            const m = valide({ type: "mesure", element: a.id, quantite: b.quantite, unite: b.unite });
            if (m.length) {
              out.modifications.push(...m);
              out.completees.push({ libelle: a.mots, valeur: mesureDite(b.quantite, b.unite) });
              touche = true;
            }
          }
        } else if (famille(a.unite) === famille(b.unite) && !pareil(a.quantite, b.quantite)) {
          conflit({ cle: `mesure:${a.id}`, libelle: nomDeLaMesure(a.unite), element: a.mots, ancienne: mesureDite(a.quantite, a.unite), nouvelle: mesureDite(b.quantite, b.unite), modifications: [{ type: "mesure", element: a.id, quantite: b.quantite, unite: a.unite }] });
          touche = true;
        }
      }
      if (!touche) out.identiques += 1;
      continue;
    }
    // UNE SEULE SURFACE PAR TOIT (devis difficiles, D19 : l'artisan a dit 70 m² d'ardoise, le devis écrit « Liteaux 18x38 · 60 m² »
    // puis « Ardoises · 60 m² »). Avant : les liteaux entraient avec leurs 60 m² à côté des 70 m² du toit ; le moteur, devant
    // deux surfaces, redemandait « Surface du toit ? » et plus rien ne se calculait. Un article du même ouvrage qu'un toit
    // déjà mesuré ne porte pas de surface à lui : la sienne est celle du toit. Si elle diffère, c'est LE conflit de la surface
    // du toit (une seule question) ; l'article entre sans mesure et suit la surface gardée.
    const toits = b.ouvrage && famille(b.unite) === "m2" && b.quantite !== null && /^\d+(?:[.,]\d+)?$/.test(b.quantite.trim()) ? vue.elements.filter((e) => e.ouvrage === b.ouvrage && e.quantite !== null && famille(e.unite) === "m2") : [];
    if (toits.length === 1) {
      const toit = toits[0]!;
      const sansMesure = elementAAjouter(ref, vue, [b.mots, ...ligne.fournitures.map((f) => f.nom)], null, null);
      if (sansMesure) {
        if (!pareil(toit.quantite!, b.quantite!)) conflit({ cle: `mesure:${toit.id}`, libelle: nomDeLaMesure(toit.unite), element: toit.mots, ancienne: mesureDite(toit.quantite!, toit.unite), nouvelle: mesureDite(b.quantite!, b.unite), modifications: [{ type: "mesure", element: toit.id, quantite: b.quantite!, unite: toit.unite }] });
        const repere = `${b.ouvrage ?? ""}|${motsCles(sansMesure.mots)}|${formats(sansMesure.mots).join(",")}`;
        if (dejaAjoutes.has(repere)) out.identiques += 1;
        else {
          dejaAjoutes.add(repere);
          out.modifications.push(sansMesure);
          out.ajoutees.push({ libelle: sansMesure.mots, quantite: null, unite: null });
        }
        continue;
      }
    }
    // Un autre ouvrage principal pour la même mesure : la matière diffère (rien n'est remplacé sans la réponse de l'artisan).
    const autres = principal(b.ouvrage) ? vue.elements.filter((e) => principal(e.ouvrage) && e.ouvrage !== b.ouvrage) : [];
    const rival = autres.length === 1 && famille(autres[0]!.unite) === famille(b.unite) && (autres[0]!.quantite === null || b.quantite === null || pareil(autres[0]!.quantite, b.quantite)) ? autres[0]! : null;
    const ajout = elementAAjouter(ref, vue, [b.mots, ...ligne.fournitures.map((f) => f.nom)], b.quantite ?? rival?.quantite ?? null, b.unite ?? rival?.unite ?? null);
    if (!ajout) {
      out.nonRangees.push(b.mots.slice(0, 120));
      continue;
    }
    if (rival) {
      conflit({ cle: `matiere:${rival.id}`, libelle: "Matière", element: rival.mots, ancienne: rival.mots, nouvelle: ajout.mots, modifications: [{ type: "retirer", element: rival.id }, ajout] });
      continue;
    }
    // Deux fois la même ligne dans la pièce : une seule fois dans la fiche.
    const repere = `${b.ouvrage ?? ""}|${motsCles(ajout.mots)}|${formats(ajout.mots).join(",")}`;
    if (dejaAjoutes.has(repere)) {
      out.identiques += 1;
      continue;
    }
    dejaAjoutes.add(repere);
    out.modifications.push(ajout);
    out.ajoutees.push({ libelle: ajout.mots, quantite: ajout.quantite, unite: ajout.unite });
  }

  // Les données du chantier dites par la pièce : posées si rien n'était dit, en conflit si la fiche dit autre chose.
  for (const [cle, v] of Object.entries(donnees)) {
    if (v == null || !/^param:/.test(cle)) continue;
    const d = vue.donnees.find((x) => x.cle === cle || `param:${x.nom}` === cle);
    if (!d) continue;
    const brute = typeof v === "string" ? v : v.value;
    const m = valide({ type: "donnee", cle: d.cle, valeur: brute, unite: typeof v === "string" ? null : v.unit });
    const relue = m[0];
    if (!relue || relue.type !== "donnee") continue;
    // Une mesure (10 m) se dit par son nombre et son unité, jamais par la fourchette d'un bouton.
    const lisible = (brut: string, repli: string | null) => (/^\d+(?:[.,]\d+)?$/.test(brut) && d.unite && d.unite !== "u" ? `${brut.replace(".", ",")} ${d.unite === "deg" ? "°" : d.unite}`.replace(" °", "°") : (d.choix.find((c) => c.value === brut)?.label ?? repli ?? brut));
    const dite = lisible(relue.valeur, null);
    if (d.origine !== "dite") {
      out.modifications.push(relue);
      out.completees.push({ libelle: d.libelle, valeur: dite });
    } else if (d.brute !== null && n(d.brute) !== n(relue.valeur) && !(/^\d/.test(d.brute) && /^\d/.test(relue.valeur) && pareil(d.brute, relue.valeur))) {
      conflit({ cle: d.cle, libelle: d.libelle, ancienne: lisible(d.brute, d.valeur), nouvelle: dite, modifications: [relue] });
    } else out.identiques += 1;
  }
  void fiche;
  return out;
}

/** L'élément de la fiche qu'un élément de la pièce reprend : le même ouvrage, sinon les mêmes mots. */
function memeElement(elements: readonly Element[], b: Element): Element | null {
  if (b.ouvrage) {
    const memes = elements.filter((e) => e.ouvrage === b.ouvrage);
    if (memes.length <= 1) return memes[0] ?? null;
    // Plusieurs éléments du même ouvrage (deux toits) : celui qui porte les mêmes mots, sinon le même format ; sinon c'en est un autre.
    return memes.find((e) => motsCles(e.mots) === motsCles(b.mots)) ?? memes.find((e) => formats(b.mots).length > 0 && formats(e.mots).join() === formats(b.mots).join()) ?? null;
  }
  const cles = motsCles(b.mots);
  return cles ? (elements.find((e) => !e.ouvrage && motsCles(e.mots) === cles) ?? null) : null;
}

/** L'ajout d'un élément, avec les premiers mots que le code accepte (les mots de la ligne, sinon le nom de sa fourniture). */
function elementAAjouter(ref: Referential, vue: VueDeFiche, mots: readonly string[], quantite: string | null, unite: string | null): Extract<Modification, { type: "element" }> | null {
  for (const m of mots) {
    const relue = validerModifications(ref, vue, [{ type: "element", mots: m, quantite: quantite && /^\d+(?:[.,]\d+)?$/.test(quantite.trim()) ? quantite : null, unite }]).valides[0];
    if (relue?.type === "element") return relue;
  }
  return null;
}

/** Ce qui se voit sur une photo de chantier et n'est pas déjà dans la fiche : des noms, JAMAIS une quantité ni une dimension. */
export function proposeesDeLaPhoto(ref: Referential, vue: VueDeFiche, vus: readonly string[]): Extract<Modification, { type: "element" }>[] {
  const out: Extract<Modification, { type: "element" }>[] = [];
  const pris = new Set<string>();
  for (const brut of vus) {
    // Une photo ne mesure rien : tout nombre (quantité, format, dimension) quitte les mots.
    const mots = brut.replace(FORMAT, " ").replace(/\d+(?:[.,]\d+)?\s*(?:m²|m2|ml|cm|mm|m|u|pi[eè]ces?)?(?![\p{L}])/giu, " ").replace(/\s{2,}/g, " ").trim();
    const relue = validerModifications(ref, vue, [{ type: "element", mots, quantite: null, unite: null }]).valides[0];
    if (relue?.type !== "element") continue;
    const seul = vueDeLaFiche(ref, { lecture: { metier: null, lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [{ ref: "p", dite: true, role: "fourniture_et_pose", designation: relue.mots, quantite: null, unite: null, fournitures: [{ nom: relue.mots, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] }] }, donnees: {} }).elements[0]!;
    const repere = seul.ouvrage ?? motsCles(relue.mots);
    if (memeElement(vue.elements, seul) || pris.has(repere)) continue;
    pris.add(repere);
    out.push({ ...relue, quantite: null, unite: null });
  }
  return out;
}

/** La question d'un conflit (ou d'une proposition de photo), gardée comme un doute de la fiche, avec ce qu'il faut pour la trancher par des mots. */
export interface DouteDeConflit extends DouteDeFiche {
  conflit: true;
  source: SourceDePiece;
  ancienne: string;
  nouvelle: string;
  /** La valeur nouvelle a été DITE par l'artisan après le devis (et non lue sur une pièce) : le premier bouton est la sienne. */
  dit?: true;
}

const NOM_DE_SOURCE: Record<SourceDePiece, string> = { devis: "Le devis", photo: "La photo" };

/**
 * « Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ? » : UNE question, deux boutons. Le premier vaut les
 * modifications du conflit, le second ne change rien. `aLaMain` : la valeur de la fiche avait été mise à la main.
 */
export function douteDuConflit(c: ConflitDeFiche, source: SourceDePiece, aLaMain = false): DouteDeConflit {
  const quoi = /^(?:mesure|param):/.test(c.cle) ? ` (${[c.libelle.toLowerCase(), c.cle.startsWith("mesure:") ? c.element : undefined].filter(Boolean).join(", ")})` : "";
  return {
    conflit: true,
    source,
    ancienne: c.ancienne,
    nouvelle: c.nouvelle,
    question: `${NOM_DE_SOURCE[source]} dit ${c.nouvelle}${quoi}, ${aLaMain ? "tu avais mis" : "tu m'avais dit"} ${c.ancienne}. Je garde lequel ?`,
    boutons: [
      { label: `Je garde ${c.nouvelle} (${source})`, modifications: c.modifications },
      { label: `Je garde ${c.ancienne} (${aLaMain ? "ce que tu as mis" : "ce que tu m'as dit"})`, modifications: [] },
    ],
  };
}

export const OUI_AJOUTE = "Oui, ajoute-les";
export const NON_RIEN = "Non, rien";

/** Ce qui se voit sur la photo, proposé : rien n'entre dans la fiche avant le « oui » ; jamais une quantité. */
export function douteDesProposees(proposees: readonly Extract<Modification, { type: "element" }>[]): DouteDeConflit {
  const noms = proposees.map((p) => p.mots).join(", ");
  return {
    conflit: true,
    source: "photo",
    ancienne: "",
    nouvelle: "",
    question: `Sur ta photo, je vois : ${noms}. Une photo ne mesure rien : je ${proposees.length > 1 ? "les " : "l'"}ajoute à ta liste, sans quantité ?`,
    boutons: [
      { label: OUI_AJOUTE, modifications: [...proposees] },
      { label: NON_RIEN, modifications: [] },
    ],
  };
}

/** Un doute gardé dans la fiche est-il la question d'un conflit ? */
export function estUnConflit(d: DouteDeFiche | null): d is DouteDeConflit {
  return !!d && (d as Partial<DouteDeConflit>).conflit === true && d.boutons.length === 2;
}

const serre = (t: string) => n(t.replace(/(\d)\s*[x×*]\s*(\d)/g, "$1x$2")).replace(/\s+/g, "");

/**
 * Le bouton que la phrase de l'artisan désigne : son libellé (ou son début), la valeur d'un seul des deux (« 33×23 »), ou
 * des mots simples (« garde le devis », « comme je t'ai dit », « oui », « non »). `undefined` : la phrase ne tranche pas.
 */
export function choixDuConflit(d: DouteDeConflit, phrase: string): DouteDeFiche["boutons"][number] | undefined {
  const b = boutonChoisi(d, phrase);
  if (b) return b;
  const [piece, fiche] = d.boutons as [DouteDeFiche["boutons"][number], DouteDeFiche["boutons"][number]];
  const p = n(phrase);
  const s = serre(phrase);
  // « JE SAIS PAS », « LAISSE TOMBER », « ON VERRA » : la case est abandonnée pour toujours ; la fiche reste comme elle est (rien de la
  // pièce n'entre sans son accord). Avant (passe du 31 décembre 2026, L12) : la même question reposée sans fin.
  if (/^(?:je (?:ne )?sais pas|j en sais rien|sais pas|aucune idee|laisse tomber|on verra|passe|on passe|plus tard|mets en attente)\b/.test(p)) return fiche;
  if (d.nouvelle && d.ancienne) {
    const aNouvelle = s.includes(serre(d.nouvelle));
    const aAncienne = s.includes(serre(d.ancienne));
    if (aNouvelle !== aAncienne) return aNouvelle ? piece : fiche;
    if (aNouvelle && aAncienne) return undefined;
    const versPiece = /\b(?:devis|photo|document|pdf|papier)\b/.test(p);
    const versFiche = /\b(?:j ai dit|je t ai dit|je te l ai dit|je viens de (?:te )?(?:le )?dire|le mien|la mienne|ma valeur|ma mesure|j avais dit|j ai mis|j avais mis|j ai mesure|comme avant|ne change rien)\b/.test(p);
    // Un conflit né de ce que l'artisan vient de DIRE : le premier bouton est sa mesure, le second celle du devis.
    if (d.dit && /\b(?:comme avant|ne change rien)\b/.test(p)) return fiche;
    if (versPiece !== versFiche) return versPiece !== (d.dit === true) ? piece : fiche;
    return undefined;
  }
  if (/^(?:oui|ok|d accord|vas y|ajoute|oui ajoute)\b/.test(p)) return piece;
  if (/^(?:non|rien|laisse|pas besoin)\b/.test(p)) return fiche;
  return undefined;
}

/** Ce que Mobiiz dit après la fusion, en UNE ligne, écrit par le code d'après le résultat (jamais un chiffre de l'IA). */
export function phraseDeLaFusion(source: SourceDePiece, f: FusionDePiece, enPhoto = false): string {
  // Une photo de devis ou de notes compte comme un devis pour les conflits ; à l'artisan, on dit « Photo lue ».
  const lu = source === "devis" && !enPhoto ? "Devis lu" : "Photo lue";
  const un = (a: FusionDePiece["ajoutees"][number]) => `${a.libelle}${a.quantite ? ` (${mesureDite(a.quantite, a.unite)})` : ""}`;
  const liste = (noms: string[]) => (noms.length > 4 ? `${noms.slice(0, 4).join(", ")} et ${noms.length - 4} autre${noms.length - 4 > 1 ? "s" : ""}` : noms.join(", "));
  const morceaux: string[] = [];
  if (f.ajoutees.length) morceaux.push(`j'ai ajouté ${liste(f.ajoutees.map(un))}`);
  if (f.completees.length) morceaux.push(`j'ai complété ${liste(f.completees.map((c) => `${c.libelle} (${c.valeur})`))}`);
  const reste = f.identiques > 0 && morceaux.length > 0 ? " Le reste y était déjà." : "";
  const rien = f.conflits.length > 0 ? "rien de nouveau à ajouter." : "tout y était déjà, je n'ai rien changé.";
  const perdu = f.nonRangees.length ? ` Je n'ai pas su ranger ${liste(f.nonRangees.map((x) => `« ${x} »`))} : dis-le-moi avec tes mots.` : "";
  return `${lu} : ${morceaux.length ? `${morceaux.join(" ; ")}.` : rien}${reste}${perdu}`;
}

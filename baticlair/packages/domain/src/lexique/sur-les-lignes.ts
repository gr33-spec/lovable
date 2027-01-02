/**
 * LE LEXIQUE SUR LES LIGNES (Greg, 12 décembre 2026) : la MÊME résolution, par poste, pour la dictée ET l'import de devis.
 * Elle passe sur la lecture (lignes et fournitures rangées par le modèle ou par le code) juste avant le rangement par le code,
 * et ne touche que le RANGEMENT d'une fourniture (son ouvrage et son emplacement) ; jamais la désignation, la quantité,
 * l'unité ni une correction de l'artisan.
 *
 * - Un terme qu'un indice négatif du poste écarte (« sandwich au jambon », « cuvette WC », « chatière pour le chat ») ne
 *   range rien dans sa famille : la fourniture reste telle qu'écrite.
 * - Un mot d'atelier AVEC un indice dans le poste (« deux jambons pour la descente zinc ») est appliqué directement : la
 *   fourniture va à l'emplacement du concept (la cuvette de la descente) et la ligne porte un ⓘ (« « jambon » = cuvette de
 *   descente »), sans bouton.
 * - SANS aucun indice (« deux jambons. ») : UNE question courte à boutons (`lexique:<terme>@<ligne>`), « Oui » l'applique,
 *   « Non » laisse la ligne telle qu'écrite ; en attendant, rien n'est rangé.
 * - Une fiche « a_reviser » (34 fiches, dont « jambonneau ») n'active rien : le moteur garde son comportement.
 */
import type { Referential } from "../referential/model.js";
import type { LectureDevis, LectureFourniture, LectureLigne } from "../lecture/lecture.js";
import { entreesDuLexique, famillesDuConcept, infoDuLexique, nomDuConcept, mentionsDuPoste, normaliserLexique, questionDuLexique, termesEcartes, type MentionDuLexique } from "./lexique.js";

export const LEXIQUE_KEY = "lexique:";

export interface DouteDuLexique {
  key: string;
  texte: string;
  boutons: { label: string; valeur: string }[];
  /** Le repère de la ligne du devis (ou de la phrase dite). */
  ligne: string;
}

const baseOuvrage = (id: string) => id.split("__")[0]!;
const contient = (texte: string, mot: string) => ` ${texte} `.includes(` ${mot} `);

function familleDe(ref: Referential, f: LectureFourniture): string | null {
  if (!f.ouvrage || !f.emplacement) return null;
  return ref.workItems.find((w) => w.id === baseOuvrage(f.ouvrage!))?.slots.find((s) => s.key === f.emplacement)?.family ?? null;
}

/** La fourniture que la mention désigne : celle dont le nom porte le mot (singulier ou pluriel), sinon la seule de la ligne. */
function designee(ref: Referential, l: LectureLigne, f: LectureFourniture, m: MentionDuLexique): boolean {
  const fam = familleDe(ref, f);
  if (fam && famillesDuConcept(m.id).includes(fam)) return true;
  const nom = normaliserLexique(f.nom ?? "");
  const mot = m.forme.replace(/s$/, "");
  return contient(nom, mot) || contient(nom, `${mot}s`) || l.fournitures.length === 1;
}

/** Détachée de tout ouvrage : elle part telle qu'écrite, avec les mots du poste (jamais le nom d'un article rangé à tort). */
const detachee = (f: LectureFourniture, l?: LectureLigne): LectureFourniture => ({ ...f, ouvrage: null, emplacement: null, ...(l ? { nom: l.designation } : {}) });

const CHIFFRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12 };
/** Le nombre dit juste avant le mot (« deux jambons », « 2 jambons »), sinon null. */
function nombreAvant(poste: string, m: MentionDuLexique): number | null {
  const avant = normaliserLexique(poste.slice(0, m.debut)).split(" ").filter(Boolean).pop() ?? "";
  if (/^\d+$/.test(avant)) return Number(avant);
  return CHIFFRES[avant] ?? null;
}
/**
 * « Deux jambonneaux pour la descente zinc » : l'article est ce qui précède « pour » ; ce qui suit est la destination. Vrai
 * quand la fourniture a été rangée dans la famille d'un terme dit APRÈS « pour », alors que le terme de tête est ailleurs.
 */
function rangeSurLaDestination(poste: string, tete: MentionDuLexique, mentions: readonly MentionDuLexique[], fam: string): boolean {
  const pour = /\s(?:pour|sur)\s/i.exec(poste);
  if (!pour || tete.debut > pour.index || famillesDuConcept(tete.id).includes(fam)) return false;
  return mentions.some((m) => m.debut > pour.index && famillesDuConcept(m.id).includes(fam));
}
/** Un nombre seul en fin de poste (« …, 2 »), sinon null. */
function nombreFinal(poste: string): number | null {
  const m = /[,\s](\d{1,3})\s*\.?\s*$/.exec(poste);
  return m ? Number(m[1]) : null;
}
/** Une phrase qui commence par une négation (« Aucun remplacement… », « Pas de… ») ne commande rien. */
const NEGATION = /^(?:aucun|aucune|pas de|pas d|jamais|ne pas)\b/;

export function leLexiqueSurLesLignes(
  ref: Referential,
  lecture: LectureDevis,
  answers: Readonly<Record<string, unknown>> = {},
  deuxiemeTour = false,
): { lecture: LectureDevis; doutes: DouteDuLexique[]; infos: Map<string, string[]> } {
  const doutes: DouteDuLexique[] = [];
  const infos = new Map<string, string[]>();
  const familles = new Set(ref.families.map((f) => f.code));
  // Le lexique couverture ne vaut que pour un référentiel qui porte ses familles (couverture, zinguerie).
  if (!familles.has("downpipe_hopper") && !familles.has("gutter")) return { lecture, doutes, infos };
  const ouvrageQuiPorte = (fams: readonly string[]): { ouvrage: string; emplacement: string } | null => {
    for (const l of lecture.lignes)
      for (const f of l.fournitures) {
        if (!f.ouvrage) continue;
        const slot = ref.workItems.find((w) => w.id === baseOuvrage(f.ouvrage!))?.slots.find((s) => fams.includes(s.family));
        if (slot) return { ouvrage: f.ouvrage, emplacement: slot.key };
      }
    return null;
  };
  const ouvrageDuReferentiel = (fams: readonly string[]): { ouvrage: string; emplacement: string } | null => {
    for (const w of ref.workItems) {
      const slot = w.slots.find((sl) => fams.includes(sl.family));
      if (slot) return { ouvrage: w.id, emplacement: slot.key };
    }
    return null;
  };
  let change = false;
  const ajouts: { ligne: string }[] = [];
  const lignes = lecture.lignes.map((l) => {
    const poste = l.designation;
    const mentions = mentionsDuPoste(poste);
    const ecartes = termesEcartes(poste);
    const actives = mentions.filter((m) => m.statut === "reconnu" || m.statut === "applique");
    const famillesActives = new Set(actives.flatMap((m) => famillesDuConcept(m.id)));
    const nie = NEGATION.test(normaliserLexique(poste));
    // Le terme de tête du poste : une fiche « a_reviser » (« Deux jambonneaux pour la descente ») ne laisse ranger son
    // article dans aucune autre famille (ce qui suit « pour » est la destination, jamais l'article).
    const tete = [...mentions].sort((a, b) => a.debut - b.debut)[0];
    // Le terme de tête que le référentiel ne sait pas placer (jambonneau : aucune famille) ne laisse jamais ranger son article
    // sur la destination dite après « pour ».
    const teteEnRevue = tete && (tete.statut === "revue" || !famillesDuConcept(tete.id).some((x) => familles.has(x))) ? tete : null;
    if (nie && l.fournitures.length) {
      change = true;
      return { ...l, role: "hors_quantitatif" as const, fournitures: [] };
    }
    const fournitures = l.fournitures.map((f0) => {
      let f = f0;
      const fam = familleDe(ref, f);
      if (fam && teteEnRevue && rangeSurLaDestination(poste, teteEnRevue, mentions, fam)) return detachee(f, l);
      // Le poste COMMENCE par ce terme (« Bardelis ardoise en rive ») : c'est l'article. Rangé dans une autre famille par un
      // mot qui le décrit (l'ardoise), il deviendrait « Ardoises · 8 ml » : il part tel qu'écrit, avec ses mots (recette de
      // lancement, R16, 13 décembre 2026).
      // (Sauf quand la fiche range ce mot dans cette famille : « couvertine cuivre » est une bande de cuivre.)
      const motTete = teteEnRevue ? normaliserLexique(teteEnRevue.forme).replace(/s$/, "") : "";
      const laFicheLeRange = !!motTete && (ref.families.find((x) => x.code === fam)?.keywords ?? []).some((k) => contient(normaliserLexique(k), motTete) || contient(normaliserLexique(k), `${motTete}s`));
      // Seulement une PIÈCE (familles « tuiles » et « ep » du lexique : bardelis, jambonneau) : un brisis, une jouée sont des
      // parties du toit dont le matériau dit bien l'article (« brisis en ardoise 30x20 » : des ardoises).
      const unePiece = !!teteEnRevue && ["tuiles", "ep"].includes(entreesDuLexique().find((x) => x.id === teteEnRevue.id)?.famille ?? "");
      if (fam && teteEnRevue && unePiece && !laFicheLeRange && !famillesDuConcept(teteEnRevue.id).includes(fam) && /^[\s\d,.]*$/.test(normaliserLexique(poste.slice(0, teteEnRevue.debut)).replace(/\b(?:un|une|des|les|le|la|l|deux|trois|quatre)\b/g, ""))) return detachee(f, l);
      // Un terme écarté par le poste ne range rien dans sa famille (sauf si un autre terme actif du poste la nomme).
      if (fam && !famillesActives.has(fam) && ecartes.some((id) => famillesDuConcept(id).includes(fam))) return detachee(f, l);
      for (const m of mentions) {
        if (m.statut !== "applique" && m.statut !== "clarifier") continue;
        const fams = famillesDuConcept(m.id).filter((x) => familles.has(x));
        if (!fams.length || !designee(ref, l, f, m)) continue;
        // La seule fourniture de la ligne est déjà rangée sur un AUTRE emplacement (« Descente zinc 3 m sans coude 1 jambon
        // zinc » : les tubes) : on ne la vole pas ; le mot d'atelier devient une fourniture à lui (deux mentions, deux articles).
        const parLeNom = (() => { const n = normaliserLexique(f.nom ?? ""); const w = m.forme.replace(/s$/, ""); return contient(n, w) || contient(n, `${w}s`); })();
        const famActuelle = familleDe(ref, f);
        if (!parLeNom && famActuelle && !fams.includes(famActuelle)) {
          if (!ajouts.some((a) => a.ligne === l.ref)) ajouts.push({ ligne: l.ref });
          continue;
        }
        const key = `${LEXIQUE_KEY}${m.id}@${l.ref}`;
        const rep = typeof answers[key] === "string" ? (answers[key] as string) : null;
        if (m.statut === "clarifier" && rep !== "oui") {
          if (rep === null && !doutes.some((d) => d.key === key)) doutes.push({ key, ...questionDuLexique(m), ligne: l.ref });
          // En attendant la réponse, ou sur « Non » : rien n'est rangé dans la famille du concept.
          if (familleDe(ref, f) && fams.includes(familleDe(ref, f)!)) f = detachee(f);
          continue;
        }
        // Appliqué (indice dans le poste, ou « Oui ») : l'emplacement du concept, et l'ⓘ sur la ligne.
        const info = infoDuLexique(m);
        infos.set(l.ref, [...new Set([...(infos.get(l.ref) ?? []), info])]);
        // Une fourniture qui n'a que les mots du poste, ou le mot d'atelier (« Jambons »), prend le nom du comptoir chez le
        // négoce (« Cuvette de descente zinc ») ; la ligne garde ses mots dans l'appli.
        const nomDit = normaliserLexique(f.nom ?? "");
        const motDit = m.forme.replace(/s$/, "");
        const nomComptoir = nomDit === normaliserLexique(poste) || contient(nomDit, motDit) || contient(nomDit, `${motDit}s`) ? nomDuConcept(m.id) : null;
        if (nomComptoir) f = { ...f, nom: `${nomComptoir}${/\bzinc\b/.test(normaliserLexique(poste)) ? " zinc" : ""}` };
        // La quantité dite du mot d'atelier (« deux jambons », ou « Jambon zinc pour descente, 2 » récrit par l'IA) va à la
        // fourniture, jamais perdue au profit d'un compte de l'ouvrage (rejeu J1 du 12 décembre 2026 : 1 au lieu de 2).
        if (f.quantite == null) {
          const n = nombreAvant(poste, m) ?? (l.quantite == null ? nombreFinal(poste) : null);
          // Sur son ouvrage (la descente), le moteur compte déjà une cuvette par descente : le nombre dit ne s'impose que s'il
          // en diffère (« 1 descente avec 1 jambon » garde « Cuvettes de descente (jambons) zinc Ø80 », calculé).
          const dejaCompte = familleDe(ref, f) !== null && l.quantite !== null && Number(l.quantite) === n;
          if (n !== null && !dejaCompte) f = { ...f, quantite: String(n), unite: "u" };
        }
        const actuelle = familleDe(ref, f);
        if (actuelle && fams.includes(actuelle)) continue;
        const surSonOuvrage = f.ouvrage ? ref.workItems.find((w) => w.id === baseOuvrage(f.ouvrage!))?.slots.find((s) => fams.includes(s.family)) : null;
        if (surSonOuvrage) f = { ...f, emplacement: surSonOuvrage.key };
        else {
          // Sinon l'ouvrage de la lecture qui porte la famille, sinon celui du référentiel (la descente pour la cuvette),
          // avec la quantité dite devant le mot quand la ligne n'en a pas.
          const ailleurs = ouvrageQuiPorte(fams) ?? ouvrageDuReferentiel(fams);
          if (ailleurs) {
            f = { ...f, ...ailleurs };
          }
        }
      }
      return f;
    });
    if (fournitures.every((f, i) => f === l.fournitures[i])) return l;
    change = true;
    return { ...l, fournitures };
  });
  if (ajouts.length && !deuxiemeTour) {
    const avecAjouts: LectureDevis = { ...lecture, lignes: lignes.map((l) => (ajouts.some((a) => a.ligne === l.ref) ? { ...l, fournitures: [...l.fournitures, { ...l.fournitures[0]!, nom: l.designation, quantite: null, unite: null, ouvrage: null, emplacement: null }] } : l)) };
    return leLexiqueSurLesLignes(ref, avecAjouts, answers, true);
  }
  return { lecture: change ? { ...lecture, lignes } : lecture, doutes, infos };
}

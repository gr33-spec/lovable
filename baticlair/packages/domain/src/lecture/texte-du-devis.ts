import type { LectureDevis } from "./lecture.js";
import type { Referential } from "../referential/model.js";
import { ouvrageNomme } from "./par-le-code.js";

/**
 * LE TEXTE DU DEVIS, PAS CELUI DU MODÈLE (Greg, 20 novembre 2026, D-2026-024 rejoué cinq fois en ligne) : le modèle
 * recopie la désignation de chaque ligne à sa façon (le titre seul, « titre : description », « titre — description »,
 * « titre. description »), et tout ce que le code en tire (l'ouvrage, les données écrites, le nom de la pièce) changeait
 * d'une lecture à l'autre. La désignation d'une ligne est donc reprise du texte numéroté du devis, toujours la même :
 * son titre (la ligne qui porte la quantité et le prix, colonnes retirées), puis sa description (les lignes suivantes,
 * jusqu'au titre d'après), « titre : description ». Une ligne qu'on ne retrouve pas garde les mots du modèle.
 */
const norme = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Une ligne de tableau du devis : plusieurs colonnes (séparées par deux espaces) dont un montant ou une quantité. */
const colonnes = (t: string) => t.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
const estUnTitre = (t: string) => {
  const c = colonnes(t);
  return c.length >= 3 && /€/.test(t) && /[a-z]{3}/i.test(c[0]!) && c.slice(1).some((x) => /^\d/.test(x));
};
const HORS_ARTICLE = /^(?:description|total|sous[- ]total|tva|net a payer|acompte|conditions|page \d)/;

export function designationsDuDevis(lecture: LectureDevis, numberedText: string): LectureDevis {
  const rangs = numberedText
    .split("\n")
    .map((l) => /^\[(\d+:\d+)\]\s?(.*)$/.exec(l)?.[2] ?? "")
    .filter((t) => t.trim() !== "");
  const titres: { i: number; titre: string }[] = [];
  rangs.forEach((t, i) => {
    if (estUnTitre(t)) titres.push({ i, titre: colonnes(t)[0]! });
  });
  if (titres.length === 0) return lecture;
  const articles = titres.map(({ i, titre }, k) => {
    const fin = k + 1 < titres.length ? titres[k + 1]!.i : rangs.length;
    const description: string[] = [];
    for (let j = i + 1; j < fin; j++) {
      const t = rangs[j]!.trim();
      // Le pied de page, l'en-tête du tableau sur la page suivante, les totaux : jamais la description d'un article.
      if (HORS_ARTICLE.test(norme(t)) || colonnes(t).length >= 2) break;
      description.push(t);
    }
    return { titre, cle: norme(titre), description: description.join(" ").replace(/\s+/g, " ").trim() };
  });
  const pris = new Set<number>();
  const lignes = lecture.lignes.map((l) => {
    const lu = norme(l.designation);
    // Le titre le plus long dont la désignation du modèle commence (deux titres peuvent commencer pareil).
    let meilleur = -1;
    articles.forEach((a, k) => {
      if (pris.has(k) || !a.cle || !lu.startsWith(a.cle)) return;
      if (meilleur < 0 || a.cle.length > articles[meilleur]!.cle.length) meilleur = k;
    });
    if (meilleur < 0) return l;
    pris.add(meilleur);
    const a = articles[meilleur]!;
    return { ...l, designation: a.description ? `${a.titre} : ${a.description}` : a.titre };
  });
  return { ...lecture, lignes };
}

/**
 * AUCUNE LIGNE DU DEVIS NE DISPARAÎT (couvreur testeur, 28 novembre 2026, devis zinc : « Couverture zinc joint debout 0,65
 * prépatiné, bacs de 4 m, 45 m² » absente de la liste ; Greg, 29 novembre 2026 : « Dans le doute, une question vaut mieux
 * qu'une ligne fausse »). Une ligne du tableau du devis (désignation, quantité et unité, puis un prix) que la lecture n'a
 * pas rendue, et qui nomme un ouvrage de la fiche du métier, est reprise par le code, avec les mots du devis : le calcul
 * pose ensuite les questions qui lui manquent. Une ligne de main-d'œuvre (pose, dépose, échafaudage…) n'est jamais reprise.
 */
const LIGNE_DE_TABLEAU = /^(?:[A-Z]{0,2}\d+(?:[.,]\d+)*\s+)?(.+?)\s+(\d[\d ]*(?:,\d+)?)\s*(m2|m²|ml|m|u|unites?|unités?|pieces?|pièces?|pcs?|ens)\s+\d[\d\s]*,\d{2}(?:\s|$)/i;
const GESTE_SEUL = /^(?:pose|repose|depose|demontage|main d ?oeuvre|installation|location|evacuation|nettoyage|echafaudage|transport|deplacement|mise en oeuvre)\b/;

export function avecLesLignesOubliees(ref: Referential | null | undefined, lecture: LectureDevis, numberedText: string): LectureDevis {
  if (!ref || ref.workItems.length === 0) return lecture;
  // Seulement quand la lecture est bien celle de ce texte : au moins une ligne lue (« rien lu » reste un échec), et
  // chaque repère lu est une ligne du texte numéroté. Sinon, rien n'est repris.
  const dansLeTexte = new Set([...numberedText.matchAll(/^\[(\d+:\d+)\]/gm)].map((m) => m[1]!));
  if (lecture.lignes.length === 0 || !lecture.lignes.every((l) => dansLeTexte.has(l.ref))) return lecture;
  const lues = new Set(lecture.lignes.map((l) => l.ref));
  const designations = lecture.lignes.map((l) => norme(l.designation));
  const ajout: LectureDevis["lignes"] = [];
  for (const raw of numberedText.split("\n")) {
    const m = /^\[(\d+:\d+)\]\s?(.*)$/.exec(raw);
    if (!m || lues.has(m[1]!)) continue;
    const row = LIGNE_DE_TABLEAU.exec(m[2]!.trim());
    if (!row) continue;
    const designation = row[1]!.replace(/\s{2,}/g, " ").trim();
    const cle = norme(designation);
    if (!cle || GESTE_SEUL.test(cle) || HORS_ARTICLE.test(cle)) continue;
    if (designations.some((d) => d.startsWith(cle) || cle.startsWith(d))) continue;
    const w = ouvrageNomme(ref, designation);
    const slot = w?.slots.find((s) => w.triggers.includes(s.family));
    if (!w || !slot) continue;
    const quantite = row[2]!.replace(/\s/g, "");
    const unite = row[3]!;
    ajout.push({
      ref: m[1]!,
      designation,
      quantite,
      unite,
      role: "fourniture_et_pose",
      fournitures: [{ nom: designation, quantite, unite, ouvrage: w.id, emplacement: slot.key, donnees: {}, attend: [], aPreciser: [], precision: null }],
    });
  }
  if (ajout.length === 0) return lecture;
  // Dans l'ordre du devis (§49.1) : les repères « page:ligne » se comparent tels quels.
  const toutes = [...lecture.lignes, ...ajout];
  const repere = (r: string) => /^(\d+):(\d+)$/.exec(r);
  const lignes = toutes.every((l) => repere(l.ref))
    ? toutes.sort((a, b) => {
        const x = repere(a.ref)!;
        const y = repere(b.ref)!;
        return Number(x[1]) - Number(y[1]) || Number(x[2]) - Number(y[2]);
      })
    : toutes;
  return { ...lecture, lignes };
}

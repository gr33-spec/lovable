import type { LectureDevis } from "./lecture.js";

/**
 * PLUS JAMAIS DE PENTE (Greg, 25 décembre 2026) : « Mobiiz ne demande, n'affiche et n'invente jamais de pente. Le calcul se fait
 * sur la surface ou les dimensions des pans données par l'artisan. » RÈGLE CHANGÉE : avant, une pente dite, écrite ou prise par
 * défaut (45°) réglait des quantités et se lisait dans la fiche, le bref et le PDF. Maintenant, dite ou écrite, elle est avalée
 * en silence : ni ligne, ni donnée, ni question, ni mot. « Monopente » et « double pente » comptent des pans : ils restent.
 */
const PENTE_CHIFFREE =
  /[\s,;(–-]*(?<![\p{L}])(?:(?:avec|et|à|a|en|sur|pour)\s+)?(?:(?:une|la|ma|sa|de)\s+)?(?<!double\s)(?<!forme\s+de\s)pentes?\s+(?:(?:du|de)\s+(?:toit|toiture|la\s+toiture|pan)\s+)?(?:(?:est|fait|font|de|à|a|d['’]environ|environ|c['’]?\s*est|ça\s+fait|ca\s+fait|passe|plut[oô]t|finalement|:|=)\s*)*\d{1,3}(?:[.,]\d+)?\s*(?:°|degr[ée]s?|%|pour\s*cents?)?(?:\s*(?:d['’]inclinaison))?\)?(?![\d%])/giu;
const PENTE_SUFFIXE = /[\s,;(–-]*(?:(?:à|a|avec|en)\s+)?\d{1,3}(?:[.,]\d+)?\s*(?:°|degr[ée]s?|%)\s+de\s+pente\)?(?![\p{L}])/giu;

const net = (t: string) => t.replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").replace(/([,;])(?:\s*[,;])+/g, "$1").replace(/^[\s,;.]+|[\s,;]+$/g, "").trim();

/** Le texte sans la pente chiffrée qu'il dit (« ardoise 32x22, pente 45°, 100 m² » → « ardoise 32x22, 100 m² »). */
export function sansPente(texte: string): string {
  if (!/pente/i.test(texte)) return texte;
  if (texte.includes("\n")) return texte.split("\n").map(sansPente).filter((l) => l.trim()).join("\n");
  // Un repère à la place de la pente, jamais une virgule nue : « 16,7 » ne devient pas « 16, 7 ».
  const sans = texte.replace(PENTE_CHIFFREE, "\u0001").replace(PENTE_SUFFIXE, "\u0001");
  return sans === texte ? texte : net(sans.replace(/\u0001/g, ", "));
}

/** Une phrase, une question ou une clé qui parle de la pente du toit (jamais « monopente », « double pente », « forme de pente »). */
export const parleDePente = (t: string | null | undefined): boolean => !!t && /(?<![\p{L}])(?<!double\s)(?<!forme\s+de\s)pentes?(?![\p{L}])/iu.test(t.replace(/_/g, " "));

/** La phrase ne dit rien d'autre que la pente (« finalement la pente est à 45° », « c'est quoi la pente ? » n'en est pas). */
export function neDitQueLaPente(texte: string): boolean {
  if (!parleDePente(texte)) return false;
  const reste = sansPente(texte);
  return reste !== texte && !/\p{L}{3,}|\d/u.test(reste.replace(/(?<![\p{L}])(?:finalement|en fait|attends|bon|alors|donc|non|oui|pardon|je me suis tromp[ée]e?|au lieu|plut[oô]t|et|la|le|toit|toiture|du|est|c['’]est|pas|avec|une|chantier|bah|ben)(?![\p{L}])/giu, ""));
}

/** Un message sans ses phrases sur la pente ; la question de fin reste si elle ne parle pas de pente. */
export function messageSansPente(texte: string): string {
  if (!parleDePente(texte)) return texte;
  const phrases = texte.split(/(?<=[.!?])\s+(?=[\p{Lu}«"(])/u).map((p) => {
    if (!parleDePente(p)) return p;
    const allegee = sansPente(p);
    // Une phrase qui boite une fois la pente retirée (« J'ai noté ta, », « au lieu de 30° ») part en entier.
    if (/°|degr[ée]s|au lieu d|(?<![\p{L}])(?:ta|la|une|de|à|est|sa|ma)\s*[,:;.]|[:,]\s*,|:\s*[.!]?$/iu.test(allegee)) return "";
    return parleDePente(allegee) || !/[\p{L}]{4,}/u.test(allegee.replace(/^(?:compris|c['’]est noté|noté)\s*:?/iu, "")) ? "" : allegee;
  });
  return phrases.filter(Boolean).join(" ").trim();
}

const NOM_DE_PENTE = (cle: string) => /(?:^|[:_@\s])pente(?:$|[_@\s])/i.test(cle);

/** Ce que la lecture d'un devis (ou une ancienne fiche) dit de la pente n'entre pas dans le quantitatif. */
export function lectureSansPente(lecture: LectureDevis): LectureDevis {
  if (!/pente/i.test(JSON.stringify(lecture))) return lecture;
  const pasPente = (x: { cle: string; libelle?: string }) => !NOM_DE_PENTE(x.cle) && !(x.libelle && parleDePente(x.libelle));
  return {
    ...lecture,
    lignes: lecture.lignes.map((l) => ({
      ...l,
      designation: sansPente(l.designation),
      fournitures: l.fournitures.map((f) => ({
        ...f,
        nom: sansPente(f.nom),
        precision: f.precision ? sansPente(f.precision) || null : f.precision,
        donnees: Object.fromEntries(Object.entries(f.donnees).filter(([k]) => !NOM_DE_PENTE(k))),
        attend: f.attend.filter((k) => !NOM_DE_PENTE(k)),
        aPreciser: f.aPreciser.filter((k) => !parleDePente(k)),
      })),
    })),
    questions: lecture.questions.filter((q) => !NOM_DE_PENTE(q.cle) && !parleDePente(q.donnee) && !parleDePente(q.texte.split("«")[0])),
    fiche: { ...lecture.fiche, donnees: lecture.fiche.donnees.filter(pasPente).map((d) => (d.valeur ? { ...d, valeur: sansPente(d.valeur) } : d)) },
    bref: lecture.bref.map((b) => messageSansPente(b)).filter(Boolean),
  };
}

/** Les réponses d'un ancien chantier : la pente répondue autrefois ne règle plus rien. */
export function reponsesSansPente<T>(answers: Readonly<Record<string, T>>): Readonly<Record<string, T>> {
  return Object.keys(answers).some(NOM_DE_PENTE) ? Object.fromEntries(Object.entries(answers).filter(([k]) => !NOM_DE_PENTE(k))) : answers;
}

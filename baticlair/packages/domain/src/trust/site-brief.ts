import { baseOf } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import { ficheDocument, type FicheChantier } from "../referential/fiche.js";
import { Decimal } from "../shared/decimal.js";
import { evaluateInterval, formulaVariables, parseFormula, type IntervalValue } from "../referential/expression.js";
import type { Referential } from "../referential/model.js";
import type { QuotePlan } from "../referential/plan.js";
import { METIER_NAMES, REFERENTIALS, tradeIdOf } from "../referential/registry.js";
import { parseRefUnit } from "../referential/units.js";

/**
 * LE CHANTIER EN BREF (§45.3, bloc 1) et la première phrase du mail (§45.2) : cinq à huit faits qui servent le
 * fournisseur (ouvrage, surface, pente, rampant, largeur, matériau et épaisseur, descentes, ville et situation).
 * Seuls les FAITS y entrent : ce que dit le devis, un document, la note ou une réponse de l'artisan. Une hypothèse de
 * l'app (« 2 descentes » quand le devis n'en parle pas, une pente par défaut) n'y figure pas tant que l'artisan ne l'a
 * pas confirmée (§45.7, test 6). Aucun paramètre interne (zone climatique, poids posé, marge) : « bord de mer », oui.
 */
export interface SiteBrief {
  /** « couverture zinc à joint debout » ; « plâtrerie (cloison 72/48) » quand le libellé ne dit pas le métier. */
  ouvrage: string | null;
  /** « Brest » ; null si l'adresse du chantier n'a pas de commune. */
  ville: string | null;
  /** Les faits, dans l'ordre du fournisseur : « 91 m² en monopente », « rampant 7 m », « zinc prépatiné… ». */
  faits: string[];
  /** La situation (« bord de mer »), à côté de la ville dans le bloc 1. */
  situation: string | null;
  /** Les faits du bloc 1 qui ne sont pas dans la phrase du mail (nombre de descentes, §45.2 / §45.3). */
  complements: string[];
  /** Les mesures confirmées (faits seulement), pour le bref du négoce (`brefDuNegoce`). */
  mesures?: { surface?: number; rampant?: number; largeur?: number; pans?: number; pente?: number; materiau?: string; voligeage?: boolean };
}

type Answer = string | { value: string; unit: string } | null;

const fr = (d: Decimal) => {
  const r = d.toDecimalPlaces(2);
  const [int, dec] = r.toFixed().split(".");
  return `${int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}${dec ? `,${dec}` : ""}`;
};
const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const unitText = (u: string) => (u === "m2" ? "m²" : u === "°" ? "°" : u);
const MAX_FAITS = 8;
/** La forme du toit, telle que l'écrit le devis. */
const FORMES: [RegExp, string][] = [
  [/\bmono[ -]?pente\b/, "monopente"],
  [/\b(?:deux|2) (?:pans|versants)\b/, "deux pans"],
  [/\b(?:quatre|4) (?:pans|versants)\b/, "quatre pans"],
];

/** Les matières qui ouvrent la description du matériau dans une ligne (« Couverture zinc à joint debout prépatiné… »). */
const MATERIAL_START = /\b(zinc|cuivre|inox|alu(?:minium)?|plomb|acier|ardoises?|tuiles?|epdm|bitume|bac acier|plaques? de pl[aâ]tre|ba ?1[38])\b/i;
/** Ce que le libellé de l'ouvrage dit déjà (la pose, pas la matière). */
const POSE_WORDS = /(?:^|\s)(?:à joint debout|joint debout|pos[ée]e?s? au crochet|au crochet|sur liteaux|en couverture)(?=\s|$)/gi;
/**
 * Le matériau d'une ligne quand le prompt A ne l'a pas lu : de la première matière nommée jusqu'à la première
 * virgule, sans les mots de pose (« zinc à joint debout prépatiné gris quartz 0,65 mm » → « zinc prépatiné gris
 * quartz 0,65 mm »). Lu dans le texte du devis, jamais deviné.
 */
export function materialOf(designation: string): string | null {
  const segment = designation.split(/,(?!\d)|[;(]/)[0] ?? "";
  const m = MATERIAL_START.exec(segment);
  if (!m) return null;
  const text = segment.slice(m.index).replace(POSE_WORDS, "").replace(/\s+/g, " ").trim();
  return text.split(" ").length >= 2 ? text.charAt(0).toLowerCase() + text.slice(1) : null;
}

/** Les mots d'un libellé d'ouvrage qui ne disent rien du chantier (« en », « à », « au »). */
const MOTS_VIDES = new Set(["a", "au", "aux", "d", "de", "des", "du", "en", "et", "l", "la", "le", "les", "sur"]);
const racine = (mot: string) => norm(mot).replace(/[^a-z0-9]/g, "").replace(/(?<=.{3})[sx]$/, "");

/**
 * LE LIBELLÉ D'UN OUVRAGE, RÉDUIT AUX MOTS ÉCRITS (Greg, 11 novembre 2026 ; règle numéro un) : « Couverture en ardoises au
 * crochet » ne garde « au crochet » que si le document écrit un crochet, « à emboîtement » que s'il l'écrit. Le libellé
 * s'arrête au premier mot que le document ne porte pas ; le nom du métier (« Couverture ») est libre. Sans aucun mot
 * écrit, pas de libellé : le bref reste neutre plutôt que de nommer un matériau ou un système que personne n'a saisi.
 */
export function libelleEcrit(libelle: string, metier: string, textes: string): string | null {
  const ecrits = new Set(textes.split(/[^\p{L}\p{N}]+/u).map(racine).filter(Boolean));
  const mots = libelle.replace(/\s*\(.*\)$/, "").split(/\s+/).filter(Boolean);
  const gardes: string[] = [];
  let porte = false;
  for (const [i, mot] of mots.entries()) {
    const r = racine(mot);
    if (MOTS_VIDES.has(r) || r === "") gardes.push(mot);
    else if (i === 0 && r.startsWith(racine(metier).slice(0, 6))) gardes.push(mot);
    else if (ecrits.has(r)) {
      gardes.push(mot);
      porte = true;
    } else break;
  }
  while (gardes.length > 0 && MOTS_VIDES.has(racine(gardes[gardes.length - 1]!))) gardes.pop();
  return porte ? gardes.join(" ") : null;
}

/**
 * L'ouvrage que NOMME une fourniture rangée à cet emplacement, réduit aux mots écrits ; null si l'emplacement n'est pas la
 * fourniture principale de l'ouvrage (un liteau ne nomme pas une couverture en tuiles) ou si rien n'en est écrit.
 */
export function ouvrageEcrit(ref: Referential, ouvrage: string, emplacement: string, textes: string): string | null {
  const w = ref.workItems.find((x) => x.id === baseOf(ouvrage));
  const famille = w?.slots.find((x) => x.key === emplacement)?.family;
  if (!w || famille === undefined || !w.triggers.includes(famille)) return null;
  return libelleEcrit(w.label, METIER_NAMES[tradeIdOf(ref.trade)] ?? ref.trade, norm(textes));
}

/**
 * LES OUVRAGES QUI PEUVENT NOMMER LE CHANTIER : ceux dont une fourniture écrit la fourniture principale (la famille qui
 * déclenche l'ouvrage), les couvertures d'abord (section « principal »), sans le support (un voligeage se dit « pose sur
 * voligeage »). Dans l'ordre du tiroir, jamais celui des lignes.
 */
export function ouvragesCandidats(ref: Referential, places: readonly { ouvrage: string; emplacement: string }[]): Referential["workItems"] {
  const nommes = new Set<Referential["workItems"][number]>();
  for (const p of places) {
    const w = ref.workItems.find((x) => x.id === baseOf(p.ouvrage));
    const famille = w?.slots.find((x) => x.key === p.emplacement)?.family;
    if (w && famille !== undefined && w.triggers.includes(famille)) nommes.add(w);
  }
  let candidats = ref.workItems.filter((w) => nommes.has(w));
  if (candidats.some((w) => w.section === "principal")) candidats = candidats.filter((w) => w.section === "principal");
  const duSupport = (w: Referential["workItems"][number]) => w.triggers.every((t) => t === "sheathing");
  if (candidats.some((w) => !duSupport(w))) candidats = candidats.filter((w) => !duSupport(w));
  return candidats;
}

export function siteBrief(input: {
  ref: Referential;
  plan: QuotePlan;
  answers: Readonly<Record<string, Answer>>;
  /** Les lignes du quantitatif, avec la matière lue par le prompt A (« zinc prépatiné gris quartz »). */
  lines: readonly { id: string; designation: string; quantity: string | null; unit: string | null; material?: string | null }[];
  /** Le contexte lu en tête du devis (« objet : réfection monopente »). */
  context?: Readonly<Record<string, string>>;
  ville: string | null;
}): SiteBrief {
  const { ref, plan } = input;
  const planned = plan.lines.filter((l): l is Extract<QuotePlan["lines"][number], { status: "planned" }> => l.status === "planned");
  // L'ouvrage principal : la plus grande surface du devis, sinon la première ligne reconnue. SEULE UNE LIGNE QUI ÉCRIT LA
  // FOURNITURE PRINCIPALE D'UN OUVRAGE LE NOMME (Greg, 11 novembre 2026) : l'ardoise, la tuile, le zinc, c'est-à-dire
  // l'emplacement dont la famille déclenche l'ouvrage. Un accessoire commun à plusieurs ouvrages (liteau, écran de
  // sous-toiture, pointe), rangé dans le premier ouvrage du tiroir qui le porte, ne dit rien du type de couverture : une
  // liste d'ardoises sortait « Couverture en tuiles à emboîtement ». Sans fourniture principale écrite, le bref est neutre.
  const principale = (l: (typeof planned)[number]) => {
    const w = ref.workItems.find((x) => x.id === baseOf(l.workItemId));
    const famille = w?.slots.find((x) => x.key === l.slot)?.family;
    return famille !== undefined && w!.triggers.includes(famille);
  };
  const area = (id: string) => {
    const l = input.lines.find((x) => x.id === id);
    if (!l?.quantity || !/^(m2|m²)$/i.test((l.unit ?? "").trim())) return -1;
    const n = Number(l.quantity.replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : -1;
  };
  // PLUSIEURS OUVRAGES PRINCIPAUX ÉCRITS (ardoises ET tuiles ; Greg, 11 puis 12 novembre 2026) : jamais « le premier de la
  // liste », et JAMAIS UN OUVRAGE MASQUÉ parce qu'un autre a une plus grande surface. Les ouvrages candidats sont ceux dont
  // une ligne écrit la fourniture principale, les couvertures d'abord (section « principal »), sans le support (un
  // voligeage se dit « pose sur voligeage », il ne nomme pas le chantier). Un seul : c'est lui. Plusieurs : TOUS sont
  // cités, dans l'ordre du tiroir, chacun avec sa surface écrite quand il en a une (« couverture en tuiles (20 m²) et en
  // ardoises (60 m²) »), sans prêter au chantier les faits d'une de leurs lignes. L'ordre des lignes ne change rien.
  const ouvrageDe = (l: (typeof planned)[number]) => ref.workItems.find((x) => x.id === baseOf(l.workItemId))!;
  const principales = planned.filter(principale);
  const candidats = ouvragesCandidats(ref, principales.map((l) => ({ ouvrage: l.workItemId, emplacement: l.slot })));
  const surface = (w: Referential["workItems"][number]) => principales.filter((l) => ouvrageDe(l) === w).reduce((t, l) => t + Math.max(0, area(l.ref)), 0);
  const work = candidats.length === 1 ? candidats[0] : undefined;
  // La ligne qui porte les faits de l'ouvrage (sa quantité, son matériau) : sa seule ligne, sinon celle dont la surface
  // écrite est strictement la plus grande. Plusieurs lignes sans surface pour trancher : aucune n'est « la » ligne, le
  // bref nomme l'ouvrage sans prêter au chantier les faits de l'une d'elles (jamais « la première saisie », jamais un
  // choix par l'alphabet).
  const duMeme = work ? principales.filter((l) => ouvrageDe(l) === work).sort((a, b) => area(b.ref) - area(a.ref)) : [];
  const main = duMeme.length === 1 || (duMeme.length > 1 && area(duMeme[0]!.ref) > area(duMeme[1]!.ref)) ? duMeme[0] : undefined;
  const metier = METIER_NAMES[tradeIdOf(ref.trade)] ?? ref.trade;
  const texts = norm([...input.lines.map((l) => l.designation), ...Object.values(input.context ?? {})].join(" \n "));
  // Le libellé de l'ouvrage, réduit aux mots que le document écrit (jamais « au crochet » sans crochet écrit).
  // Les mots d'un libellé se cherchent sur les lignes DE CET OUVRAGE (et dans l'en-tête du devis), jamais sur un autre
  // article : « à emboîtement », écrit sur la ligne d'une faîtière, ne dit rien d'une tuile romane canal.
  const textesDe = (w: Referential["workItems"][number]) =>
    norm([...planned.filter((l) => ouvrageDe(l) === w).map((l) => input.lines.find((x) => x.id === l.ref)?.designation ?? ""), ...Object.values(input.context ?? {})].join(" \n "));
  const nomDe = (w: Referential["workItems"][number]) => {
    const ecrit = libelleEcrit(w.label, metier, textesDe(w));
    // Un ouvrage qui n'est pas une couverture (gouttière, descente) se dit par ses mots seuls : « Couverture (gouttière) et
    // (descente) » sortait dans le PDF d'un chantier de gouttières (grand test du 8 décembre 2026).
    return ecrit ? (norm(ecrit).startsWith(norm(metier).slice(0, 6)) || w.section !== "principal" ? ecrit.toLowerCase() : `${metier} (${ecrit.toLowerCase()})`) : null;
  };
  let label: string | null = work ? nomDe(work) : null;
  if (!work && candidats.length > 1) {
    const noms = candidats.map(nomDe);
    // Un ouvrage dont le nom n'est pas écrit ne peut pas être cité : plutôt que de le masquer, le bref reste neutre.
    if (noms.every((n): n is string => n !== null)) {
      // Le mot commun ne se retire que s'il est le métier (« couverture en tuiles et en ardoises »), jamais un mot qui laisse
      // un morceau entre parenthèses.
      const premier = norm(noms[0]!).startsWith(norm(metier).slice(0, 6)) ? noms[0]!.split(" ")[0]! : "\u0000";
      const parts = candidats.map((w, k) => {
        const nom = noms[k]!;
        // « Couverture en tuiles et en ardoises » : le mot commun n'est dit qu'une fois.
        const court = k > 0 && nom.split(" ")[0] === premier && nom.includes(" ") ? nom.slice(nom.indexOf(" ") + 1) : nom;
        const m2 = surface(w);
        return m2 > 0 ? `${court} (${String(Math.round(m2 * 100) / 100).replace(".", ",")} m²)` : court;
      });
      label = parts.length === 2 ? parts.join(" et ") : `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]}`;
    }
  }

  // Une donnée est un FAIT si l'artisan l'a répondue, ou si le devis, un document ou la note la donne.
  const fact = (key: string): { value: Decimal; unit: string } | null => {
    const a = input.answers[`param:${key}`];
    if (a && typeof a === "object" && a.value !== "") return { value: new Decimal(a.value), unit: a.unit };
    const facts = plan.context.facts.filter((f) => f.key === key && (!f.workItemId || f.workItemId === work?.id));
    const f = facts.find((x) => x.origin === "artisan") ?? facts.find((x) => x.origin === "document") ?? facts[0];
    if (!f) return null;
    try {
      return { value: new Decimal(f.value.replace(",", ".")), unit: f.unit };
    } catch {
      return null;
    }
  };
  /** Une donnée calculée (largeur du pan) n'est un fait que si TOUTES ses entrées en sont. */
  const derivedFact = (key: string): { value: Decimal; unit: string } | null => {
    const d = work?.derived?.find((x) => x.key === key);
    if (!d) return null;
    const expr = parseFormula(d.formula);
    const values = new Map<string, IntervalValue>();
    for (const name of formulaVariables(expr)) {
      const f = fact(name);
      if (!f) return null;
      const u = parseRefUnit(f.unit || "u");
      const v = f.value.times(u.factor);
      values.set(name, { lo: v, hi: v, dim: u.dim });
    }
    const out = evaluateInterval(expr, (n) => values.get(n)!);
    return { value: out.lo.dividedBy(parseRefUnit(d.unit).factor), unit: d.unit };
  };

  const faits: string[] = [];
  const mainLine = main ? input.lines.find((l) => l.id === main.ref) : undefined;
  const forme = FORMES.find(([re]) => re.test(texts))?.[1];
  if (mainLine?.quantity) faits.push(`${mainLine.quantity.replace(".", ",")} ${unitText((mainLine.unit ?? "").replace("²", "2"))}${forme ? ` en ${forme}` : ""}`.trim());
  const pente = fact("pente");
  if (pente) faits.push(`pente ${fr(pente.value)}°`);
  const rampant = fact("longueur_rampant");
  if (rampant) faits.push(`rampant ${fr(rampant.value)} m`);
  const largeur = derivedFact("largeur_pan");
  if (largeur) faits.push(`largeur ${fr(largeur.value)} m`);
  // Le matériau, tel que lu (prompt A), avec l'épaisseur répondue ou lue si elle n'y est pas déjà.
  const material = mainLine?.material?.trim() || (mainLine ? materialOf(mainLine.designation) : null);
  // L'épaisseur du zinc ne qualifie que la couverture en métal (banc vraie IA V2, 11 décembre 2026 : « Couverture en
  // ardoises, 95 m², …, épaisseur 0,65 mm », l'épaisseur des bandes de l'arêtier prêtée au toit d'ardoises).
  const epaisseur = /zinc|cuivre|m[ée]tal/i.test(`${label} ${material ?? ""} ${mainLine?.designation ?? ""}`) ? fact("epaisseur_zinc") : undefined;
  const ep = epaisseur ? `${fr(epaisseur.value)} mm` : null;
  if (material) faits.push(ep && !material.replace(/\s/g, "").includes(ep.replace(/\s/g, "")) ? `${material} ${ep}` : material);
  else if (ep) faits.push(`épaisseur ${ep}`);
  // Le support, quand une ligne le cite (« pose sur voligeage »).
  const sheathing = planned.some((l) => {
    const w = ref.workItems.find((x) => x.id === baseOf(l.workItemId));
    return [l.slot, ...l.mentions].some((s) => w?.slots.find((x) => x.key === s)?.family === "sheathing");
  });
  if (sheathing) faits.push("pose sur voligeage");
  const complements: string[] = [];
  const descentes = fact("nb_descentes");
  if (descentes && descentes.value.greaterThan(0)) complements.push(`${fr(descentes.value)} descente${descentes.value.greaterThan(1) ? "s" : ""}`);
  // RÈGLE (Greg, 30 novembre 2026, rappelée le 9 décembre) : l'exposition n'est JAMAIS déduite de la commune ni de la zone.
  // « bord de mer » ne s'écrit que si l'artisan a répondu « Exposé » ; « Je ne sais pas », pas encore dite, ou une zone tirée
  // de la ville : rien. Avant : zone 3 (lue, répondue ou d'après la commune) = « bord de mer ».
  const exposition = input.answers["chantier:exposition"];
  const situation = exposition === "exposee" || exposition === "4" ? "bord de mer" : null;
  const pans = fact("nb_pans");
  const surfaceM2 = mainLine?.quantity && /^m(?:2|²)$/i.test((mainLine.unit ?? "").trim()) ? Number(mainLine.quantity.replace(",", ".")) : NaN;
  const mesures: NonNullable<SiteBrief["mesures"]> = {
    ...(Number.isFinite(surfaceM2) && surfaceM2 > 0 ? { surface: surfaceM2 } : {}),
    ...(rampant ? { rampant: rampant.value.toNumber() } : {}),
    ...(largeur ? { largeur: largeur.value.toNumber() } : {}),
    ...(pans && pans.value.greaterThan(0) ? { pans: pans.value.toNumber() } : {}),
    ...(pente ? { pente: pente.value.toNumber() } : {}),
    ...(materiauPropre(material) ? { materiau: ep && !materiauPropre(material)!.replace(/\s/g, "").includes(ep.replace(/\s/g, "")) ? `${materiauPropre(material)} ${ep}` : materiauPropre(material)! } : ep ? { materiau: `épaisseur ${ep}` } : {}),
    ...(sheathing ? { voligeage: true } : {}),
  };
  return { ouvrage: label, ville: input.ville, faits: faits.slice(0, MAX_FAITS - 2), situation, complements, mesures };
}

/**
 * Le matériau du bref du négoce : ses seuls mots (« zinc naturel 0,65 mm »), coupés avant la première donnée du toit
 * qu'une dictée y a laissée (« zinc naturel rampants de 6 m deux pans zinc 0,65 » → « zinc naturel »).
 */
function materiauPropre(material: string | null | undefined): string | null {
  if (!material) return null;
  const mots = material.trim().split(/\s+/);
  const garde: string[] = [];
  for (const [i, mot] of mots.entries()) {
    const n = norm(mot).replace(/[^a-z0-9,.]/g, "");
    if (/^(?:rampants?|pans?|pente|largeur|longueur|surface|deux|trois|quatre|chantier|soit|environ)$/.test(n)) break;
    // Un nombre seul (« 6 », « 0,65 ») sans « mm » derrière est une mesure dictée ; « 1er », « 32×22 », « 0,65 mm » restent.
    if (/^\d+(?:[.,]\d+)?$/.test(n) && !/^mm$/i.test(mots[i + 1] ?? "")) break;
    garde.push(mot);
  }
  const t = garde.join(" ").replace(/[,;:\s]+$/, "").replace(/(?:\s+(?:de|du|des|d'|à|en|sur|et))+$/i, "").trim();
  return t.split(" ").length >= 1 && /\p{L}{3,}/u.test(t) ? t : null;
}

const nb = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/**
 * LE BREF DU NÉGOCE (Greg, 6 décembre 2026 ; RÈGLE CHANGÉE : avant, le bref de l'écran passé au tamis, chiffres retirés,
 * qui laissait des morceaux sans valeur, « …, épaisseur du zinc. ») : UNE phrase propre, une info par morceau, rien de
 * mélangé, et seulement ce qui est connu : « Couverture zinc à joint debout, 2 pans de 17 × 6 m (204 m²), zinc naturel
 * 0,65 mm. ». Une info qui manque ne se dit pas ; les dimensions par pan ne se disent que si elles retombent sur la surface.
 */
export function brefDuNegoce(brief: SiteBrief): string | null {
  const m = brief.mesures ?? {};
  const morceaux: string[] = [];
  if (brief.ouvrage) morceaux.push(brief.ouvrage);
  const pans = m.pans && Number.isInteger(m.pans) ? m.pans : undefined;
  const parPan = m.largeur && pans ? m.largeur / pans : m.largeur;
  const surface = m.surface ?? (m.largeur && m.rampant ? m.largeur * m.rampant : undefined);
  const coherent = parPan && m.rampant && surface ? Math.abs(parPan * m.rampant * (pans ?? 1) - surface) <= surface * 0.03 : false;
  if (coherent && parPan && m.rampant && surface) {
    const dim = `${nb(parPan)} × ${nb(m.rampant)} m (${nb(surface)} m²)`;
    morceaux.push(pans && pans > 1 ? `${pans} pans de ${dim}` : pans === 1 ? `1 pan de ${dim}` : dim);
  } else {
    if (pans) morceaux.push(pans === 1 ? "monopente" : `${pans} pans`);
    if (surface) morceaux.push(`${nb(surface)} m²`);
    if (m.rampant) morceaux.push(`rampant ${nb(m.rampant)} m`);
  }
  if (m.pente) morceaux.push(`pente ${nb(m.pente)}°`);
  if (m.materiau) morceaux.push(m.materiau);
  if (m.voligeage) morceaux.push("pose sur voligeage");
  morceaux.push(...brief.complements);
  if (brief.situation) morceaux.push(brief.situation);
  // Greg, 9 décembre 2026 : jamais un mot répété (« zinc zinc », « ardoises, ardoises 32x22 ») : un mot doublé se dit une
  // fois, un morceau que le suivant redit en plus précis tombe.
  const sansDouble = (t: string) => t.replace(/(?<![\p{L}\d])(\p{L}[\p{L}'’-]*)(?:\s+\1)+(?![\p{L}\d])/giu, "$1");
  // Ce que l'artisan dit de son travail (« je façonne ») n'est pas un fait du chantier pour le négoce (R2, 13 décembre 2026 :
  // « zinc je 0,65 mm »).
  const sansJe = (t: string) => t.replace(/\s*,?\s*\bje\b(?:\s+(?:les|le|la))?(?:\s+(?:fa[cç]onne|plie|commande|ach[eè]te)\w*)?(?:\s+(?:fa[cç]onn[ée]s?|tout))?/giu, "");
  const nets = morceaux.map((t) => sansDouble(sansJe(t).replace(/\s+/g, " ").trim())).filter((t) => t && brefMorceauComplet(t));
  const bas = (t: string) => t.toLocaleLowerCase("fr-FR");
  const propres = nets.filter((t, n) => !nets.some((u, k) => k !== n && (bas(u) === bas(t) ? k < n : bas(u).startsWith(`${bas(t)} `) || bas(u).endsWith(` ${bas(t)}`))));
  if (propres.length === 0) return null;
  const t = sansDouble(propres.join(", "));
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
}

/** Les mots qui annoncent une valeur : seuls en fin de morceau, ils laissent une phrase coupée (« épaisseur du zinc »). */
const ANNONCE = /(?:^|\s)(?:épaisseur|epaisseur|largeur|longueur|hauteur|surface|pente|rampant|développé|developpe|diamètre|diametre|format|section|aspect|teinte|finition|façonnage|faconnage|référence|reference|modèle|modele|dév\.?|ø)(?:\s+(?:du|de|des|de la|d'|d’)\s*(?:(?:une?|la|les)\s+|l['’])?[\p{L}-]+)?\s*:?$/iu;
/** Un morceau de bref est complet s'il ne finit ni sur un mot qui annonce une valeur, ni sur « : », ni sur un petit mot. */
export function brefMorceauComplet(morceau: string): boolean {
  const t = morceau.replace(/[.\s]+$/, "").trim();
  if (!t || /:$/.test(t)) return false;
  if (/(?:^|\s)(?:de|du|des|d'|d’|à|au|en|sur|et|ou|pour|avec)$/iu.test(t)) return false;
  return !ANNONCE.test(t);
}

/** Toute la phrase du bref est complète : chaque morceau (séparé par une virgule hors chiffres) l'est. */
export function brefComplet(phrase: string): boolean {
  return phrase.replace(/[.\s]+$/, "").split(/,(?!\d)/).every((m) => brefMorceauComplet(m));
}

/** « Je vous envoie la liste des fournitures pour un chantier de … à Brest : 91 m² en monopente, … » (§45.2). */
export function briefSentence(brief: SiteBrief): string {
  const what = brief.ouvrage ? `un chantier de ${brief.ouvrage}` : "un chantier";
  const where = brief.ville ? ` à ${brief.ville}` : "";
  const facts = brief.faits.length > 0 ? ` : ${brief.faits.join(", ")}` : "";
  return `Je vous envoie la liste des fournitures pour ${what}${where}${facts}.`;
}

/** Les faits du bloc 1 du PDF : l'ouvrage, les faits, la ville et sa situation. */
export function briefFacts(brief: SiteBrief): string[] {
  const out: string[] = [];
  if (brief.ouvrage) out.push(brief.ouvrage.charAt(0).toUpperCase() + brief.ouvrage.slice(1));
  out.push(...brief.faits, ...brief.complements);
  // La ville et sa situation ferment toujours le bloc, dans la limite de huit faits.
  const where = brief.ville || brief.situation ? [[brief.ville, brief.situation].filter(Boolean).join(", ")] : [];
  return [...out.slice(0, MAX_FAITS - where.length), ...where];
}

/** La commune d'une adresse de chantier (« 3 impasse des Lilas, 22500 Paimpol » → « Paimpol »). */
export function communeOf(address: string | null | undefined): string | null {
  if (!address) return null;
  const m = /\b\d{5}\s+([^,;\n]+)/.exec(address);
  const text = (m?.[1] ?? address.split(",").pop() ?? "").trim();
  return text ? text.replace(/^\d{5}\s*/, "").trim() || null : null;
}

/** La clé d'une ligne du bref : son texte d'origine, sans accent ni ponctuation (stable tant que le devis ne change pas). */
export const briefKey = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/**
 * UNE SEULE VALEUR PARTOUT (Greg, 8 décembre 2026, check UX point 5) : une donnée écrite contestée par le calcul
 * (`ParamDef.controleEcrit`, les crochets d'ardoise) et tranchée par l'artisan s'écrit dans le bref avec la valeur retenue
 * (« crochets de 14 cm »), jamais avec celle du devis : le négoce ne reçoit jamais deux versions.
 */
export function brefAvecValeursRetenues(texte: string, answers: Readonly<Record<string, unknown>>): string {
  let out = texte;
  for (const ref of REFERENTIALS)
    for (const w of ref.workItems)
      for (const p of w.params) {
        const brute = answers[`param:${p.key}`];
        // Une réponse est rangée telle quelle (« 14 ») ou avec son unité (`{ value: "14", unit: "cm" }`).
        const retenue = typeof brute === "string" ? brute : brute && typeof brute === "object" && typeof (brute as { value?: unknown }).value === "string" ? (brute as { value: string }).value : null;
        if (!p.controleEcrit || !retenue?.trim()) continue;
        for (const mot of p.textLabels ?? []) {
          const re = new RegExp(`(\\b${mot}s?\\b[^\\d.;,]{0,40}?)(\\d+(?:[,.]\\d+)?)(\\s*(?:${p.unit}\\b)?)`, "gi");
          // Les mots d'un autre article entre les deux (« crochets de gouttière tous les 50 cm ») : on n'y touche pas.
          out = out.replace(re, (m: string, avant: string) => (/goutti|chéneau|descente/i.test(avant) ? m : `${avant}${retenue.replace(".", ",")} ${p.unit}`));
        }
      }
  return out;
}

/**
 * §50.7 « LE CHANTIER EN BREF », le même à l'écran et chez le fournisseur (§45.3 bloc 1) : les faits confirmés, la note de
 * l'artisan (deux lignes au plus, ni prix ni mesures, déjà lues comme faits), la ville qui ferme le bloc ; huit lignes au
 * plus. Chaque ligne garde sa clé et suit la correction de l'artisan (`bref:<clé>` : le texte réécrit, ou vide = retirée).
 */
export function briefResume(
  brief: SiteBrief,
  notes: string | null,
  answers: Readonly<Record<string, unknown>>,
  /** §51 : la fiche de chantier lue par l'IA (déjà complétée et corrigée) ; le bref EST alors la fiche, plus la ville. */
  fiche: FicheChantier | null = null,
): { cle: string; texte: string }[] {
  if (fiche && ficheDocument(fiche).length > 0) {
    const where = brief.ville || brief.situation ? briefFacts(brief).slice(-1) : [];
    // Retour du fondateur (2026-10-11) : le client et l'adresse ne partent que si l'artisan le demande (« bref:avec-client ») ;
    // un négoce n'en a pas besoin pour chiffrer. « Littoral : oui » est déjà dit par la ville (« bord de mer »).
    const withClient = answers["bref:avec-client"] === "oui";
    const lines = [...ficheDocument(fiche), ...where.map((texte) => ({ cle: briefKey(texte), texte }))]
      .filter((l) => !priceLeak(l.texte))
      .filter((l) => !/^fiche-littoral/.test(l.cle))
      .filter((l) => withClient || !IDENTITE.test(l.cle.replace(/^fiche-/, "")));
    return lines.flatMap((l) => {
      // Une ligne de la fiche suit sa correction par la fiche elle-même (`ficheCorrigee`) ; la ville, par son texte.
      if (l.cle.startsWith("fiche-")) return [{ cle: l.cle, texte: brefAvecValeursRetenues(l.texte, answers) }];
      const said = answers[`bref:${l.cle}`];
      if (typeof said !== "string") return [l];
      return said.trim() ? [{ cle: l.cle, texte: said.trim() }] : [];
    });
  }
  const noteLines = (notes ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !priceLeak(l) && !/\d/.test(l))
    .slice(0, 2);
  const facts = briefFacts(brief);
  const where = brief.ville || brief.situation ? facts.slice(-1) : [];
  const resume = [...facts.slice(0, facts.length - where.length).slice(0, 8 - where.length - noteLines.length), ...noteLines, ...where];
  return resume.flatMap((texte) => {
    const cle = briefKey(texte);
    const said = answers[`bref:${cle}`];
    if (typeof said !== "string") return [{ cle, texte }];
    return said.trim() ? [{ cle, texte: said.trim() }] : [];
  });
}

/** Les données qui disent QUI et OÙ exactement (pas la ville) : hors du bref par défaut. */
const IDENTITE = /^(?:client|maitre|nom(?:$|[-_])|adresse|code[-_]?postal|telephone|tel|e?-?mail|courriel)/i;

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const plainLabel = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * §50.7, retour du fondateur (2026-10-11) : « Le chantier en bref » en UN texte descriptif, le même à l'écran et chez le
 * fournisseur. L'ouvrage et sa surface ouvrent le texte, puis le matériau, puis les autres faits en une phrase, puis la
 * ville ; le client et l'adresse, s'ils sont demandés, le ferment. Rien n'est inventé : chaque mot vient d'une ligne du bref.
 */
export function briefTexte(
  lines: readonly { cle: string; texte: string }[],
  /** La dernière ligne sans libellé est la ville (elle ferme le bref) : faux quand le chantier n'a ni ville ni situation. */
  avecVille = true,
): string {
  // §51.5 : le bref écrit par le modèle en phrases (« fiche-bref-N ») : chaque phrase telle quelle, puis la ville.
  const phrases = lines.filter((l) => /^fiche-bref-\d+$/.test(l.cle));
  if (phrases.length > 0) {
    const rest = lines.filter((l) => !/^fiche-bref-\d+$/.test(l.cle));
    // La ville (sans libellé) ferme le texte ; le client et l'adresse, s'ils sont demandés, viennent après elle.
    const ville = (avecVille ? rest.filter((l) => !/ : /.test(l.texte)) : []).map((l) => `Chantier à ${l.texte.replace(/[.\s]+$/, "")}.`);
    const tail = briefTexte(rest.filter((l) => / : /.test(l.texte)));
    return [...phrases.map((p) => `${p.texte.replace(/[.\s]+$/, "")}.`), ...ville, ...(tail ? [tail] : [])].join(" ");
  }
  const parts = lines.map((l) => {
    const i = l.texte.indexOf(" : ");
    return i > 0 ? { label: l.texte.slice(0, i).trim(), value: l.texte.slice(i + 3).trim() } : { label: "", value: l.texte.trim() };
  });
  const take = (re: RegExp) => {
    const i = parts.findIndex((p) => p.label && re.test(plainLabel(p.label)));
    return i >= 0 ? parts.splice(i, 1)[0] : undefined;
  };
  const ouvrage = take(/^ouvrage$/);
  const surface = take(/^surface$/);
  const materiau = take(/^materiaux?$/);
  const client = take(/^(?:client|maitre)/);
  const adresse = take(/^adresse/);
  take(/^code.?postal/);
  // La ville et sa situation : la dernière ligne sans libellé, quand le chantier en a une (sinon ce serait prendre un fait,
  // « 1200 pièces », pour une ville : « Chantier à 1200 pièces »).
  const lastPlain = avecVille && parts.length > 0 && !parts[parts.length - 1]!.label ? parts.pop() : undefined;
  const sentences: string[] = [];
  if (ouvrage) sentences.push(`${capitalize(ouvrage.value)}${surface ? `, ${surface.value}` : ""}`);
  else if (surface) sentences.push(`Surface ${surface.value}`);
  if (materiau) sentences.push(capitalize(materiau.value));
  const phrase = (p: { label: string; value: string }) => {
    if (!p.label) return p.value;
    const label = p.label.charAt(0).toLowerCase() + p.label.slice(1);
    if (/^oui$/i.test(p.value)) return label;
    if (/^non$/i.test(p.value)) return `sans ${label}`;
    if (/^oui\s*[,:]\s*/i.test(p.value)) return `${capitalize(label)} : ${p.value.replace(/^oui\s*[,:]\s*/i, "")}`;
    const many = /^nombre (?:de |d['’])(.+)$/i.exec(label);
    if (many) return `${p.value} ${many[1]}`;
    // « pans : Deux pans » (faux couvreur G1-r10, PDF) : une valeur qui nomme déjà sa donnée se dit seule, « deux pans ».
    if (normalizeText(p.value).includes(normalizeText(label))) return p.value.charAt(0).toLowerCase() + p.value.slice(1);
    return /^\d/.test(p.value) ? `${label} ${p.value}` : `${label} : ${p.value}`;
  };
  const facts = parts.map(phrase).filter(Boolean);
  if (facts.length > 0) sentences.push(capitalize(facts.join(", ")));
  if (lastPlain) sentences.push(ouvrage || materiau || facts.length > 0 ? `Chantier à ${lastPlain.value}` : capitalize(lastPlain.value));
  if (client || adresse) sentences.push([client ? `Client : ${client.value}` : null, adresse ? `${client ? "adresse" : "Adresse"} : ${adresse.value}` : null].filter(Boolean).join(", "));
  return sentences.map((s) => `${s.replace(/[.\s]+$/, "")}.`).join(" ");
}

/**
 * Le test du §42.2 et du §43.5, appliqué à tout texte qui part chez le fournisseur : le symbole €,
 * une devise, un montant à deux décimales suivi d'une devise, ou les mots du chiffrage.
 * Renvoie ce qui a été trouvé, ou null si le texte est propre.
 */
export function priceLeak(text: string): string | null {
  const patterns = [/€/, /\d[\d\s]*[.,]\d{2}\s*(?:€|eur|euros?)\b/i, /\b(?:HT|TTC|TVA)\b/, /\b(?:remise|montant|prix unitaire|p\.u\.|total)\b/i, /(?<!sans |demande de |meilleurs )\bprix\b/i];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return m[0];
  }
  return null;
}

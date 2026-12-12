import { DOUTE_EN_ATTENTE, FIL_DE_LA_CONVERSATION, LOTS_KEY, lotsRetenus, METIER_NAMES, phraseDHypothese, ROOFING_REFERENTIAL, ratiosEnValidationDuDevis, toConfirmText, type Assumption, type TraceLine } from "@baticlair/domain";
import type { ReviewedTakeoff } from "../../takeoff/index.js";

/**
 * Ce que rend la porte /v1/quantitatifs (§38) : le même objet pour l'app et pour un partenaire.
 * Les clés sont en français, comme le contrat du référentiel ; aucun détail interne du moteur.
 */
export type Etat = "en_cours" | "questions" | "pret" | "erreur";

export interface Morceau {
  texte: string;
  /** Valeur modifiable : sa clé (à renvoyer sur /reponses ou /corrections), sinon absente. */
  cle?: string;
  valeur?: string;
  unite?: string;
  /**
   * devis = lu dans le devis (ou déduit de l'adresse) ; hypothese = valeur par défaut (à confirmer) ;
   * referentiel = donnée sourcée ; artisan = choisie ; estimation = approchée faute de table officielle.
   */
  confiance: "devis" | "hypothese" | "referentiel" | "artisan" | "estimation";
}

const METIER: Record<string, string> = METIER_NAMES;
export const metierOf = (trade: string) => METIER[trade] ?? trade;

const confianceOf = (origin: TraceLine["origin"]): Morceau["confiance"] =>
  origin === "devis" ? "devis" : origin === "assumption" ? "hypothese" : origin === "company" || origin === "project" ? "artisan" : "referentiel";

/** Ce qui compte pour l'artisan en plus des hypothèses : la marge ou la perte (les intermédiaires du calcul restent dans la trace). */
const PARLANT = /^(marge|perte)|\((table|formule) /i;

/**
 * Libellé → clé de chaque valeur réglable du chantier (pente, rampant…) : une valeur déjà choisie
 * par l'artisan n'est plus une hypothèse, mais reste modifiable d'un tap (§39).
 * TODO plan v3, étape 3 : lu dans le dossier du métier, avec le référentiel.
 */
const PARAM_KEYS = new Map(ROOFING_REFERENTIAL.workItems.flatMap((w) => w.params.map((p) => [p.label, `param:${p.key}`] as const)));

/**
 * « 9 313 pièces = surface de toiture 200 m² · pente du toit 45° · … » (§39) : la mesure du devis, les
 * hypothèses et les choix de l'artisan, dans l'ordre du calcul. Une hypothèse modifiable porte sa clé.
 */
function explication(quantite: string | null, trace: readonly TraceLine[], assumptions: readonly Assumption[]): { phrase: string; morceaux: Morceau[] } {
  const seen = new Set<string>();
  const morceaux: Morceau[] = [];
  for (const t of trace) {
    if (t.value === "" || t.label.toLowerCase() === "produit" || /^contenu/i.test(t.label)) continue;
    // « Estimation : recouvrement 120 mm hors table Cupa… » : un morceau à part entière, sans valeur ni unité.
    if (t.label === "Estimation") {
      morceaux.push({ texte: `estimation : ${t.value.charAt(0).toLowerCase()}${t.value.slice(1)}`, confiance: "estimation" });
      continue;
    }
    const hyp = assumptions.find((a) => a.label === t.label);
    const utile = t.origin !== "referential" || PARLANT.test(t.label) || Boolean(hyp);
    if (!utile) continue;
    // Une valeur dite en mots (« crochet standard ») ne prend pas d'unité ; « Ø 2,7 » la garde (« Ø 2,7 mm »).
    const unit = !t.unit || t.unit === "u" || (t.shown && !/\d/.test(t.shown)) ? "" : t.unit === "°" ? "°" : ` ${t.unit.replace(/^u\//, "/").replace("m2", "m²")}`;
    // « région ardoise III » : la valeur dite par le référentiel ; `valeur` garde celle du calcul (à renvoyer).
    // §44.3 : la note de l'artisan gagne sur le devis, et l'explication cite les deux (« note de l'artisan ; le devis disait 40° »).
    const others = t.origin === "project" && t.from ? t.from.split(" ; ").slice(1).map((x) => x.split(" : ").pop()!.replace(/\s*°$/, "°").trim()).filter(Boolean) : [];
    const cite = others.length > 0 ? ` (note de l'artisan ; le devis disait ${others.join(", ")})` : "";
    const texte = `${t.label.charAt(0).toLowerCase()}${t.label.slice(1)} ${t.shown ?? t.value}${unit}${t.estimation ? " (estimation)" : ""}${cite}`;
    if (seen.has(texte)) continue;
    seen.add(texte);
    morceaux.push({
      texte,
      // Seules les valeurs que /corrections sait changer portent une clé.
      ...(hyp?.key.startsWith("param:") ? { cle: hyp.key } : PARAM_KEYS.has(t.label) ? { cle: PARAM_KEYS.get(t.label)! } : {}),
      valeur: t.value,
      ...(t.unit && t.unit !== "u" ? { unite: t.unit } : {}),
      confiance: t.estimation ? "estimation" : confianceOf(t.origin),
    });
  }
  return { phrase: `${quantite ?? "?"} = ${morceaux.map((m) => m.texte).join(" · ")}`, morceaux };
}

export function quantitatifView(
  base: { id: string; reference: string | null; projetId: string; source: "pdf" | "lignes" },
  reviewed: ReviewedTakeoff,
) {
  const { takeoff, purchase, view } = reviewed;
  const groupOf = new Map(purchase.groups.flatMap((g) => g.itemKeys.map((k) => [k, g.label] as const)));
  const lignes = purchase.toBuy.map((b) => {
    const need = view.items.find((i) => i.kind === "need" && b.needIds.includes(i.id))?.need;
    const line = takeoff.lines.find((l) => b.lineIds.includes(l.id));
    return {
      id: b.key,
      libelle: b.label,
      quantite: b.order ? Number(b.order.count) : null,
      unite: b.order?.unit ?? null,
      texte: b.quantity,
      conditionnement: b.approx,
      ouvrage: groupOf.get(b.key) ?? null,
      origine: b.kind === "computed" ? "calcul" : "devis",
      a_confirmer: b.state === "to_confirm" || Boolean(b.toConfirm?.length),
      /** Une règle « à vérifier » que Greg n'a pas encore validée (les pattes du joint debout) : dite même après « C'est bon ». */
      a_verifier: Boolean(b.toConfirm?.length) || (b.rules ?? []).some((r) => /à vérifier|tu ne savais pas/i.test(r.text)),
      /** §47.3 : calculée avec une règle « à vérifier » : « Quantité à confirmer : colle 4 kg/m² » ; « C'est bon » la passe au vert. */
      ...(b.toConfirm?.length ? { raison: toConfirmText(b.toConfirm) } : {}),
      // Le prix d'une ligne de devis est celui de l'ouvrage (85 €/m² de couverture), pas d'un article calculé.
      ...(b.kind !== "computed" && line?.priceRaw ? { prix: line.priceRaw } : {}),
      hypotheses: b.assumptionKeys,
      /** HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : « Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin », sous l'article. */
      ...(b.hypotheses?.length ? { hypothese: phraseDHypothese(b, [])!.texte, ...(b.hypotheseCle ? { hypothese_question: b.hypotheseCle } : {}) } : (() => {
        // Faux couvreur G1-r20 : une ligne « à vérifier » sans dimension supposée dit sa raison (« Développé 33 cm retenu »),
        // jamais un « Hypothèse à confirmer » vide.
        const raisons = [...(b.toConfirm ?? []).map((t) => t.text), ...(b.rules ?? []).filter((r) => /à vérifier|tu ne savais pas/i.test(r.text)).map((r) => r.text)];
        const h = raisons.length ? phraseDHypothese(b, raisons) : null;
        return h ? { hypothese: h.texte } : {};
      })()),
      /** Ce que l'artisan a réécrit lui-même (§41.4) : « libelle », « quantite ». */
      modifie: (b.edited ?? []).map((e) => (e === "label" ? "libelle" : "quantite")),
      /** Chiffre approché (recouvrement hors table du fabricant…) : pourquoi, en une phrase ; sinon absent. */
      ...(need?.trace.some((t) => t.label === "Estimation") ? { estimation: need.trace.filter((t) => t.label === "Estimation").map((t) => t.value).join(" ") } : {}),
      explication: b.edited?.includes("quantity")
        ? { phrase: `${b.quantity} = quantité fixée par vous`, morceaux: [{ texte: "quantité fixée par vous", confiance: "artisan" as const }, ...(need ? explication(b.quantity, need.trace, purchase.assumptions).morceaux : [])] }
        : need
          ? explication(b.quantity, need.trace, purchase.assumptions)
          : // Temps trois, électricité : les points additionnés, avec la trace des lignes du devis (« 9 + 9 + 6, lignes 12, 25 et 38 du devis »).
            b.kind === "computed" && b.precision
            ? { phrase: `${b.quantity ?? "?"} = ${b.precision}`, morceaux: [{ texte: b.precision, confiance: "referentiel" as const }] }
            : { phrase: `${b.quantity ?? "?"} = repris tel quel du devis`, morceaux: [{ texte: "repris tel quel du devis", confiance: "devis" as const }] },
    };
  });
  const questions = purchase.questions.map((d) => {
    const q = d.question;
    const boutons = q?.options?.length
      ? q.options.map((o) => ({ label: o.label, valeur: o.value }))
      : !q && d.primary
        ? [{ label: d.primary.label, valeur: "ok" }]
        : [];
    return {
      id: d.key,
      texte: q?.text ?? d.text,
      titre: d.title,
      boutons,
      // « Je ne sais pas » : toujours possible pour une question du calcul (valeur par défaut gardée).
      je_ne_sais_pas: Boolean(q && q.kind === "param"),
      // HYPOTHÈSE = QUESTION (Greg, 5 décembre 2026) : le libellé de la saisie libre (« Non, je donne les dimensions »).
      ...(q?.autre ? { autre: q.autre } : {}),
      // Banc vraie IA du 11 décembre 2026 (D46, « Quelle ardoise pour les jouées de lucarnes ? ») : une réponse écrite (un modèle,
      // une teinte) n'a pas d'unité ; « u » par défaut la faisait passer pour un nombre de pièces.
      ...(q?.unit && !(q.unit === "u" && (q.named || q.key.startsWith("fiche:"))) ? { unite: q.unit } : {}),
      saisie_libre: Boolean(q && ((q.kind === "param" && !q.options?.length) || q.key.startsWith("fiche:"))),
    };
  });
  const etat: Etat = questions.length > 0 ? "questions" : "pret";
  // UNE QUESTION À LA FOIS (faux couvreur G1-r8, 4 décembre 2026) : tant que Mobiiz attend la réponse à sa question (« tes
  // 17 m, c'est la longueur du toit ou des bacs ? »), les questions de l'écran attendent : sa réponse les règle souvent
  // (« Surface du toit ? », « Longueur des bacs ? »). Rien ne part pendant ce temps.
  const enAttente = douteDeLaVue(takeoff.answers[DOUTE_EN_ATTENTE]);
  return {
    ...base,
    etat,
    metier: metierOf(takeoff.trade),
    /** §52 : le métier n'a pas encore été relu par un artisan (« Ratios en cours de validation »). */
    ratios_en_validation: ratiosEnValidationDuDevis(takeoff.lecture ? { ...takeoff.lecture, lots: lotsRetenus(takeoff.lecture, takeoff.answers[LOTS_KEY]) } : null, takeoff.trade),
    version_referentiel: takeoff.referentialVersion,
    compris: purchase.understood,
    /** Les lignes du devis telles que reçues (prix compris), pour que le partenaire retrouve les siennes. */
    devis: takeoff.lines.map((l) => ({ id: l.id, libelle: l.designation, quantite: l.quantityRaw, unite: l.unitRaw, ...(l.priceRaw ? { prix: l.priceRaw } : {}) })),
    questions: enAttente ? [] : questions,
    /** Livraison (Greg, 30 novembre 2026) : la commune du chantier, demandée en dernier, après les questions ; jamais bloquante. */
    livraison: !enAttente && purchase.livraison?.question ? { id: purchase.livraison.key, texte: purchase.livraison.question.text, saisie_libre: true } : null,
    /** §51 : la fiche de chantier, chaque donnée avec son origine (devis, deduite, reponse, manquante) et sa preuve ou sa règle. */
    /** Les habitudes appliquées sans question (« Épaisseur du zinc : 0,65 mm, comme d'habitude »), modifiables d'un toucher. */
    habitudes: (reviewed.habits ?? []).map((h) => ({ id: h.key, texte: `${h.nom} : ${h.options.find((o) => o.value === h.value)?.label ?? h.value}, comme d'habitude` })),
    fiche: reviewed.fiche.donnees.map((d) => ({ cle: d.cle, libelle: d.libelle, valeur: d.valeur, origine: d.origine, regle: d.regle ?? null, preuve: d.preuve ?? null })),
    lignes,
    a_chiffrer: purchase.toQuote.map((q) => ({ id: q.key, libelle: q.label, mesure: q.measure, raison: q.reason })),
    hypotheses: purchase.assumptions.map((a) => ({ cle: a.key, libelle: a.label, valeur: a.value, unite: a.unit, choix: a.choices ?? [] })),
    peut_partir: purchase.canValidate && !enAttente,
    /** L'artisan a validé la liste : elle peut partir en demande de prix. */
    valide: takeoff.status === "validated",
    /**
     * Le doute de la fiche chantier en attente (Greg, 29 novembre 2026) : la question du contrôle avant l'envoi, ou « en plus,
     * ou à la place ? ». Ses boutons se touchent comme les autres questions ; chacun repart par `dire` (son libellé).
     */
    doute: enAttente,
    /** La dernière réponse du cerveau de Mobiiz (Greg, 29 novembre 2026), pour l'écran qui s'ouvre après une dictée. */
    message_mobiiz: dernierMessageDeMobiiz(takeoff.answers[FIL_DE_LA_CONVERSATION]),
  };
}

function dernierMessageDeMobiiz(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  try {
    const fil = JSON.parse(brut) as { de?: unknown; texte?: unknown }[];
    const m = Array.isArray(fil) ? [...fil].reverse().find((x) => x?.de === "mobiiz" && typeof x.texte === "string") : undefined;
    return (m?.texte as string | undefined) ?? null;
  } catch {
    return null;
  }
}

function douteDeLaVue(brut: unknown): { question: string; boutons: string[]; cerveau: boolean } | null {
  if (typeof brut !== "string") return null;
  try {
    const d = JSON.parse(brut) as { question?: unknown; boutons?: { label?: unknown }[]; cerveau?: unknown };
    if (typeof d.question !== "string") return null;
    return { question: d.question, boutons: (d.boutons ?? []).map((b) => (typeof b.label === "string" ? b.label : "")).filter(Boolean), cerveau: d.cerveau === true };
  } catch {
    return null;
  }
}

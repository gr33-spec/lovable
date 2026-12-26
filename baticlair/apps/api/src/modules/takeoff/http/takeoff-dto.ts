import { briefResume, briefTexte, libelleDuMetier, LOTS_KEY, lotsRetenus, phraseLotNonLu, phrasePrecision, precisionDeLigne, ratiosEnValidationDuDevis, REFERENTIALS, siteUnits, withoutLabour, writtenNumber } from "@baticlair/domain";
import { phraseDHypothese, verificationDeLaLigne, type ArtisanView, type Assumption, type PurchaseView } from "@baticlair/domain";
import { artisanNotes } from "../../../platform/ai/artisan-notes.js";
import type { ReviewedTakeoff } from "../application/takeoff.service.js";

/**
 * Ce que reçoit l'écran : compteurs, décisions, ouvrages demandés pour leur
 * mesure, et pour chaque élément sa PREUVE (« Voir le calcul ») — critères et
 * origines, calcul détaillé pour un besoin calculé. Aucun pourcentage.
 */
function item(b: PurchaseView["toBuy"][number], assumptions: readonly Assumption[] = []) {
  return {
    key: b.key,
    label: b.label,
    quantity: b.quantity,
    approx: b.approx,
    precision: b.precision ?? null,
    consumable: b.consumable ?? false,
    kind: b.kind,
    needIds: b.needIds,
    lineIds: b.lineIds,
    state: b.state,
    assumptionKeys: b.assumptionKeys,
    edited: b.edited ?? [],
    /** §49.8 : de quoi régler la ligne orange dans sa carte, d'un tap. */
    asks: b.asks ?? [],
    gap: b.gap ?? null,
    /**
     * Une quantité estimée (les feuilles de zinc, Greg, 17 novembre 2026 : « c'est une estimation, le nombre de feuilles doit
     * s'ajuster d'un toucher ») : l'écran montre « − / + » sur la ligne, sans l'ouvrir.
     */
    estimation: (b.rules ?? []).some((r) => r.key.startsWith("estimation:")),
    /**
     * Nouveau cap (22 octobre) : ce qui manque à la ligne pour se grouper avec les autres (format, origine, choix, marque…),
     * en boutons ; vide quand elle est précise. Ne bloque jamais l'envoi à son négoce.
     */
    aPreciserPourGroupe: b.parLArtisan ? [] : precisionDeLigne(b.label).questions,
    /** Écrite ou corrigée par l'artisan (Greg, 13 décembre 2026) : ligne normale, jamais « à préciser ». */
    parLArtisan: b.parLArtisan === true,
    /**
     * Greg, 22 novembre 2026 : « Calculé » ou « À vérifier », et pourquoi (une vraie hypothèse, une réponse attendue) ; le
     * détail du calcul poste par poste sous la flèche. Ni l'un ni l'autre ne part dans le PDF ni l'e-mail.
     */
    verification: verificationDeLaLigne(b, assumptions),
    /**
     * HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : « ⓘ Estimé sur une cheminée de 1 × 1 m · Modifier », la phrase discrète
     * sous l'article (à la place du badge « À vérifier ») ; `cle` : la question que « Modifier » rouvre.
     */
    hypothese: (() => {
      const v = verificationDeLaLigne(b, assumptions);
      return phraseDHypothese(b, v.etat === "a_verifier" ? v.raisons : []);
    })(),
    hypotheses: b.hypotheses ?? [],
    /** Greg, 13 décembre 2026 : chaque valeur par défaut (ⓘ) avec sa question et ses choix ; « Modifier » les propose. */
    defautsModifiables: b.defautsModifiables ?? [],
    /** La règle se lit sur la ligne fermée, même verte (Greg, 8 décembre 2026, check UX point 6 : agrafe et pointe). */
    hypotheseVisible: b.hypotheseVisible ?? false,
    ...(b.alerte ? { alerte: b.alerte } : {}),
    postes: (b.postes ?? []).map((x) => ({ id: x.id, texte: x.texte, valeur: x.valeur, unite: x.unite, cle: x.cle ?? null, perte: x.perte ?? false, info: x.info ?? false, mesure: x.mesure ?? null, modifie: x.modifie ?? false })),
  };
}

function purchaseDto(p: PurchaseView) {
  return {
    understood: p.understood,
    toBuy: p.toBuy.map((b) => item(b, p.assumptions)),
    /** §45.8 « On ajoute ? » : Oui / Non d'un tap (réponse « ajout:<clé> »), au plus huit. */
    suggestions: p.suggestions.map((b) => item(b, p.assumptions)),
    groups: p.groups.map((g) => ({ key: g.key, label: g.label, measure: g.measure, itemKeys: g.itemKeys })),
    toQuote: p.toQuote.map((q) => ({ key: q.key, label: q.label, measure: q.measure, reason: q.reason, lineIds: q.lineIds })),
    assumptions: p.assumptions.map((a) => ({ key: a.key, label: a.label, value: a.value, unit: a.unit, note: a.note ?? null, choices: a.choices ?? [], named: a.named ?? false })),
    canValidate: p.canValidate,
    /** L'écran unique « liste des fournitures » : groupes ordonnés, lignes vert / orange / gris, et le compte. */
    screen: p.screen,
    /** Ce que l'artisan doit savoir (l'amiante, §18) : dit en haut de la liste, jamais envoyé au fournisseur. */
    warnings: p.warnings,
    /** Greg, 30 novembre 2026 : la commune du chantier, demandée en dernier pour la livraison, jamais bloquante. */
    livraison: p.livraison?.question ? { key: p.livraison.question.key, text: p.livraison.text } : null,
    /** La commune n'est pas connue : « Commune du chantier ? » s'ouvre à l'envoi (jamais dans la discussion). */
    communeInconnue: p.communeInconnue === true,
  };
}

function viewDto(view: ArtisanView) {
  return {
    counts: { verified: view.counts.verified, toConfirm: view.counts.to_confirm, missing: view.counts.missing },
    decisions: view.decisions.map((d) => ({
      key: d.key,
      state: d.state === "to_confirm" ? "to_confirm" : "missing",
      title: d.title,
      text: d.text,
      lineIds: d.lineIds,
      pieceLineIds: d.pieceLineIds ?? [],
      primary: d.primary,
      secondary: d.secondary,
      suggestion: d.suggestion ?? null,
      question: d.question
        ? { key: d.question.key, kind: d.question.kind, unit: d.question.unit ?? null, hint: d.question.hint ?? null, options: d.question.options ?? [], impact: d.question.impact ?? null, named: d.question.named ?? false, ...(d.question.autre ? { autre: d.question.autre } : {}) }
        : null,
    })),
    measures: view.measures,
    // Les trois niveaux, ligne par ligne : lu dans le devis → il faut → à commander.
    ouvrages: view.ouvrages.map((o) => ({
      lineId: o.lineId,
      designation: o.designation,
      role: o.role,
      read: o.read,
      needs: o.needs.map((n) => ({
        slot: n.slot,
        label: n.label,
        origin: n.origin,
        need: n.need,
        needRange: n.needRange,
        order: n.order,
        missing: n.missing,
        provisional: n.provisional,
        usual: n.usual,
        state: n.state,
      })),
      direct: o.direct,
      pending: o.pending,
      state: o.state,
    })),
    items: view.items.map((i) => ({
      kind: i.kind,
      id: i.id,
      label: i.label,
      quantity: i.quantity,
      state: i.state === "to_confirm" ? "to_confirm" : i.state,
      reason: i.reason,
      proof: i.assessment.criteria.map((c) => ({ key: c.key, status: c.status, detail: c.detail, origin: c.origin ?? null, comparisonRisk: c.comparisonRisk ?? false })),
      calculation: i.need
        ? {
            slot: i.need.slot,
            formula: i.need.formula ?? null,
            exclusions: i.need.exclusions ?? null,
            productOrigin: i.need.productOrigin ?? null,
            trace: i.need.trace.map((t) => ({ label: t.label, value: t.shown ?? t.value, unit: t.unit, from: t.from, origin: t.origin ?? null, url: t.url ?? null })),
          }
        : null,
    })),
  };
}

export function takeoffDto({ takeoff, validation, view, roles, purchase, excluded, habits, choixPieces, dicibles, aiSuggestions, withoutSupply, suggestions, dejaComptes, brief, siteNotes, fiche, ajustements, courants }: ReviewedTakeoff) {
  const byId = new Map(validation.lines.map((v) => [v.lineId, v]));
  return {
    id: takeoff.id,
    projectId: takeoff.projectId,
    documentId: takeoff.documentId,
    status: takeoff.status,
    // Les décisions de l'écran : celles de la vue, plus les précisions à boutons de la liste (diamètre d'une sortie de toit).
    view: viewDto({ ...view, decisions: purchase.questions }),
    purchase: purchaseDto(purchase),
    // §48 : « Comme d'habitude ? » sur l'écran des questions.
    habits: habits ?? [],
    /** L'apprentissage validé (Greg, 30 novembre 2026) : la réponse validée par l'admin, par question, proposée sur son bouton. */
    courants: courants ?? {},
    choixPieces: choixPieces ?? [],
    dicibles: dicibles ?? [],
    // §49.9 : « N lignes sans fourniture », repliées sous la liste.
    sansFourniture: withoutSupply ?? [],
    // §50.7 : « Le chantier en bref », le même que chez le fournisseur ; chaque ligne se corrige ou se retire (`bref:<clé>`).
    // §51 : quand l'IA a lu la fiche, le bref EST la fiche (chaque ligne se corrige ou se retire, le calcul suit).
    bref: brief ? briefResume(brief, siteNotes ?? null, takeoff.answers, takeoff.fiche ? (fiche ?? null) : null) : [],
    // Retour du fondateur (2026-10-11) : le bref en UN texte descriptif (le même que chez le fournisseur) ; le client et
    // l'adresse seulement si l'artisan les ajoute (`bref:avec-client`).
    brefTexte: brief ? briefTexte(briefResume(brief, siteNotes ?? null, takeoff.answers, takeoff.fiche ? (fiche ?? null) : null), Boolean(brief.ville || brief.situation)) : "",
    brefAvecClient: takeoff.answers["bref:avec-client"] === "oui",
    // Assistant Mobiiz (31 octobre 2026) : l'adresse du chantier et la livraison dites par l'artisan (PDF, points 9 et 11).
    chantier: {
      adresse: typeof takeoff.answers["chantier:adresse"] === "string" ? takeoff.answers["chantier:adresse"] : null,
      livraison: typeof takeoff.answers["chantier:livraison"] === "string" ? takeoff.answers["chantier:livraison"] : null,
    },
    // §52 (retour du fondateur, 2026-10-12) : un métier pas encore relu par un artisan porte « Ratios en cours de
    // validation » sur l'écran 3 et dans le PDF fournisseur ; pas la couverture.
    /** La phrase de la pastille orange d'une ligne vague (« Précise pour trouver d'autres couvreurs »). */
    phrasePrecision: phrasePrecision(takeoff.trade),
    /** Le métier du quantitatif (1er novembre 2026) : le lot unique de « Qui reçoit quoi » avant l'envoi aux négoces. */
    metier: takeoff.trade ?? null,
    ratiosEnValidation: ratiosEnValidationDuDevis(takeoff.lecture ? { ...takeoff.lecture, lots: lotsRetenus(takeoff.lecture, takeoff.answers[LOTS_KEY]) } : null, takeoff.trade),
    // §52, la carte « Lots repérés » (directive du fondateur, 2026-10-13) : les lots que la lecture a repérés, ceux que
    // l'artisan a gardés ou ajoutés (null tant qu'il n'a pas dit « C'est bon »), et les métiers qu'il peut ajouter.
    lots: (takeoff.lecture?.lots ?? []).filter((l) => l.lignes.length > 0).map((l) => ({ metier: l.metier, libelle: l.libelle, lignes: l.lignes.length })),
    /**
     * Greg, 22 novembre 2026 : « J'ai lu ton devis » seulement s'il y a vraiment un devis. Vrai pour un devis lu ; faux pour
     * une liste écrite à la main, dictée, envoyée en lignes, ou la photo d'une liste.
     */
    devisLu: takeoff.source === "pdf" && !takeoff.lines.some((l) => l.origin === "liste"),
    /** Étape « Suggestions » : les cases à proposer avant les questions (brouillon seulement) ; vide : pas d'étape. */
    suggestions: takeoff.status === "draft" ? (suggestions ?? []) : [],
    dejaComptes: dejaComptes ?? [],
    lotsConfirmes: typeof takeoff.answers[LOTS_KEY] === "string" ? (takeoff.answers[LOTS_KEY] as string).split(",").filter(Boolean) : null,
    // Lecture lot par lot (décision du fondateur, 24 octobre 2026) : un lot dont la lecture a échoué, dit en une phrase.
    lotsNonLus: (takeoff.lecture?.lotsNonLus ?? []).map((l) => phraseLotNonLu(l.libelle, l.ferme === true)),
    metiersAjoutables: REFERENTIALS.filter((r) => r.trade !== "general").map((r) => ({ metier: r.trade, libelle: libelleDuMetier(r.trade) })),
    // §51 : la fiche de chantier, chaque donnée avec son origine (lue, déduite, ta réponse, manquante).
    fiche: (fiche?.donnees ?? []).map((d) => ({ cle: d.cle, libelle: d.libelle, valeur: d.valeur, origine: d.origine, regle: d.regle ?? null, preuve: d.preuve ?? null })),
    // §48.4 : les ajouts proposés par l'IA, décochés, hors de la liste.
    aiSuggestions: aiSuggestions ?? [],
    // L'apprentissage (24 octobre 2026) : les lignes ajustées par une habitude, « Annuler » d'un tap (`habitude:<ligne>`).
    ajustements: ajustements ?? [],
    model: takeoff.model,
    promptVersion: takeoff.promptVersion,
    // §44.2 : la ligne retirée par une phrase de la note est dite à l'artisan, avec sa phrase.
    notes: [
      ...artisanNotes(takeoff.notes),
      ...takeoff.lines.filter((l) => excluded?.has(l.id)).map((l) => `${l.designation} : exclu par toi (« ${excluded!.get(l.id)} »), rien à chiffrer.`),
    ],
    createdAt: takeoff.createdAt.toISOString(),
    validatedAt: takeoff.validatedAt?.toISOString() ?? null,
    // Le chantier rangé par logement (titres du devis) ; null sans au moins deux logements. Main-d'œuvre exclue.
    logements: siteUnits(
      takeoff.lines
        .filter((l) => byId.get(l.id)?.kind !== "labor" && !excluded?.has(l.id))
        .map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw && writtenNumber(l.quantityRaw), unit: l.unitRaw, section: l.section })),
    ),
    counts: validation.counts,
    issues: validation.issues.map((i) => ({ code: i.code, severity: i.severity, message: i.message, lineIds: i.lineIds ?? [] })),
    lines: takeoff.lines.map((l) => {
      const v = byId.get(l.id);
      return {
        id: l.id,
        position: l.position,
        designation: l.designation,
        // Ce que l'écran montre : la marchandise seule, sans « (Fourniture et pose) » (retour du fondateur, 2026-10-04).
        article: withoutLabour(l.designation),
        // « 30,000 » tel qu'imprimé par le logiciel du devis : « 30 ».
        quantity: l.quantityRaw && writtenNumber(l.quantityRaw),
        unit: l.unitRaw,
        reference: l.reference,
        sourceRefs: l.sourceRefs,
        sourcePages: l.sourcePages,
        section: l.section,
        origin: l.origin,
        edited: l.edited,
        aiDoubt: l.aiDoubt,
        confirmed: l.confirmed,
        kind: v?.kind ?? "unknown",
        family: v?.familyLabel ?? null,
        basis: v?.basis ?? "purchase",
        role: roles.get(l.id)?.role ?? null,
        roleWhy: roles.get(l.id)?.why ?? null,
        status: v?.status ?? "to_verify",
        issues: (v?.issues ?? []).map((i) => ({ code: i.code, severity: i.severity, message: i.message })),
      };
    }),
  };
}

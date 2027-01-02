import type { EngineAnswer } from "../trust/artisan-view.js";
import type { PurchaseItem } from "../trust/purchase-view.js";
import { normalizeText } from "../trades/trade-profile.js";
import { fixationsDuBois, type PieceDeBois } from "../referential/fixations-du-bois.js";
import type { EcranDeLecture, LectureDevis } from "./lecture.js";

/**
 * LES POINTES SUIVENT LE BOIS QU'ELLES FIXENT (Greg, 26 décembre 2026) : une ligne par pièce de bois de la liste, qui dit ce
 * qu'elle fixe (« Pointes 70 mm pour liteaux 27×40 »), comptée d'après les chevrons, en boîtes de 1 kg, le nombre utile dessous.
 * La longueur vient de la table des fixations (`fixations-du-bois.ts`, admin) par l'épaisseur RÉELLE de la ligne ; sans règle,
 * « longueur à préciser avec ton négoce ». Elles sortent quand l'artisan les a dites (« pointes »), quand le devis les écrit, ou
 * quand il coche leur case dans « Suggestions » ; jamais d'office. RÈGLE CHANGÉE : avant, 2,8 × 60 et 3,1 × 70 écrits dans le
 * code, plus une pointe par bout de liteau, et rien pour la volige ni les contre-liteaux.
 */
const CLE = "bois/pointes-";
const ENTRAXE = "param:entraxe_supports";
const PAR_VOLIGE = "param:pointes_par_volige";
const NOMS: Record<PieceDeBois, { un: string; des: string; mots: RegExp }> = {
  liteau: { un: "liteau", des: "liteaux", mots: /^(?:liteaux?|litelages?|lattages?|lattes?)\b/ },
  "contre-liteau": { un: "contre-liteau", des: "contre-liteaux", mots: /^contre[ -]?(?:liteaux?|lattes?|lattages?)\b/ },
  volige: { un: "volige", des: "voliges", mots: /^(?:voliges?|voligeages?)\b/ },
};
/** Les chutes déjà comptées dans la commande du bois : une chute ne se cloue pas. */
const CHUTES: Record<PieceDeBois, number> = { liteau: 1.1, "contre-liteau": 1.05, volige: 1.05 };
const texte = (t: string) => normalizeText(t).replace(/\s+/g, " ").trim();
const val = (a: EngineAnswer | undefined): string | null => {
  const v = a && typeof a === "object" && "value" in a ? (a as { value: unknown }).value : a;
  return typeof v === "string" ? v : null;
};

/** La section écrite sur une pièce de bois : « 27×40 », « 200×18 mm », « 18 mm », « volige de 22 ». Épaisseur = le petit côté. */
export function sectionDuBois(designation: string): { epaisseur: number; largeur: number | null } | null {
  const deux = /(?<![\d,.])(\d{2,3})\s*(?:mm\s*)?[x×*]\s*(\d{2,3})(?![\d,.])/i.exec(designation);
  if (deux) {
    const [a, b] = [Number(deux[1]), Number(deux[2])];
    return { epaisseur: Math.min(a, b), largeur: Math.max(a, b) };
  }
  const un = /(?<![\d,.])(\d{2})\s*mm\b/i.exec(designation) ?? /\b(?:de|en|[ée]p(?:aisseur)?\.?)\s*(\d{2})(?!\s*(?:m\b|m²|m2|ml|cm|x|×|\d|%))/iu.exec(designation);
  return un ? { epaisseur: Number(un[1]), largeur: null } : null;
}

/** « chevrons tous les 45 cm », « entraxe 0,60 » : en centimètres. */
function entraxeDit(lecture: LectureDevis): number | null {
  for (const l of lecture.lignes) {
    const m = /\b(?:entraxes?|chevrons?|fermettes?)\b[^\d]{0,30}(\d+(?:[.,]\d+)?)\s*(cm|m)?\b/.exec(texte(l.designation));
    if (!m || /^\s*[x×]/.test(texte(l.designation).slice(m.index + m[0].length))) continue;
    const v = Number(m[1]!.replace(",", "."));
    const cm = m[2] === "m" || (!m[2] && v < 3) ? v * 100 : v;
    if (cm >= 30 && cm <= 150) return cm;
  }
  return null;
}

export function lesPointesDuBois(e: EcranDeLecture, lecture: LectureDevis, answers: Readonly<Record<string, EngineAnswer>>, choisies: ReadonlySet<string>, suggestionsFaites: boolean): EcranDeLecture {

  // Le nom d'une volige dit la section écrite par l'artisan (« 22 mm », « 18×200 ») : avant, « Voliges sapin 18 mm » pour tout.
  const ecrite = (b: PurchaseItem) => e.lignes.filter((l) => b.lineIds.includes(l.id)).map((l) => l.ligne.designation);
  const acheter = e.purchase.toBuy.map((b): PurchaseItem => {
    if (!NOMS.volige.mots.test(texte(b.label)) || b.edited?.includes("label")) return b;
    const s = ecrite(b).filter((d) => /\bvolig/i.test(d)).map((d) => sectionDuBois(d.replace(/^.*?(?=volig)/iu, ""))).find((x) => x !== null);
    return s ? { ...b, label: b.label.replace(/\b\d+(?:\s*[×x]\s*\d+)?\s*mm\b/, s.largeur ? `${s.epaisseur}×${s.largeur} mm` : `${s.epaisseur} mm`) } : b;
  });
  const duCalcul = (b: PurchaseItem) => b.needIds.some((n) => /(?:^|[:/@])pointes-liteaux(?:$|[@:_])/.test(n));
  const bois = acheter.flatMap((b) => {
    const t = texte(b.label);
    const piece = (["contre-liteau", "liteau", "volige"] as const).find((p) => NOMS[p].mots.test(t));
    const unite = texte(b.order?.unit ?? "");
    const n = Number(String(b.order?.count ?? "").replace(",", "."));
    if (!piece || !(n > 0) || !(piece === "volige" ? /^m(?:²|2)$/ : /^(?:ml|m)$/).test(unite)) return [];
    return [{ item: b, piece, mesure: b.kind === "computed" ? n / CHUTES[piece] : n, section: sectionDuBois(b.label) }];
  });
  const dites = lecture.lignes.filter((l) => /^(?:(?:les|des|et|avec)\s+)*(?:pointes?|clous?(?=.*(?:liteau|volige)))(?:\s+(?:galva\w*|annelees?|torsadees?|inox|pour|de|les?|la|liteaux?|contre[ -]?liteaux?|voliges?|et|bois|fixation))*$/.test(texte(l.designation)));
  const sansCompte = dites.filter((l) => l.quantite === null || /^(?:forfait|ft|fft|ens|ensemble|lot)$/i.test((l.unite ?? "").trim()));
  const nomment = (p: PieceDeBois) => sansCompte.some((l) => { const t = texte(l.designation); const cites = (["contre-liteau", "liteau", "volige"] as const).filter((x) => new RegExp(`(?:^|[^-e] )${NOMS[x].un}`).test(t)); return cites.length === 0 || cites.includes(p); });
  // Ses pointes à lui, écrites ou renommées (« Pointes inox 2,8x40 »), sont dans la liste : jamais proposées en plus.
  const compteesParLui = dites.some((l) => !sansCompte.includes(l)) || acheter.some((b) => /^pointes?\b/.test(texte(b.label)) && !/\bpattes?\b/.test(texte(b.label)) && !duCalcul(b) && b.quantity !== null);
  const anciennes = [...choisies].some((k) => /(?:^|\+|\/)pointe$/.test(k) && !k.startsWith(CLE));
  const calculees = acheter.some(duCalcul);
  if (bois.length === 0) return acheter.every((b, i) => b === e.purchase.toBuy[i]) ? e : { ...e, purchase: { ...e.purchase, toBuy: acheter } };

  const regle = val(answers[ENTRAXE]);
  const dit = regle ? Number(regle.replace(",", ".")) : entraxeDit(lecture);
  const entraxe = dit && dit > 0 ? dit : 60;
  // « Trois pointes par volige à chaque appui » (examen final, Greg, 27 décembre 2026) : sa consigne remplace les 2 par défaut.
  const consigne = Number(val(answers[PAR_VOLIGE]));
  const parVolige = consigne >= 1 && consigne <= 6 ? consigne : 2;
  const lignesDites = e.lignes.filter((l) => sansCompte.some((d) => d.ref === l.ligne.ref)).map((l) => l.id);
  const nouvelles: PurchaseItem[] = [];
  const cases: EcranDeLecture["suggestions"] = [];
  // Une ligne par pièce et par épaisseur (deux toits, deux sections de liteaux).
  const groupes = new Map<string, { piece: PieceDeBois; section: (typeof bois)[number]["section"]; mesure: number; nom: string }>();
  for (const b of bois) {
    const cle = `${b.piece}-${b.section?.epaisseur ?? "x"}`;
    const nom = b.section ? (b.section.largeur && b.piece !== "volige" ? ` ${b.section.epaisseur}×${b.section.largeur}` : ` ${b.section.epaisseur} mm`) : "";
    const g = groupes.get(cle);
    if (g) g.mesure += b.mesure;
    else groupes.set(cle, { piece: b.piece, section: b.section, mesure: b.mesure, nom });
  }
  for (const [cle, g] of groupes) {
    const key = `${CLE}${g.piece}`;
    const largeur = g.section?.largeur ?? 200;
    const brut = g.piece === "volige" ? (parVolige * g.mesure) / ((largeur / 1000) * (entraxe / 100)) : g.piece === "liteau" ? g.mesure / (entraxe / 100) : g.mesure / 0.3;
    const utiles = Math.ceil(Math.round(brut * 100) / 100);
    const r = g.section ? fixationsDuBois().find((x) => x.piece === g.piece && x.epaisseur === g.section!.epaisseur) : undefined;
    const boites = r ? Math.ceil(utiles / r.parKg) : 0;
    const quantite = r ? `${boites} ${boites === 1 ? "boîte de 1 kg" : "boîtes de 1 kg"}` : `${utiles.toLocaleString("fr-FR").replace(/\s/g, " ")} pièces`;
    const voulue = choisies.has(key) || nomment(g.piece) || (g.piece === "liteau" && (anciennes || calculees));
    if (!voulue) {
      if (!suggestionsFaites && !compteesParLui && !cases.some((c) => c.key === key)) cases.push({ key, label: `Pointes pour ${NOMS[g.piece].des}`, categorie: "Fixations", ...(e.questions.some((q) => !q.key.startsWith("chantier:")) ? {} : { quantite }) });
      continue;
    }
    const chevrons = `chevrons tous les ${String(entraxe).replace(".", ",")} cm${dit ? "" : ", par défaut"}`;
    const compte = g.piece === "volige" ? `${parVolige} par volige${g.section?.largeur ? "" : " de 200 mm"} à chaque chevron${consigne === parVolige ? ", comme tu l'as dit" : ""}, ${chevrons}` : g.piece === "liteau" ? `une à chaque croisement, ${chevrons}` : "une tous les 30 cm";
    const phrase = `${utiles.toLocaleString("fr-FR").replace(/\s/g, " ")} pointes utiles : ${compte}`;
    nouvelles.push({
      key: `need:${CLE}${cle}`,
      label: r ? `Pointes ${r.longueur} mm pour ${NOMS[g.piece].des}${g.nom}` : `Pointes pour ${NOMS[g.piece].des}${g.nom}, longueur à préciser avec ton négoce`,
      quantity: quantite,
      order: r ? { count: String(boites), unit: boites === 1 ? "boîte de 1 kg" : "boîtes de 1 kg" } : { count: String(utiles), unit: "pièces" },
      approx: null,
      kind: "computed",
      needIds: [],
      lineIds: lignesDites,
      state: "ready",
      assumptionKeys: [],
      hypotheses: [phrase],
      hypotheseVisible: true,
      ...(g.piece !== "contre-liteau" ? { hypotheseCle: ENTRAXE, defautsModifiables: [{ texte: `Chevrons tous les ${String(entraxe).replace(".", ",")} cm`, cle: ENTRAXE, choix: ["45", "50", "60", "90"].map((v) => ({ label: `${v} cm`, value: v })) }] } : {}),
    });
  }
  // Le mot « pointes » est servi : sa ligne ne reste ni à chiffrer, ni en question (sauf les pointes des pattes, qui sont les leurs).
  const servies = nouvelles.length > 0 ? new Set(lignesDites) : new Set<string>();
  const cles = new Set(servies.size ? sansCompte.map((l) => `mot:${texte(l.designation)}`) : []);
  const seule = (ids: readonly string[]) => ids.length > 0 && ids.every((id) => servies.has(id));
  const p = e.purchase;
  const retires = new Set(acheter.filter((b) => duCalcul(b) || (b.kind === "direct" && seule(b.lineIds))).map((b) => b.key));
  return {
    ...e,
    questions: e.questions.filter((q) => !cles.has(q.key.replace(/^engine:/, ""))),
    suggestions: [...e.suggestions.filter((s) => !/\/pointe$/.test(s.key)), ...cases],
    purchase: {
      ...p,
      toBuy: [...acheter.filter((b) => !retires.has(b.key)), ...nouvelles],
      toQuote: p.toQuote.filter((q) => !seule(q.lineIds)),
      questions: p.questions.filter((q) => !cles.has(q.key.replace(/^engine:/, ""))),
      screen: {
        ...p.screen,
        groups: p.screen.groups.map((g, i) => ({
          ...g,
          rows: [
            ...g.rows.filter((r) => !(r.itemKey && retires.has(r.itemKey)) && !(!r.itemKey && seule(r.lineIds))),
            ...(i === p.screen.groups.length - 1 ? nouvelles.map((n) => ({ key: `item:${n.key}`, status: "ok" as const, itemKey: n.key, lineIds: n.lineIds })) : []),
          ],
        })),
      },
    },
  };
}

/**
 * LE FAUX COUVREUR, CÔTÉ CODE (Greg, 29 novembre 2026) : le vrai code du cerveau de Mobiiz (outils, garde-fous, moteur), piloté
 * en ligne de commande. Un agent joue le couvreur (il parle, touche les boutons de l'écran) ; un autre joue le cerveau (il
 * reçoit la même consigne et les mêmes outils que le modèle en ligne, et les appelle ici). Aucun appel à la clé de Mobiiz.
 *
 *   tsx scripts/cerveau-cli.ts <dossier> consigne                → la consigne du cerveau et ses outils
 *   tsx scripts/cerveau-cli.ts <dossier> nouveau <id>
 *   tsx scripts/cerveau-cli.ts <dossier> ecran <id>              → ce que voit l'artisan
 *   tsx scripts/cerveau-cli.ts <dossier> dire <id> "<texte>"     → l'artisan parle (le cerveau doit répondre)
 *   tsx scripts/cerveau-cli.ts <dossier> toucher <id> <question> <valeur>   → un bouton d'une question du moteur
 *   tsx scripts/cerveau-cli.ts <dossier> etat <id>               → ce que reçoit le cerveau pour son tour
 *   tsx scripts/cerveau-cli.ts <dossier> outil <id> <nom> '<json>'
 *   tsx scripts/cerveau-cli.ts <dossier> repondre <id> "<texte>" → la réponse du cerveau, fin du tour
 *   tsx scripts/cerveau-cli.ts <dossier> fin <id>                → la conversation et la liste finale (pour le juge)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  calculerLaFiche,
  CERVEAU_SYSTEME,
  douteEnAttente,
  dossierDuCerveau,
  executerOutil,
  ficheDe,
  messageDuCerveau,
  finDuTour,
  nouveauTour,
  OUTILS_CERVEAU,
  questionsDuMoteur,
  reponseDuCerveau,
  referentialFor,
  vueDeLaFiche,
  type FicheDeChantier,
  type TourDuCerveau,
} from "../../../packages/domain/src/index.js";

interface Conversation {
  fiche: FicheDeChantier;
  messages: { de: "artisan" | "mobiiz" | "ecran"; texte: string }[];
  tour: TourDuCerveau | null;
  /** Ce que le cerveau a fait, tour par tour (appels d'outils et résultats). */
  journal: { tour: number; outil: string; entree: unknown; resultat: string }[];
  attendLeCerveau: boolean;
}

const [dossier, commande, id, ...reste] = process.argv.slice(2);
if (!dossier || !commande) throw new Error("usage : cerveau-cli <dossier> <commande> …");
mkdirSync(dossier, { recursive: true });
const ref = referentialFor("roofing")!;
const calc = (f: FicheDeChantier) => calculerLaFiche(ref, f);
const fichier = (x: string) => join(dossier, `${x.replace(/[^\w-]/g, "_")}.json`);
const lire = (x: string): Conversation => JSON.parse(readFileSync(fichier(x), "utf8")) as Conversation;
const ecrire = (x: string, c: Conversation) => writeFileSync(fichier(x), JSON.stringify(c, null, 1));
const sortir = (t: string) => process.stdout.write(`${t}\n`);

function ecran(c: Conversation): string {
  const e = calc(c.fiche);
  const doute = douteEnAttente(c.fiche);
  const dernier = [...c.messages].reverse().find((m) => m.de === "mobiiz");
  const moteur = questionsDuMoteur(e.purchase);
  const out = [
    `MOBIIZ : ${dernier?.texte ?? "(rien encore)"}`,
    ...(doute ? [`BOUTONS DE MOBIIZ : ${doute.boutons.map((b) => `« ${b.label} »`).join(" ")} (toucher un bouton = le dire avec « dire »)`] : []),
  ];
  if (moteur.length > 0) {
    const q = moteur[0]!;
    out.push(`QUESTION À L'ÉCRAN (${moteur.length} en tout) : [${q.id}] ${q.texte}`, `  boutons : ${q.boutons.map((b) => `${b.valeur}=« ${b.label} »`).join("  ") || "(réponse en chiffres" + (q.unite ? `, en ${q.unite}` : "") + ")"}  · « Je ne sais pas » = valeur null`);
  } else out.push("PLUS AUCUNE QUESTION À L'ÉCRAN.");
  out.push("TA LISTE :", ...e.purchase.toBuy.map((b) => `  - ${b.label} · ${b.quantity ?? "?"}${b.state === "to_confirm" ? " · À vérifier" : ""}${b.waitsOn?.length ? " · attend une réponse" : ""}`), ...e.purchase.toQuote.map((q) => `  - ${q.label} · ${q.measure} · à chiffrer`));
  return out.join("\n");
}

switch (commande) {
  case "consigne":
    sortir(`${CERVEAU_SYSTEME}\n\nOUTILS (nom : description ; schéma d'entrée) :\n${OUTILS_CERVEAU.map((o) => `- ${o.name} : ${o.description}\n  ${JSON.stringify(o.input_schema)}`).join("\n")}`);
    break;
  case "nouveau": {
    const fiche = ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
    ecrire(id!, { fiche, messages: [], tour: null, journal: [], attendLeCerveau: false });
    sortir("Conversation ouverte.");
    break;
  }
  case "devis": {
    // Un vrai devis déjà lu (lecture enregistrée du banc) : la conversation part de sa fiche, comme après un dépôt de PDF.
    const brut = JSON.parse(readFileSync(reste[0]!, "utf8")) as { devis: { designation: string; quantity: string | null; unit: string | null }[]; lecture: Parameters<typeof ficheDe>[0] };
    const fiche = ficheDe({ ...brut.lecture, source: brut.lecture.source ?? "devis" }, {});
    ecrire(id!, { fiche, messages: [{ de: "mobiiz", texte: `J'ai lu ton devis (${brut.devis.length} lignes) : ${brut.devis.map((l) => `${l.designation} ${[l.quantity, l.unit].filter(Boolean).join(" ")}`.trim()).join(" ; ").slice(0, 700)}` }], tour: null, journal: [], attendLeCerveau: false });
    sortir(ecran(lire(id!)));
    break;
  }
  case "ecran":
    sortir(ecran(lire(id!)));
    break;
  case "dire": {
    const c = lire(id!);
    if (c.attendLeCerveau) throw new Error("Mobiiz n'a pas encore répondu au message d'avant.");
    c.messages.push({ de: "artisan", texte: reste.join(" ") });
    c.attendLeCerveau = true;
    c.tour = nouveauTour(c.fiche);
    ecrire(id!, c);
    sortir("Message envoyé. Mobiiz réfléchit…");
    break;
  }
  case "toucher": {
    const c = lire(id!);
    const [question, valeur] = reste;
    const q = questionsDuMoteur(calc(c.fiche).purchase).find((x) => x.id === question);
    if (!q) throw new Error(`Question « ${question} » absente de l'écran.`);
    const v = valeur === "null" ? null : (valeur ?? "");
    const b = q.boutons.find((x) => x.valeur === v);
    c.fiche = { ...c.fiche, donnees: { ...c.fiche.donnees, [q.id]: v === null ? null : b ? b.valeur : q.unite && /^\d/.test(v) ? { value: v.replace(",", "."), unit: q.unite } : v } };
    c.messages.push({ de: "ecran", texte: `${q.texte} → ${v === null ? "Je ne sais pas" : (b?.label ?? v)}` });
    ecrire(id!, c);
    sortir(ecran(c));
    break;
  }
  case "etat": {
    const c = lire(id!);
    if (!c.attendLeCerveau || !c.tour) throw new Error("Aucun message de l'artisan n'attend de réponse.");
    const e = calc(c.tour.fiche);
    const fil = c.messages.slice(0, -1).map((m) => ({ de: m.de, texte: m.texte }));
    sortir(messageDuCerveau(fil, douteEnAttente(c.fiche), dossierDuCerveau(ref, vueDeLaFiche(ref, c.tour.fiche, e), e.purchase), c.messages[c.messages.length - 1]!.texte));
    break;
  }
  case "outil": {
    const c = lire(id!);
    if (!c.attendLeCerveau || !c.tour) throw new Error("Aucun tour en cours.");
    const [nom, json] = reste;
    let entree: unknown = {};
    try {
      entree = json ? JSON.parse(json) : {};
    } catch {
      entree = { illisible: json };
    }
    const appels = c.journal.filter((j) => j.tour === c.messages.length).length;
    if (appels >= 8) throw new Error("8 appels d'outils au plus par tour : réponds maintenant.");
    const r = executerOutil(ref, c.tour, nom!, entree, calc);
    c.tour = r.tour;
    c.journal.push({ tour: c.messages.length, outil: nom!, entree, resultat: r.resultat });
    ecrire(id!, c);
    sortir(r.resultat);
    break;
  }
  case "repondre": {
    const c = lire(id!);
    if (!c.attendLeCerveau || !c.tour) throw new Error("Aucun tour en cours.");
    c.fiche = finDuTour(c.tour);
    c.messages.push({ de: "mobiiz", texte: reponseDuCerveau(reste.join(" "), c.tour) });
    c.tour = null;
    c.attendLeCerveau = false;
    ecrire(id!, c);
    sortir("Réponse envoyée.");
    break;
  }
  case "fin": {
    const c = lire(id!);
    const e = calc(c.fiche);
    sortir(
      [
        "CONVERSATION :",
        ...c.messages.map((m) => `${m.de === "artisan" ? "ARTISAN" : m.de === "mobiiz" ? "MOBIIZ" : "ÉCRAN"} : ${m.texte}`),
        "",
        "APPELS D'OUTILS DU CERVEAU :",
        ...c.journal.map((j) => `[tour ${j.tour}] ${j.outil} ${JSON.stringify(j.entree)} → ${j.resultat.split("\n")[0]}`),
        "",
        "LISTE FINALE (ce que reçoit le négoce) :",
        ...e.purchase.toBuy.map((b) => `- ${b.label} · ${b.quantity ?? "sans quantité"}${b.state === "to_confirm" ? " · À vérifier" : ""}${b.waitsOn?.length ? " · attend une réponse" : ""}${b.rules?.length ? ` (${b.rules.map((r) => r.text).join(" ; ")})` : ""}`),
        ...e.purchase.toQuote.map((q) => `- ${q.label} · ${q.measure} · à chiffrer (${q.reason})`),
        `Questions encore ouvertes : ${questionsDuMoteur(e.purchase).map((q) => q.texte).join(" | ") || "aucune"}`,
      ].join("\n"),
    );
    break;
  }
  default:
    if (!existsSync(dossier)) throw new Error("dossier ?");
    throw new Error(`commande inconnue : ${commande}`);
}

/**
 * LE BANC DES PACKS MÉTIER À LA VRAIE IA (Greg, 24 décembre 2026 : « Appels IA réels : plafond total 5 €, vérifié avant
 * chaque appel ; le reste des tests en rejeu »). Lancé À LA MAIN par le workflow « Vraie lecture » (jamais par un test) :
 *   pnpm exec tsx scripts/banc-packs.ts <dossier de sortie>
 * Variables : BUDGET_USD (plafond de CE passage, obligatoire), MODELE (défaut : celui des packs), CAS (« charpente »,
 * « multi », ou des identifiants séparés par des virgules ; vide = tout), DOCUMENTS=1 (les documents des cas sont dessinés
 * en image et recopiés par l'IA, comme une photo de notes).
 * Avant CHAQUE appel : dépensé + le plus cher des appels déjà faits (au moins 0,02 $) doit tenir dans le plafond ; sinon on
 * s'arrête là, rien ne part. Chaque réponse est enregistrée (`rejeu/<cas>.json`) pour être rejouée sans rien dépenser.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Packs, computeAiCost, priceTableAt } from "@baticlair/domain";
import sharp from "sharp";
import { type CasDeBanc, type Enregistrement, cleDeRejeu, filLisible, jouerLeCas } from "../../../packages/domain/test/packs/banc/banc.js";
import { AnthropicDocumentReader } from "../src/platform/ai/anthropic-document-reader.js";

const sortie = process.argv[2] ?? "banc-packs";
const cle = process.env.BATICLAIR_ANTHROPIC_KEY ?? "";
const plafond = Number(process.env.BUDGET_USD ?? "");
const modele = process.env.MODELE || "claude-haiku-5-5";
const filtre = (process.env.CAS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const avecDocuments = process.env.DOCUMENTS === "1";
if (!cle) throw new Error("Clé absente.");
if (!(plafond > 0 && plafond <= 5)) throw new Error("BUDGET_USD obligatoire, entre 0 et 5.");

const lecteur = new AnthropicDocumentReader(cle, modele, "low", undefined, 60_000, "minimale");
let depenseMicro = 0;
let plusCherMicro = 20_000;
let appels = 0;
let arret = false;

function autorise(): boolean {
  if (arret) return false;
  if ((depenseMicro + plusCherMicro) / 1e6 > plafond) {
    arret = true;
    console.log(`PLAFOND : ${(depenseMicro / 1e6).toFixed(4)} $ dépensés sur ${plafond} $, on s'arrête avant le prochain appel.`);
    return false;
  }
  return true;
}

function compter(model: string, usage: Parameters<typeof computeAiCost>[1]): void {
  appels++;
  let micro = 0;
  try {
    micro = computeAiCost(model, usage, priceTableAt(new Date())).totalMicroUsd;
  } catch {
    // Modèle absent de la grille : on compte au prix du plus cher de la grille connue pour ne jamais sous-estimer.
    micro = Math.ceil(usage.inputTokens * 4 + usage.outputTokens * 20);
  }
  depenseMicro += micro;
  plusCherMicro = Math.max(plusCherMicro, micro);
}

/** Le document d'un cas, dessiné comme une page de notes (texte noir sur blanc), pour que l'IA le recopie pour de vrai. */
async function imageDuTexte(texte: string): Promise<Uint8Array> {
  // Aucune ligne coupée par le bord de l'image : on passe à la ligne entre deux mots, et l'image est assez large.
  const lignes = texte.split("\n").flatMap((l) => l.match(/.{1,60}(?:\s|$)|\S+/g) ?? [""]);
  const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${80 + lignes.length * 44}"><rect width="100%" height="100%" fill="#fffdf5"/>${lignes.map((l, i) => `<text x="40" y="${70 + i * 44}" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#1b1b1b">${esc(l.trim())}</text>`).join("")}</svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

function lesCas(): CasDeBanc[] {
  const dossier = join(import.meta.dirname, "../../../packages/domain/test/packs/banc/cas");
  const cas: CasDeBanc[] = [];
  for (const d of readdirSync(dossier, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of readdirSync(join(dossier, d.name)).filter((x) => x.endsWith(".json")).sort()) cas.push(JSON.parse(readFileSync(join(dossier, d.name, f), "utf8")) as CasDeBanc);
  }
  return cas.filter((c) => filtre.length === 0 || filtre.some((f) => c.id === f || c.id.startsWith(`${f}-`)));
}

async function main(): Promise<void> {
  mkdirSync(join(sortie, "rejeu"), { recursive: true });
  mkdirSync(join(sortie, "fils"), { recursive: true });
  const systeme = Packs.systemeDeRemplissage(Packs.PACKS);
  const notes: { id: string; persona: string; justesse: number; guidage: number; questions: number; appelsIa: number; fautes: string[]; complet: boolean }[] = [];
  for (const cas of lesCas()) {
    if (arret) break;
    const e: Enregistrement = { modele, prompt: Packs.PACKS_PROMPT, appels: {}, documents: {} };
    let complet = true;
    const note = await jouerLeCas(
      cas,
      async (fiche, message, document) => {
        if (!autorise()) {
          complet = false;
          return null;
        }
        const a = await lecteur.read({ system: systeme, schema: Packs.remplissageIaSchema, document: { numberedText: Packs.messageDeRemplissage(Packs.PACKS, fiche, message, document), imagePdf: null, imagePages: [] }, documentName: "tour de conversation", tag: Packs.PACKS_PROMPT });
        compter(a.model, a.usage);
        if (a.status !== "success" || !a.output) {
          console.log(`  ${cas.id} : appel ${a.status} ${a.errorCode ?? ""}`);
          return null;
        }
        e.appels[cleDeRejeu(fiche, message, document)] = a.output as Packs.RemplissageIa;
        return Packs.remplissageDeLIa(a.output as Packs.RemplissageIa);
      },
      async (texte, rang) => {
        if (!avecDocuments || !autorise()) return null;
        const a = await lecteur.read({ system: Packs.SYSTEME_DE_DOCUMENT, schema: Packs.documentIaSchema, document: { numberedText: "", imagePdf: null, imagePages: [], images: [{ mediaType: "image/png", bytes: await imageDuTexte(texte) }] }, documentName: "document ajouté par l'artisan", tag: Packs.PACKS_PROMPT_DOCUMENT });
        compter(a.model, a.usage);
        const lu = a.status === "success" ? ((a.output as { texte: string } | null)?.texte ?? "").trim() : "";
        if (!lu) return null;
        e.documents[String(rang)] = lu.slice(0, 6000);
        return e.documents[String(rang)]!;
      },
    );
    if (complet) writeFileSync(join(sortie, "rejeu", `${cas.id}.json`), `${JSON.stringify(e, null, 1)}\n`);
    writeFileSync(join(sortie, "fils", `${cas.id}.txt`), `${filLisible(note)}\n\n--- liste ---\n${note.liste.lignes.map((l) => `${l.designation} · ${l.quantite === null ? "à préciser" : l.texte}`).join("\n")}\n\n--- fautes ---\n${note.fautes.join("\n") || "aucune"}\n`);
    notes.push({ id: cas.id, persona: cas.persona, justesse: note.justesse, guidage: note.guidage, questions: note.questions, appelsIa: note.appelsIa, fautes: note.fautes, complet });
    console.log(`${cas.id} · justesse ${note.justesse} · guidage ${note.guidage} · ${note.appelsIa} appels · ${(depenseMicro / 1e6).toFixed(4)} $${note.fautes.length ? `\n   ${note.fautes.join("\n   ")}` : ""}`);
  }
  writeFileSync(join(sortie, "notes.json"), `${JSON.stringify(notes, null, 1)}\n`);
  writeFileSync(join(sortie, "cout.json"), `${JSON.stringify({ modele, appels, usd: Number((depenseMicro / 1e6).toFixed(4)), plafondUsd: plafond, arreteAuPlafond: arret }, null, 1)}\n`);
  console.log(`Coût du passage : ${(depenseMicro / 1e6).toFixed(4)} $ (${appels} appels, modèle ${modele}).`);
}

await main();

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { ModeleConversation, Replique } from "../application/conversation.service.js";

/**
 * LE CERVEAU PAR FICHIERS (passe « peut-on faire mieux ? », 31 décembre 2026 ; banc seulement, jamais en ligne : `AI_PROVIDER=fake`
 * et `CERVEAU_FICHIERS=<dossier>`). Quand le crédit de l'API est vide, un agent joue le cerveau : chaque appel écrit
 * `<n>.demande.json` (la vraie consigne, le vrai dossier du tour) et attend `<n>.reponse.txt`, lu comme la réponse d'un vrai
 * modèle (gestes structurés compris). `consigne.txt` garde la consigne, une fois. `CERVEAU_MEMOIRE=<dossier>` garde chaque réponse
 * sous l'empreinte de (consigne + dossier du tour) : rejouer le banc après une correction du code ne redemande que ce qui a changé.
 * `CERVEAU_MEMOIRE_SANS_CONSIGNE=1` : la clé est le dossier du tour seul (après une retouche de la consigne, pour éprouver le CODE).
 */
export class ConversationParFichiers implements ModeleConversation {
  readonly provider = "fake";
  readonly model = "cerveau-par-fichiers";
  private n = 0;
  constructor(private readonly dossier: string, private readonly attenteMs = 15 * 60_000) {
    mkdirSync(dossier, { recursive: true });
    // Un serveur relancé sur le même dossier reprend la numérotation après les demandes déjà là (jamais une vieille réponse relue).
    this.n = Math.max(0, ...readdirSync(dossier).map((f) => Number(/^(\d+)(?:-\d+)?\.demande\.json$/.exec(f)?.[1] ?? 0)));
  }

  async repondre(entree: Parameters<ModeleConversation["repondre"]>[0], surTexte: (morceau: string) => void): Promise<Replique> {
    const debut = Date.now();
    this.n += 1;
    // Plusieurs serveurs de banc peuvent partager le même dossier (et les mêmes agents) : le nom porte le processus.
    const nom = `${String(this.n).padStart(4, "0")}-${process.pid}`;
    if (!existsSync(join(this.dossier, "consigne.txt"))) writeFileSync(join(this.dossier, "consigne.txt"), entree.systeme);
    const reponse = join(this.dossier, `${nom}.reponse.txt`);
    const memoire = process.env.CERVEAU_MEMOIRE ? join(process.env.CERVEAU_MEMOIRE, `${createHash("sha256").update(process.env.CERVEAU_MEMOIRE_SANS_CONSIGNE === "1" ? entree.message : `${entree.systeme}\n${entree.message}`).digest("hex").slice(0, 32)}.txt`) : null;
    if (memoire && existsSync(memoire)) {
      surTexte(readFileSync(memoire, "utf8"));
      return { usage: { inputTokens: 0, outputTokens: 0 }, status: "success", durationMs: 1, premierMs: 1, model: this.model };
    }
    // LE REJEU STRICT (passe avant lancement, 1er janvier 2027 : `CERVEAU_REJEU=1`) : le banc rejoue les réponses gardées dans le dépôt,
    // sans agent. Une réponse absente n'attend personne : elle est notée dans `manques.jsonl` et le tour échoue tout de suite.
    if (process.env.CERVEAU_REJEU === "1") {
      appendFileSync(join(this.dossier, "manques.jsonl"), `${JSON.stringify({ phrase: entree.phrase, cle: memoire ? memoire.split("/").pop() : null })}\n`);
      return { usage: { inputTokens: 0, outputTokens: 0 }, status: "timeout", durationMs: 1, premierMs: null, model: this.model };
    }
    writeFileSync(join(this.dossier, `${nom}.demande.json`), JSON.stringify({ phrase: entree.phrase, message: entree.message }, null, 1));
    while (!existsSync(reponse)) {
      if (Date.now() - debut > this.attenteMs) return { usage: { inputTokens: 0, outputTokens: 0 }, status: "timeout", durationMs: Date.now() - debut, premierMs: null, model: this.model };
      await new Promise((ok) => setTimeout(ok, 500));
    }
    await new Promise((ok) => setTimeout(ok, 200));
    const texte = readFileSync(reponse, "utf8");
    if (memoire) {
      mkdirSync(process.env.CERVEAU_MEMOIRE!, { recursive: true });
      writeFileSync(memoire, texte);
    }
    surTexte(texte);
    return { usage: { inputTokens: 0, outputTokens: 0 }, status: "success", durationMs: Date.now() - debut, premierMs: Date.now() - debut, model: this.model };
  }
}

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import type { ReadAttempt } from "./document-reader.js";
import type { LecteurIa, ReadRequest } from "./lecteur-ia.js";

/**
 * LE LECTEUR PAR FICHIERS (passe avant lancement, 1er janvier 2027 ; banc seulement, jamais en ligne : `AI_PROVIDER=fake`,
 * `NODE_ENV=test` et `LECTEUR_FICHIERS=<dossier>`). Le pendant de `conversation-par-fichiers.ts` pour la LECTURE d'un devis, d'une
 * liste ou d'une photo : quand le crédit de l'API est vide, un agent joue le lecteur. Chaque lecture écrit `L<n>.demande.json` (la
 * vraie consigne, le vrai document, le schéma attendu ; les images et le PDF à côté) et attend `L<n>.reponse.txt` (le JSON que
 * rendrait le modèle), relu par le même schéma qu'en ligne. `CERVEAU_MEMOIRE=<dossier>` garde chaque lecture sous l'empreinte du
 * document : le banc se rejoue ensuite sans agent (`CERVEAU_REJEU=1` : une lecture absente échoue tout de suite, notée dans
 * `manques.jsonl`).
 */
export class LecteurParFichiers implements LecteurIa {
  readonly provider = "fake";
  private static n = 0;

  constructor(
    private readonly dossier: string,
    readonly model = "lecteur-par-fichiers",
    private readonly attenteMs = 15 * 60_000,
  ) {
    mkdirSync(dossier, { recursive: true });
    LecteurParFichiers.n = Math.max(LecteurParFichiers.n, ...readdirSync(dossier).map((f) => Number(/^L(\d+)(?:-\d+)?\.demande\.json$/.exec(f)?.[1] ?? 0)));
  }

  async read<S extends z.ZodType>(request: ReadRequest<S>): Promise<ReadAttempt<z.infer<S>>> {
    const debut = Date.now();
    const base = { provider: this.provider, model: this.model, usage: { inputTokens: 0, outputTokens: 0 } };
    const doc = request.document;
    const h = createHash("sha256").update(`${request.tag}\n${request.documentName}\n${doc.numberedText}\n${request.extra ?? ""}\n`);
    if (doc.imagePdf) h.update(doc.imagePdf);
    for (const i of doc.images ?? []) h.update(i.bytes);
    const memoire = process.env.CERVEAU_MEMOIRE ? join(process.env.CERVEAU_MEMOIRE, `lecture-${h.digest("hex").slice(0, 32)}.json`) : null;
    const relire = (texte: string, ms: number): ReadAttempt<z.infer<S>> | null => {
      let json: unknown;
      try {
        json = JSON.parse(texte.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
      } catch {
        return null;
      }
      const lu = request.schema.safeParse(json);
      return lu.success ? { ...base, status: "success", output: lu.data as z.infer<S>, errorCode: null, durationMs: ms } : null;
    };
    if (memoire && existsSync(memoire)) {
      const r = relire(readFileSync(memoire, "utf8"), 1);
      if (r) return r;
    }
    if (process.env.CERVEAU_REJEU === "1") {
      appendFileSync(join(this.dossier, "manques.jsonl"), `${JSON.stringify({ lecture: request.tag, cle: memoire ? memoire.split("/").pop() : null })}\n`);
      return { ...base, status: "provider_error", output: null, errorCode: "pas_d_enregistrement", durationMs: 1 };
    }
    LecteurParFichiers.n += 1;
    const nom = `L${String(LecteurParFichiers.n).padStart(4, "0")}-${process.pid}`;
    const consigne = `consigne-${request.tag.replace(/[^\w.-]/g, "_")}.txt`;
    if (!existsSync(join(this.dossier, consigne))) writeFileSync(join(this.dossier, consigne), request.system);
    const pieces: string[] = [];
    if (doc.imagePdf) {
      writeFileSync(join(this.dossier, `${nom}.pdf`), doc.imagePdf);
      pieces.push(join(this.dossier, `${nom}.pdf`));
    }
    for (const [i, image] of (doc.images ?? []).entries()) {
      const f = join(this.dossier, `${nom}.${i + 1}.${image.mediaType.split("/")[1]}`);
      writeFileSync(f, image.bytes);
      pieces.push(f);
    }
    const demande = { genre: "lecture", tag: request.tag, consigne: join(this.dossier, consigne), nomDuDocument: request.documentName, texteNumerote: doc.numberedText, pagesEnImage: doc.imagePages, pieces, extra: request.extra ?? null, schema: z.toJSONSchema(request.format ?? request.schema, { unrepresentable: "any" }) };
    writeFileSync(join(this.dossier, `${nom}.demande.json`), JSON.stringify(demande, null, 1));
    const reponse = join(this.dossier, `${nom}.reponse.txt`);
    while (!existsSync(reponse)) {
      if (Date.now() - debut > this.attenteMs) return { ...base, status: "timeout", output: null, errorCode: "timeout", durationMs: Date.now() - debut };
      await new Promise((ok) => setTimeout(ok, 500));
    }
    await new Promise((ok) => setTimeout(ok, 200));
    const texte = readFileSync(reponse, "utf8");
    const r = relire(texte, Date.now() - debut);
    if (!r) {
      writeFileSync(join(this.dossier, `${nom}.invalide.txt`), texte);
      return { ...base, status: "invalid_output", output: null, errorCode: "schema", durationMs: Date.now() - debut };
    }
    if (memoire) {
      mkdirSync(process.env.CERVEAU_MEMOIRE!, { recursive: true });
      writeFileSync(memoire, texte);
    }
    request.surTexte?.(texte);
    return r;
  }
}

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ModeleCerveau, TourDuModele } from "../application/cerveau.service.js";

/**
 * LE FAUX COUVREUR SUR LE VRAI SERVEUR (Greg, 29 novembre 2026) : le cerveau joué par un agent, sans la clé de Mobiiz. Le
 * serveur écrit le message du tour dans un dossier et attend : l'agent lit le message, envoie ses appels d'outils (exécutés
 * ici par le vrai code, comme en ligne), puis sa réponse (`scripts/relais-cerveau.mjs`). Jamais en production (`CERVEAU_RELAIS`
 * est refusé quand `NODE_ENV=production`).
 */
export class RelaisCerveau implements ModeleCerveau {
  readonly provider = "relais";
  readonly model = "relais-agent";

  constructor(
    private readonly dossier: string,
    private readonly echeanceMs = 20 * 60_000,
  ) {
    mkdirSync(dossier, { recursive: true });
  }

  async tour(entree: Parameters<ModeleCerveau["tour"]>[0], executer: Parameters<ModeleCerveau["tour"]>[1]): Promise<TourDuModele> {
    const debut = Date.now();
    const cle = (entree.cle ?? "sans-cle").replace(/[^\w-]/g, "_");
    const f = (x: string) => join(this.dossier, `${cle}.${x}.json`);
    for (const x of ["appel", "fin"]) rmSync(f(x), { force: true });
    writeFileSync(f("tour"), JSON.stringify({ message: entree.message, debut }));
    let appels = 0;
    const usage = { inputTokens: 0, outputTokens: 0 };
    try {
      while (Date.now() - debut < this.echeanceMs) {
        if (existsSync(f("fin"))) {
          const { texte } = JSON.parse(readFileSync(f("fin"), "utf8")) as { texte: string };
          return { texte, usage, status: "success", appels, durationMs: Date.now() - debut, model: this.model };
        }
        if (existsSync(f("appel"))) {
          let a: { id: string; nom: string; entree: unknown } | null = null;
          try {
            a = JSON.parse(readFileSync(f("appel"), "utf8")) as { id: string; nom: string; entree: unknown };
          } catch {
            a = null;
          }
          if (a) {
            rmSync(f("appel"), { force: true });
            appels += 1;
            const r = appels > 8 ? { resultat: "REFUSÉ : 8 appels d'outils au plus par message ; réponds maintenant.", erreur: true } : await executer(a.nom, a.entree);
            writeFileSync(f(`resultat-${a.id}`), JSON.stringify(r));
          }
        }
        await new Promise((ok) => setTimeout(ok, 150));
      }
      return { texte: "", usage, status: "timeout", appels, durationMs: Date.now() - debut, model: this.model };
    } finally {
      rmSync(f("tour"), { force: true });
    }
  }
}

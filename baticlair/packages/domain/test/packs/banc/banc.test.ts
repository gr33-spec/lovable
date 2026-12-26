import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { PACKS } from "../../../src/packs/index.js";
import { type CasDeBanc, type Enregistrement, type NoteDeBanc, fautesDuCas, filLisible, jouerLeCas, rejeu } from "./banc.js";

/**
 * LE BANC DES PACKS MÉTIER, REJOUÉ SANS RIEN DÉPENSER. Chaque cas de `cas/<métier>/*.json` est joué avec les réponses de
 * la vraie IA enregistrées dans `rejeu/<id>.json` (une réponse absente : le code lit seul). Cible de Greg : chaque cas à 9
 * ou plus sur les deux notes, zéro ligne fausse, zéro ligne inventée.
 * `BANC=<métier ou id>` ne joue qu'une partie ; `BANC_MODE=code` joue sans aucune réponse d'IA (seule la justesse compte
 * alors : le code seul pose plus de questions) ; `BANC_FIL=1` écrit chaque conversation.
 */
const ici = dirname(fileURLToPath(import.meta.url));
const filtre = process.env.BANC ?? "";
const sansIa = process.env.BANC_MODE === "code";

function lesCas(): CasDeBanc[] {
  const dossier = join(ici, "cas");
  const cas: CasDeBanc[] = [];
  for (const d of readdirSync(dossier, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of readdirSync(join(dossier, d.name)).filter((x) => x.endsWith(".json")).sort()) {
      cas.push(JSON.parse(readFileSync(join(dossier, d.name, f), "utf8")) as CasDeBanc);
    }
  }
  return cas.filter((c) => !filtre || c.id.startsWith(filtre) || c.metiers.includes(filtre) || (filtre === "multi" && c.metiers.length > 1));
}

function enregistrement(id: string): Enregistrement | null {
  const f = join(ici, "rejeu", `${id}.json`);
  return !sansIa && existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Enregistrement) : null;
}

const notes: NoteDeBanc[] = [];
const rejoues = new Set<string>();

describe("banc des packs métier", () => {
  const cas = lesCas();
  it("chaque cas a un identifiant à lui et ne nomme que des ouvrages et des données des packs", () => {
    expect(new Set(cas.map((c) => c.id)).size).toBe(cas.length);
    for (const c of cas) {
      expect(fautesDuCas(c), c.id).toEqual([]);
      for (const m of c.metiers) expect(PACKS.some((p) => p.id === m), `${c.id} : métier ${m}`).toBe(true);
    }
  });

  for (const c of cas) {
    it(`${c.id} · ${c.persona} · ${c.titre}`, async () => {
      const e = enregistrement(c.id);
      if (e) rejoues.add(c.id);
      const n = await jouerLeCas(c, rejeu(e), (_texte, rang) => e?.documents[String(rang)] ?? null);
      notes.push(n);
      if (process.env.BANC_FIL) console.log(`\n===== ${c.id} (justesse ${n.justesse}, guidage ${n.guidage}) =====\n${filLisible(n)}\n--- liste ---\n${n.liste.lignes.map((l) => `${l.designation} · ${l.quantite === null ? "à préciser" : l.texte}`).join("\n")}\n--- fautes ---\n${n.fautes.join("\n") || "aucune"}`);
      const justesse = n.fautes.filter((f) => !f.startsWith("guidage"));
      // La cible se juge avec les réponses de la vraie IA. Un cas pas encore enregistré est joué et noté au tableau, sans
      // faire échouer la suite (`BANC_MODE=code` le juge quand même : c'est le filet du code seul).
      if (rejoues.has(c.id) || sansIa) expect(justesse, `${c.id}\n${filLisible(n)}`).toEqual([]);
      // Le guidage se juge avec les réponses de l'IA : sans enregistrement, le code seul repose ce qu'il n'a pas su lire.
      if (rejoues.has(c.id)) expect(n.guidage, `${c.id} : ${n.fautes.join(" ; ")}`).toBeGreaterThanOrEqual(9);
    });
  }

  afterAll(() => {
    if (filtre || sansIa || notes.length === 0) return;
    const parMetier = new Map<string, NoteDeBanc[]>();
    for (const n of notes) {
      const m = n.metiers.length > 1 ? "multi-métiers" : n.metiers[0]!;
      parMetier.set(m, [...(parMetier.get(m) ?? []), n]);
    }
    const ligne = (m: string, ns: NoteDeBanc[]): string => {
      const moy = (f: (n: NoteDeBanc) => number): string => (ns.reduce((s, n) => s + f(n), 0) / ns.length).toFixed(1).replace(".", ",");
      const ok = ns.filter((n) => n.justesse >= 9 && n.guidage >= 9).length;
      return `| ${m} | ${ns.length} | ${ns.filter((n) => rejoues.has(n.id)).length} | ${moy((n) => n.justesse)} | ${moy((n) => n.guidage)} | ${ok} sur ${ns.length} |`;
    };
    const detail = notes.map((n) => `| ${n.id} | ${n.persona} | ${n.justesse} | ${n.guidage} | ${n.questions} | ${rejoues.has(n.id) ? "IA rejouée" : "code seul"} | ${n.fautes.join(" ; ") || ""} |`);
    const texte = [
      "# Banc d'essai des packs métier",
      "",
      "Écrit par `packages/domain/test/packs/banc/banc.test.ts` à chaque passage. Ne pas modifier à la main.",
      "",
      "| Métier | Cas | Rejoués avec l'IA | Justesse | Guidage | À 9 ou plus sur les deux |",
      "|---|---|---|---|---|---|",
      ...[...parMetier.entries()].map(([m, ns]) => ligne(m, ns)),
      "",
      "| Cas | Artisan | Justesse | Guidage | Questions | Lecture | Fautes |",
      "|---|---|---|---|---|---|---|",
      ...detail,
      "",
    ].join("\n");
    const sortie = join(ici, "..", "..", "..", "..", "..", "docs", "multimetier-banc.md");
    mkdirSync(dirname(sortie), { recursive: true });
    writeFileSync(sortie, texte);
  });
});

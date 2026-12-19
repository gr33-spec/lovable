// « PRIX DE LANCEMENT GARANTI TANT QUE TON ABONNEMENT RESTE ACTIF » (Greg, 19 décembre 2026, paquet 2 de l'audit).
// RÈGLE CHANGÉE : avant, « garanti à vie » (fenêtre Mobiiz Pro, codes fondateurs) et « tant que tu restes abonné ». Ce
// test lit le code du site, du serveur et du domaine (commentaires retirés) et refuse « à vie » près d'un prix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RACINES = ["../src", "../../api/src", "../../../packages/domain/src"].map((r) => new URL(r, import.meta.url).pathname);
const PRIX = /€|prix|\bHT\b|garanti|tarif/i;

function fichiers(d) {
  return readdirSync(d).flatMap((n) => {
    if (n === "generated" || n === "node_modules") return [];
    const p = join(d, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(tsx?|mjs)$/.test(n) ? [p] : [];
  });
}
/** Le code sans ses commentaires (un historique « avant : à vie » n'est pas un texte affiché). */
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

test("« à vie » n'est jamais écrit à côté d'un prix : la garantie dure tant que l'abonnement reste actif", () => {
  const fautes = [];
  for (const racine of RACINES)
    for (const f of fichiers(racine)) {
      const texte = sansCommentaires(readFileSync(f, "utf8"));
      for (const m of texte.matchAll(/à vie/gi)) {
        const autour = texte.slice(Math.max(0, m.index - 100), m.index + 100);
        if (PRIX.test(autour)) fautes.push(`${relative(racine, f)} : …${autour.replace(/\s+/g, " ").trim()}…`);
      }
    }
  assert.deepEqual(fautes, []);
});

test("la phrase de la garantie est la même partout", () => {
  const tarifs = readFileSync(new URL("../../../packages/domain/src/groupe/tarifs.ts", import.meta.url), "utf8");
  assert.match(tarifs, /PHRASE_PRIX_GARANTI = "Ton prix de lancement est garanti tant que ton abonnement reste actif\."/);
});

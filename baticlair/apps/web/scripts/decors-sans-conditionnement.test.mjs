// DÉCORS SANS CONDITIONNEMENT INVENTÉ (Greg, 30 novembre 2026 : « aucun chiffre sans source, même en décor »).
// Ancien supprimé : « 3 couronnes de 100 m » (dessin de la page d'accueil), « couronne de 50 m », « boîte de 100 » et
// « boîtes de 1 000 » (chantier d'exemple). Les quantités d'exemple se disent dans l'unité de base (m, pièces). Restent
// les longueurs de 2 m et de 4 m, écrites dans le référentiel du fondateur (zinc façonné, gouttières, descentes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DECORS = ["../src/components/landing-illustrations.tsx", "../src/lib/exemple.ts"];
const INTERDIT = /\b(couronnes?|bo[iî]tes?|palettes?|bottes?|paquets?|pots?|seaux?|cartons?) de \d/i;

test("les décors et le chantier d'exemple n'écrivent aucun conditionnement chiffré sans source", () => {
  const fautes = [];
  for (const f of DECORS) {
    readFileSync(new URL(f, import.meta.url), "utf8")
      .split("\n")
      .forEach((l, i) => {
        if (INTERDIT.test(l)) fautes.push(`${f}:${i + 1} : ${l.trim()}`);
      });
  }
  assert.deepEqual(fautes, []);
});

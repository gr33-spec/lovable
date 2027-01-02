import assert from "node:assert/strict";
import { test } from "node:test";
import { estUnAccuse, sansLAccuse } from "../src/lib/accuses-voix.ts";

test("le petit mot n'est jamais redit, ni pris pour un oui", () => {
  assert.equal(sansLAccuse("Ok, je note 60 m² d'ardoise."), "Je note 60 m² d'ardoise.");
  assert.equal(sansLAccuse("D'accord. Quelle surface ?"), "Quelle surface ?");
  assert.equal(sansLAccuse("Ok."), "Ok.");
  assert.equal(sansLAccuse("Okoumé, 12 plaques."), "Okoumé, 12 plaques.");
  for (const t of ["Ok.", "OK", "D'accord.", "Mmh, ok.", "Alors…"]) assert.equal(estUnAccuse(t), true, t);
  for (const t of ["Oui", "Ok ajoute tout", "D'accord pour la gouttière"]) assert.equal(estUnAccuse(t), false, t);
});

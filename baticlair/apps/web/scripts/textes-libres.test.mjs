// Un champ de texte libre n'est jamais pris pour un formulaire de connexion (Greg, 25 décembre 2026, iPhone : Safari
// proposait mots de passe, cartes et adresses au-dessus du clavier dans « Modifier l'e-mail »).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const fichiers = (dossier) =>
  readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    return statSync(chemin).isDirectory() ? fichiers(chemin) : chemin.endsWith(".tsx") ? [chemin] : [];
  });

test("chaque champ de texte long porte les réglages du texte libre", () => {
  const oublis = [];
  for (const f of fichiers("src")) {
    const texte = readFileSync(f, "utf8");
    for (const m of texte.matchAll(/<textarea\b/g)) if (!texte.slice(m.index, m.index + 40).includes("{...TEXTE_LIBRE}")) oublis.push(f);
  }
  assert.deepEqual(oublis, []);
});

test("les réglages coupent le remplissage automatique et gardent la correction", () => {
  const lib = readFileSync("src/lib/texte-libre.ts", "utf8");
  assert.match(lib, /autoComplete: "off"/);
  assert.match(lib, /spellCheck: true/);
  assert.match(lib, /autoCorrect: "on"/);
});

test("le champ de l'e-mail au négoce ne se nomme pas « mail » (Safari y voit un identifiant)", () => {
  const s = readFileSync("src/components/send-preview.tsx", "utf8");
  const champ = s.slice(s.indexOf("<textarea"), s.indexOf("/>", s.indexOf("<textarea")));
  assert.doesNotMatch(champ, /id="[^"]*mail|name="[^"]*mail/i);
  assert.doesNotMatch(s, /Enregistrer mon e-mail/);
});

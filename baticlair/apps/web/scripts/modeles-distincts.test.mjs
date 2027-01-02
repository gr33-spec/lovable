// « 10 MODÈLES VRAIMENT DIFFÉRENTS » (Greg, 26 décembre 2026). Les dix modèles de site partagent un seul squelette ; ce
// qui les distingue est écrit dans `site-2026.css`. Ce test refuse que deux modèles redeviennent des jumeaux : chacun des
// quatre modèles refaits (Ligne, Trame, Relief, Perspective) garde SA police de titres, et aucun modèle n'a le même
// couple « police de titres + fond » qu'un autre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/components/page-entreprise/site-2026.css", import.meta.url), "utf8");
const tsx = readFileSync(new URL("../src/components/page-entreprise/site-2026.tsx", import.meta.url), "utf8");
const MODELES = ["atelier", "horizon", "heritage", "ancrage", "impact", "matiere", "ligne", "trame", "relief", "perspective"];

/** Les variables du bloc principal d'un modèle : `.pe26[data-modele="x"] { … }`. */
function variables(modele) {
  const bloc = css.match(new RegExp(`\\.pe26\\[data-modele="${modele}"\\] \\{([^}]*)\\}`));
  assert.ok(bloc, `le modèle ${modele} a son bloc de variables`);
  const lire = (nom) => bloc[1].match(new RegExp(`${nom}:\\s*([^;]+);`))?.[1].trim() ?? "(socle)";
  return { titre: lire("--f-titre"), fond: lire("--fond") };
}

test("les dix modèles existent dans le squelette et dans les styles", () => {
  for (const m of MODELES) {
    assert.match(tsx, new RegExp(`\\b${m}:`), `polices de ${m}`);
    variables(m);
  }
});

test("Ligne, Trame, Relief et Perspective ont chacun une police de titres que nul autre modèle n'utilise", () => {
  const titres = Object.fromEntries(MODELES.map((m) => [m, variables(m).titre]));
  for (const m of ["ligne", "trame", "relief", "perspective"]) {
    const jumeaux = MODELES.filter((x) => x !== m && titres[x] === titres[m]);
    assert.deepEqual(jumeaux, [], `${m} partage sa police de titres avec ${jumeaux.join(", ")}`);
  }
});

test("aucun modèle n'a le même couple police de titres + fond qu'un autre", () => {
  const vus = new Map();
  for (const m of MODELES) {
    const { titre, fond } = variables(m);
    const cle = `${titre} | ${fond}`;
    assert.ok(!vus.has(cle), `${m} et ${vus.get(cle)} ont la même police de titres et le même fond`);
    vus.set(cle, m);
  }
});

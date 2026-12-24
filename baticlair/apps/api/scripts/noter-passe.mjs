// LA NOTE D'UN CAS DE LA PASSE DE LANCEMENT (Greg, 24 décembre 2026), par le code seul :
//   node scripts/noter-passe.mjs <dossier du banc> [test/passe-lancement/attendus.json]
// Chaque cas part de 10 : une ligne attendue absente, une ligne fausse (quantité hors tolérance), une ligne inventée, une
// question de trop, interdite ou répétée, une phrase sans réponse ou un blocage retirent des points. « Fausse au négoce » :
// une ligne prête (verte) à la quantité fausse, ou inventée ; c'est ce qui ne doit jamais arriver.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dossier, attendus = "test/passe-lancement/attendus.json"] = process.argv.slice(2);
const tous = JSON.parse(readFileSync(attendus, "utf8"));
const lire = (f) => (existsSync(join(dossier, f)) ? JSON.parse(readFileSync(join(dossier, f), "utf8")) : null);
const nombre = (t) => {
  const m = /(\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)/.exec(String(t ?? ""));
  return m ? Number(m[1].replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")) : null;
};
const re = (x) => new RegExp(x, "i");
const resultats = [];
for (const [id, a] of Object.entries(tous)) {
  const mesure = lire(`${id}.mesure.json`);
  if (!mesure) continue;
  const fin = lire(`${id}.fin.json`);
  const defauts = [];
  let note = 10;
  let fausse = 0;
  const oter = (n, t) => ((note -= n), defauts.push(`-${n} ${t}`));
  if (mesure.erreur || !fin) oter(10, `blocage : ${(mesure.erreur ?? "pas d'écran").slice(0, 160)}`);
  else {
    // Ce qui part au négoce (prêt) et ce qui reste à préciser.
    const pretes = (fin.lignes ?? []).map((l) => ({ nom: l.libelle, q: l.texte, pret: !(l.a_confirmer || l.a_verifier) }));
    const attente = (fin.a_chiffrer ?? []).map((l) => ({ nom: l.libelle, q: l.mesure, pret: false }));
    const lignes = [...pretes, ...attente].map((l) => ({ ...l, texte: `${l.nom} · ${l.q ?? "sans quantité"}` }));
    const prises = new Set();
    for (const e of a.attendu) {
      const i = lignes.findIndex((l, k) => !prises.has(k) && re(e.motif).test(l.nom));
      const ou = i >= 0 ? i : lignes.findIndex((l) => re(e.motif).test(l.nom));
      if (ou < 0) {
        oter(2, `absente : ${e.article} (${e.quantite} ${e.unite})`);
        continue;
      }
      prises.add(ou);
      const l = lignes[ou];
      if (e.quantite === null || e.quantite === undefined) continue;
      const q = nombre(l.q);
      const tolerance = Math.max((e.quantite * (e.tolerance_pct ?? 0)) / 100, 0.01);
      // Une petite quantité attendue en pièces sort en boîtes entières (« 1 boîte de 500 » pour 18 crochets) : juste.
      const boite = /^\s*(\d+)\s+boîtes?\s+de\s+(\d[\d\s\u00a0\u202f]*)/i.exec(l.q ?? "");
      if (boite && !/bo[iî]te/i.test(e.unite ?? "")) {
        const c = Number(boite[2].replace(/\D/g, ""));
        if (Number(boite[1]) === Math.ceil((e.quantite * (1 - (e.tolerance_pct ?? 0) / 100)) / c) || Number(boite[1]) === Math.ceil((e.quantite * (1 + (e.tolerance_pct ?? 0) / 100)) / c)) continue;
      }
      if (q === null) oter(1, `à préciser : ${l.texte} (attendu ${e.quantite} ${e.unite})`);
      else if (Math.abs(q - e.quantite) > tolerance) {
        oter(2, `quantité : ${l.texte} (attendu ${e.quantite} ${e.unite})`);
        if (l.pret) fausse++;
      }
    }
    // Un trou dans le nom (« Feuilles zinc 2 × 1 m, mm », « dév. ? ») : le négoce ne peut pas le chiffrer.
    for (const l of lignes) if (/(?:^|[,\s])(?:mm|cm)\b/.test(l.nom.replace(/\d\s*(?:mm|cm)\b/g, "")) || /\?/.test(l.nom)) {
      oter(2, `nom incomplet : ${l.texte}`);
      if (l.pret) fausse++;
    }
    for (const x of a.interdits ?? [])
      for (const l of lignes)
        if (re(x).test(l.nom)) {
          oter(2, `inventée ou fausse : ${l.texte}`);
          if (l.pret) fausse++;
        }
    // En plus : tolérée (`admis`) ; sinon une ligne que l'artisan n'a pas demandée.
    const enPlus = lignes.filter((l, k) => !prises.has(k) && !(a.admis ?? []).some((x) => re(typeof x === "string" ? x : x.motif).test(l.nom)) && !(a.interdits ?? []).some((x) => re(x).test(l.nom)));
    if (enPlus.length) oter(Math.min(3, enPlus.length), `pas demandée(s) : ${enPlus.map((l) => l.texte).join(" | ")}`);
    const posees = mesure.posees ?? [];
    if (posees.length > (a.questions_max ?? 4)) oter(1, `${posees.length} questions (${a.questions_max} au plus)`);
    const vues = new Set();
    for (const q of posees) {
      if (vues.has(q.id) || vues.has(q.texte)) oter(2, `question répétée : ${q.texte}`);
      vues.add(q.id).add(q.texte);
      if ((a.questions_interdites ?? []).some((x) => re(x).test(q.texte))) oter(1, `question inutile : ${q.texte}`);
    }
    if ((fin.questions ?? []).length && fin.phase !== "liste" && !(fin.lignes ?? []).length) oter(3, "pas de liste");
  }
  resultats.push({ id, titre: a.titre, note: Math.max(0, note), fausse, questions: (mesure.posees ?? []).map((q) => `${q.texte} → ${q.reponse}`), defauts });
}
const moyenne = resultats.reduce((s, r) => s + r.note, 0) / (resultats.length || 1);
writeFileSync(join(dossier, "notes.json"), JSON.stringify({ moyenne, resultats }, null, 1));
for (const r of resultats) console.log(`${r.id} ${r.note}/10${r.fausse ? ` FAUSSE×${r.fausse}` : ""} · ${r.titre}\n${[...r.defauts, ...(r.questions.length ? [`  questions : ${r.questions.join(" ; ")}`] : [])].map((d) => `    ${d}`).join("\n")}`);
console.log(`\nMOYENNE ${moyenne.toFixed(2)} sur ${resultats.length} cas · sous 7 : ${resultats.filter((r) => r.note < 7).map((r) => r.id).join(", ") || "aucun"} · lignes fausses prêtes : ${resultats.reduce((s, r) => s + r.fausse, 0)}`);

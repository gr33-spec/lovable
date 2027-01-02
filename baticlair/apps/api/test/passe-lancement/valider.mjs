// CONTRÔLE À SEC DES CAS DE LA PASSE (Greg, 24 décembre 2026), sans serveur ni IA, avant de dépenser un centime :
//   node test/passe-lancement/valider.mjs test/passe-lancement
// chaque scénario est un JSON à son nom, a son attendu, des expressions qui se lisent, des étapes connues, ses pièces
// jointes sur le disque, et huit phrases au plus.
import process from "node:process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
const D = process.argv[2];
const att = JSON.parse(readFileSync(join(D, "attendus.json"), "utf8"));
let fautes = 0;
const dire = (t) => process.stdout.write(`${t}\n`);
const faute = (t) => (fautes++, dire(`FAUTE ${t}`));
const re = (x, ou) => { try { new RegExp(x, "i"); } catch (e) { faute(`${ou} : ${x} (${e.message})`); } };
const fichiers = readdirSync(join(D, "scenarios")).filter((f) => f.endsWith(".json"));
const TYPES = ["dire", "repondre", "piece", "corriger", "ajouter", "fiche", "quitter", "verifier"];
for (const f of fichiers) {
  const chemin = join(D, "scenarios", f);
  const s = JSON.parse(readFileSync(chemin, "utf8"));
  if (`${s.id}.json` !== f) faute(`${f} : id ${s.id}`);
  const a = att[s.id];
  if (!a) { faute(`${s.id} : pas d'attendu`); continue; }
  for (const r of s.reponses ?? []) re(r.si, `${s.id} réponse`);
  for (const e of a.attendu) re(e.motif, `${s.id} attendu`);
  for (const k of ["interdits", "admis", "questions_interdites"]) for (const x of a[k] ?? []) re(typeof x === "string" ? x : x.motif, `${s.id} ${k}`);
  if (s.pdf && !existsSync(resolve(dirname(chemin), s.pdf))) faute(`${s.id} : pdf absent ${s.pdf}`);
  let phrases = (s.phrases ?? []).length;
  for (const [i, e] of (s.etapes ?? []).entries()) {
    const t = TYPES.filter((k) => e[k] !== undefined);
    if (t.length !== 1) faute(`${s.id} étape ${i + 1} : ${JSON.stringify(e).slice(0, 80)}`);
    if (e.dire !== undefined) phrases++;
    if (e.canal && !/^(voix|texte)$/.test(e.canal)) faute(`${s.id} étape ${i + 1} : canal ${e.canal}`);
    for (const r of e.repondre ?? []) re(r.si, `${s.id} étape ${i + 1}`);
    if (e.piece && !existsSync(resolve(dirname(chemin), e.piece))) faute(`${s.id} : pièce absente ${e.piece}`);
    if (e.corriger) re(e.corriger.ligne, `${s.id} étape ${i + 1}`);
    if (e.fiche) re(e.fiche.cle, `${s.id} étape ${i + 1}`);
    for (const v of e.verifier?.lignes ?? []) re(v.motif, `${s.id} étape ${i + 1}`);
    for (const x of e.verifier?.absents ?? []) re(x, `${s.id} étape ${i + 1}`);
  }
  if (s.etapes && phrases > (s.tours_max ?? 8)) faute(`${s.id} : ${phrases} phrases écrites (8 au plus)`);
}
for (const id of Object.keys(att)) if (!fichiers.includes(`${id}.json`)) faute(`${id} : attendu sans scénario`);
dire(`${fichiers.length} scénarios, ${Object.keys(att).length} attendus, ${fichiers.filter((f) => /^[LA]/.test(f)).length} nouveaux, ${fautes} faute(s)`);
process.exit(fautes ? 1 : 0);

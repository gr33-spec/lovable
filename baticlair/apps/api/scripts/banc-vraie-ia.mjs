// LE BANC À LA VRAIE IA, SANS AGENT (Greg, 11 décembre 2026) : un pilote joue le couvreur (phrases écrites d'avance,
// questions de l'écran réglées par des règles simples) contre le serveur ; le serveur, lui, appelle la vraie IA (cerveau,
// fiche chantier, lecture). Lancé seulement à la main, par le workflow « Vraie lecture » (entrée « banc »).
//   node scripts/banc-vraie-ia.mjs <dossier> <api> <scenario.json>…
// scenario : { id, metier? (roofing par défaut), depart? (lecture enregistrée, chemin depuis ce dossier), entete? (en-tête du devis), commune, phrases: [{ texte, pendant? }], reponses: [{ si, valeur }] }
import { execFileSync } from "node:child_process";
import { readFileSync, appendFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));
const [dossier, api, ...fichiers] = process.argv.slice(2);
mkdirSync(dossier, { recursive: true });

for (const fichier of fichiers) {
  const s = JSON.parse(readFileSync(fichier, "utf8"));
  const debutScenario = Date.now();
  let questionsPosees = 0;
  const posees = [];
  try {
  const journal = join(dossier, `${s.id}.journal.txt`);
  const log = (t) => appendFileSync(journal, `${t}\n`);
  const cli = (...a) => {
    const out = execFileSync(process.execPath, [join(ICI, "couvreur-api.mjs"), dossier, api, ...a], { encoding: "utf8", timeout: 20 * 60_000, env: { ...process.env, BANC_METIER: s.metier ?? "roofing", ...(s.genre ? { BANC_COMPTE: s.id } : {}) } });
    log(`$ ${a.join(" ")}\n${out}`);
    return out;
  };
  const choisir = (texte, id, boutons) => {
    for (const r of s.reponses ?? []) if (new RegExp(r.si, "i").test(`${id} ${texte}`)) return r.valeur;
    return boutons[0] ?? "null";
  };
  // Le message part en arrière-plan : on attend que Mobiiz ait répondu avant de lire l'écran.
  const attendre = () => {
    for (let i = 0; i < 240; i++) {
      const e = cli("ecran", s.id);
      if (!/Mobiiz réfléchit/.test(e)) return e;
      execFileSync("sleep", ["5"]);
    }
    return cli("ecran", s.id);
  };
  const regler = () => {
    let dejaCalcule = 0;
    const sansReponse = new Set();
    for (let i = 0; i < 30; i++) {
      const e = attendre();
      const q = /QUESTION À L'ÉCRAN \(\d+ en tout\) : \[([^\]]+)\] (.*)\n\s+boutons : (.*)/.exec(e);
      // Une question laissée sans réponse (« Je ne sais pas ») reste sur sa ligne (§51.6) : on ne la repose pas.
      if (q && !(sansReponse.has(q[1]) && /ÉTAPE : resultat/.test(e))) {
        const boutons = [...q[3].matchAll(/(\S+)=« /g)].map((m) => m[1]);
        const v = choisir(q[2], q[1], boutons);
        if (v === "null") sansReponse.add(q[1]);
        questionsPosees++;
        posees.push({ id: q[1], texte: q[2], reponse: v });
        cli("toucher", s.id, q[1], v);
        continue;
      }
      const l = /DERNIÈRE QUESTION À L'ÉCRAN \(livraison\) : \[([^\]]+)\]/.exec(e);
      if (l) {
        questionsPosees++;
        cli("toucher", s.id, l[1], s.commune);
        continue;
      }
      if ((/Plus de question : « calculer »/.test(e) || /ÉTAPE : questions/.test(e)) && dejaCalcule++ < 2) {
        cli("calculer", s.id, s.suggestions ?? "aucune");
        continue;
      }
      return e;
    }
    return attendre();
  };
  writeFileSync(journal, "");
  // L'en-tête du vrai devis (« Chantier : 51100 Reims ») : le banc l'envoie comme le PDF le donne (Greg, 12 décembre 2026).
  if (s.pdf) cli("nouveau-pdf", s.id, resolve(dirname(fichier), s.pdf));
  else if (s.depart) cli("nouveau", s.id, resolve(dirname(fichier), s.depart), ...(s.entete ? [s.entete] : []));
  else if (s.lignes && s.genre !== "main") cli("nouveau-lignes", s.id, JSON.stringify({ lignes: s.lignes, entete: s.entete, lecture: s.lecture }));
  else if (s.genre === "main") cli("nouveau-lignes", s.id, JSON.stringify({ lignes: s.lignes, ajouts: s.ajouts }));
  else cli("nouveau", s.id);
  // En CI (BANC_DUMP=1) : la lecture d'origine, avant toute correction (une correction la réécrit).
  if (s.depart && process.env.BANC_DUMP && process.env.DATABASE_URL) {
    try {
      const sortie = execFileSync("psql", [process.env.DATABASE_URL, "-At", "-c", "select lecture::text from takeoff where lecture is not null order by \"createdAt\" desc limit 1"], { encoding: "utf8" });
      writeFileSync(join(dossier, `${s.id}.lecture-initiale.json`), sortie);
    } catch (e) {
      log(`lecture initiale : ${e.message}`);
    }
  }
  if (s.depart || s.pdf || s.lignes) regler();
  // `pendant` (Greg, 13 décembre 2026) : la phrase suivante part PENDANT les questions, avant d'y répondre (un changement
  // d'avis en cours de route) ; les autres partent une fois la liste faite.
  (s.phrases ?? []).forEach((p, i) => {
    cli(i === 0 && s.propre ? "dire-propre" : "dire", s.id, i === 0 && s.propre ? s.propre : p.texte);
    if (s.phrases[i + 1]?.pendant) attendre();
    else regler();
  });
  cli("termine", s.id);
  writeFileSync(join(dossier, `${s.id}.fin.txt`), cli("fin", s.id));
  writeFileSync(join(dossier, `${s.id}.mesure.json`), JSON.stringify({ duree_ms: Date.now() - debutScenario, questions: questionsPosees, posees }));
  process.stdout.write(`${s.id} : fini\n`);
  } catch (e) {
    // Recette : un chantier en échec (budget atteint, lecture refusée) est noté, les suivants continuent.
    writeFileSync(join(dossier, `${s.id}.mesure.json`), JSON.stringify({ duree_ms: Date.now() - debutScenario, questions: questionsPosees, erreur: String(e.message ?? e).slice(0, 600) }));
    process.stdout.write(`${s.id} : ÉCHEC ${String(e.message ?? e).slice(0, 200)}\n`);
  }
}

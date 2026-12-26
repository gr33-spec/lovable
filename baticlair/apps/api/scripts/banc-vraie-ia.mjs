// LE BANC À LA VRAIE IA, SANS AGENT (Greg, 11 décembre 2026) : un pilote joue le couvreur (phrases écrites d'avance,
// questions de l'écran réglées par des règles simples) contre le serveur ; le serveur, lui, appelle la vraie IA (cerveau,
// fiche chantier, lecture). Lancé seulement à la main, par le workflow « Vraie lecture » (entrée « banc »).
//   node scripts/banc-vraie-ia.mjs <dossier> <api> <scenario.json>…
// scenario : { id, metier? (roofing par défaut), depart? (lecture enregistrée, chemin depuis ce dossier), entete? (en-tête du devis), commune, phrases: [{ texte, pendant? }], reponses: [{ si, valeur }] }
//
// PASSE 2 (Greg, 24 décembre 2026) : `etapes`, la discussion d'un chantier pas à pas, dans l'ordre (les scénarios sans
// `etapes` se jouent comme avant). Une étape est l'un de :
//   { dire: "…", canal?: "voix"|"texte", pendant?: true }   une phrase ; `pendant` : la suite part sans répondre aux questions
//   { repondre: [{ si, valeur | dire | suite: [{ valeur | dire }, …] }] }   de nouvelles règles de réponse, puis on répond
//   { piece: "chemin.pdf|jpg" }                              une photo ou un devis ajouté dans la même discussion
//   { corriger: { ligne: "<regex>", quantite?, unite?, designation?, retirer?, provisoire? } }   un geste à la main sur la liste
//   { ajouter: { libelle, quantite, unite, provisoire? } }   « Ajouter un article »
//   { fiche: { cle: "<regex sur le libellé du champ>", valeur } }   un champ de la fiche chantier
//   { quitter: true }                                        fermer l'appli, rouvrir le chantier le lendemain
//   { verifier: { lignes: [{ motif, quantite?, tolerance_pct? }], absents: ["<regex>"], sansDoublon: true } }
// Une règle répond aux questions de l'écran (« <id> <texte> ») ET aux questions que Mobiiz pose en clair dans la discussion
// (« mobiiz <message> <boutons> ») : `valeur` touche un bouton (ou tape un chiffre), `dire` répond en toutes lettres par la
// barre (« je sais pas, à peu près 10 m ») ; les deux ensemble : le bouton à l'écran, les mots dans la discussion ; `suite`
// change de réponse à chaque fois que la question revient. `sinon` (du
// scénario, { dire }) : ce que l'artisan répond à une question de la discussion quand aucune règle ne va. `tours_max` (8) : le nombre de phrases de l'artisan, au plus.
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
  // Passe 2 : la discussion dans l'ordre (ce que dit Mobiiz, ce que répond l'artisan), les vérifications en route, ce qui
  // n'a pas pu être joué (route pas encore livrée).
  const tours = [];
  const verifs = [];
  const nonJoue = [];
  const libre = Array.isArray(s.etapes);
  let regles = [...(s.reponses ?? [])];
  let canal = s.canal ?? null;
  let frais = false;
  let phrasesDites = 0;
  const toursMax = s.tours_max ?? 8;
  const fois = new Map();
  const vuesLibres = new Map();
  try {
  const journal = join(dossier, `${s.id}.journal.txt`);
  const log = (t) => appendFileSync(journal, `${t}\n`);
  const cli = (...a) => {
    const out = execFileSync(process.execPath, [join(ICI, "couvreur-api.mjs"), dossier, api, ...a], { encoding: "utf8", timeout: 20 * 60_000, env: { ...process.env, BANC_METIER: s.metier ?? "roofing", BANC_CANAL: canal ?? "", ...(s.genre ? { BANC_COMPTE: s.id } : {}) } });
    log(`$ ${a.join(" ")}\n${out}`);
    if (/^ROUTE ABSENTE : (.*)$/m.test(out)) nonJoue.push({ commande: a[0], raison: /^ROUTE ABSENTE : (.*)$/m.exec(out)[1] });
    return out;
  };
  const choisir = (texte, id, boutons) => {
    for (const r of s.reponses ?? []) if (new RegExp(r.si, "i").test(`${id} ${texte}`)) return r.valeur;
    return boutons[0] ?? "null";
  };
  // Passe 2 : la règle qui va à cette question, et sa réponse de cette fois-ci (`suite`).
  const reponseDe = (sujet) => {
    const r = regles.find((x) => new RegExp(x.si, "i").test(sujet)) ?? (s.sinon && sujet.startsWith("mobiiz ") ? { si: "sinon", ...s.sinon } : null);
    if (!r) return null;
    const n = fois.get(r) ?? 0;
    fois.set(r, n + 1);
    const c = r.suite ? r.suite[Math.min(n, r.suite.length - 1)] : r;
    // `valeur` se touche à l'écran, `dire` se dit ; les deux : le bouton à l'écran, les mots dans la discussion.
    if (sujet.startsWith("mobiiz ")) return { dire: String(c.dire ?? c.valeur) };
    return c.valeur !== undefined ? { valeur: String(c.valeur) } : { dire: String(c.dire) };
  };
  const dire = (texte, propre) => {
    phrasesDites++;
    frais = true;
    tours.push({ de: "artisan", type: "dire", texte, ...(canal ? { canal } : {}) });
    cli(propre ? "dire-propre" : "dire", s.id, texte);
  };
  // Ce que Mobiiz vient de dire dans la discussion (pas une question de l'écran) : son message et ses boutons.
  const messageDe = (e) => {
    const m = /^MOBIIZ : ([\s\S]*?)\n(?:BOUTONS DE MOBIIZ|ÉTAPE) /m.exec(e);
    const b = /^BOUTONS DE MOBIIZ : (.*) \(touche-les/m.exec(e);
    const texte = m ? m[1].trim() : "";
    return { texte: texte === "(rien)" ? "" : texte, boutons: b ? [...b[1].matchAll(/« ([^»]*) »/g)].map((x) => x[1]) : [] };
  };
  // Une formule de fin (« Autre chose ? ») n'attend pas de réponse : ce n'est pas une question de guidage.
  const POLITESSE = /^(?:[^?]*[.!…]\s*)?(?:autre chose|c'est tout|c'est bon pour toi|on continue|tu veux (?:ajouter|changer|modifier) (?:autre chose|quelque chose)|je (?:peux )?(?:t'aider|faire) (?:à |pour )?autre chose)[^?]*\?\s*$/i;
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
      // PASSE 2 : Mobiiz vient de répondre dans la discussion. S'il pose une question en clair (« ? » ou des boutons),
      // l'artisan du scénario y répond comme il parlerait ; trois fois la même question : il ne répond plus (blocage noté).
      if (libre && frais) {
        frais = false;
        const m = messageDe(e);
        if (m.texte) {
          const question = (/\?/.test(m.texte) || m.boutons.length > 0) && !POLITESSE.test(m.texte);
          tours.push({ de: "mobiiz", type: "discussion", texte: m.texte, boutons: m.boutons, question });
          if (question) {
            const cle = m.texte.toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, " ").trim();
            vuesLibres.set(cle, (vuesLibres.get(cle) ?? 0) + 1);
            const r = vuesLibres.get(cle) >= 3 || phrasesDites >= toursMax ? null : reponseDe(`mobiiz ${m.texte} ${m.boutons.join(" ")}`);
            questionsPosees++;
            posees.push({ id: "discussion", texte: m.texte, boutons: m.boutons, libre: true, reponse: r ? (r.dire ?? r.valeur) : null });
            if (r) {
              dire(r.dire ?? r.valeur);
              continue;
            }
          }
        }
      }
      const q = /QUESTION À L'ÉCRAN \(\d+ en tout\) : \[([^\]]+)\] (.*)\n\s+boutons : (.*)/.exec(e);
      // Une question laissée sans réponse (« Je ne sais pas ») reste sur sa ligne (§51.6) : on ne la repose pas.
      if (q && !(sansReponse.has(q[1]) && /ÉTAPE : resultat/.test(e))) {
        const boutons = [...q[3].matchAll(/(\S+)=« /g)].map((m) => m[1]);
        if (libre) {
          const libelles = [...q[3].matchAll(/\S+=« ([^»]*) »/g)].map((m) => m[1]);
          // Une question que le scénario n'a pas prévue : l'artisan ne devine pas, il touche « Je ne sais pas » quand le
          // bouton existe (jamais le premier bouton venu : un format d'ardoise pris au hasard fausserait la liste).
          const r = reponseDe(`${q[1]} ${q[2]}`) ?? { valeur: /null = « Je ne sais pas »/.test(q[3]) ? "null" : (boutons[0] ?? "null") };
          // Une réponse en toutes lettres part par la barre, la question reste à l'écran ; passé le nombre de phrases
          // permis, l'artisan touche « Je ne sais pas ».
          const parle = r.dire !== undefined && phrasesDites < toursMax;
          const v = parle ? r.dire : r.dire !== undefined ? "null" : r.valeur;
          questionsPosees++;
          posees.push({ id: q[1], texte: q[2], boutons: libelles, reponse: v, ...(parle ? { parle: true } : {}) });
          tours.push({ de: "mobiiz", type: "ecran", id: q[1], texte: q[2], boutons: libelles, question: true });
          if (parle) dire(v);
          else {
            if (v === "null") sansReponse.add(q[1]);
            tours.push({ de: "artisan", type: "toucher", texte: v === "null" ? "Je ne sais pas" : v });
            cli("toucher", s.id, q[1], v);
          }
          continue;
        }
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
    if (libre) dire(i === 0 && s.propre ? s.propre : p.texte, i === 0 && Boolean(s.propre));
    else cli(i === 0 && s.propre ? "dire-propre" : "dire", s.id, i === 0 && s.propre ? s.propre : p.texte);
    if (s.phrases[i + 1]?.pendant) attendre();
    else regler();
  });
  // PASSE 2 : les étapes de la discussion, dans l'ordre.
  const liste = () => JSON.parse(cli("lignes", s.id).trim().split("\n").pop());
  const nombre = (t) => {
    const m = /(\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)/.exec(String(t ?? ""));
    return m ? Number(m[1].replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")) : null;
  };
  (s.etapes ?? []).forEach((e, n) => {
    if (e.dire !== undefined) {
      if (e.canal) canal = e.canal;
      if (phrasesDites >= toursMax) return void nonJoue.push({ commande: "dire", raison: `plus de ${toursMax} phrases : « ${e.dire} » n'est pas partie` });
      dire(e.dire);
      if (e.pendant) attendre();
      else regler();
    } else if (e.repondre) {
      regles = [...e.repondre, ...regles];
      regler();
    } else if (e.piece) {
      tours.push({ de: "artisan", type: "piece", texte: e.piece.split("/").pop() });
      const out = cli("piece", s.id, resolve(dirname(fichier), e.piece));
      if (/^PIÈCE ENVOYÉE/m.test(out)) {
        frais = true;
        regler();
      } else if (!/^ROUTE ABSENTE/m.test(out)) nonJoue.push({ commande: "piece", raison: out.split("\n")[0] });
    } else if (e.corriger || e.ajouter) {
      const c = e.corriger ?? e.ajouter;
      tours.push({ de: "artisan", type: e.corriger ? "corriger" : "ajouter", texte: JSON.stringify(c) });
      const out = cli(e.corriger ? "corriger" : "ajouter", s.id, JSON.stringify(c));
      if (/^(REFUSÉ|LIGNE INTROUVABLE)/m.test(out)) nonJoue.push({ commande: e.corriger ? "corriger" : "ajouter", raison: /^(?:REFUSÉ|LIGNE INTROUVABLE).*$/m.exec(out)[0].slice(0, 200) });
      regler();
    } else if (e.fiche) {
      tours.push({ de: "artisan", type: "fiche", texte: JSON.stringify(e.fiche) });
      const out = cli("fiche", s.id, JSON.stringify(e.fiche));
      if (/^(REFUSÉ|CHAMP INTROUVABLE)/m.test(out)) nonJoue.push({ commande: "fiche", raison: /^(?:REFUSÉ|CHAMP INTROUVABLE).*$/m.exec(out)[0].slice(0, 200) });
      if (/^FICHE MODIFIÉE/m.test(out)) regler();
    } else if (e.quitter) {
      tours.push({ de: "artisan", type: "quitter", texte: "ferme l'appli, revient le lendemain" });
      cli("quitter", s.id);
      frais = false;
    } else if (e.verifier) {
      const { lignes } = liste();
      const defauts = [];
      for (const v of e.verifier.lignes ?? []) {
        const l = lignes.find((x) => new RegExp(v.motif, "i").test(x.libelle));
        if (!l) defauts.push(`absente : ${v.motif}`);
        else if (v.quantite !== undefined && Math.abs((nombre(l.texte) ?? NaN) - v.quantite) > Math.max((v.quantite * (v.tolerance_pct ?? 0)) / 100, 0.01)) defauts.push(`quantité : ${l.libelle} · ${l.texte} (attendu ${v.quantite})`);
      }
      for (const x of e.verifier.absents ?? []) for (const l of lignes) if (new RegExp(x, "i").test(l.libelle)) defauts.push(`encore là : ${l.libelle} · ${l.texte}`);
      if (e.verifier.sansDoublon) {
        const vues = new Set();
        for (const l of lignes) {
          const cle = `${l.libelle} · ${l.unite ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
          if (vues.has(cle)) defauts.push(`doublon : ${l.libelle}`);
          vues.add(cle);
        }
      }
      verifs.push({ etape: n + 1, ok: defauts.length === 0, defauts, lignes: lignes.map((l) => `${l.libelle} · ${l.texte}`) });
      log(`# vérification de l'étape ${n + 1} : ${defauts.length ? defauts.join(" | ") : "bon"}`);
    } else throw new Error(`étape ${n + 1} inconnue : ${JSON.stringify(e).slice(0, 120)}`);
  });
  cli("termine", s.id);
  writeFileSync(join(dossier, `${s.id}.fin.txt`), cli("fin", s.id));
  writeFileSync(join(dossier, `${s.id}.mesure.json`), JSON.stringify({ duree_ms: Date.now() - debutScenario, questions: questionsPosees, posees, ...(libre ? { etapes: s.etapes.length, phrases: phrasesDites, tours, verifs, nonJoue } : {}) }));
  process.stdout.write(`${s.id} : fini\n`);
  } catch (e) {
    // Recette : un chantier en échec (budget atteint, lecture refusée) est noté, les suivants continuent.
    writeFileSync(join(dossier, `${s.id}.mesure.json`), JSON.stringify({ duree_ms: Date.now() - debutScenario, questions: questionsPosees, ...(libre ? { posees, tours, verifs, nonJoue } : {}), erreur: String(e.message ?? e).slice(0, 600) }));
    process.stdout.write(`${s.id} : ÉCHEC ${String(e.message ?? e).slice(0, 200)}\n`);
  }
}

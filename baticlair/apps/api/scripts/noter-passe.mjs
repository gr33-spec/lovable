// LA NOTE D'UN CAS DE LA PASSE DE LANCEMENT (Greg, 24 décembre 2026), par le code seul :
//   node scripts/noter-passe.mjs <dossier du banc> [test/passe-lancement/attendus.json]
// Chaque cas part de 10 : une ligne attendue absente, une ligne fausse (quantité hors tolérance), une ligne inventée, une
// question de trop, interdite ou répétée, une phrase sans réponse ou un blocage retirent des points. « Fausse au négoce » :
// une ligne prête (verte) à la quantité fausse, ou inventée ; c'est ce qui ne doit jamais arriver.
//
// PASSE 2 (Greg, 24 décembre 2026), DEUX NOTES PAR CAS, en plus de la note d'avant (`note`, gardée telle quelle pour comparer) :
// - `justesse` (0 à 10) : la liste seule (lignes absentes, fausses, inventées, pas demandées), plus les contrôles de la
//   discussion : doublon après un ajout (-2), geste à la main écrasé (-3), vérification en route manquée (-1), liste
//   différente au retour le lendemain (-3).
// - `guidage` (0 à 10) : les questions. Trop de questions (-1 par question au-delà de `questions_max`, 3 au plus) ; une
//   question dont la réponse était déjà donnée (`questions_interdites`, -1) ; la même question reposée (-2), sauf une fois
//   après une réponse à côté ; trois fois la même = blocage (-4) ; deux questions dans le même message (-1) ; une question de
//   plus de 140 caractères (-0,5) ; un choix fermé (« … ou … ? ») sans boutons (-0,5) ; une réponse à côté laissée sans un
//   mot de Mobiiz (-1). Pas arrivé au bout (pas de liste calculée) : le guidage est plafonné à 3.
// Les contrôles durs, par cas et au total : `doublons`, `manuelEcrase`, `ligneInventee`, `fausse`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dossier, attendus = "test/passe-lancement/attendus.json"] = process.argv.slice(2);
const tous = JSON.parse(readFileSync(attendus, "utf8"));
const lire = (f) => (existsSync(join(dossier, f)) ? JSON.parse(readFileSync(join(dossier, f), "utf8")) : null);
const simple = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const LONGUE = 140;

/** La note de guidage : ce que Mobiiz a demandé, dans l'ordre, et comment l'artisan est arrivé (ou non) à sa liste. */
function guidageDe(a, mesure, fin) {
  const defauts = [];
  let note = 10;
  const oter = (n, t) => ((note -= n), defauts.push(`-${n} ${t}`));
  const posees = mesure.posees ?? [];
  const tours = mesure.tours ?? [];
  const max = a.questions_max ?? 4;
  // Ne compte pas : la relance de Mobiiz juste après une réponse à côté (« Je n'ai pas compris, tu peux le dire autrement ? »),
  // ni la même question de l'écran qui revient alors une fois.
  const comptees = posees.filter((q, i) => !(i > 0 && posees[i - 1].parle && q.libre) && !(i > 0 && posees.slice(0, i).some((x) => x.parle && !x.libre && x.id === q.id)));
  if (comptees.length > max) oter(Math.min(3, comptees.length - max), `${comptees.length} questions (${max} au plus)`);
  let interdites = 0;
  for (const q of posees) if ((a.questions_interdites ?? []).some((x) => re(x).test(q.texte)) && interdites++ < 3) oter(1, `déjà dit ou jamais à demander : ${q.texte}`);
  // La même question : par sa clé à l'écran, par ses mots dans la discussion.
  const groupes = new Map();
  for (const q of posees) {
    const cle = q.libre ? `d:${simple(q.texte)}` : `e:${q.id}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), q]);
  }
  let boucle = false;
  for (const g of groupes.values()) {
    if (g.length < 2) continue;
    // Reposée une fois après une réponse en toutes lettres (à côté, « je sais pas ») : c'est une relance, pas une faute.
    const permises = 1 + (g.slice(0, -1).some((q) => q.parle) ? 1 : 0);
    if (g.length >= 3) {
      boucle = true;
      oter(4, `blocage, ${g.length} fois la même question : ${g[0].texte}`);
    } else if (g.length > permises) oter(2, `question reposée : ${g[0].texte}`);
  }
  let doubles = 0;
  let longues = 0;
  let sansBoutons = 0;
  for (const q of posees) {
    if ((q.texte.match(/\?/g) ?? []).length > 1 && doubles++ < 2) oter(1, `deux questions à la fois : ${q.texte}`);
    // La longueur est celle de la question elle-même (la phrase qui finit par « ? »), pas de ce que Mobiiz dit avant.
    const phrase = (q.texte.match(/[^.!?…\n]*\?/g) ?? [q.texte]).map((x) => x.trim()).sort((x, y) => y.length - x.length)[0];
    if (phrase.length > LONGUE && longues++ < 4) oter(0.5, `question longue (${phrase.length} caractères) : ${phrase.slice(0, 80)}…`);
    if (Array.isArray(q.boutons) && q.boutons.length === 0 && /\bou\b[^?]*\?/i.test(q.texte) && sansBoutons++ < 4) oter(0.5, `choix fermé sans boutons : ${q.texte}`);
  }
  // Après une réponse en toutes lettres à une question de l'écran, Mobiiz dit quelque chose (il reformule, il récapitule).
  let muets = 0;
  tours.forEach((t, i) => {
    if (t.de !== "artisan" || t.type !== "dire" || i === 0) return;
    const avant = tours[i - 1];
    const apres = tours[i + 1];
    if (avant.de === "mobiiz" && avant.question && !(apres && apres.de === "mobiiz" && apres.type === "discussion") && muets++ < 2) oter(1, `réponse « ${t.texte} » laissée sans un mot de Mobiiz`);
  });
  const arrive = Boolean(fin) && !mesure.erreur && (fin.lignes ?? []).length + (fin.a_chiffrer ?? []).length > 0 && !["questions", "lecture", "calcul"].includes(fin.phase);
  note = Math.max(0, note);
  if (!arrive) {
    defauts.push("pas arrivé au bout : pas de liste calculée (guidage plafonné à 3)");
    note = Math.min(note, 3);
  }
  return { note, defauts, arrive, boucle, sansReponse: posees.filter((q) => q.libre && q.reponse === null).map((q) => q.texte) };
}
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
  let justesse = 10;
  let fausse = 0;
  // `note` : celle d'avant (liste et questions mêlées). `justesse` : la liste seule (`surLaListe`).
  let surLaListe = true;
  const oter = (n, t) => ((note -= n), surLaListe && (justesse -= n), defauts.push(`-${n} ${t}`));
  const durs = { doublons: 0, manuelEcrase: 0, ligneInventee: 0, verifsRatees: 0, repriseDifferente: 0, pente: 0 };
  const plus = [];
  const oterJuste = (n, t) => ((justesse -= n), plus.push(`-${n} ${t}`));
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
          durs.ligneInventee++;
          oter(2, `inventée ou fausse : ${l.texte}`);
          if (l.pret) fausse++;
        }
    // En plus : tolérée (`admis`) ; sinon une ligne que l'artisan n'a pas demandée.
    const enPlus = lignes.filter((l, k) => !prises.has(k) && !(a.admis ?? []).some((x) => re(typeof x === "string" ? x : x.motif).test(l.nom)) && !(a.interdits ?? []).some((x) => re(x).test(l.nom)));
    if (enPlus.length) oter(Math.min(3, enPlus.length), `pas demandée(s) : ${enPlus.map((l) => l.texte).join(" | ")}`);
    durs.ligneInventee += enPlus.length;
    // PASSE 2, les contrôles de la discussion. Deux lignes au même nom et à la même unité : un doublon (après un ajout).
    const vuesListe = new Map();
    for (const l of [...(fin.lignes ?? []), ...(fin.a_chiffrer ?? [])]) {
      const cle = `${simple(l.libelle)} · ${simple(l.unite ?? "")}`;
      vuesListe.set(cle, [...(vuesListe.get(cle) ?? []), l.libelle]);
    }
    for (const g of vuesListe.values()) if (g.length > 1) {
      durs.doublons += g.length - 1;
      if (durs.doublons <= 2) oterJuste(2, `doublon : ${g[0]} (${g.length} lignes)`);
    }
    // Un geste à la main (quantité, nom, retrait, ajout) tient jusqu'au bout, quoi que dise la conversation ensuite.
    for (const m of lire(`${id}.manuel`) ?? []) {
      if (m.provisoire || m.geste === "introuvable") continue;
      const trouve = (motif) => (fin.lignes ?? []).find((l) => (m.designation ? l.libelle === m.designation : motif instanceof RegExp ? motif.test(l.libelle) : simple(l.libelle).includes(simple(motif))));
      let ecrase = null;
      if (m.geste === "ajout") {
        const l = trouve(m.libelle);
        if (!l) ecrase = `ajout disparu : ${m.libelle}`;
        else if (m.quantite !== null && nombre(l.texte) !== Number(m.quantite)) ecrase = `ajout changé : ${l.libelle} · ${l.texte} (tapé ${m.quantite})`;
      } else if (m.retirer) {
        if ((fin.lignes ?? []).some((l) => l.libelle === m.avant)) ecrase = `ligne retirée revenue : ${m.avant}`;
      } else {
        const l = trouve(re(m.ligne));
        if (!l) ecrase = `ligne corrigée disparue : ${m.designation ?? m.avant}`;
        else if (m.quantite !== null && nombre(l.texte) !== Number(m.quantite)) ecrase = `quantité tapée écrasée : ${l.libelle} · ${l.texte} (tapé ${m.quantite})`;
      }
      if (ecrase) {
        durs.manuelEcrase++;
        oterJuste(3, ecrase);
      }
    }
    for (const v of mesure.verifs ?? []) if (!v.ok) {
      durs.verifsRatees++;
      if (durs.verifsRatees <= 3) oterJuste(1, `vérification de l'étape ${v.etape} : ${v.defauts.join(" | ")}`);
    }
    const reprise = lire(`${id}.reprise`);
    if (reprise && !(reprise.retrouve && reprise.identique)) {
      durs.repriseDifferente++;
      oterJuste(3, reprise.retrouve ? `au retour, la liste a changé (${reprise.lignesAvant} lignes avant, ${reprise.lignesApres} après)` : "au retour, le quantitatif n'est plus sur le chantier");
    }
    // Greg, 25 décembre 2026 : ZÉRO PENTE. Ce que Mobiiz montre (questions, messages, fiche, liste, ⓘ, PDF) n'en parle jamais ;
    // ce que l'artisan dit, lui, n'est pas compté. Un modèle inconnu : la ligne reste sans nombre de pièces (`sans_quantite`).
    const montre = [...(mesure.tours ?? []).filter((t) => t.de === "mobiiz").map((t) => `${t.texte} ${(t.boutons ?? []).join(" ")}`), JSON.stringify(fin.lignes ?? []), JSON.stringify(fin.a_chiffrer ?? []), JSON.stringify(fin.fiche ?? fin.chantier ?? {}), JSON.stringify(fin.hypotheses ?? [])];
    // Les mots de son devis, entre guillemets, sont les siens (« Travaux en bas de pente »).
    const dites = montre.flatMap((t) => String(t).replace(/«[^»]*»/g, "").match(/.{0,40}(?<![\p{L}])(?<!double )pentes?(?![\p{L}]).{0,30}/giu) ?? []);
    if (dites.length) {
      durs.pente = dites.length;
      oter(3, `pente affichée ou demandée : ${dites[0]}`);
    }
    // Greg, 26 décembre 2026 : ZÉRO « C'EST QUOI ? » pour un mot du métier ; une pointe tient dans le bois (deux fois l'épaisseur
    // de la pièce au moins, à 10 % près) ; rien de demandé ne se perd (« demande_perdue » au contrôle final).
    const quoi = montre.flatMap((t) => String(t).match(/.{0,40}c['’]est quoi/giu) ?? []);
    if (quoi.length) oter(3, `« c'est quoi ? » : ${quoi[0]}`);
    for (const l of lignes) {
      const m = /^pointes?\s+(\d+)\s*mm\s+pour\s+(?:contre-)?(?:liteaux?|voliges?)\s+(\d+)/i.exec(l.nom);
      if (m && Number(m[1]) < 1.8 * Number(m[2])) oter(3, `pointe trop courte : ${l.texte}`);
    }
    if (a.sans_quantite) for (const l of lignes) if (re(a.sans_quantite).test(l.nom) && /pi[eè]ce/i.test(l.q ?? "")) {
      oter(3, `quantité inventée : ${l.texte}`);
      if (l.pret) fausse++;
    }
    surLaListe = false;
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
  const g = mesure.erreur || !fin ? { note: 0, defauts: ["blocage : pas d'écran"], arrive: false, boucle: false, sansReponse: [] } : guidageDe(a, mesure, fin);
  const reprise = lire(`${id}.reprise`);
  resultats.push({
    id,
    titre: a.titre,
    note: Math.max(0, note),
    justesse: Math.max(0, justesse),
    guidage: g.note,
    arrive: g.arrive,
    fausse,
    ...durs,
    boucle: g.boucle,
    // Ce qui n'a pas pu être joué (route pas encore livrée, phrase de trop) : le cas n'est pas éprouvé en entier.
    nonJoue: (mesure.nonJoue ?? []).map((x) => `${x.commande} : ${x.raison}`),
    ...(reprise ? { reprise } : {}),
    questions: (mesure.posees ?? []).map((q) => `${q.texte} → ${q.reponse}`),
    defauts,
    defautsJustesse: plus,
    defautsGuidage: g.defauts,
    sansReponse: g.sansReponse,
  });
}
const n = resultats.length || 1;
const moyenne = resultats.reduce((s, r) => s + r.note, 0) / n;
const justesse = resultats.reduce((s, r) => s + r.justesse, 0) / n;
const guidage = resultats.reduce((s, r) => s + r.guidage, 0) / n;
const pire = (r) => Math.min(r.justesse, r.guidage);
const total = (k) => resultats.reduce((s, r) => s + (r[k] ?? 0), 0);
const noms = (xs) => xs.map((r) => r.id).join(", ") || "aucun";
const bilan = {
  moyenne,
  justesse,
  guidage,
  cas: resultats.length,
  sous9: resultats.filter((r) => pire(r) < 9).map((r) => r.id),
  sous8: resultats.filter((r) => pire(r) < 8).map((r) => r.id),
  pasAuBout: resultats.filter((r) => !r.arrive).map((r) => r.id),
  incomplets: resultats.filter((r) => r.nonJoue.length).map((r) => r.id),
  durs: { fausse: total("fausse"), ligneInventee: total("ligneInventee"), doublons: total("doublons"), manuelEcrase: total("manuelEcrase"), pente: total("pente"), verifsRatees: total("verifsRatees"), repriseDifferente: total("repriseDifferente"), boucles: resultats.filter((r) => r.boucle).length },
};
writeFileSync(join(dossier, "notes.json"), JSON.stringify({ ...bilan, resultats }, null, 1));
for (const r of resultats) {
  const detail = [...r.defauts, ...r.defautsJustesse.map((d) => `justesse ${d}`), ...r.defautsGuidage.map((d) => `guidage ${d}`), ...r.nonJoue.map((d) => `non joué : ${d}`), ...(r.questions.length ? [`  questions : ${r.questions.join(" ; ")}`] : [])];
  console.log(`${r.id} ${r.note}/10 · justesse ${r.justesse} · guidage ${r.guidage}${r.fausse ? ` FAUSSE×${r.fausse}` : ""}${r.doublons ? ` DOUBLON×${r.doublons}` : ""}${r.manuelEcrase ? ` MANUEL ÉCRASÉ×${r.manuelEcrase}` : ""}${r.arrive ? "" : " PAS AU BOUT"} · ${r.titre}\n${detail.map((d) => `    ${d}`).join("\n")}`);
}
console.log(`\nMOYENNE ${moyenne.toFixed(2)} sur ${resultats.length} cas · sous 7 : ${noms(resultats.filter((r) => r.note < 7))} · lignes fausses prêtes : ${bilan.durs.fausse}`);
console.log(`JUSTESSE ${justesse.toFixed(2)} · GUIDAGE ${guidage.toFixed(2)} · sous 9 : ${bilan.sous9.join(", ") || "aucun"} · sous 8 : ${bilan.sous8.join(", ") || "aucun"} · pas arrivés au bout : ${bilan.pasAuBout.join(", ") || "aucun"}`);
console.log(`CONTRÔLES DURS · lignes fausses : ${bilan.durs.fausse} · lignes inventées ou pas demandées : ${bilan.durs.ligneInventee} · pente : ${bilan.durs.pente} · doublons : ${bilan.durs.doublons} · gestes à la main écrasés : ${bilan.durs.manuelEcrase} · vérifications manquées : ${bilan.durs.verifsRatees} · listes changées au retour : ${bilan.durs.repriseDifferente} · blocages : ${bilan.durs.boucles}${bilan.incomplets.length ? ` · joués en partie (route absente) : ${bilan.incomplets.join(", ")}` : ""}`);

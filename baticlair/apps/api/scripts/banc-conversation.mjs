// LE BANC DE LA CONVERSATION (Greg, 27 décembre 2026) : un artisan simulé parle à Mobiiz par LE SEUL chemin (`POST
// /v1/quantitatifs/parler`), comme l'appli : ses phrases, puis ses réponses aux questions. Les cas sont ceux de
// `test/passe-lancement/scenarios` (même format), notés par `scripts/noter-passe.mjs`.
//   node scripts/banc-conversation.mjs <dossier> <api> <scenario.json>…
//   PARALLELE=6     cas joués en même temps            CANAL=voix|texte  canal de toutes les phrases
//   PLAFOND_USD=2   lu dans la base du banc avant chaque phrase : au-delà, plus aucune phrase ne part
//   COMPTE=email:mot-de-passe   un compte existant (site de test), sinon un compte jetable par cas
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const [dossier, api, ...fichiers] = process.argv.slice(2);
mkdirSync(dossier, { recursive: true });
const PARALLELE = Number(process.env.PARALLELE ?? 6);
const PLAFOND = Number(process.env.PLAFOND_USD ?? 0);
const BASE = /baticlair_(banc|fc|test)/.test(process.env.DATABASE_URL ?? "") ? process.env.DATABASE_URL.split("?")[0] : null;
const ORIGINE = process.env.ORIGINE ?? (api.includes("localhost") ? "http://localhost:3000" : "https://test.mobiiz.fr");
const sql = (q) => execFileSync("psql", [BASE, "-At", "-c", q], { encoding: "utf8" }).trim();
const depense = () => (BASE ? Number(sql('select coalesce(sum("costMicroUsd"),0)/1e6 from ai_execution') || 0) + Number(sql('select coalesce(sum("costMicroUsd"),0)/1e6 from ai_analysis') || 0) : 0);
const INTERDITES = [/les oublis,? ça arrive/i, /je ne peux pas/i, /il me faut absolument/i, /c['’]est quoi/i, /zone de vent|exposition|site expos/i, /(?<![\p{L}])DTU(?![\p{L}])/u, /(?<!double )(?<![\p{L}])pente/iu];

async function compte(id, metier) {
  if (process.env.COMPTE) {
    const [email, ...mdp] = process.env.COMPTE.split(":");
    const r = await fetch(`${api}/v1/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGINE }, body: JSON.stringify({ email, password: mdp.join(":") }) });
    if (!r.ok) throw new Error(`connexion : ${r.status}`);
    return r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  }
  const email = `banc-${id.toLowerCase()}-${process.pid}${Date.now()}@toitures.example`;
  const tete = { "content-type": "application/json", origin: ORIGINE };
  const r = await fetch(`${api}/v1/auth/sign-up/email`, { method: "POST", headers: tete, body: JSON.stringify({ email, password: "motdepasse-solide", name: "Banc", cgu: true, acceptTerms: true }) });
  if (!r.ok) throw new Error(`inscription : ${r.status} ${(await r.text()).slice(0, 200)}`);
  const c = r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const e = await fetch(`${api}/v1/companies`, { method: "POST", headers: { ...tete, cookie: c }, body: JSON.stringify({ name: "Toitures Banc", trades: [metier] }) });
  if (!e.ok) throw new Error(`entreprise : ${e.status} ${(await e.text()).slice(0, 200)}`);
  if (BASE) {
    sql(`UPDATE "user" SET "emailVerified" = true WHERE email = '${email}'`);
    if (metier !== "roofing") sql(`UPDATE company SET departement = '22' WHERE departement IS NULL; INSERT INTO annonce_ouverture (id, metier, departements, auteur, total) VALUES (gen_random_uuid(), '${metier}', ARRAY['22'], 'banc', 0) ON CONFLICT DO NOTHING`);
  }
  return c;
}

async function jouer(s, ici) {
  const debut = Date.now();
  const cookie = await compte(s.id, s.metier ?? "roofing");
  const tete = { "content-type": "application/json", cookie, origin: ORIGINE };
  const tours = [], posees = [], verifs = [], delais = [], nonJoue = [], interdites = [];
  let id = null, question = null, tableau = [], fini = false, fil = [];
  const canalDuCas = process.env.CANAL ?? s.canal ?? "voix";
  const regles = [...(s.reponses ?? [])];
  const fois = new Map();
  const attendreLaLecture = async () => {
    for (let i = 0; i < 200; i++) {
      const v = await (await fetch(`${api}/v1/quantitatifs/${id}?ecran=1`, { headers: tete })).json();
      if (v.etat !== "en_cours" && v.phase !== "lecture") return v;
      await new Promise((ok) => setTimeout(ok, 1500));
    }
    throw new Error("lecture sans fin");
  };
  const parler = async (corps) => {
    if (PLAFOND && depense() >= PLAFOND) throw new Error(`plafond de ${PLAFOND} $ atteint : phrase non envoyée`);
    const t0 = Date.now();
    const r = await fetch(`${api}/v1/quantitatifs/parler`, { method: "POST", headers: tete, body: JSON.stringify({ ...(id ? { id } : { fil }), canal: canalDuCas, ...corps }) });
    if (!r.ok) throw new Error(`parler ${r.status} : ${(await r.text()).slice(0, 300)}`);
    let reste = "", premier = null, dit = [], erreur = null;
    const lire = new TextDecoder();
    for await (const m of r.body) {
      reste += lire.decode(m, { stream: true });
      for (let i = reste.indexOf("\n"); i >= 0; i = reste.indexOf("\n")) {
        const l = reste.slice(0, i);
        reste = reste.slice(i + 1);
        if (!l) continue;
        const e = JSON.parse(l);
        if (e.type === "dit") (premier ??= Date.now() - t0), dit.push(e.texte);
        if (e.type === "tableau") ({ lignes: tableau, question, fini } = e);
        if (e.type === "erreur") erreur = e;
        if (e.type === "fin") id = e.quantitatif.id;
      }
    }
    if (erreur) throw new Error(`${erreur.raison} : ${erreur.phrase}`);
    delais.push({ premier, total: Date.now() - t0, touche: !!corps.touche });
    if (corps.texte && !corps.touche) tours.push({ de: "artisan", type: "dire", texte: corps.texte });
    else if (corps.touche) tours.push({ de: "artisan", type: "toucher", texte: corps.texte });
    const texte = dit.join(" ");
    for (const x of INTERDITES) if (x.test(texte)) interdites.push(texte);
    tours.push({ de: "mobiiz", type: "discussion", ...(question ? { id: question.cle } : {}), texte, boutons: (question?.boutons ?? []).map((b) => b.label), question: !!question, tableau: tableau.map((l) => `${l.nom} · ${l.quantite ?? "?"}${l.manque ? ` [${l.etat} : ${l.manque}]` : ""}`) });
    if (!id) fil = [...fil, { de: "artisan", texte: corps.texte }, { de: "mobiiz", texte }];
  };
  const repondre = async () => {
    for (let i = 0; i < 20 && question; i++) {
      const q = question;
      let corps;
      if (q.cle === "oublis") {
        const v = s.suggestions && s.suggestions !== "aucune" ? s.suggestions : null;
        corps = { texte: v ? (v === "toutes" ? "vas-y, mets-les" : v) : "non c'est bon" };
        posees.push({ id: q.cle, texte: q.texte, boutons: q.boutons.map((b) => b.label), reponse: corps.texte, oublis: true });
      } else {
        const r = regles.find((x) => new RegExp(x.si, "i").test(`${q.cle} ${q.texte}`));
        const n = fois.get(r) ?? 0;
        if (r) fois.set(r, n + 1);
        const c = r?.suite ? r.suite[Math.min(n, r.suite.length - 1)] : r;
        const b = c && c.valeur !== undefined ? q.boutons.find((x) => x.valeur === String(c.valeur) || x.label.toLowerCase() === String(c.valeur).toLowerCase()) : null;
        const mots = c ? (canalDuCas === "voix" ? (c.dire ?? b?.label ?? String(c.valeur)) : (b?.label ?? c.dire ?? String(c.valeur))) : "je sais pas";
        corps = canalDuCas === "voix" || !b ? { texte: mots } : { texte: b.label, touche: { cle: q.cle, valeur: b.valeur } };
        posees.push({ id: q.cle, texte: q.texte, boutons: q.boutons.map((x) => x.label), reponse: mots });
      }
      await parler(corps);
    }
  };
  let erreur = null;
  try {
    // UN DEVIS (ou une liste écrite) : lu comme dans l'appli, puis la même conversation s'ouvre dessus.
    if (s.lignes?.length || s.pdf) {
      let r;
      if (s.pdf) {
        const f = new FormData();
        f.append("file", new Blob([readFileSync(resolve(ici, s.pdf))], { type: "application/pdf" }), basename(s.pdf));
        r = await fetch(`${api}/v1/quantitatifs?ecran=1`, { method: "POST", headers: { cookie, origin: ORIGINE }, body: f });
      } else {
        const lignes = [...(s.entete ? [{ libelle: s.entete }] : []), ...s.lignes.map((l) => ({ libelle: l.libelle, ...(l.quantite ? { quantite: Number.isFinite(Number(String(l.quantite).replace(",", "."))) ? Number(String(l.quantite).replace(",", ".")) : String(l.quantite) } : {}), ...(l.unite ? { unite: l.unite } : {}) }))];
        r = await fetch(`${api}/v1/quantitatifs?ecran=1`, { method: "POST", headers: tete, body: JSON.stringify({ lignes, ...(s.genre === "main" ? { telleQuelle: true } : {}) }) });
      }
      const v = await r.json();
      if (!r.ok) throw new Error(`devis ${r.status} : ${JSON.stringify(v).slice(0, 300)}`);
      id = v.id;
      await attendreLaLecture();
      if (s.genre !== "main") {
        await parler({ ouvre: true, texte: "" });
        await repondre();
      }
    }
    // « Ajouter un article » : tel qu'écrit, sur la liste faite à la main.
    for (const a of s.ajouts ?? []) {
      const r = await fetch(`${api}/v1/quantitatifs/${id}/corrections`, { method: "POST", headers: tete, body: JSON.stringify({ action: "ajouter", ligne: { libelle: a.libelle, quantite: a.quantite ?? null, unite: a.unite ?? null } }) });
      if (!r.ok) nonJoue.push({ commande: "ajouter", raison: `${r.status} ${(await r.text()).slice(0, 200)}` });
    }
    if (s.ajouts?.length) ({ tableau } = await (await fetch(`${api}/v1/quantitatifs/${id}/conversation`, { headers: tete })).json());
    const etapes = s.etapes ?? (s.phrases ?? []).map((p) => ({ dire: p.texte, pendant: p.pendant }));
    for (const [n, e] of etapes.entries()) {
      if (e.dire) {
        await parler({ texte: e.dire });
        if (!e.pendant && !etapes[n + 1]?.pendant) await repondre();
      } else if (e.repondre) {
        regles.unshift(...e.repondre);
        await repondre();
      } else if (e.piece) {
        const nom = basename(e.piece);
        const f = new FormData();
        f.append("file", new Blob([readFileSync(resolve(ici, e.piece))], { type: /pdf$/i.test(nom) ? "application/pdf" : "image/jpeg" }), nom);
        // Rien n'est encore ouvert : la photo ouvre le chantier, comme dans l'appli.
        const r = await fetch(id ? `${api}/v1/quantitatifs/${id}/pieces?ecran=1` : `${api}/v1/quantitatifs?ecran=1`, { method: "POST", headers: { cookie, origin: ORIGINE }, body: f });
        if (!r.ok) nonJoue.push({ commande: "piece", raison: `${r.status} ${(await r.text()).slice(0, 200)}` });
        else if (!id) id = (await r.json()).id;
        await attendreLaLecture();
        await parler({ ouvre: true, texte: "" });
        await repondre();
      } else if (e.corriger) {
        const l = tableau.find((x) => new RegExp(e.corriger.ligne, "i").test(x.nom));
        if (!l) nonJoue.push({ commande: "corriger", raison: `ligne introuvable : ${e.corriger.ligne}` });
        else await parler(e.corriger.retirer ? { texte: `Je retire ${l.nom}`, touche: { cle: `retire:${l.id}`, valeur: "oui" } } : { texte: `${l.nom} : ${e.corriger.quantite}`, touche: { cle: `quantite:${l.id}`, valeur: `${e.corriger.quantite} ${e.corriger.unite ?? (l.quantite ?? "").replace(/^[\d\s\u202f\u00a0]+/, "")}`.trim() } });
      } else if (e.ajouter) await parler({ texte: `ajoute ${e.ajouter.quantite} ${e.ajouter.unite ?? ""} ${e.ajouter.libelle}` });
      else if (e.fiche) await parler({ texte: `la ${e.fiche.cle}, c'est ${e.fiche.valeur}` });
      else if (e.quitter) {
        const c = await (await fetch(`${api}/v1/quantitatifs/${id}/conversation`, { headers: tete })).json();
        const meme = JSON.stringify(c.tableau.map((l) => [l.nom, l.quantite])) === JSON.stringify(tableau.map((l) => [l.nom, l.quantite]));
        writeFileSync(join(dossier, `${s.id}.reprise`), JSON.stringify({ retrouve: c.messages.length > 0, identique: meme, lignesAvant: tableau.length, lignesApres: c.tableau.length }));
      } else if (e.verifier) {
        const defauts = [];
        for (const x of e.verifier.lignes ?? []) {
          const l = tableau.find((y) => new RegExp(x.motif, "i").test(y.nom));
          const q = l ? Number(((l.quantite ?? "").match(/[\d\s\u202f\u00a0]+(?:,\d+)?/)?.[0] ?? "").replace(/[\s\u202f\u00a0]/g, "").replace(",", ".")) : null;
          if (!l) defauts.push(`absente : ${x.motif}`);
          else if (x.quantite !== undefined && Math.abs(q - x.quantite) > Math.max((x.quantite * (x.tolerance_pct ?? 0)) / 100, 0.01)) defauts.push(`${l.nom} : ${l.quantite} (attendu ${x.quantite})`);
        }
        for (const x of e.verifier.absents ?? []) for (const l of tableau) if (new RegExp(x, "i").test(l.nom)) defauts.push(`ne devrait pas y être : ${l.nom}`);
        if (e.verifier.sansDoublon && new Set(tableau.map((l) => l.nom)).size !== tableau.length) defauts.push("doublon");
        verifs.push({ etape: n, ok: defauts.length === 0, defauts });
      }
    }
    if (question && etapes.at(-1)?.pendant) await repondre();
  } catch (e) {
    erreur = e instanceof Error ? e.message : String(e);
  }
  const fin = id ? await (await fetch(`${api}/v1/quantitatifs/${id}`, { headers: tete })).json() : null;
  if (fin) writeFileSync(join(dossier, `${s.id}.fin.json`), JSON.stringify(fin, null, 1));
  writeFileSync(join(dossier, `${s.id}.mesure.json`), JSON.stringify({ duree_ms: Date.now() - debut, questions: posees.length, posees: posees.filter((q) => !q.oublis), tours, verifs, nonJoue, delais, interdites, fini, tableau, ...(erreur ? { erreur } : {}) }, null, 1));
  console.log(`${s.id} : ${erreur ? `ERREUR ${erreur}` : `${tableau.length} lignes, ${posees.length} questions, ${fini ? "fini" : "PAS FINI"}`}${interdites.length ? ` PHRASE INTERDITE : ${interdites[0]}` : ""} (${Math.round((Date.now() - debut) / 1000)} s)`);
}

const file = fichiers.map((f) => ({ f, s: JSON.parse(readFileSync(f, "utf8")) })).filter(({ s }) => !existsSync(join(dossier, `${s.id}.mesure.json`)));
await Promise.all(
  Array.from({ length: PARALLELE }, async () => {
    for (let x = file.shift(); x; x = file.shift())
      await jouer(x.s, dirname(resolve(x.f))).catch((e) => {
        console.log(`${x.s.id} : ERREUR ${e.message}`);
        writeFileSync(join(dossier, `${x.s.id}.mesure.json`), JSON.stringify({ erreur: e.message, posees: [], tours: [] }));
      });
  }),
);
const tous = fichiers.map((f) => join(dossier, `${JSON.parse(readFileSync(f, "utf8")).id}.mesure.json`)).filter(existsSync).flatMap((f) => JSON.parse(readFileSync(f, "utf8")).delais ?? []);
const stat = (xs) => (xs.length ? `moyenne ${Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)} ms, médiane ${xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]}, 95 % sous ${xs[Math.floor(xs.length * 0.95)]}, pire ${xs.at(-1)}` : "rien");
console.log(`DÉLAI avant la première phrase, ${tous.length} tours : ${stat(tous.map((d) => d.premier).filter((x) => x !== null))}`);
console.log(`DÉLAI du tour entier : ${stat(tous.map((d) => d.total))}`);
if (BASE) console.log(`DÉPENSE ${depense().toFixed(4)} $`);

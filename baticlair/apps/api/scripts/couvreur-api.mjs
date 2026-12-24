// LE FAUX COUVREUR SUR LE VRAI SERVEUR (Greg, 29 novembre 2026) : un agent joue l'artisan contre l'API locale (le cerveau
// est joué par un autre agent, par le relais). Aucune donnée réelle, aucun appel à la clé de Mobiiz.
//   node scripts/couvreur-api.mjs <dossier> <api> nouveau <conv> [lecture.json] [en-tête du devis]
//   … ecran <conv> | dire <conv> <texte> | toucher <conv> <question> <valeur> | calculer <conv> [suggestions] | fin <conv>
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const [dossier, api, commande, conv, ...reste] = process.argv.slice(2);
mkdirSync(dossier, { recursive: true });
const f = (x) => join(dossier, `${(conv ?? "").replace(/[^\w-]/g, "_")}.${x}`);
const lire = (x, def = null) => (existsSync(f(x)) ? JSON.parse(readFileSync(f(x), "utf8")) : def);
// L'enregistrement de la conversation (rejouée ensuite sans agent : `scripts/faux-couvreur-rejeu.mjs`).
const etape = (e) => appendFileSync(f("etapes.jsonl"), `${JSON.stringify(e)}\n`);
const ecrire = (x, v) => writeFileSync(f(x), JSON.stringify(v, null, 1));
const sortir = (t) => process.stdout.write(`${t}\n`);

async function cookie() {
  // Multimétier (22 décembre 2026) : un compte par métier (`BANC_METIER`, couverture par défaut).
  const metier = process.env.BANC_METIER || "roofing";
  // Un compte par cas (`BANC_COMPTE`, passe de lancement) : les habitudes d'un chantier ne répondent pas pour le suivant.
  const compte = process.env.BANC_COMPTE;
  const fichier = join(dossier, compte ? `compte-cas-${compte}.json` : metier === "roofing" ? "compte.json" : `compte-${metier}.json`);
  if (existsSync(fichier)) return JSON.parse(readFileSync(fichier, "utf8")).cookie;
  const email = `faux-${metier}-${process.pid}${Date.now()}@toitures.example`;
  const r = await fetch(`${api}/v1/auth/sign-up/email`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email, password: "motdepasse-solide", name: "Faux Couvreur" }) });
  if (!r.ok) throw new Error(`inscription : ${r.status} ${await r.text()}`);
  const c = r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const e = await fetch(`${api}/v1/companies`, { method: "POST", headers: { "content-type": "application/json", cookie: c, origin: "http://localhost:3000" }, body: JSON.stringify({ name: metier === "roofing" ? "Toitures du Trégor" : `Artisan ${metier}`, trades: [metier] }) });
  if (!e.ok) throw new Error(`entreprise : ${e.status} ${await e.text()}`);
  // Un métier autre que la couverture est fermé au lancement : sur la base JETABLE du banc seulement, on l'ouvre comme
  // l'admin (« Prévenir les inscrits » dans les Côtes-d'Armor), sinon l'IA le refuse (`metier_bientot`) ; son e-mail est
  // confirmé comme celui du couvreur du banc.
  if (metier !== "roofing" && process.env.DATABASE_URL?.includes("baticlair_banc")) {
    const { execFileSync } = await import("node:child_process");
    const sql = `UPDATE "user" SET "emailVerified" = true WHERE email = '${email}'; UPDATE company SET departement = '22' WHERE departement IS NULL; INSERT INTO annonce_ouverture (id, metier, departements, auteur, total) SELECT gen_random_uuid(), '${metier}', ARRAY['22'], 'banc@example.fr', 0 WHERE NOT EXISTS (SELECT 1 FROM annonce_ouverture WHERE metier = '${metier}');`;
    execFileSync("psql", [process.env.DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: "ignore" });
  }
  if (compte && /baticlair_(banc|fc)/.test(process.env.DATABASE_URL ?? "")) {
    const { execFileSync } = await import("node:child_process");
    execFileSync("psql", [process.env.DATABASE_URL, "-c", `UPDATE "user" SET "emailVerified" = true WHERE email = '${email}'`], { stdio: "ignore" });
  }
  writeFileSync(fichier, JSON.stringify({ cookie: c }));
  return c;
}
// node:http et non fetch : fetch abandonne au bout de 5 minutes sans en-têtes, alors qu'un tour du cerveau peut attendre
// son agent plus longtemps (le message était perdu, puis le suivant recréait le quantitatif).
async function appel(methode, chemin, corps) {
  const c = await cookie();
  const corpsTexte = corps ? JSON.stringify(corps) : null;
  const { status, texte } = await new Promise((ok, ko) => {
    const u = new URL(`${api}${chemin}`);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: methode, headers: { "content-type": "application/json", cookie: c, origin: "http://localhost:3000", "idempotency-key": `k${Date.now()}${String(Math.random()).slice(2, 10)}`, ...(corpsTexte ? { "content-length": Buffer.byteLength(corpsTexte) } : {}) } }, (res) => {
      let t = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (t += d));
      res.on("end", () => ok({ status: res.statusCode, texte: t }));
    });
    req.setTimeout(0);
    req.on("error", ko);
    if (corpsTexte) req.write(corpsTexte);
    req.end();
  });
  let json = null;
  try { json = JSON.parse(texte); } catch { json = { brut: texte.slice(0, 500) }; }
  return { status, json };
}
const fil = (de, texte) => appendFileSync(f("fil.jsonl"), `${JSON.stringify({ de, texte })}\n`);

async function attendre() {
  for (let i = 0; i < 3600 && existsSync(f("envoi")); i++) await new Promise((ok) => setTimeout(ok, 500));
}

async function ecran() {
  await attendre();
  const id = lire("id");
  if (!id) return sortir("Rien encore : parle (dire).");
  const { json: v } = await appel("GET", `/v1/quantitatifs/${id}?ecran=1`);
  const dernier = lire("dernier");
  const out = [];
  if (dernier?.erreur) out.push(`ERREUR DU SERVEUR : ${dernier.erreur}`);
  out.push(`MOBIIZ : ${dernier?.message ?? v.message_mobiiz ?? "(rien)"}`);
  const boutons = dernier?.boutons?.length ? dernier.boutons : v.doute?.cerveau ? v.doute.boutons : [];
  if (boutons.length) out.push(`BOUTONS DE MOBIIZ : ${boutons.map((b) => `« ${b} »`).join(" ")} (touche-les en les disant avec « dire »)`);
  // Comme l'appli (journey.tsx) : une question passée par « Je ne sais pas » n'est plus reposée dans la discussion ; elle
  // reste sur sa ligne, « à préciser ». (Banc du 12 décembre 2026, J5 : la longueur des bacs reposée sans fin.)
  const passees = lire("passees") ?? [];
  const qs = (v.questions ?? []).filter((q) => q.id && q.id !== "suggestions:choisies" && !passees.includes(q.id));
  const sugg = v.ecran?.suggestions ?? [];
  out.push(`ÉTAPE : ${v.phase ?? v.etat}`);
  if (qs.length) {
    const q = qs[0];
    out.push(`QUESTION À L'ÉCRAN (${qs.length} en tout) : [${q.id}] ${q.texte}`, `  boutons : ${(q.boutons ?? []).map((b) => `${b.valeur}=« ${b.label} »`).join("  ") || `(réponse en chiffres${q.unite ? `, en ${q.unite}` : ""})`}${q.autre ? `  · ou « ${q.autre} » : réponds en texte « largeur × profondeur » (ex. 1,2 × 0,8)` : ""}${q.je_ne_sais_pas ? "  · null = « Je ne sais pas »" : ""}`);
  } else if (v.livraison) {
    out.push(`DERNIÈRE QUESTION À L'ÉCRAN (livraison) : [${v.livraison.id}] ${v.livraison.texte}`, `  réponse en texte (le nom de la commune) · null = « Je ne sais pas »`);
  } else if (v.phase === "questions" || sugg.length) out.push(`Plus de question : « calculer » pour avoir ta liste${sugg.length ? " (avec tes suggestions cochées)" : ""}.`);
  if (sugg.length && v.phase !== "liste") out.push(`SUGGESTIONS (à cocher au moment de « calculer ») : ${sugg.map((s) => `${s.cle ?? s.key ?? s.id}=« ${s.libelle ?? s.label} »`).join("  ")}`);
  if ((v.habitudes ?? []).length) out.push(`HABITUDES APPLIQUÉES (sans question, tu peux les changer en le disant) : ${v.habitudes.map((h) => h.texte).join(" | ")}`);
  out.push("TA LISTE :", ...(v.lignes ?? []).map((l) => `  - ${l.libelle} · ${l.texte ?? "?"} · ${l.origine === "devis" ? "du devis / dit par toi" : "calculé"}${l.hypothese ? ` · ⓘ ${l.hypothese} · Modifier` : l.a_confirmer || l.a_verifier ? ` · ⓘ ${l.raison ?? "Hypothèse à confirmer"} · Modifier` : ""}`), ...(v.a_chiffrer ?? []).map((q) => `  - ${q.libelle} · ${q.mesure} · à chiffrer`));
  sortir(out.join("\n"));
}

switch (commande) {
  case "nouveau": {
    const { json: p, status } = await appel("POST", "/v1/projects", { name: conv });
    if (status >= 300) throw new Error(`chantier : ${status} ${JSON.stringify(p)}`);
    ecrire("projet", p.id);
    etape({ type: "nouveau", depart: reste[0] ? reste[0].split("/").pop() : null });
    if (reste[0]) {
      const brut = JSON.parse(readFileSync(reste[0], "utf8"));
      // Le repère « JEU-FC-<nom> » : le serveur de test rend la lecture réelle enregistrée de ce devis (jamais la lecture simulée).
      const nom = reste[0].split("/").pop().replace(/\.json$/, "");
      const lignes = [...(reste[1] ? [{ libelle: reste[1], quantite: null, unite: null, prix: null }] : []), ...brut.devis.map((l) => ({ libelle: l.designation, quantite: l.quantity ?? null, unite: l.unit ?? null, prix: null }))];
      lignes.push({ libelle: `Référence du devis JEU-FC-${nom}`, quantite: null, unite: null, prix: null });
      const { json: q, status: s } = await appel("POST", "/v1/quantitatifs?ecran=1", { projetId: p.id, lignes });
      if (s >= 300) throw new Error(`devis : ${s} ${JSON.stringify(q).slice(0, 300)}`);
      ecrire("id", q.id);
      fil("mobiiz", `J'ai lu ton devis (${brut.devis.length} lignes).`);
    }
    await ecran();
    break;
  }
  case "nouveau-lignes": {
    // PASSE DE LANCEMENT (Greg, 24 décembre 2026) : un devis ou une liste tapée, ligne par ligne, par la porte de l'appli ;
    // `ajouts` : « Ajouter un article » (correction « ajouter »), tel qu'écrit.
    const { lignes, entete, ajouts, lecture } = JSON.parse(reste[0]);
    // Rejeu sans IA : la vraie lecture enregistrée est rendue telle quelle par le double de test (repère « JEU-FC-… »).
    if (lecture) {
      mkdirSync(process.env.FAUX_COUVREUR_LECTURES, { recursive: true });
      writeFileSync(join(process.env.FAUX_COUVREUR_LECTURES, `${conv}.json`), JSON.stringify({ lecture }));
    }
    const { json: p, status } = await appel("POST", "/v1/projects", { name: conv });
    if (status >= 300) throw new Error(`chantier : ${status} ${JSON.stringify(p)}`);
    ecrire("projet", p.id);
    const corps = [...(entete ? [{ libelle: entete, quantite: null, unite: null }] : []), ...lignes.map((l) => ({ libelle: l.libelle, quantite: l.quantite ?? null, unite: l.unite ?? null })), ...(lecture ? [{ libelle: `Référence du devis JEU-FC-${conv}`, quantite: null, unite: null }] : [])];
    const { json: q, status: st } = await appel("POST", "/v1/quantitatifs?ecran=1", { projetId: p.id, lignes: corps });
    if (st >= 300) throw new Error(`devis : ${st} ${JSON.stringify(q).slice(0, 300)}`);
    ecrire("id", q.id);
    for (const ligne of ajouts ?? []) {
      const r = await appel("POST", `/v1/quantitatifs/${q.id}/corrections`, { action: "ajouter", ligne: { libelle: ligne.libelle, quantite: ligne.quantite ?? null, unite: ligne.unite ?? null } });
      if (r.status >= 300) throw new Error(`ajout : ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
    }
    await ecran();
    break;
  }
  case "nouveau-pdf": {
    // RECETTE DE LANCEMENT (Greg, 12 décembre 2026) : le devis part comme un vrai fichier (PDF propre, scanné, photo,
    // manuscrit), par la même porte que l'appli, et la lecture est suivie jusqu'aux questions.
    const { json: p, status } = await appel("POST", "/v1/projects", { name: conv });
    if (status >= 300) throw new Error(`chantier : ${status} ${JSON.stringify(p)}`);
    ecrire("projet", p.id);
    etape({ type: "nouveau-pdf", fichier: reste[0].split("/").pop() });
    const corps = new FormData();
    corps.append("file", new Blob([readFileSync(reste[0])], { type: "application/pdf" }), reste[0].split("/").pop());
    corps.append("projetId", p.id);
    const debut = Date.now();
    const r = await fetch(`${api}/v1/quantitatifs?ecran=1`, { method: "POST", body: corps, headers: { cookie: await cookie(), origin: "http://localhost:3000", "idempotency-key": `k${Date.now()}` } });
    const q = await r.json().catch(() => ({}));
    if (r.status >= 300) {
      ecrire("chrono", { lecture_ms: Date.now() - debut, erreur: r.status });
      throw new Error(`devis : ${r.status} ${JSON.stringify(q).slice(0, 300)}`);
    }
    ecrire("id", q.id);
    // Une lecture longue répond « en_cours » : l'écran suit l'état (comme l'appli), toutes les 2 secondes, 6 minutes au plus.
    let v = q;
    for (let i = 0; i < 180 && (v.etat === "en_cours" || v.phase === "lecture"); i++) {
      await new Promise((ok) => setTimeout(ok, 2000));
      v = (await appel("GET", `/v1/quantitatifs/${q.id}?ecran=1`)).json;
    }
    ecrire("chrono", { lecture_ms: Date.now() - debut, etat: v.etat ?? null, erreur: v.erreur ?? null });
    fil("mobiiz", `J'ai lu ton devis (${v.etat ?? v.phase}).`);
    await ecran();
    break;
  }
  case "dire-propre": {
    // Rejeu sans IA : la dictée telle que le vrai modèle l'a remise au propre (passage enregistré) part au moteur.
    const texte = reste[0];
    fil("compris", `rejeu : ${texte}`);
    const r = await appel("POST", "/v1/quantitatifs?ecran=1", { dictee: texte, projetId: lire("projet"), propre: true });
    if (r.status >= 300) throw new Error(`dictée : ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
    ecrire("id", r.json.id);
    await ecran();
    break;
  }
  case "dire": {
    // Un message déjà parti ne se renvoie pas : Mobiiz y réfléchit (un seul message par étape).
    if (existsSync(f("envoi"))) {
      sortir("Ton message est déjà parti : Mobiiz réfléchit. Ne le renvoie pas ; termine ton étape.");
      break;
    }
    const texte = reste.join(" ");
    fil("artisan", texte);
    etape({ type: "dire", texte });
    ecrire("envoi", { texte });
    spawn(process.execPath, [process.argv[1], dossier, api, "_envoyer", conv], { detached: true, stdio: "ignore" }).unref();
    sortir("Message envoyé. Mobiiz réfléchit…");
    break;
  }
  case "_envoyer": {
    const { texte } = lire("envoi");
    try {
      const id = lire("id");
      // Le serveur d'essai peut redémarrer : le message repart tant qu'il n'a pas répondu (30 minutes au plus).
      let r = null;
      for (let essai = 0; essai < 60 && !r; essai++) {
        try {
          if (id) r = await appel("POST", `/v1/quantitatifs/${id}/dire?ecran=1`, { texte });
          else {
            // Comme l'appli (banc à la vraie IA, 11 décembre 2026) : la dictée est d'abord remise au propre ; si elle ne
            // nomme aucun ouvrage, c'est l'assistant de la conversation qui répond, aucun quantitatif n'est créé.
            const propre = (await appel("POST", "/v1/quantitatifs/dictee/au-propre", { texte })).json;
            // « Ce que j'ai compris » (Greg, 12 décembre 2026) : le texte remis au propre par l'IA part au moteur tel quel.
            if (propre?.texte) fil("compris", `${propre.parLIa ? "IA" : "code"} : ${propre.texte}`);
            if (propre?.versLeMoteur) r = await appel("POST", "/v1/quantitatifs?ecran=1", { dictee: propre.texte, projetId: lire("projet"), ...(propre.parLIa ? { propre: true } : {}) });
            else {
              const a = await appel("POST", "/v1/assistant/description", { echanges: [{ de: "artisan", texte }] });
              r = { status: a.status, json: { message: a.json?.message ?? null, boutons: (a.json?.questions ?? []).flatMap((q) => q.choix ?? []) }, assistant: true };
            }
          }
        } catch {
          await new Promise((ok) => setTimeout(ok, 30_000));
        }
      }
      if (!r) r = { status: 599, json: { erreur: "serveur d'essai injoignable" } };
      if (r.status >= 300) ecrire("dernier", { erreur: `${r.status} ${JSON.stringify(r.json).slice(0, 300)}` });
      else {
        if (!id && !r.assistant) ecrire("id", r.json.id);
        const message = r.json.message ?? r.json.message_mobiiz ?? null;
        ecrire("dernier", { message, boutons: r.json.boutons ?? (r.json.doute?.cerveau ? r.json.doute.boutons : []) });
        if (message) fil("mobiiz", message);
      }
    } finally {
      (await import("node:fs")).rmSync(f("envoi"), { force: true });
    }
    break;
  }
  case "toucher": {
    await attendre();
    const id = lire("id");
    const [question, valeur] = reste;
    const { json: v } = await appel("GET", `/v1/quantitatifs/${id}?ecran=1`);
    const q = (v.questions ?? []).find((x) => x.id === question) ?? (v.livraison?.id === question ? v.livraison : undefined);
    const val = valeur === "null" ? null : valeur;
    etape({ type: "toucher", question, valeur: val });
    if (val === null) ecrire("passees", [...new Set([...(lire("passees") ?? []), question])]);
    const r = await appel("POST", `/v1/quantitatifs/${id}/reponses?ecran=1`, { reponses: [{ question, valeur: val, ...(q?.unite && val !== null && /^\d/.test(val) ? { unite: q.unite } : {}) }] });
    fil("ecran", `${q?.texte ?? question} → ${val === null ? "Je ne sais pas" : ((q?.boutons ?? []).find((b) => b.valeur === val)?.label ?? val)}`);
    if (r.status >= 300) sortir(`REFUSÉ : ${JSON.stringify(r.json).slice(0, 300)}`);
    ecrire("dernier", { ...(lire("dernier") ?? {}), erreur: undefined });
    await ecran();
    break;
  }
  case "calculer": {
    await attendre();
    const id = lire("id");
    const choix = reste[0];
    etape({ type: "calculer", suggestions: choix ?? null });
    // Le fil dit le nom des cases cochées, comme l'écran (le juge lisait « …/fixation_patte » et y voyait des pattes de bande).
    const avant = choix && choix !== "aucune" ? (await appel("GET", `/v1/quantitatifs/${id}?ecran=1`)).json?.ecran?.suggestions ?? [] : [];
    const noms = choix && choix !== "aucune" ? choix.split(",").map((k) => avant.find((x) => (x.cle ?? x.key ?? x.id) === k.trim())?.libelle ?? avant.find((x) => (x.cle ?? x.key ?? x.id) === k.trim())?.label ?? k.trim()).map((n) => `« ${n} »`).join(", ") : choix;
    const r = await appel("POST", `/v1/quantitatifs/${id}/calcul?ecran=1`, choix ? { reponses: [{ question: "suggestions:choisies", valeur: choix }] } : {});
    fil("ecran", `Calculer ma liste${choix ? ` (cases cochées : ${noms})` : ""}`);
    if (r.status >= 300) sortir(`REFUSÉ : ${JSON.stringify(r.json).slice(0, 300)}`);
    await ecran();
    break;
  }
  case "termine": {
    await attendre();
    writeFileSync(f("termine"), "1");
    sortir("Terminé.");
    break;
  }
  case "fin": {
    await attendre();
    const id = lire("id");
    const lignesFil = existsSync(f("fil.jsonl")) ? readFileSync(f("fil.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x)) : [];
    const journal = existsSync(join(dossier, `${lire("projet")}.journal.jsonl`)) ? readFileSync(join(dossier, `${lire("projet")}.journal.jsonl`), "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x)) : [];
    const { json: v } = id ? await appel("GET", `/v1/quantitatifs/${id}?ecran=1`) : { json: {} };
    const pdf = id ? await fetch(`${api}/v1/projects/${lire("projet")}/demande-de-devis.pdf?apercu=1`, { headers: { cookie: await cookie() } }) : null;
    let textePdf = "";
    if (pdf?.ok) {
      writeFileSync(f("pdf"), Buffer.from(await pdf.arrayBuffer()));
      textePdf = await new Promise((ok) => { const p = spawn("pdftotext", ["-layout", f("pdf"), "-"]); let o = ""; p.stdout.on("data", (d) => (o += d)); p.on("close", () => ok(o)); p.on("error", () => ok("")); });
    }
    writeFileSync(f("fin.json"), JSON.stringify(v, null, 1));
    sortir([
      "CONVERSATION :",
      ...lignesFil.map((m) => `${m.de === "artisan" ? "ARTISAN" : m.de === "mobiiz" ? "MOBIIZ" : "ÉCRAN"} : ${m.texte}`),
      "",
      "APPELS D'OUTILS DU CERVEAU :",
      ...journal.map((j) => `${j.outil} ${JSON.stringify(j.entree)} → ${String(j.resultat).split("\n")[0]}`),
      "",
      "LISTE DANS L'APPLI :",
      ...(v.lignes ?? []).map((l) => `- ${l.libelle} · ${l.texte ?? "sans quantité"} · ${l.origine === "devis" ? "du devis / dit par toi" : "calculé"}${l.hypothese ? ` · ⓘ ${l.hypothese} · Modifier` : l.a_confirmer || l.a_verifier ? ` · ⓘ ${l.raison ?? "Hypothèse à confirmer"} · Modifier` : ""}`),
      ...(v.a_chiffrer ?? []).map((q) => `- ${q.libelle} · ${q.mesure} · à chiffrer (${q.raison})`),
      `Questions encore ouvertes : ${[...(v.questions ?? []).map((q) => q.texte), ...(v.livraison ? [`${v.livraison.texte} (livraison, sans réponse)`] : [])].join(" | ") || "aucune"}`,
      `Habitudes appliquées sans question (modifiables d'un toucher) : ${(v.habitudes ?? []).map((h) => h.texte).join(" | ") || "aucune"}`,
      "",
      "LE PDF QUE REÇOIT LE NÉGOCE (aperçu) :",
      textePdf.trim() || "(pas de PDF)",
    ].join("\n"));
    break;
  }
  case "ecran":
    await ecran();
    break;
  default:
    throw new Error(`commande inconnue : ${commande}`);
}

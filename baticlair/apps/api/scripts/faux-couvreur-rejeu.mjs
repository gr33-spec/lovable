// LE FAUX COUVREUR, ENREGISTRÉ PUIS REJOUÉ (Greg, 30 novembre 2026 : « Génère les 50 conversations UNE fois, enregistre-les
// dans le dépôt, puis REJOUE-les à chaque vérification, sans les regénérer. Le juge ne relit que les conversations dont le
// résultat a changé. »). Aucun agent, aucun appel à la clé de Mobiiz : les gestes du couvreur et les appels d'outils du
// cerveau, tels qu'enregistrés, repartent sur le vrai serveur d'essai ; le vrai code les exécute.
//
//   node scripts/faux-couvreur-rejeu.mjs enregistrer <dossier-couvreur> <api> <scenario.json> <conv> <dossier-du-depot>
//   node scripts/faux-couvreur-rejeu.mjs rejouer <dossier-couvreur> <api> <relais> <conversation.json>
//   node scripts/faux-couvreur-rejeu.mjs tout <dossier-couvreur> <api> <relais> <dossier-du-depot>
//   node scripts/faux-couvreur-rejeu.mjs avancer <dossier-couvreur> <api> <conversation.json>
//     (le cerveau EN DIRECT : rejoue les gestes enregistrés de l'artisan jusqu'à son prochain message, l'envoie, et rend la
//     main ; un agent joue alors le tour du cerveau par le relais, comme en production. Conversation « vivant-<id> ».)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));
const CLI = join(ICI, "couvreur-api.mjs");
const LECTURES = process.env.FAUX_COUVREUR_LECTURES ?? join(ICI, "../../../packages/domain/test/lectures");
const [commande, ...args] = process.argv.slice(2);
const nom = (c) => c.replace(/[^\w-]/g, "_");
const lignesDe = (fichier) => (existsSync(fichier) ? readFileSync(fichier, "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x)) : []);
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Ce qui compte pour le juge : la liste de l'appli et le PDF du négoce, sans ce qui change à chaque fois (date, référence, adresse). */
function resultat(fin) {
  const liste = fin.split("\nLISTE DANS L'APPLI :\n")[1]?.split("\nLE PDF QUE REÇOIT LE NÉGOCE")[0]?.trim() ?? "";
  const pdf = (fin.split("LE PDF QUE REÇOIT LE NÉGOCE (aperçu) :\n")[1] ?? "")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !/(?:^|\s)chantier (?:rejeu-)?[\w-]+$|\d{1,2} \w+ 20\d\d$|^Réf\. CH-|@mobiiz\.test|^Page \d|^Toitures du Trégor|^TT$/.test(l))
    .join("\n");
  return { liste, pdf };
}

function cli(dossier, api, ...reste) {
  const r = spawnSync(process.execPath, [CLI, dossier, api, ...reste], { encoding: "utf8", env: { ...process.env, FAUX_COUVREUR_LECTURES: LECTURES } });
  return (r.stdout ?? "") + (r.stderr ?? "");
}

/** Range les gestes et les tours du cerveau d'une conversation jouée, et ce qu'elle a donné, dans un fichier du dépôt. */
function enregistrer(dossier, api, fichierScenario, conv, depot) {
  const scenarios = JSON.parse(readFileSync(fichierScenario, "utf8"));
  const s = (scenarios.scenarios ?? scenarios).find((x) => x.id === conv || `vivant-${x.id}` === conv);
  if (!s) throw new Error(`scénario ${conv} absent de ${fichierScenario}`);
  const etapes = lignesDe(join(dossier, `${nom(conv)}.etapes.jsonl`));
  const cerveau = lignesDe(join(dossier, `${nom(conv)}.cerveau.jsonl`));
  // Un tour du cerveau = ses appels d'outils, puis sa réponse ; un tour par message de l'artisan, dans l'ordre.
  const tours = [];
  let appels = [];
  for (const c of cerveau) {
    if ("reponse" in c) {
      tours.push({ appels, reponse: c.reponse });
      appels = [];
    } else appels.push({ nom: c.outil, entree: c.entree });
  }
  let t = 0;
  const gestes = etapes.map((e) => (e.type === "dire" ? { ...e, cerveau: tours[t++] ?? null } : e));
  const fin = cli(dossier, api, "fin", conv);
  mkdirSync(depot, { recursive: true });
  const sortie = join(depot, `${nom(s.id)}.json`);
  writeFileSync(sortie, `${JSON.stringify({ id: s.id, entree: s.entree, brief: s.brief, ouverture: s.ouverture ?? null, suite: s.suite ?? null, gestes, attendu: resultat(fin) }, null, 1)}\n`);
  process.stdout.write(`${sortie} : ${gestes.length} gestes, ${tours.length} tours du cerveau\n`);
}

/** Répond au serveur, pour UN tour du cerveau, avec les appels enregistrés (le serveur les exécute, comme en ligne). */
async function jouerLeTour(relais, projet, tour) {
  const f = (x) => join(relais, `${projet}.${x}.json`);
  for (let i = 0; i < 400 && !existsSync(f("tour")); i++) await attendre(150);
  if (!existsSync(f("tour"))) return false;
  for (const a of tour?.appels ?? []) {
    const id = `${Date.now()}${Math.random().toString().slice(2, 6)}`;
    writeFileSync(f("appel"), JSON.stringify({ id, nom: a.nom, entree: a.entree }));
    for (let i = 0; i < 2000 && !existsSync(f(`resultat-${id}`)); i++) await attendre(100);
    rmSync(f(`resultat-${id}`), { force: true });
  }
  writeFileSync(f("fin"), JSON.stringify({ texte: tour?.reponse ?? "" }));
  return true;
}

async function rejouer(dossier, api, relais, fichier) {
  const c = JSON.parse(readFileSync(fichier, "utf8"));
  const conv = `rejeu-${c.id}`;
  for (const x of readdirSync(dossier)) if (x.startsWith(`${nom(conv)}.`)) rmSync(join(dossier, x), { force: true });
  for (const g of c.gestes) {
    if (g.type === "nouveau") cli(dossier, api, "nouveau", conv, ...(g.depart ? [join(LECTURES, g.depart)] : []));
    else if (g.type === "toucher") cli(dossier, api, "toucher", conv, g.question, g.valeur === null ? "null" : String(g.valeur));
    else if (g.type === "calculer") cli(dossier, api, "calculer", conv, ...(g.suggestions ? [g.suggestions] : []));
    else if (g.type === "dire") {
      cli(dossier, api, "dire", conv, g.texte);
      const projet = JSON.parse(readFileSync(join(dossier, `${nom(conv)}.projet`), "utf8"));
      await jouerLeTour(relais, projet, g.cerveau);
      // Le message est reparti quand la réponse est écrite (le fichier « envoi » disparaît).
      for (let i = 0; i < 1200 && existsSync(join(dossier, `${nom(conv)}.envoi`)); i++) await attendre(250);
    }
    // FAUX_COUVREUR_TRACE=1 : l'écran après chaque geste (pour suivre un chiffre qui bouge), sans rien changer au rejeu.
    if (process.env.FAUX_COUVREUR_TRACE) process.stdout.write(`\n##### ${g.type} ${g.texte ?? g.question ?? ""} ${g.valeur ?? ""}\n${cli(dossier, api, "ecran", conv)}\n`);
  }
  const fin = cli(dossier, api, "fin", conv);
  writeFileSync(join(dossier, `${nom(conv)}.fin.txt`), fin);
  const maintenant = resultat(fin);
  const identique = maintenant.liste === c.attendu.liste && maintenant.pdf === c.attendu.pdf;
  return { id: c.id, identique, ...(identique ? {} : { avant: c.attendu, apres: maintenant, fin: join(dossier, `${nom(conv)}.fin.txt`) }) };
}

/** Le cerveau en direct : les gestes de l'artisan jusqu'à son prochain message (envoyé), puis la main à l'agent du cerveau. */
async function avancer(dossier, api, fichier) {
  const c = JSON.parse(readFileSync(fichier, "utf8"));
  const conv = `vivant-${c.id}`;
  const curseur = join(dossier, `${nom(conv)}.curseur`);
  if (!existsSync(curseur)) for (const x of readdirSync(dossier)) if (x.startsWith(`${nom(conv)}.`)) rmSync(join(dossier, x), { force: true });
  let i = existsSync(curseur) ? Number(readFileSync(curseur, "utf8")) : 0;
  // Le message d'avant est reparti (le cerveau a répondu) avant de rejouer la suite.
  for (let k = 0; k < 4800 && existsSync(join(dossier, `${nom(conv)}.envoi`)); k++) await attendre(250);
  for (; i < c.gestes.length; i++) {
    const g = c.gestes[i];
    if (g.type === "nouveau") cli(dossier, api, "nouveau", conv, ...(g.depart ? [join(LECTURES, g.depart)] : []));
    else if (g.type === "toucher") process.stdout.write(cli(dossier, api, "toucher", conv, g.question, g.valeur === null ? "null" : String(g.valeur)).split("\n").filter((l) => /^REFUSÉ/.test(l)).join("\n"));
    else if (g.type === "calculer") cli(dossier, api, "calculer", conv, ...(g.suggestions ? [g.suggestions] : []));
    else if (g.type === "dire") {
      cli(dossier, api, "dire", conv, g.texte);
      writeFileSync(curseur, String(i + 1));
      process.stdout.write(`MESSAGE DE L'ARTISAN ENVOYÉ (conversation ${conv}) : « ${g.texte} »\nÀ toi : joue le tour du cerveau pour la conversation ${conv}.\n`);
      return;
    }
  }
  writeFileSync(curseur, String(i));
  process.stdout.write(`FIN : tous les gestes de l'artisan sont rejoués (conversation ${conv}).\n`);
}

if (commande === "avancer") {
  const [dossier, api, fichier] = args;
  await avancer(dossier, api, fichier);
} else if (commande === "enregistrer") {
  const [dossier, api, scenario, conv, depot] = args;
  enregistrer(dossier, api, scenario, conv, depot);
} else if (commande === "rejouer") {
  const [dossier, api, relais, fichier] = args;
  process.stdout.write(`${JSON.stringify(await rejouer(dossier, api, relais, fichier), null, 1)}\n`);
} else if (commande === "tout") {
  const [dossier, api, relais, depot] = args;
  const bilan = [];
  for (const x of readdirSync(depot).filter((y) => y.endsWith(".json")).sort()) {
    const r = await rejouer(dossier, api, relais, join(depot, x));
    bilan.push(r);
    process.stdout.write(`${r.identique ? "IDENTIQUE" : "CHANGÉ   "} ${r.id}${r.fin ? `  → ${r.fin}` : ""}\n`);
  }
  writeFileSync(join(dossier, "rejeu-bilan.json"), JSON.stringify(bilan, null, 1));
  process.stdout.write(`${bilan.filter((b) => b.identique).length} identiques, ${bilan.filter((b) => !b.identique).length} changées sur ${bilan.length}\n`);
} else {
  process.stdout.write("commandes : enregistrer | rejouer | tout\n");
}

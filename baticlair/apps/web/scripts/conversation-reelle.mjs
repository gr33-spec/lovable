// UNE VRAIE CONVERSATION À VOIX HAUTE (Greg, 26 décembre 2026 : « fais deux vraies conversations de test, sur iPhone Safari
// simulé et sur ordinateur, de 2 à 3 minutes chacune »). Contre le site de TEST seulement, avec un compte jetable qu'il crée et supprime lui-même (mot de
// passe tiré au hasard, jamais écrit ; e-mail non confirmé, donc sans l'IA de lecture) : le micro du
// navigateur est remplacé par des phrases dites (fabriquées par la voix du serveur), la conversation passe pour de vrai.
//   node scripts/conversation-reelle.mjs iphone|ordinateur
// Sortie : conversation-<profil>/ (fil, consommation, captures). Une conversation coûte (quelques dizaines de centimes au plus).
import { mkdirSync, writeFileSync } from "node:fs";
import process from "node:process";
import { chromium, devices } from "@playwright/test";

const BASE = process.env.VOIX_BASE ?? "https://test.mobiiz.fr";
if (/(^|\/\/)(www\.)?mobiiz\.fr/.test(BASE)) throw new Error("Jamais sur la production.");
const profil = process.argv[2] === "iphone" ? "iphone" : "ordinateur";
const DUREE_S = Number(process.env.VOIX_DUREE_S ?? 180);
// LA TÉLÉ ALLUMÉE (Greg, 27 décembre 2026 : « teste avec un fond sonore réel, zéro fragment parasite affiché ou pris comme réponse ») :
// de vraies voix du domaine public (théâtre, émission de radio à plusieurs), puis un chantier (marteau, disqueuse), en continu.
const FOND = process.argv[3] === "tele";
const FONDS = [
  ["théâtre", "https://archive.org/download/collection_piecesen1acteetmonologues_001_0911_librivox/petiterevoltee_feydeau_ezwa_64kb.mp3", "bytes=300000-1500000"],
  ["radio", "https://archive.org/download/logopodcast_202001/RCC%232%20-%20Willow.mp3", "bytes=24000000-29000000"],
];
/** La télé, au micro : cette part de la force de l'artisan (téléphone en main, télé à deux ou trois mètres). */
const FORCE_FOND = Number(process.env.VOIX_FOND ?? 0.25);
const dossier = `conversation-${profil}${process.argv[3] === "tele" ? "-tele" : ""}`;
mkdirSync(dossier, { recursive: true });
const dire = (t) => process.stdout.write(`${t}\n`);

// Le chantier de départ (texte déjà au propre) ouvre la discussion avec ses questions ; tout le reste se dit à voix haute.
const DEPART = {
  iphone: "Couverture zinc joint debout, longueur 17 m, rampant 5 m\nGouttière zinc dév. 25, 17 m\nCrochets de gouttière\nPattes\nVolige 18×200\nPointes\nBandes porte-solin 6 m\nHabillage de rive gauche",
  ordinateur: "Couverture ardoise 32×22, 60 m²\nLiteaux 18×38\nPointes\nFaîtage zinc 10 m\nGouttière zinc dév. 25, 12 m\n1 descente zinc 3 m",
}[profil];
const REPONSES = [
  [/commune|où (?:se trouve|est)|quelle ville/i, "Le chantier est à Paimpol."],
  [/oublis|suggèr|chantier (?:est )?complet|ajouter autre/i, "Non merci, mon chantier est complet."],
  [/épaisseur/i, "Zéro soixante-cinq."],
  [/façonn|pli(?:es|er|ées)|toutes? faites?/i, "Je façonne tout moi-même."],
  [/crochets?.*(?:façade|bandeau|chevron|dessus)|fix/i, "En façade, sur le bandeau."],
  [/habitudes|valeurs courantes|tu confirmes/i, "Oui, c'est bon."],
  [/modèle|demi-ronde|nantaise/i, "Demi-ronde."],
  [/je garde \?|ces valeurs/i, "Oui, c'est bon."],
  [/matière/i, "En zinc."],
  [/ardoise.*(?:choix|qualité)|choix/i, "Espagne, premier choix."],
  [/hauteur/i, "Trois mètres."],
  [/coudes/i, "Deux coudes."],
  [/finition|aspect|naturel/i, "Zinc naturel."],
];
const SUITES = ["Finalement, mets huit mètres de gouttière en plus.", "Pourquoi tu as mis autant de pointes ?", "D'accord, c'est parfait, merci."];
const JNSP = "Je ne sais pas.";
const COUPER = "Attends, attends, stop.";

const navigateur = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {}),
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const contexte = await navigateur.newContext(profil === "iphone" ? { ...devices["iPhone 13"], locale: "fr-FR", serviceWorkers: "block", recordVideo: { dir: dossier, size: devices["iPhone 13"].viewport } } : { viewport: { width: 1440, height: 900 }, locale: "fr-FR", serviceWorkers: "block", recordVideo: { dir: dossier, size: { width: 1440, height: 900 } } });
await contexte.addInitScript((iphone) => {
  // La règle de Safari : le micro est refusé quand la page est réglée sur « playback » (la panne du 26 décembre 2026).
  const son = { type: "auto" };
  if (iphone) Object.defineProperty(navigator, "audioSession", { value: son, configurable: true });
  let ctx, sortie;
  const flux = async () => {
    if (iphone && son.type === "playback") throw new DOMException("AudioSession category is not compatible with audio capture", "InvalidStateError");
    ctx ??= new AudioContext();
    await ctx.resume();
    if (!sortie) {
      sortie = ctx.createMediaStreamDestination();
      // Le souffle d'un vrai micro : sans lui, le navigateur n'envoie rien entre deux phrases et la fin d'une phrase ne s'entend pas.
      const souffle = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = souffle.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * 0.004;
      const n = ctx.createBufferSource();
      n.buffer = souffle;
      n.loop = true;
      n.connect(sortie);
      n.start();
    }
    return sortie.stream.clone();
  };
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: flux, enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {} }, configurable: true });
  const force = (son) => { const d = son.getChannelData(0); let e = 0; for (let i = 0; i < d.length; i += 7) e += d[i] * d[i]; return Math.sqrt((e * 7) / d.length); };
  window.__fort = async (b64) => { await flux(); return force(await ctx.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer)); };
  window.__fond = async (urls, part) => {
    await flux();
    const volume = ctx.createGain();
    volume.connect(sortie);
    const pistes = [];
    for (const u of urls) pistes.push(await ctx.decodeAudioData(await (await fetch(u)).arrayBuffer()));
    // Le chantier : coups de marteau et disqueuse.
    const c = ctx.createBuffer(1, ctx.sampleRate * 20, ctx.sampleRate);
    const d = c.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / ctx.sampleRate;
      d[i] = (Math.random() - 0.5) * Math.exp(-((t * 1.7) % 1) * 30) * 0.9 + (t % 10 > 6 ? Math.sin(t * 2 * Math.PI * 730 + 3 * Math.sin(t * 40)) * 0.12 + (Math.random() - 0.5) * 0.2 : 0);
    }
    pistes.push(c);
    let quand = ctx.currentTime;
    // Une minute de chaque, en boucle.
    for (let k = 0; k < 6; k++) {
      const son = pistes[k % pistes.length];
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = (0.09 * part) / Math.max(0.005, force(son));
      s.buffer = son;
      s.loop = true;
      s.connect(g).connect(volume);
      s.start(quand, 0);
      s.stop(quand + 60);
      quand += 60;
    }
  };
  window.__parler = async (b64) => {
    const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await flux();
    const son2 = await ctx.decodeAudioData(octets.buffer);
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = 0.09 / Math.max(0.005, force(son2));
    s.buffer = son2;
    s.connect(g).connect(sortie);
    s.start();
    await new Promise((ok) => (s.onended = ok));
    return son2.duration;
  };
  // Les deux voix dans un seul fichier, pour la vidéo (l'enregistrement de l'écran est muet).
  window.__enregistrer = async (voix) => {
    await flux();
    const mix = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(sortie.stream).connect(mix);
    ctx.createMediaStreamSource(voix).connect(mix);
    const morceaux = [];
    const m = new MediaRecorder(mix.stream);
    m.ondataavailable = (e) => morceaux.push(e.data);
    m.start(500);
    window.__son = { debut: Date.now(), finir: () => new Promise((ok) => { m.onstop = async () => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(",")[1]); f.readAsDataURL(new Blob(morceaux)); }; m.stop(); }) };
  };
  // Ce que montre l'animation, dix fois par seconde : son état et la hauteur de l'onde.
  window.__onde = [];
  setInterval(() => {
    const o = document.querySelector("[data-resonance][data-state]");
    if (!o) return;
    const ys = [...o.querySelectorAll("[data-k]")].flatMap((n) => n.getAttribute("d").split("L").map((x) => Number(x.trim().split(" ")[1])));
    window.__onde.push([Date.now(), o.getAttribute("data-state"), Math.round(Math.max(...ys) - Math.min(...ys))]);
  }, 100);
  const Vrai = window.RTCPeerConnection;
  window.__pcs = [];
  window.__journal = [];
  window.RTCPeerConnection = class extends Vrai {
    constructor(...a) {
      super(...a);
      this.addEventListener("track", (e) => window.__enregistrer?.(e.streams[0]));
      // L'ÉCHO DU TÉLÉPHONE (essais de Greg, 26 décembre 2026 : « j'ai le sentiment qu'il s'entend parler ») : la voix de Mobiiz
      // revient dans le micro, plus faible et en retard, comme par le haut-parleur d'un iPhone posé.
      this.addEventListener("track", async (e) => {
        await flux();
        const retard = ctx.createDelay(1);
        retard.delayTime.value = 0.12;
        const volume = ctx.createGain();
        volume.gain.value = 0.3;
        ctx.createMediaStreamSource(e.streams[0]).connect(retard).connect(volume).connect(sortie);
      });
      window.__pcs.push(this);
    }
    // Le journal des échanges (sans le son) : ce qui coupe une phrase se lit ici.
    createDataChannel(...a) {
      const canal = super.createDataChannel(...a);
      const noter = (sens, brut) => {
        const e = JSON.parse(brut);
        if (e.type === "response.output_audio_transcript.done" && e.transcript) window.__dit = e.transcript;
        if (/delta|content_part|output_item|rate_limits|conversation\.item\.(added|done|created)/.test(e.type)) return;
        const td = e.session?.audio?.input?.turn_detection;
        window.__journal.push([Date.now(), sens, e.type, e.transcript ?? e.error?.message ?? e.response?.status_details?.reason ?? e.response?.status ?? (td ? `interrompt=${td.interrupt_response} répond=${td.create_response}` : "") ?? ""].join(" "));
      };
      canal.addEventListener("message", (m) => noter("<", m.data));
      const envoyer = canal.send.bind(canal);
      canal.send = (x) => (noter(">", x), envoyer(x));
      return canal;
    }
  };
  window.__voixRecue = async () => {
    let r = { octets: 0, energie: 0 };
    for (const pc of window.__pcs) (await pc.getStats().catch(() => new Map())).forEach((x) => x.type === "inbound-rtp" && x.kind === "audio" && (r = { octets: r.octets + (x.bytesReceived ?? 0), energie: r.energie + (x.totalAudioEnergy ?? 0) }));
    return r;
  };
}, profil === "iphone");
// Les écrans d'un site construit ici (`SITE_LOCAL`), à l'adresse du site de test : le serveur (`/v1`) reste le vrai.
if (process.env.SITE_LOCAL)
  await contexte.route(
    (u) => u.origin === new URL(BASE).origin && !u.pathname.startsWith("/v1/"),
    async (r) => {
      const u = new URL(r.request().url());
      const rep = await fetch(`${process.env.SITE_LOCAL}${u.pathname}${u.search}`, { headers: { accept: r.request().headers().accept ?? "*/*", ...(r.request().headers().rsc ? { rsc: "1" } : {}) }, redirect: "manual" });
      const entetes = Object.fromEntries([...rep.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding)$/.test(k)));
      await r.fulfill({ status: rep.status, headers: entetes, body: Buffer.from(await rep.arrayBuffer()) });
    },
  );
if (FOND)
  for (const [i, [nom, url, range]] of FONDS.entries()) {
    const r = await fetch(url, { headers: { range } });
    if (!r.ok) throw new Error(`fond sonore ${nom} : ${r.status}`);
    const corps = Buffer.from(await r.arrayBuffer());
    dire(`fond sonore « ${nom} » : ${Math.round(corps.length / 1000)} Ko`);
    await contexte.route(`**/__fond-${i}.mp3`, (x) => x.fulfill({ status: 200, contentType: "audio/mpeg", body: corps }));
  }
const page = await contexte.newPage();
const videoDepuis = Date.now();
const conso = [];
const erreurs = [];
page.on("request", (r) => {
  if (r.url().endsWith("/v1/voix/conversation/usage")) conso.push(r.postDataJSON());
  if (r.url().endsWith("/v1/voix/conversation/echec")) erreurs.push(r.postDataJSON());
});
page.on("pageerror", (e) => erreurs.push(String(e).slice(0, 300)));

await page.goto(`${BASE}/connexion`, { waitUntil: "load" });
await page.waitForTimeout(2_500);
const appel = (chemin, body, methode = "POST") =>
  page.evaluate(
    async ({ chemin, body, methode }) => {
      const c = localStorage.getItem("baticlair.companyId");
      const r = await fetch(chemin, { method: methode, headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), ...(c ? { "x-company-id": c } : {}) }, body: JSON.stringify(body) });
      return { statut: r.status, json: await r.json().catch(() => null) };
    },
    { chemin, body, methode },
  );
const inscrit = await appel("/v1/auth/sign-up/email", { name: "", email: `voix-${Date.now()}@example.fr`, password: crypto.randomUUID() });
const entreprise = await appel("/v1/companies", { name: "Essai voix", trades: ["roofing"], departement: "22", telephone: "0600000000", parcours: "essai" });
if (inscrit.statut !== 200 || !entreprise.json?.id) throw new Error(`compte jetable : ${inscrit.statut} ${entreprise.statut}`);
await page.evaluate((id) => localStorage.setItem("baticlair.companyId", id), entreprise.json.id);
const cgu = await page.evaluate(() => fetch("/v1/health").then((r) => r.status));
dire(`compte jetable prêt (${cgu})`);
await appel("/v1/me/cgu", { version: process.env.VERSION_CGU ?? "2026-12-26" });
const supprimer = async () => dire(`compte jetable supprimé : ${(await appel("/v1/me", { confirm: "SUPPRIMER" }, "DELETE").catch(() => ({ statut: "?" }))).statut}`);
const cree = await appel("/v1/quantitatifs", { dictee: DEPART, propre: true });
if (!cree.json?.projetId) {
  await supprimer();
  throw new Error(`chantier : ${cree.statut} ${JSON.stringify(cree.json).slice(0, 200)}`);
}

async function jouer() {
  // Les phrases de l'artisan, dites par la voix du serveur (mp3), avant d'ouvrir la conversation.
  const sons = {};
  for (const t of new Set([...REPONSES.map((r) => r[1]), ...SUITES, JNSP, COUPER])) {
    // Un extrait parfois rendu muet par la synthèse (27 décembre 2026 : « Demi-ronde » jamais dit) : redemandé, trois fois au plus.
    for (let essai = 0; essai < 3 && !(sons[t] && (await page.evaluate((b) => window.__fort(b), sons[t])) > 0.02); essai++) sons[t] = await page.evaluate(async (texte) => {
      const r = await fetch("/v1/voix", { method: "POST", headers: { "content-type": "application/json", "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" }, body: JSON.stringify({ texte }) });
      if (r.status !== 200 && r.status !== 201) throw new Error(`voix de l'artisan : ${r.status} ${r.headers.get("x-voix") ?? ""}`);
      const o = new Uint8Array(await r.arrayBuffer());
      let s = "";
      for (const c of o) s += String.fromCharCode(c);
      return btoa(s);
    }, t);
  }
  dire(`${Object.keys(sons).length} phrases prêtes`);

  await page.goto(`${BASE}/chantiers/${cree.json.projetId}`, { waitUntil: "load" });
await page.waitForTimeout(2_500);
  await page.screenshot({ path: `${dossier}/0-avant.png` });
  await page.getByRole("button", { name: "Parler avec Mobiiz" }).last().click();
  const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
  await panneau.waitFor({ timeout: 30_000 }).catch(() => undefined);
  if (!(await panneau.isVisible())) {
    await page.screenshot({ path: `${dossier}/echec.png` });
    dire(`ÉCHEC : la conversation ne s'est pas ouverte. ${JSON.stringify(erreurs)}`);
    process.exitCode = 1;
    return;
  }
  const debut = Date.now();
  const fil = [];
  const s = () => Math.round((Date.now() - debut) / 1000);
  const etat = () => panneau.locator("[data-resonance]").first().getAttribute("data-state").catch(() => "");
  const derniere = () => page.evaluate(() => window.__dit ?? "");
  if (FOND) await page.evaluate(({ n, part }) => window.__fond(Array.from({ length: n }, (_, i) => `/__fond-${i}.mp3`), part), { n: FONDS.length, part: FORCE_FOND });
  /** Mobiiz a fini de parler : il écoute depuis deux secondes, avec une phrase neuve. */
  const attendre = async (avant) => {
    let depuis = 0;
    for (let i = 0; i < 160; i++) {
      const [e, d] = [await etat(), await derniere()];
      depuis = (e === "idle" || (FOND && e === "listen")) && d && d !== avant ? depuis + 1 : 0;
      if (depuis >= 8) return d;
      await page.waitForTimeout(250);
    }
    return (await derniere()) || "(rien)";
  };
  let dit = "";
  // Tout ce que la conversation montre comme dit par l'artisan, écran après écran.
  const vus = new Set();
  const affiches = () => page.evaluate(() => [...document.querySelectorAll("[data-fil-voix] .self-end, [role=dialog] li.self-end")].map((x) => x.innerText.trim())).catch(() => []);
  let suite = 0;
  const deja = {};
  while (s() < DUREE_S) {
    // On l'interrompt à la voix, une fois, en pleine phrase (Greg : « comme avec ChatGPT ou Claude »).
    if (fil.length === 4) {
      for (let i = 0; i < 80 && (await etat()) !== "speak"; i++) await page.waitForTimeout(150);
      const t0 = Date.now();
      await page.evaluate((b) => window.__parler(b), sons[COUPER]);
      const finPhrase = Date.now();
      while (Date.now() - finPhrase < 6_000 && (await etat()) === "speak") await page.waitForTimeout(100);
      dire(`[${s()} s] INTERRUPTION : phrase dite en ${finPhrase - t0} ms, Mobiiz ${(await etat()) === "speak" ? "PARLE TOUJOURS" : `s'est tu ${Date.now() - finPhrase} ms après`}`);
    }
    const mobiiz = await attendre(dit);
    dit = mobiiz;
    fil.push({ s: s(), de: "mobiiz", texte: mobiiz });
    dire(`[${s()} s] Mobiiz : ${mobiiz}`);
    for (const x of await affiches()) vus.add(x);
    await page.screenshot({ path: `${dossier}/${String(fil.length).padStart(2, "0")}.png` });
    if (s() >= DUREE_S - 8) break;
    const posee = (mobiiz.match(/[^.!?]*\?.*$/s)?.[0] ?? "").trim();
    const question = posee ? REPONSES.find(([re]) => re.test(posee)) : undefined;
    let phrase = question?.[1] ?? (/\?/.test(mobiiz) && suite === 0 ? JNSP : SUITES[suite++]);
    if (!phrase) break;
    if ((deja[phrase] = (deja[phrase] ?? 0) + 1) > 2) phrase = SUITES[suite++] ?? JNSP;
    fil.push({ s: s(), de: "artisan", texte: phrase });
    dire(`[${s()} s] Artisan : ${phrase}`);
    fil[fil.length - 1].debut = Date.now();
    await page.evaluate((b) => window.__parler(b), sons[phrase]);
    fil[fil.length - 1].fin = Date.now();
    // Sans réaction en 12 secondes, il se répète, comme tout le monde (compté : c'est une phrase que le bruit a couverte).
    for (let i = 0; i < 80 && (await derniere()) === dit; i++) await page.waitForTimeout(150);
    if ((await derniere()) === dit && !/think|speak/.test((await etat()) ?? "")) {
      dire(`[${s()} s] RÉPÉTÉ (pas entendu) : ${phrase}`);
      await page.evaluate((b) => window.__parler(b), sons[phrase]);
    }
  }
  const voix = await page.evaluate(() => window.__voixRecue());
  const duree = s();
  const son = await page.evaluate(async () => (window.__son ? { debut: window.__son.debut, b64: await window.__son.finir() } : null));
  if (son) writeFileSync(`${dossier}/son.webm`, Buffer.from(son.b64, "base64"));
  const onde = await page.evaluate(() => window.__onde);
  for (const l of await page.evaluate(() => window.__journal)) { const [t, ...r] = l.split(" "); console.log(`J ${((Number(t) - debut) / 1000).toFixed(1)} ${r.join(" ").slice(0, 260)}`); }
  for (const x of await affiches()) vus.add(x);
  const entendu = [...vus];
  await page.getByRole("button", { name: "Fermer la conversation" }).click().catch(() => undefined);
  await page.waitForTimeout(4_000);
  await page.screenshot({ path: `${dossier}/fin.png`, fullPage: true });
  // L'onde suit-elle la voix ? Au plus haut, elle doit dépasser nettement la respiration (87 pendant une réponse sans niveau).
  const haut = (e) => { const h = onde.filter((x) => x[1] === e).map((x) => x[2]).sort((a, b) => a - b); return h[Math.floor(h.length * 0.9)] ?? 0; };
  // Tout ce que l'écran a noté comme dit par l'artisan : son écho n'y est jamais.
  dire(`Entendu à l'écran : ${JSON.stringify(entendu)}`);
  const plat = (x) => x.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, " ").replace(/demironde/g, "demi ronde").split(/\s+/).filter((m) => m.length > 2);
  const siens = new Set([...plat(DEPART), ...fil.filter((f) => f.de === "artisan").flatMap((f) => plat(f.texte)), ...plat(`Oui c'est bon ${COUPER} 0,65 65 8 2 3 mètres m descente`)]);
  const parasites = entendu.filter((t) => { const m = plat(t); return m.length > 0 && m.filter((x) => siens.has(x)).length / m.length < 0.5; });
  dire(`FRAGMENTS PARASITES${FOND ? " (télé allumée)" : ""} : ${parasites.length} ${JSON.stringify(parasites)} ; « C'est à moi que tu parles ? » : ${fil.filter((f) => /à moi que tu parles/.test(f.texte)).length}`);
  dire(`Onde (90 % des images sous) : écoute ${haut("listen")}, réponse ${haut("speak")}, repos ${haut("idle")}`);
  const total = conso.reduce((t, u) => Object.fromEntries(Object.keys({ ...t, ...u }).map((k) => [k, (t[k] ?? 0) + (u[k] ?? 0)])), {});
  const bilan = { profil, duree, voixRecue: voix, consommation: total, reponses: conso.length, erreurs, url: page.url(), ecran: (await page.locator("main").innerText().catch(() => "")).slice(0, 4000), fil, videoDepuis, sonDepuis: son?.debut, onde };
  writeFileSync(`${dossier}/bilan.json`, JSON.stringify(bilan, null, 1));
  dire(JSON.stringify({ ...bilan, fil: undefined, onde: undefined }));
}
try {
  await jouer();
} finally {
  await supprimer();
  await contexte.close();
  await navigateur.close();
}

// UNE VRAIE CONVERSATION À VOIX HAUTE, MESURÉE (Greg, 27 décembre 2026 : « la voix démarre en moins d'une seconde, pire cas 1,5 s,
// sur au moins 50 tours », « même liste en vocal et en texte »). L'écran, le cerveau et le moteur sont ceux de CETTE branche, sur une base
// jetable (VOIX_BASE) ; seule la voix passe par le site de test (VOIX_SITE), qui a la clé, avec un compte jetable créé et supprimé ici.
// Le micro du navigateur est remplacé par des phrases dites (la voix du serveur) ; l'écho d'un téléphone posé y revient.
//   node scripts/conversation-reelle.mjs iphone|ordinateur [tele]      (chantiers : VOIX_CAS=A,B)
// Sortie : conversation-<profil>/ : fil, délais, tableau à la voix et par écrit, captures, vidéo, son.
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { chromium, devices } from "@playwright/test";

// LE BANC COMPLET (27 décembre 2026) : 22 conversations, 150 phrases et plus, six timbres, avec et sans bruit (`banc-vocal/`). Son coût se lit
// sans rien dépenser : node scripts/conversation-reelle.mjs cout ; il se lance en une commande : scripts/banc-vocal/lancer.sh
const BANC = JSON.parse(readFileSync(new URL("./banc-vocal/conversations.json", import.meta.url), "utf8"));
// L'EXAMEN FINAL (Greg, 27 décembre 2026) : les cinq dictées réelles du banc écrit (E01 à E05), dites à voix haute (VOIX_CAS=X1,…,X5).
// Hors du banc complet : elles ne partent que nommées.
const EXAMEN = Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`X${i}`, { voix: "nette", bruit: false, phrases: JSON.parse(readFileSync(new URL(`../../api/test/passe-lancement/scenarios/E0${i}.json`, import.meta.url), "utf8")).phrases.map((x) => x.texte ?? x) }]));
const TOUS = { ...BANC, ...EXAMEN };
/** Dollars : mesurés le 27 décembre 2026 (0,38 $ de cerveau pour 50 phrases dites puis rejouées par écrit), tarifs OpenAI du même jour. */
const PRIX = { cerveauParPhrase: 0.0076, transcriptionParMinute: 0.006, voixParCaractere: 15 / 1_000_000, reponsesEnPlus: 1.5, minutesParPhrase: 0.25, caracteresDeMobiiz: 75 };
function coutDuBanc(cles) {
  const phrases = cles.flatMap((k) => TOUS[k].phrases);
  const tours = Math.round(phrases.length * PRIX.reponsesEnPlus);
  const cerveau = tours * PRIX.cerveauParPhrase;
  const ecoute = tours * PRIX.minutesParPhrase * PRIX.transcriptionParMinute;
  const voix = (tours * PRIX.caracteresDeMobiiz + (phrases.join("").length + cles.length * 250) * 1.2) * PRIX.voixParCaractere;
  return { conversations: cles.length, avecBruit: cles.filter((k) => TOUS[k].bruit).length, phrases: phrases.length, tours, cerveau, ecoute, voix, total: cerveau + ecoute + voix };
}
if (process.argv[2] === "cout") {
  const c = coutDuBanc(Object.keys(BANC));
  const usd = (x) => `${x.toFixed(2).replace(".", ",")} $`;
  console.log(`${c.conversations} conversations (${c.avecBruit} avec du bruit), ${c.phrases} phrases écrites, environ ${c.tours} avec les réponses aux questions.\nCerveau (voix, puis les mêmes mots par écrit) : ${usd(c.cerveau)}\nÉcoute et transcription : ${usd(c.ecoute)}\nVoix de Mobiiz et des artisans simulés : ${usd(c.voix)}\nTOTAL ESTIMÉ : ${usd(c.total)} (compter jusqu'à ${usd(c.total * 1.5)})`);
  process.exit(0);
}
const BASE = process.env.VOIX_BASE ?? "http://localhost:3000";
const SITE = process.env.VOIX_SITE ?? "https://test.mobiiz.fr";
if (/(^|\/\/)(www\.)?mobiiz\.fr/.test(BASE) || /(^|\/\/)(www\.)?mobiiz\.fr/.test(SITE)) throw new Error("Jamais sur la production.");
const DB = /baticlair_(banc|fc|test)/.test(process.env.DATABASE_URL ?? "") ? process.env.DATABASE_URL.split("?")[0] : null;
if (!DB) throw new Error("Base jetable seulement (baticlair_banc).");
const profil = process.argv[2] === "iphone" ? "iphone" : "ordinateur";
// LA TÉLÉ ALLUMÉE (Greg, 27 décembre 2026 : « teste avec un fond sonore réel, zéro fragment parasite affiché ou pris comme réponse ») :
// de vraies voix du domaine public (théâtre, émission de radio à plusieurs), puis un chantier (marteau, disqueuse), en continu.
const PARTIE = /^(\d+)\/(\d+)$/.exec(process.env.VOIX_PARTIE ?? "");
let FOND = process.argv[3] === "tele";
/** Le bruit peut venir dans une des conversations de cette passe. */
const BRUIT_POSSIBLE = FOND || !!PARTIE;
const FONDS = [
  ["théâtre", "https://archive.org/download/collection_piecesen1acteetmonologues_001_0911_librivox/petiterevoltee_feydeau_ezwa_64kb.mp3", "bytes=300000-1500000"],
  ["radio", "https://archive.org/download/logopodcast_202001/RCC%232%20-%20Willow.mp3", "bytes=24000000-29000000"],
];
/** La télé, au micro : cette part de la force de l'artisan (téléphone en main, télé à deux ou trois mètres). */
const FORCE_FOND = Number(process.env.VOIX_FOND ?? 0.25);
const dossier = `conversation-${profil}${process.argv[3] === "tele" ? "-tele" : ""}${PARTIE ? `-banc${PARTIE[1]}` : ""}`;
mkdirSync(dossier, { recursive: true });
const dire = (t) => process.stdout.write(`${t}\n`);


// Les questions qui peuvent venir, et ce qu'il répond.
const REPONSES = [
  [/ajoute aussi/i, "Vas-y, mets-les."],
  [/commune|où est|quelle ville/i, "C'est à Paimpol."],
  [/façonn|pliage|pli(?:es|er|ées)/i, "Je façonne tout moi-même."],
  [/modèle.*goutti|demi-ronde|nantaise/i, "Demi-ronde."],
  [/hauteur/i, "Trois mètres."],
  [/combien de descentes/i, "Une seule."],
  [/taille|quelle fenêtre/i, "Du M K zéro quatre."],
  [/fa[iî]tage.*combien|longueur/i, "Dix mètres."],
  [/surface|combien de m/i, "Soixante mètres carrés."],
  [/format/i, "Trente-deux vingt-deux."],
  [/qualité|choix/i, "Espagne, premier choix."],
];
const JNSP = "Je sais pas.";
/** Les conversations du banc : ses phrases (`banc-vocal/conversations.json`). */
const CAS = Object.fromEntries(Object.entries(TOUS).map(([k, c]) => [k, c.phrases]));
/** Six timbres tirés des deux voix du serveur : la vitesse change aussi la hauteur ; « telephone » n'a plus ni graves ni aigus. */
const TIMBRES = { nette: {}, pressee: { vitesse: 1.13 }, posee: { vitesse: 0.94, conversation: true }, grave: { vitesse: 0.86 }, vive: { vitesse: 1.06, conversation: true }, telephone: { bande: true } };
const voulus = PARTIE ? Object.keys(BANC).filter((_, i) => i % Number(PARTIE[2]) === Number(PARTIE[1]) - 1) : (process.env.VOIX_CAS || "A,B,C,D,E,F").split(",");
const PLAFOND_USD = Number(process.env.VOIX_PLAFOND_USD ?? "1.5");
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
  window.__parler = async (b64, timbre = {}) => {
    // Une longue dictée : ses morceaux à la suite, avec la respiration d'une fin de phrase (0,25 s).
    if (Array.isArray(b64)) {
      let duree = 0;
      for (const [i, un] of b64.entries()) {
        duree += await window.__parler(un, timbre);
        if (i < b64.length - 1) await new Promise((ok) => setTimeout(ok, 250));
      }
      return duree;
    }
    const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await flux();
    const son2 = await ctx.decodeAudioData(octets.buffer);
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = 0.09 / Math.max(0.005, force(son2));
    s.buffer = son2;
    s.playbackRate.value = timbre.vitesse ?? 1;
    if (timbre.bande) {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1_100;
      f.Q.value = 0.55;
      s.connect(f).connect(g).connect(sortie);
    } else s.connect(g).connect(sortie);
    s.start();
    await new Promise((ok) => (s.onended = ok));
    return son2.duration;
  };
  // Les deux voix dans un seul fichier, pour la vidéo (l'enregistrement de l'écran est muet).
  let mix = null;
  const melange = async () => {
    await flux();
    if (mix) return mix;
    mix = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(sortie.stream.clone()).connect(mix);
    const morceaux = [];
    const m = new MediaRecorder(mix.stream);
    m.ondataavailable = (e) => morceaux.push(e.data);
    m.start(500);
    window.__son = { debut: Date.now(), finir: () => new Promise((ok) => { m.onstop = async () => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(",")[1]); f.readAsDataURL(new Blob(morceaux)); }; m.stop(); }) };
    return mix;
  };
  window.__enregistrer = async (voix) => ctx.createMediaStreamSource(voix).connect(await melange());
  // La voix de lecture sort par le haut-parleur : elle entre dans l'enregistrement, et revient un peu dans le micro, comme en vrai.
  const brancher = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (vers, ...a) {
    const r = brancher.call(this, vers, ...a);
    if (vers instanceof AudioDestinationNode) {
      const c = vers.context;
      if (!c.__sortie) {
        c.__sortie = c.createMediaStreamDestination();
        void melange().then((m) => {
          const s = ctx.createMediaStreamSource(c.__sortie.stream);
          brancher.call(s, m);
          const retard = ctx.createDelay(1);
          retard.delayTime.value = 0.12;
          const volume = ctx.createGain();
          volume.gain.value = 0.15;
          brancher.call(brancher.call(brancher.call(s, retard), volume), sortie);
        });
      }
      brancher.call(this, c.__sortie);
    }
    return r;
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

// ——— Le compte de la voix (site de test) et celui du chantier (ici) ———
const jeton = { cookie: "", entreprise: "" };
const auSite = async (chemin, corps, methode = "POST") => {
  const r = await fetch(`${SITE}${chemin}`, { method: methode, headers: { "content-type": "application/json", origin: SITE, "idempotency-key": crypto.randomUUID(), ...(jeton.cookie ? { cookie: jeton.cookie } : {}), ...(jeton.entreprise ? { "x-company-id": jeton.entreprise } : {}) }, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const c = r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  if (c && !jeton.cookie) jeton.cookie = c;
  return r;
};
const compte = async (appel) => {
  const email = `voix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.fr`;
  const i = await appel("/v1/auth/sign-up/email", { name: "", email, password: crypto.randomUUID() });
  const e = await appel("/v1/companies", { name: "Essai voix", trades: ["roofing"], departement: "22", telephone: "0600000000", parcours: "essai" });
  const id = (await (typeof e.json === "function" ? e.json() : e.json))?.id;
  if (!id) throw new Error(`compte jetable : ${i.status} ${e.status}`);
  return { email, id };
};
jeton.entreprise = (await compte(auSite)).id;
const cgu = process.env.VERSION_CGU ?? "2026-12-27";
await auSite("/v1/me/cgu", { version: cgu });
const etatVoix = await (await auSite("/v1/voix/etat", undefined, "GET")).json();
dire(`voix du site de test : ${JSON.stringify(etatVoix)}`);
// La lecture des phrases arrive au fil de l'eau, comme dans l'appli : un relais qui laisse passer chaque morceau (`fulfill` attendrait la fin).
const relais = http.createServer(async (q, s) => {
  const morceaux = [];
  for await (const m of q) morceaux.push(m);
  try {
    const rep = await fetch(`${SITE}${q.url}`, { method: q.method, headers: { "content-type": "application/json", origin: SITE, cookie: jeton.cookie, "x-company-id": jeton.entreprise }, body: morceaux.length ? Buffer.concat(morceaux) : undefined });
    s.writeHead(rep.status, { "content-type": rep.headers.get("content-type") ?? "application/octet-stream" });
    if (rep.body) for await (const m of rep.body) s.write(m);
    s.end();
  } catch {
    s.writeHead(502).end();
  }
});
await new Promise((ok) => relais.listen(0, "127.0.0.1", ok));
relais.unref();
// La voix part avec la phrase (serveur de la branche) : son « OpenAI » est ce relais, qui passe par le site de test.
if (process.env.VOIX_SERVEUR)
  http
    .createServer(async (q, s) => {
      const morceaux = [];
      for await (const m of q) morceaux.push(m);
      try {
        const { input } = JSON.parse(Buffer.concat(morceaux).toString("utf8"));
        const rep = await auSite("/v1/voix/phrase", { texte: input });
        s.writeHead(rep.status === 200 ? 200 : 502, { "content-type": "application/octet-stream" });
        if (rep.status === 200 && rep.body) for await (const m of rep.body) s.write(m);
        s.end();
      } catch {
        s.writeHead(502).end();
      }
    })
    .listen(Number(new URL(process.env.VOIX_SERVEUR).port), "127.0.0.1")
    .unref();
// Seule la voix part au site de test ; tout le reste reste ici.
await contexte.route((u) => u.pathname.startsWith("/v1/voix"), async (r) => {
  const q = r.request();
  const u = new URL(q.url());
  if (u.pathname === "/v1/voix/phrase") return r.continue({ url: `http://127.0.0.1:${relais.address().port}${u.pathname}` });
  const rep = await fetch(`${SITE}${u.pathname}${u.search}`, { method: q.method(), headers: { "content-type": "application/json", origin: SITE, cookie: jeton.cookie, "x-company-id": jeton.entreprise }, body: q.postData() ?? undefined });
  await r.fulfill({ status: rep.status, headers: { "content-type": rep.headers.get("content-type") ?? "application/json" }, body: Buffer.from(await rep.arrayBuffer()) });
});
if (BRUIT_POSSIBLE)
  for (const [i, [nom, url, range]] of FONDS.entries()) {
    const r = await fetch(url, { headers: { range } });
    if (!r.ok) throw new Error(`fond sonore ${nom} : ${r.status}`);
    const corps = Buffer.from(await r.arrayBuffer());
    await contexte.route(`**/__fond-${i}.mp3`, (x) => x.fulfill({ status: 200, contentType: "audio/mpeg", body: corps }));
  }

const page = await contexte.newPage();
const erreurs = [];
const conso = [];
/** Les instants où sa phrase part au chantier, et où la première phrase de Mobiiz part à la lecture. */
const departs = { chantier: [], lecture: [] };
page.on("request", (r) => {
  if (r.url().endsWith("/v1/quantitatifs/parler")) departs.chantier.push(Date.now());
  if (r.url().endsWith("/v1/voix/phrase")) departs.lecture.push(Date.now());
  if (r.url().endsWith("/v1/voix/conversation/usage")) conso.push(r.postDataJSON());
  if (r.url().endsWith("/v1/voix/conversation/echec")) erreurs.push(r.postDataJSON());
});
page.on("pageerror", (e) => erreurs.push(String(e).slice(0, 300)));
await page.goto(`${BASE}/connexion`, { waitUntil: "load" });
await page.waitForTimeout(1_500);
const ici = (chemin, corps, methode = "POST") =>
  page.evaluate(
    async ({ chemin, corps, methode }) => {
      const c = localStorage.getItem("baticlair.companyId");
      const r = await fetch(chemin, { method: methode, headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), ...(c ? { "x-company-id": c } : {}) }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
      const texte = await r.text();
      let json = null;
      try { json = JSON.parse(texte); } catch { /* au fil de l'eau */ }
      return { status: r.status, json, texte };
    },
    { chemin, corps, methode },
  );
const local = await compte(ici);
await page.evaluate((id) => localStorage.setItem("baticlair.companyId", id), local.id);
await ici("/v1/me/cgu", { version: cgu });
execFileSync("psql", [DB, "-At", "-c", `UPDATE "user" SET "emailVerified" = true WHERE email = '${local.email}'`]);
await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), () => page.getByRole("button", { name: "Passer", exact: true }).click());

const sons = {};
let caracteres = 0;
/** Une longue dictée (l'examen final : une minute et plus) se dit phrase après phrase, d'une traite : la voix n'en lit que 600 caractères à la fois. */
const morceaux = (t) => {
  if (t.length <= 550) return [t];
  const out = [];
  for (const ph of t.match(/[^.!?…]+[.!?…]+\s*|[^.!?…]+$/g) ?? [t]) {
    if (out.length && (out.at(-1) + ph).length <= 550) out[out.length - 1] += ph;
    else out.push(ph);
  }
  return out.map((x) => x.trim()).filter(Boolean);
};
const preparer = async (textes, conversation = false) => {
  for (const t of new Set(textes)) {
    const parts = morceaux(t);
    const faits = [];
    for (const part of parts) {
      let son = parts.length === 1 ? sons[t] : null;
      for (let essai = 0; essai < 3 && !(son && (await page.evaluate((b) => window.__fort(b), son)) > 0.02); essai++) {
        const r = await auSite("/v1/voix", { texte: part, ...(conversation ? { conversation: true } : {}) });
        caracteres += part.length;
        if (!r.ok) throw new Error(`voix de l'artisan : ${r.status} ${r.headers.get("x-voix") ?? ""}`);
        son = Buffer.from(await r.arrayBuffer()).toString("base64");
      }
      faits.push(son);
    }
    sons[t] = faits.length === 1 ? faits[0] : faits;
  }
};
const nets = (l) => l.map((x) => `${x.nom} = ${x.quantite ?? "à préciser"}`).sort();
/** Les mêmes mots, par écrit : la même liste ? */
const parEcrit = async (phrases) => {
  let id = null;
  let tableau = [];
  const fil = [];
  for (const [n, p] of phrases.entries()) {
    const r = await ici("/v1/quantitatifs/parler", { ...(id ? { id } : { fil }), texte: p, canal: "texte" });
    let dit = "";
    for (const l of r.texte.split("\n").filter(Boolean)) {
      const e = JSON.parse(l);
      if (e.type === "dit") dit += ` ${e.texte}`;
      if (e.type === "tableau") tableau = e.lignes;
      if (e.type === "fin") id = e.quantitatif.id;
    }
    if (!id) fil.push({ de: "artisan", texte: p }, { de: "mobiiz", texte: dit.trim() });
    if (n === phrases.length - 1) return { id, tableau };
  }
  return { id, tableau };
};

const tours = [];
const listes = [];
/** Les échanges avec le service, sans le son : où se perd une seconde. */
const journaux = [];
async function jouer(cas) {
  const phrases = CAS[cas];
  const timbre = PARTIE ? TIMBRES[BANC[cas].voix] : {};
  if (PARTIE) FOND = BANC[cas].bruit;
  if (PARTIE) for (const k of Object.keys(sons)) delete sons[k];
  await page.goto(`${BASE}/chantiers/nouveau?mode=assistant&entree=voix`, { waitUntil: "load" });
  await page.waitForTimeout(1_500);
  await preparer([...phrases, ...REPONSES.map((r) => r[1]), JNSP], timbre.conversation === true);
  await page.evaluate(() => ((window.__dit = ""), (window.__journal.length = 0), performance.clearMarks()));
  await page.getByRole("button", { name: "Parler avec Mobiiz" }).last().click();
  const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
  await panneau.waitFor({ timeout: 30_000 });
  const etat = () => panneau.locator("[data-resonance]").first().getAttribute("data-state", { timeout: 2_000 }).catch(() => "");
  // Ce que Mobiiz dit et quand : marqué par l'appli elle-même (`lecteur-voix.ts`, `accuses-voix.ts`), à l'instant où le son part.
  const marques = async (nom, depuis) => page.evaluate(({ nom, depuis }) => performance.getEntriesByName(nom).map((m) => ({ quand: Math.round(performance.timeOrigin + m.startTime), texte: m.detail ?? "" })).filter((m) => m.quand >= depuis), { nom, depuis });
  const secours = async (depuis) => page.evaluate((t) => window.__journal.filter((l) => Number(l.split(" ")[0]) > t && / < response\.output_audio_transcript\.done /.test(l)).map((l) => l.split(" ").slice(3).join(" ")), depuis);
  const nouveau = async (depuis) => [...(await marques("mobiiz:voix", depuis)).map((m) => m.texte), ...(await secours(depuis))];
  /** Mobiiz a fini : il écoute depuis une seconde et demie. */
  const fini = async (depuis) => {
    let calme = 0;
    for (let i = 0; i < 120; i++) {
      const e = await etat();
      calme = (e === "idle" || (FOND && e === "listen")) && (await nouveau(depuis)).length ? calme + 1 : 0;
      if (calme >= 6) return true;
      await page.waitForTimeout(250);
    }
    return false;
  };
  const debut = Date.now();
  await fini(debut - 3_000);
  if (FOND) await page.evaluate(({ n, part }) => window.__fond(Array.from({ length: n }, (_, i) => `/__fond-${i}.mp3`), part), { n: FONDS.length, part: FORCE_FOND });
  const dites = [];
  const file = [...phrases];
  let reponse = null;
  const deja = {};
  while (file.length || reponse) {
    const phrase = reponse ?? file.shift();
    reponse = null;
    const t0 = Date.now();
    await page.evaluate(({ b, t }) => window.__parler(b, t), { b: sons[phrase], t: timbre });
    const fin = Date.now();
    const ok = await fini(t0);
    const lus = await nouveau(t0);
    const j = await page.evaluate((t) => ({ voix: window.__journal.filter((l) => Number(l.split(" ")[0]) >= t && /output_audio_buffer\.started/.test(l)).map((l) => Number(l.split(" ")[0])), stop: window.__journal.filter((l) => Number(l.split(" ")[0]) >= t && /speech_stopped/.test(l)).map((l) => Number(l.split(" ")[0])), ecrit: window.__journal.filter((l) => Number(l.split(" ")[0]) >= t && /input_audio_transcription\.completed/.test(l)).map((l) => Number(l.split(" ")[0])), entendu: window.__journal.filter((l) => Number(l.split(" ")[0]) >= t && /input_audio_transcription\.completed/.test(l)).map((l) => l.split(" ").slice(3).join(" ")) }), t0);
    j.voix = [...j.voix, ...(await marques("mobiiz:voix", t0)).map((m) => m.quand)].sort((x, y) => x - y);
    j.accuse = (await marques("mobiiz:accuse", t0)).map((m) => m.quand);
    const apres = (l) => l.find((x) => x >= fin - 400);
    const [acc, voix, stop, ecrit] = [apres(j.accuse), apres(j.voix), apres(j.stop), apres(j.ecrit)];
    const premier = Math.min(acc ?? Infinity, voix ?? Infinity);
    const tour = { cas, phrase, entendu: j.entendu.join(" "), mobiiz: lus.join(" "), premierSon: Number.isFinite(premier) ? premier - fin : null, reponse: voix ? voix - fin : null, finDePhrase: stop ? stop - fin : null, transcrit: ecrit ? ecrit - fin : null, envoye: (departs.chantier.find((x) => x >= fin - 400) ?? fin) - fin, lecture: (departs.lecture.find((x) => x >= fin - 400) ?? fin) - fin, ok };
    tours.push(tour);
    dites.push(phrase);
    dire(`[${cas}] A: ${phrase}\n    entendu : ${tour.entendu}\n    M: ${tour.mobiiz}\n    premier son ${tour.premierSon} ms, réponse ${tour.reponse} ms, fin de phrase vue à ${tour.finDePhrase} ms, écrite à ${tour.transcrit} ms, au chantier à ${tour.envoye}, première phrase à lire à ${tour.lecture}`);
    journaux.push(`— [${cas}] ${phrase} · fin ${fin}`, ...(await page.evaluate((t) => window.__journal.filter((l) => Number(l.split(" ")[0]) >= t - 3000), t0)));
    await page.screenshot({ path: `${dossier}/${cas}-${String(dites.length).padStart(2, "0")}.png` });
    const question = (tour.mobiiz.match(/[^.!?]*\?/g) ?? []).pop() ?? "";
    const r = question ? REPONSES.find(([re]) => re.test(question)) : null;
    const mots = question && file.length ? r?.[1] : null;
    if (mots && (deja[mots] = (deja[mots] ?? 0) + 1) <= 1) reponse = mots;
    if (dites.length > 16) break;
  }
  const id = new URL(page.url()).pathname.split("/")[2] || new URL(page.url()).searchParams.get("chantier");
  await page.evaluate(() => 0);
  const q = execFileSync("psql", [DB, "-At", "-c", `SELECT id FROM quantitatif WHERE "companyId" = '${local.id}' ORDER BY "createdAt" DESC LIMIT 1`], { encoding: "utf8" }).trim();
  const aLaVoix = q ? nets((await ici(`/v1/quantitatifs/${q}/conversation`, undefined, "GET")).json?.tableau ?? []) : [];
  await page.getByRole("button", { name: "Fermer la conversation" }).first().click().catch(() => undefined);
  await page.waitForTimeout(500);
  const ecrit = nets((await parEcrit(dites)).tableau);
  listes.push({ cas, pareil: JSON.stringify(aLaVoix) === JSON.stringify(ecrit), voix: aLaVoix, texte: ecrit, projet: id });
  dire(`[${cas}] même liste à la voix et par écrit : ${JSON.stringify(aLaVoix) === JSON.stringify(ecrit) ? "OUI" : `NON\n  voix : ${aLaVoix.join(" | ")}\n  écrit : ${ecrit.join(" | ")}`}`);
}
const videoDepuis = Date.now();
try {
  for (const c of voulus) {
    // LE PLAFOND SE VÉRIFIE AVANT CHAQUE CONVERSATION : ce qui est déjà dépensé, plus la plus chère possible.
    const cerveau = Number(execFileSync("psql", [DB, "-At", "-c", `SELECT coalesce(sum("costMicroUsd"), 0) FROM ai_execution WHERE task <> 'voix'`], { encoding: "utf8" })) / 1e6;
    const deja = cerveau + (caracteres + tours.reduce((n, t) => n + t.mobiiz.length, 0)) * PRIX.voixParCaractere + tours.length * PRIX.minutesParPhrase * PRIX.transcriptionParMinute;
    if (deja + coutDuBanc([c]).total * 1.5 > PLAFOND_USD) {
      dire(`PLAFOND : ${deja.toFixed(2)} $ dépensés sur ${PLAFOND_USD} $, la conversation ${c} et les suivantes ne partent pas.`);
      break;
    }
    await jouer(c).catch(async (e) => {
      dire(`[${c}] ÉCHEC : ${String(e).slice(0, 400)}`);
      process.exitCode = 1;
      await page.screenshot({ path: `${dossier}/${c}-echec.png` }).catch(() => undefined);
    });
  }
  const son = await page.evaluate(async () => (window.__son ? { debut: window.__son.debut, b64: await window.__son.finir() } : null)).catch(() => null);
  if (son) writeFileSync(`${dossier}/son.webm`, Buffer.from(son.b64, "base64"));
  const stat = (nom, l) => {
    const s = l.filter((x) => x !== null).sort((x, y) => x - y);
    if (s.length) dire(`${nom} : ${s.length} tours, moyenne ${Math.round(s.reduce((x, y) => x + y, 0) / s.length)} ms, médiane ${s[s.length >> 1]}, 95 % sous ${s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]}, pire ${s.at(-1)}`);
  };
  stat("PREMIER SON DE MOBIIZ après la fin de sa phrase", tours.map((t) => t.premierSon));
  stat("DÉBUT DE LA RÉPONSE", tours.map((t) => t.reponse));
  if (PARTIE) for (const b of [false, true]) stat(`  ${b ? "avec" : "sans"} bruit`, tours.filter((t) => BANC[t.cas].bruit === b).map((t) => t.reponse));
  dire(`sans réponse : ${tours.filter((t) => t.reponse === null).length} ; mêmes listes : ${listes.filter((l) => l.pareil).length} sur ${listes.length}`);
  const total = conso.reduce((t, u) => Object.fromEntries(Object.keys({ ...t, ...u }).map((k) => [k, typeof (u[k] ?? t[k]) === "number" ? (t[k] ?? 0) + (u[k] ?? 0) : (u[k] ?? t[k])])), {});
  dire(`DÉPENSE DU CERVEAU : ${execFileSync("psql", [DB, "-At", "-c", `SELECT round(sum("costMicroUsd")::numeric / 1000000, 4) || ' $ en ' || count(*) || ' appels' FROM ai_execution`], { encoding: "utf8" }).trim()}`);
  dire(`consommation de la voix : ${JSON.stringify(total)} ; erreurs : ${JSON.stringify(erreurs)}`);
  writeFileSync(`${dossier}/journal.txt`, journaux.join("\n"));
  writeFileSync(`${dossier}/bilan.json`, JSON.stringify({ tours, listes, consommation: total, erreurs, videoDepuis, sonDepuis: son?.debut ?? null }, null, 1));
} finally {
  dire(`compte jetable supprimé : ${(await auSite("/v1/me", { confirm: "SUPPRIMER" }, "DELETE").catch(() => ({ status: "?" }))).status}`);
  await contexte.close();
  await navigateur.close();
}

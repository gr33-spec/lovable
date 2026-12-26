// UNE VRAIE CONVERSATION À VOIX HAUTE (Greg, 26 décembre 2026 : « fais deux vraies conversations de test, sur iPhone Safari
// simulé et sur ordinateur, de 2 à 3 minutes chacune »). Contre le site de TEST seulement, avec un compte jetable : le micro du
// navigateur est remplacé par des phrases dites (fabriquées par la voix du serveur), la conversation passe pour de vrai.
//   VOIX_COMPTES='[{"email":"…","motDePasse":"…"}]' node scripts/conversation-reelle.mjs iphone|ordinateur <n° du compte>
// Sortie : conversation-<profil>/ (fil, consommation, captures). Une conversation coûte (quelques dizaines de centimes au plus).
import { mkdirSync, writeFileSync } from "node:fs";
import process from "node:process";
import { chromium, devices } from "@playwright/test";

const BASE = process.env.VOIX_BASE ?? "https://test.mobiiz.fr";
if (/(^|\/\/)(www\.)?mobiiz\.fr/.test(BASE)) throw new Error("Jamais sur la production.");
const profil = process.argv[2] === "iphone" ? "iphone" : "ordinateur";
const compte = JSON.parse(process.env.VOIX_COMPTES ?? "[]")[Number(process.argv[3] ?? 0)];
const DUREE_S = Number(process.env.VOIX_DUREE_S ?? 160);
const dossier = `conversation-${profil}`;
mkdirSync(dossier, { recursive: true });
const dire = (t) => process.stdout.write(`${t}\n`);

const CHANTIER = {
  iphone: ["Bonjour Mobiiz. J'ai une terrasse en zinc à joint debout, dix-sept mètres de long, cinq mètres de rampant.", "Il me faut une gouttière demi-ronde en zinc de vingt-cinq sur toute la longueur, et six mètres de bandes porte-solin.", "Et les pattes, de la volige de dix-huit, et les pointes. C'est tout."],
  ordinateur: ["Bonjour. J'ai un toit en ardoise trente-deux vingt-deux, espagnole premier choix, soixante mètres carrés.", "Avec des liteaux de dix-huit par trente-huit, les pointes, et dix mètres de faîtage en zinc.", "Et douze mètres de gouttière zinc demi-ronde de vingt-cinq avec une descente de trois mètres. C'est tout."],
}[profil];
const REPONSES = [
  [/commune|où (?:se trouve|est)|quelle ville/i, "Le chantier est à Paimpol."],
  [/oublis|suggèr|chantier (?:est )?complet|ajouter autre/i, "Non merci, mon chantier est complet."],
  [/épaisseur/i, "Zéro soixante-cinq."],
  [/façonn|pli(?:es|er|ées)|toutes? faites?/i, "Je façonne tout moi-même."],
  [/crochets?.*(?:façade|bandeau|chevron|dessus)|fix/i, "En façade, sur le bandeau."],
  [/habitudes|valeurs courantes|tu confirmes/i, "Oui, c'est bon."],
  [/modèle|demi-ronde|nantaise/i, "Demi-ronde."],
  [/hauteur/i, "Trois mètres."],
  [/coudes/i, "Deux coudes."],
  [/finition|aspect|naturel/i, "Zinc naturel."],
];
const SUITES = ["Finalement, mets huit mètres de gouttière en plus.", "Pourquoi tu as mis autant de pointes ?", "D'accord, c'est parfait, merci."];
const JNSP = "Je ne sais pas.";

const navigateur = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {}),
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const contexte = await navigateur.newContext(profil === "iphone" ? { ...devices["iPhone 13"], locale: "fr-FR" } : { viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
await contexte.addInitScript((iphone) => {
  // La règle de Safari : le micro est refusé quand la page est réglée sur « playback » (la panne du 26 décembre 2026).
  const son = { type: "auto" };
  if (iphone) Object.defineProperty(navigator, "audioSession", { value: son, configurable: true });
  let ctx, sortie;
  const flux = async () => {
    if (iphone && son.type === "playback") throw new DOMException("AudioSession category is not compatible with audio capture", "InvalidStateError");
    ctx ??= new AudioContext();
    await ctx.resume();
    sortie ??= ctx.createMediaStreamDestination();
    return sortie.stream.clone();
  };
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: flux, enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {} }, configurable: true });
  window.__parler = async (b64) => {
    const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await flux();
    const son2 = await ctx.decodeAudioData(octets.buffer);
    const s = ctx.createBufferSource();
    s.buffer = son2;
    s.connect(sortie);
    s.start();
    await new Promise((ok) => (s.onended = ok));
    return son2.duration;
  };
  const Vrai = window.RTCPeerConnection;
  window.__pcs = [];
  window.RTCPeerConnection = class extends Vrai {
    constructor(...a) {
      super(...a);
      window.__pcs.push(this);
    }
  };
  window.__voixRecue = async () => {
    let r = { octets: 0, energie: 0 };
    for (const pc of window.__pcs) (await pc.getStats().catch(() => new Map())).forEach((x) => x.type === "inbound-rtp" && x.kind === "audio" && (r = { octets: r.octets + (x.bytesReceived ?? 0), energie: r.energie + (x.totalAudioEnergy ?? 0) }));
    return r;
  };
}, profil === "iphone");
const page = await contexte.newPage();
const conso = [];
const erreurs = [];
page.on("request", (r) => {
  if (r.url().endsWith("/v1/voix/conversation/usage")) conso.push(r.postDataJSON());
  if (r.url().endsWith("/v1/voix/conversation/echec")) erreurs.push(r.postDataJSON());
});
page.on("pageerror", (e) => erreurs.push(String(e).slice(0, 300)));

await page.goto(`${BASE}/connexion`, { waitUntil: "networkidle" });
await page.getByLabel("E-mail").fill(compte.email);
await page.getByLabel("Mot de passe", { exact: true }).fill(compte.motDePasse);
await page.getByRole("button", { name: "Se connecter" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/connexion"), { timeout: 30_000 });

// Les phrases de l'artisan, dites par la voix du serveur (mp3), avant d'ouvrir la conversation.
const sons = {};
for (const t of new Set([...CHANTIER, ...REPONSES.map((r) => r[1]), ...SUITES, JNSP])) {
  sons[t] = await page.evaluate(async (texte) => {
    const r = await fetch("/v1/voix", { method: "POST", headers: { "content-type": "application/json", "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" }, body: JSON.stringify({ texte }) });
    if (r.status !== 200) throw new Error(`voix de l'artisan : ${r.status} ${r.headers.get("x-voix") ?? ""}`);
    const o = new Uint8Array(await r.arrayBuffer());
    let s = "";
    for (const c of o) s += String.fromCharCode(c);
    return btoa(s);
  }, t);
}
dire(`${Object.keys(sons).length} phrases prêtes`);

await page.goto(`${BASE}/chantiers/nouveau?mode=assistant&entree=voix`, { waitUntil: "networkidle" });
await page.screenshot({ path: `${dossier}/0-avant.png` });
await page.getByRole("button", { name: "Parler avec Mobiiz" }).last().click();
const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
await panneau.waitFor({ timeout: 30_000 }).catch(() => undefined);
if (!(await panneau.isVisible())) {
  await page.screenshot({ path: `${dossier}/echec.png` });
  dire(`ÉCHEC : la conversation ne s'est pas ouverte. ${JSON.stringify(erreurs)}`);
  process.exit(1);
}
const debut = Date.now();
const fil = [];
const s = () => Math.round((Date.now() - debut) / 1000);
const etat = () => panneau.locator("p[aria-live=polite]").first().innerText().catch(() => "");
const derniere = () => panneau.getByLabel("Ce que dit Mobiiz").last().innerText().catch(() => "");
/** Mobiiz a fini de parler : « Je t'écoute » tenu deux secondes, avec une phrase neuve. */
const attendre = async (avant) => {
  let depuis = 0;
  for (let i = 0; i < 160; i++) {
    const [e, d] = [await etat(), await derniere()];
    depuis = e.trim() === "Je t'écoute" && d && d !== avant ? depuis + 1 : 0;
    if (depuis >= 8) return d;
    await page.waitForTimeout(250);
  }
  return (await derniere()) || "(rien)";
};
let dit = "";
let suite = 0;
const restent = [...CHANTIER];
const deja = {};
while (s() < DUREE_S) {
  const mobiiz = await attendre(dit);
  dit = mobiiz;
  fil.push({ s: s(), de: "mobiiz", texte: mobiiz });
  dire(`[${s()} s] Mobiiz : ${mobiiz}`);
  await page.screenshot({ path: `${dossier}/${String(fil.length).padStart(2, "0")}.png` });
  if (s() >= DUREE_S - 8) break;
  const question = REPONSES.find(([re]) => re.test(mobiiz) && /\?/.test(mobiiz));
  let phrase = restent.shift() ?? question?.[1] ?? (/\?/.test(mobiiz) && suite === 0 ? JNSP : SUITES[suite++]);
  if (!phrase) break;
  if ((deja[phrase] = (deja[phrase] ?? 0) + 1) > 2) phrase = SUITES[suite++] ?? JNSP;
  fil.push({ s: s(), de: "artisan", texte: phrase });
  dire(`[${s()} s] Artisan : ${phrase}`);
  await page.evaluate((b) => window.__parler(b), sons[phrase]);
}
const voix = await page.evaluate(() => window.__voixRecue());
const duree = s();
await page.getByRole("button", { name: "Fermer la conversation" }).click().catch(() => undefined);
await page.waitForTimeout(4_000);
await page.screenshot({ path: `${dossier}/fin.png`, fullPage: true });
const total = conso.reduce((t, u) => Object.fromEntries(Object.keys({ ...t, ...u }).map((k) => [k, (t[k] ?? 0) + (u[k] ?? 0)])), {});
const bilan = { profil, duree, voixRecue: voix, consommation: total, reponses: conso.length, erreurs, url: page.url(), ecran: (await page.locator("main").innerText().catch(() => "")).slice(0, 4000), fil };
writeFileSync(`${dossier}/bilan.json`, JSON.stringify(bilan, null, 1));
dire(JSON.stringify({ ...bilan, fil: undefined }));
await navigateur.close();

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// L'ANIMATION « RÉSONANCE » (Greg, 26 décembre 2026) : les quatre états, le passage de l'un à l'autre, le niveau de la voix, le
// nettoyage, et le même tracé que le fichier de Greg (`chemin`, sa fonction recopiée telle quelle).
const { creerResonance, FILAMENTS, image, niveauDeVoix, PROFILS } = await import("../src/lib/resonance.ts");
const { lecteurDeNiveau } = await import("../src/lib/resonance.ts");

function chemin(k, { phase, energie: energy, focus, texture }) {
  const samples = 101, pieces = new Array(samples);
  const table = Array.from({ length: samples }, (_, i) => { const u = i / (samples - 1); return { x: (32 + 656 * u).toFixed(1), s: 2 * u - 1, env: Math.pow(Math.sin(Math.PI * u), 1.37) }; });
  for (let i = 0; i < samples; i++) {
    const row = table[i], s = row.s;
    const envelope = row.env * (1 - focus * 0.72 * Math.pow(Math.abs(s), 1.15));
    const carrier = Math.sin(s * (5.6 + focus * 3.1) - phase * 1.35) + 0.36 * Math.sin(s * 10.4 + phase * 0.65) + 0.12 * Math.sin(s * 16 - phase * 0.35);
    const spread = 0.63 + 0.37 * Math.cos(s * 4.4 - phase * 0.6);
    const woven = Math.sin(s * 7.2 - phase * 1.12 + k * 1.6) * (0.62 + 0.38 * Math.cos(s * 3 + phase * 0.3));
    let offset = envelope * ((12 + energy * 52) * carrier + k * (8 + energy * 54) * spread + k * (7 + energy * 27) * woven * texture);
    if (Math.abs(offset) > 105) offset = Math.sign(offset) * (105 + 24 * (1 - Math.exp(-(Math.abs(offset) - 105) / 24)));
    pieces[i] = (i === 0 ? "M" : "L") + row.x + " " + (140 + offset).toFixed(1);
  }
  return pieces.join(" ");
}

/** Un faux navigateur : l'horloge des images est à la main du test. */
function scene({ reduit = false } = {}) {
  const noeud = (attrs) => ({ attrs, getAttribute: (n) => attrs[n], setAttribute: (n, v) => void (attrs[n] = v) });
  const fils = FILAMENTS.map((f) => noeud({ "data-k": f.k.toFixed(5) }));
  const coeurs = [noeud({}), noeud({}), noeud({})];
  const svg = { ...noeud({}), querySelectorAll: (q) => (q === "[data-k]" ? fils : coeurs) };
  const ecoutes = new Map();
  let file = [], t = 1000, n = 0;
  const media = { matches: reduit, f: null, addEventListener: (_, f) => (media.f = f), removeEventListener: () => (media.f = null) };
  globalThis.window = { matchMedia: () => media, requestAnimationFrame: (f) => (file.push({ id: ++n, f }), n), cancelAnimationFrame: (id) => (file = file.filter((x) => x.id !== id)) };
  globalThis.document = { hidden: false, addEventListener: (e, f) => ecoutes.set(e, f), removeEventListener: (e) => ecoutes.delete(e) };
  const avancer = (ms) => { for (const fin = t + ms; t < fin; ) { t += 25; const f = file; file = []; f.forEach((x) => x.f(t)); } };
  const hauteur = () => { const ys = fils.flatMap((f) => f.attrs.d.match(/ -?[\d.]+(?= L|$)/g).map(Number)); return Math.max(...ys) - Math.min(...ys); };
  /** La hauteur moyenne sur deux secondes, une fois l'état installé. */
  const moyenne = () => { avancer(1500); let s = 0; for (let i = 0; i < 40; i++) { avancer(50); s += hauteur(); } return s / 40; };
  return { svg, fils, coeurs, media, ecoutes, avancer, hauteur, moyenne, enAttente: () => file.length };
}

test("35 filaments et le même tracé que le fichier de Greg, au dixième de pixel, dans les quatre états et à toute intensité", () => {
  assert.equal(FILAMENTS.length, 35);
  assert.equal(FILAMENTS.filter((f) => f.epaisseur === 1.3).length, 5);
  let ecarts = 0, points = 0;
  for (const p of Object.values(PROFILS)) for (const niveau of [0, 0.5, 1]) for (const phase of [0.72, 7.3, 131.9]) {
    const m = { phase, energie: Math.min(1, p.base + p.voice * niveau), focus: p.focus, texture: p.texture };
    const trace = image(m);
    for (const { k } of FILAMENTS) {
      const a = trace(k).split(" "), b = chemin(k, m).split(" ");
      assert.equal(a.length, b.length);
      a.forEach((x, i) => { points++; if (x !== b[i]) { ecarts++; assert.ok(Math.abs(Number(x.replace(/[ML]/, "")) - Number(b[i].replace(/[ML]/, ""))) < 0.11); } });
    }
  }
  // Seul un arrondi pile à la limite peut tomber de l'autre côté.
  assert.ok(ecarts / points < 1e-5, `${ecarts} arrondis sur ${points}`);
});

test("les quatre états se distinguent, et l'un passe à l'autre en douceur", () => {
  const s = scene();
  const r = creerResonance(s.svg, { state: "idle" });
  const repos = s.moyenne();
  r.setState("think");
  assert.equal(s.svg.attrs["data-state"], "think");
  const avant = s.hauteur();
  s.avancer(25);
  assert.ok(Math.abs(s.hauteur() - avant) < 25, "jamais un saut d'une image à l'autre");
  const reflexion = s.moyenne();
  r.setState("listen");
  r.setAudioLevel(0.8);
  const ecoute = s.moyenne();
  r.setState("speak");
  const reponse = s.moyenne();
  assert.ok(repos < reflexion && reflexion < ecoute && ecoute < reponse, [repos, reflexion, ecoute, reponse].join(" < "));
  assert.throws(() => r.setState("inconnu"), RangeError);
  r.destroy();
});

test("le niveau : null respire, 0 est calme, 1 est ample ; hors limites et illisible sont ramenés", () => {
  const mesure = (v) => { const s = scene(); const r = creerResonance(s.svg, { state: "listen" }); r.setAudioLevel(v); const h = s.moyenne(); r.destroy(); return h; };
  const [nul, zero, un] = [mesure(null), mesure(0), mesure(1)];
  assert.equal(nul, zero);
  assert.ok(un > zero * 1.5);
  assert.equal(mesure(7), un);
  assert.equal(mesure(-3), zero);
  assert.equal(mesure(Number.NaN), zero);
  // Pendant le repos et la réflexion, une voix ne fait rien bouger de plus.
  const s = scene(); const r = creerResonance(s.svg, { state: "idle" }); r.setAudioLevel(1); const h = s.moyenne(); r.destroy();
  const s2 = scene(); const r2 = creerResonance(s2.svg, { state: "idle" }); assert.equal(s2.moyenne(), h); r2.destroy();
});

test("le niveau de la connexion : le souffle ne bouge rien, une voix monte, pas de mesure = null", () => {
  assert.equal(niveauDeVoix(undefined), null);
  assert.equal(niveauDeVoix(Number.NaN), null);
  assert.equal(niveauDeVoix(0.003), 0);
  assert.ok(niveauDeVoix(0.05) > 0.15 && niveauDeVoix(0.05) < niveauDeVoix(0.2) && niveauDeVoix(0.2) < 0.7);
  assert.equal(niveauDeVoix(1), 1);
});

test("la voix de Mobiiz et celle de l'artisan se lisent dans les mesures de la connexion : niveau, sinon énergie, sinon rien", async () => {
  const lire = async (sorte, suite) => { let i = 0; const l = lecteurDeNiveau(async () => suite[Math.min(i++, suite.length - 1)], sorte); let v; for (let n = 0; n < 4; n++) { v = l(); await new Promise((ok) => setTimeout(ok, 5)); } return v; };
  const recu = (x) => [{ type: "candidate-pair" }, { type: "inbound-rtp", kind: "audio", ...x }];
  assert.equal(await lire("inbound-rtp", [recu({ audioLevel: 0.2 })]), niveauDeVoix(0.2));
  assert.equal(await lire("media-source", [recu({ audioLevel: 0.2 })]), null);
  // Sans niveau : l'énergie entre deux mesures (0,04 pendant une seconde = 0,2).
  assert.equal((await lire("inbound-rtp", [recu({ totalAudioEnergy: 1, totalSamplesDuration: 10 }), recu({ totalAudioEnergy: 1.04, totalSamplesDuration: 11 }), recu({ totalAudioEnergy: 1.08, totalSamplesDuration: 12 })])).toFixed(4), niveauDeVoix(0.2).toFixed(4));
  assert.equal(await lire("inbound-rtp", [[]]), null);
});

test("écran caché : plus une image ; « moins d'animations » : un dessin fixe par état ; à la sortie, plus rien ne tourne", () => {
  const s = scene();
  const r = creerResonance(s.svg, { state: "speak" });
  document.hidden = true;
  s.ecoutes.get("visibilitychange")();
  assert.equal(s.enAttente(), 0);
  document.hidden = false;
  s.ecoutes.get("visibilitychange")();
  assert.equal(s.enAttente(), 1);
  r.destroy();
  r.destroy();
  assert.equal(s.enAttente(), 0);
  assert.equal(s.ecoutes.size, 0);
  assert.equal(s.media.f, null);
  r.setState("idle");
  assert.equal(s.enAttente(), 0);

  const f = scene({ reduit: true });
  const fixe = creerResonance(f.svg, { state: "idle" });
  assert.equal(f.enAttente(), 0);
  const d = f.fils[0].attrs.d;
  fixe.setState("think");
  assert.notEqual(f.fils[0].attrs.d, d);
  assert.equal(f.enAttente(), 0);
  fixe.destroy();
});

test("le composant ne demande jamais le micro et ne crée aucun contexte audio", () => {
  for (const f of ["src/lib/resonance.ts", "src/lib/resonance-soie.ts", "src/components/resonance.tsx"]) assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /getUserMedia|new\s+\w*AudioContext/);
});

// L'ONDE EN SOIE (Greg, 27 décembre 2026) : même mouvement, autre dessin ; un téléphone qui ne suit pas est repéré.
test("un autre dessin reçoit le mouvement : l'anneau pendant la réflexion, la lumière pendant la réponse ; les filaments ne bougent plus", () => {
  const s = scene();
  let vu;
  const r = creerResonance(s.svg, { state: "idle", dessin: (m) => (vu = { ...m }) });
  assert.equal(s.fils[0].attrs.d, undefined);
  r.setState("think");
  s.avancer(2000);
  assert.ok(vu.focus > 0.99 && vu.eclat < 0.01);
  r.setState("speak");
  r.setAudioLevel(1);
  s.avancer(2500);
  assert.ok(vu.focus < 0.01 && vu.eclat > 0.99 && vu.energie > 0.95);
  r.destroy();
});

test("trop lent (moins de 22 images par seconde) : c'est dit ; à 40 images par seconde, ou avec les filaments, jamais", () => {
  const essai = (pas, dessin) => {
    const s = scene();
    let lent = 0, file = [], t = 1000;
    window.requestAnimationFrame = (f) => file.push(f);
    window.cancelAnimationFrame = () => (file = []);
    const r = creerResonance(s.svg, { dessin, onLenteur: dessin ? () => lent++ : undefined });
    for (let i = 0; i < 100; i++) { t += pas; const f = file; file = []; f.forEach((x) => x(t)); }
    r.destroy();
    return lent;
  };
  assert.equal(essai(60, () => {}), 2);
  assert.equal(essai(33, () => {}), 0);
  assert.equal(essai(60, undefined), 0);
});

/**
 * RÉSONANCE (Greg, 26 décembre 2026, fichier « MOBIIZ — Résonance Premium », version 2) : le mouvement de l'animation de la
 * conversation vocale. Mêmes formules, mêmes profils, mêmes courbes, même cadence (40 images par seconde) que le fichier de
 * Greg ; seul le CALCUL est regroupé (ce qui ne dépend pas du filament est calculé une fois par image), le tracé rendu est le
 * même au dixième de pixel (test `scripts/resonance.test.mjs`).
 * Le DESSIN est, depuis le 27 décembre 2026, l'onde en soie dorée (`resonance-soie.ts`) ; les 35 filaments restent le secours.
 * Jamais de micro ni d'AudioContext ici : l'écran donne le niveau (`setAudioLevel`), ou `null` (respiration calme).
 */
export type EtatResonance = "idle" | "listen" | "think" | "speak";
type Profil = { base: number; voice: number; speed: number; focus: number; texture: number };

export const PROFILS: Record<EtatResonance, Profil> = {
  idle: { base: 0.16, voice: 0, speed: 0.42, focus: 0, texture: 0.75 },
  listen: { base: 0.25, voice: 0.78, speed: 1.03, focus: 0, texture: 1 },
  think: { base: 0.49, voice: 0, speed: 1.64, focus: 1, texture: 1.3 },
  speak: { base: 0.31, voice: 0.92, speed: 1.33, focus: 0, texture: 1.14 },
};

/** Les 35 filaments du fichier : leur place (de −1 à 1) ; un sur sept environ est plus épais. */
const EPAIS = new Set([0, 7, 14, 21, 28]);
export const FILAMENTS = Array.from({ length: 35 }, (_, i) => ({ k: Number((-1 + i / 17).toFixed(5)), epaisseur: EPAIS.has(i) ? 1.3 : 0.7, opacite: EPAIS.has(i) ? 0.82 : 0.48 }));

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const approche = (x: number, cible: number, dt: number, tau: number) => x + (cible - x) * (1 - Math.exp(-dt / tau));

const POINTS = 101;
const TABLE = Array.from({ length: POINTS }, (_, i) => {
  const u = i / (POINTS - 1);
  const s = 2 * u - 1;
  return { debut: `${i === 0 ? "M" : "L"}${(32 + 656 * u).toFixed(1)} `, s, env: Math.pow(Math.sin(Math.PI * u), 1.37), recul: Math.pow(Math.abs(s), 1.15) };
});

/** `eclat` : la lumière qui court dans l'onde pendant la réponse (0 à 1), pour l'onde en soie. */
export type Mouvement = { phase: number; energie: number; focus: number; texture: number; eclat: number };

/** Prépare une image : rend le tracé d'un filament (`k`), le cœur étant `k = 0`. */
export function image({ phase, energie, focus, texture }: Omit<Mouvement, "eclat">): (k: number) => string {
  const lignes = TABLE.map(({ debut, s, env, recul }) => {
    const enveloppe = env * (1 - focus * 0.72 * recul);
    const a = s * 7.2 - phase * 1.12;
    const tresse = 0.62 + 0.38 * Math.cos(s * 3 + phase * 0.3);
    return {
      debut,
      enveloppe,
      porteuse: (12 + energie * 52) * (Math.sin(s * (5.6 + focus * 3.1) - phase * 1.35) + 0.36 * Math.sin(s * 10.4 + phase * 0.65) + 0.12 * Math.sin(s * 16 - phase * 0.35)),
      ecart: (8 + energie * 54) * (0.63 + 0.37 * Math.cos(s * 4.4 - phase * 0.6)),
      sin: Math.sin(a) * tresse,
      cos: Math.cos(a) * tresse,
    };
  });
  const trame = (7 + energie * 27) * texture;
  return (k) => {
    const ck = Math.cos(k * 1.6);
    const sk = Math.sin(k * 1.6);
    let d = "";
    for (let i = 0; i < POINTS; i++) {
      const l = lignes[i]!;
      let y = l.enveloppe * (l.porteuse + k * l.ecart + k * trame * (l.sin * ck + l.cos * sk));
      // La limite douce garde la silhouette, même à pleine voix.
      if (Math.abs(y) > 105) y = Math.sign(y) * (105 + 24 * (1 - Math.exp(-(Math.abs(y) - 105) / 24)));
      d += `${i ? " " : ""}${l.debut}${(140 + y).toFixed(1)}`;
    }
    return d;
  };
}

/** Le premier dessin (avant tout mouvement), pour le rendu de React. */
export const DEPART: Mouvement = { phase: 0.72, energie: PROFILS.idle.base, focus: 0, texture: PROFILS.idle.texture, eclat: 0 };

export interface Resonance {
  setState(etat: EtatResonance): void;
  setAudioLevel(niveau: number | null): void;
  setPaused(oui: boolean): void;
  destroy(): void;
  getState(): EtatResonance;
  isPaused(): boolean;
}

/** 45 images d'affilée à plus de 45 ms l'une (moins de 22 par seconde) : le téléphone ne suit pas. L'iPhone économe est à 33 ms. */
const IMAGES_JUGEES = 45;
const LENTE = 45;

type Options = {
  state?: EtatResonance;
  onMotionPreference?: (reduit: boolean) => void;
  /** Un autre dessin que les filaments (l'onde en soie), à 60 images par seconde. */
  dessin?: (m: Mouvement) => void;
  onLenteur?: () => void;
};

export function creerResonance(svg: Element, options: Options = {}): Resonance {
  const intervalle = 1000 / (options.dessin ? 60 : 40);
  const filaments = Array.from(svg.querySelectorAll("[data-k]")).map((node) => ({ node, k: Number(node.getAttribute("data-k")) }));
  const coeurs = Array.from(svg.querySelectorAll("[data-core]"));
  let etat: EtatResonance = options.state && PROFILS[options.state] ? options.state : "idle";
  let niveau: number | null = null;
  let vitesse = PROFILS[etat].speed;
  const m: Mouvement = { phase: DEPART.phase, energie: PROFILS[etat].base, focus: PROFILS[etat].focus, texture: PROFILS[etat].texture, eclat: etat === "speak" ? 1 : 0 };
  const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let enPause = Boolean(media?.matches);
  let detruite = false;
  let rappel: number | null = null;
  let derniere = 0;
  let vue = 0;
  let ecarts: number[] = [];

  const dessiner = () => {
    if (options.dessin) return options.dessin(m);
    const trace = image(m);
    const centre = trace(0);
    for (const f of filaments) f.node.setAttribute("d", Math.abs(f.k) < 0.001 ? centre : trace(f.k));
    for (const c of coeurs) c.setAttribute("d", centre);
  };
  const cible = () => clamp(PROFILS[etat].base + PROFILS[etat].voice * (niveau ?? 0));
  const annuler = () => {
    if (rappel !== null) window.cancelAnimationFrame(rappel);
    rappel = null;
  };
  const juger = (t: number) => {
    if (vue) ecarts.push(t - vue);
    vue = t;
    if (ecarts.length < IMAGES_JUGEES) return;
    const milieu = ecarts.sort((a, b) => a - b)[Math.floor(IMAGES_JUGEES / 2)]!;
    ecarts = [];
    if (milieu > LENTE) options.onLenteur?.();
  };
  const reprendreDeZero = () => {
    derniere = 0;
    vue = 0;
    ecarts = [];
  };
  const programmer = () => {
    if (!detruite && !enPause && !document.hidden && rappel === null) rappel = window.requestAnimationFrame(avancer);
  };
  const avancer = (t: number) => {
    rappel = null;
    if (detruite || enPause || document.hidden) return;
    if (options.onLenteur) juger(t);
    if (detruite) return;
    if (derniere && t - derniere < intervalle - 2) return programmer();
    const dt = derniere ? Math.min(0.075, Math.max(0, (t - derniere) / 1000)) : 1 / 40;
    derniere = t;
    const p = PROFILS[etat];
    const but = cible();
    m.energie = approche(m.energie, but, dt, but > m.energie ? 0.085 : 0.26);
    m.focus = approche(m.focus, p.focus, dt, 0.28);
    m.texture = approche(m.texture, p.texture, dt, 0.3);
    m.eclat = approche(m.eclat, etat === "speak" ? 1 : 0, dt, 0.3);
    vitesse = approche(vitesse, p.speed, dt, 0.32);
    m.phase += dt * vitesse * (0.85 + 0.22 * m.energie);
    dessiner();
    programmer();
  };
  const fixe = () => {
    const p = PROFILS[etat];
    m.energie = cible();
    m.focus = p.focus;
    m.texture = p.texture;
    m.eclat = etat === "speak" ? 1 : 0;
    vitesse = p.speed;
    dessiner();
  };
  const setPaused = (oui: boolean) => {
    enPause = oui;
    reprendreDeZero();
    annuler();
    if (!enPause) programmer();
  };
  const surVisibilite = () => {
    if (document.hidden) {
      annuler();
      reprendreDeZero();
    } else programmer();
  };
  const surPreference = (e: MediaQueryListEvent) => {
    setPaused(e.matches);
    options.onMotionPreference?.(e.matches);
  };
  document.addEventListener("visibilitychange", surVisibilite);
  media?.addEventListener?.("change", surPreference);
  svg.setAttribute("data-state", etat);
  fixe();
  programmer();
  return {
    setState(suivant) {
      if (!PROFILS[suivant]) throw new RangeError(`État de Résonance inconnu : ${suivant}`);
      etat = suivant;
      svg.setAttribute("data-state", etat);
      if (enPause) fixe();
      else programmer();
    },
    setAudioLevel(valeur) {
      niveau = valeur === null ? null : clamp(Number.isFinite(Number(valeur)) ? Number(valeur) : 0);
    },
    setPaused,
    destroy() {
      if (detruite) return;
      detruite = true;
      annuler();
      document.removeEventListener("visibilitychange", surVisibilite);
      media?.removeEventListener?.("change", surPreference);
    },
    getState: () => etat,
    isPaused: () => enPause,
  };
}

/**
 * Le niveau donné par la connexion (`audioLevel`, 0 à 1, linéaire) ramené à l'échelle de l'animation : une voix normale est
 * autour de 0,05 à 0,3 ; le souffle du micro (sous 0,005) ne bouge rien. Pas de mesure : `null`, jamais une fausse parole.
 */
export function niveauDeVoix(brut: number | null | undefined): number | null {
  if (typeof brut !== "number" || !Number.isFinite(brut)) return null;
  return clamp(1.35 * Math.pow(Math.max(0, brut - 0.005), 0.55));
}

type Mesures = { forEach(f: (x: { type?: string; kind?: string; audioLevel?: number; totalAudioEnergy?: number; totalSamplesDuration?: number }) => void): void };

/**
 * L'intensité d'une voix, lue dans les mesures de la connexion (`getStats`) : la demande part, la réponse sert au tour suivant ;
 * trop vieille (400 ms) ou absente, il n'y en a pas (`null`). `audioLevel`, sinon l'énergie reçue depuis la mesure d'avant.
 */
export function lecteurDeNiveau(lire: () => Promise<Mesures>, sorte: "media-source" | "inbound-rtp", convertir: (brut: number | null) => number | null = niveauDeVoix): () => number | null {
  let niveau: number | null = null;
  let quand = 0;
  let enCours = false;
  let avant: { energie: number; duree: number } | null = null;
  return () => {
    if (!enCours) {
      enCours = true;
      void lire()
        .then((mesures) => {
          let vu: number | null = null;
          mesures.forEach((x) => {
            if (x.type !== sorte || (x.kind && x.kind !== "audio")) return;
            if (typeof x.audioLevel === "number") vu = x.audioLevel;
            else if (typeof x.totalAudioEnergy === "number" && typeof x.totalSamplesDuration === "number") {
              const ecart = avant ? x.totalSamplesDuration - avant.duree : 0;
              // La même mesure rendue deux fois : le niveau d'avant vaut toujours.
              if (avant && ecart === 0) vu = niveau;
              if (avant && ecart > 0) vu = Math.sqrt(Math.max(0, x.totalAudioEnergy - avant.energie) / ecart);
              avant = { energie: x.totalAudioEnergy, duree: x.totalSamplesDuration };
            }
          });
          niveau = vu;
          quand = Date.now();
        })
        .catch(() => undefined)
        .finally(() => {
          enCours = false;
        });
    }
    return Date.now() - quand < 400 ? convertir(niveau) : null;
  };
}

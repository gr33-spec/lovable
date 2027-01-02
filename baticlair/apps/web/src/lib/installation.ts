/**
 * INSTALLER MOBIIZ SUR LE TÉLÉPHONE (Greg, 9 décembre 2026, proposition validée). Ce qu'on montre dépend de l'appareil, lu
 * dans le navigateur : Android (la vraie fenêtre d'installation), iPhone Safari, Chrome ou Firefox (chacun ses étapes,
 * sans flèche), le navigateur de Facebook ou d'Instagram (où rien ne s'installe : ouvrir dans le navigateur), Huawei sans
 * services Google (rien à installer). Jamais un mot sur les magasins d'applications. Tout est retenu sur CET appareil :
 * « Plus tard » ne redemande pas avant 7 jours, et après trois « Plus tard » la feuille ne revient plus (Profil la garde).
 */

export type Appareil = "installe" | "android" | "iphone-safari" | "iphone-chrome" | "iphone-firefox" | "iphone-autre" | "facebook-android" | "facebook-iphone" | "huawei" | "ordinateur";

/** Les navigateurs de l'iPhone qu'on sait guider (Greg, 11 décembre 2026 : un guide par navigateur, jamais deviné). */
export const estIphoneNavigateur = (a: Appareil): boolean => a === "iphone-safari" || a === "iphone-chrome" || a === "iphone-firefox" || a === "iphone-autre";

export function estInstallee(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

const estIphone = (ua: string) => /iPhone|iPad|iPod/.test(ua) || (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 && !/Android/.test(ua));

/** L'appareil, d'après le navigateur (`ua` pour les tests). */
export function appareil(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): Appareil {
  // Ouverte depuis l'écran d'accueil, ou installée pendant une visite : retenu, la proposition ne revient plus (même dans
  // le navigateur ; Greg, 21 novembre 2026).
  if (estInstallee()) {
    if (typeof localStorage !== "undefined" && !lire().installee) ecrire({ installee: true });
    return "installe";
  }
  if (typeof localStorage !== "undefined" && lire().installee) return "installe";
  const iphone = estIphone(ua);
  if (/FBAN|FBAV|FB_IAB|FBIOS|Instagram/i.test(ua)) return iphone ? "facebook-iphone" : /Android/.test(ua) ? "facebook-android" : "ordinateur";
  if (iphone) {
    // Le vrai navigateur (Greg, 11 décembre 2026) : Chrome (« CriOS »), Firefox (« FxiOS »), Safari ; les autres (Edge,
    // Opera, l'appli Google…) ont leur propre barre : on ne devine pas, on guide vers Safari.
    if (/CriOS/.test(ua)) return "iphone-chrome";
    if (/FxiOS/.test(ua)) return "iphone-firefox";
    if (/EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo|Brave/.test(ua) || !/Version\/[\d.]+.*Safari/.test(ua)) return "iphone-autre";
    return "iphone-safari";
  }
  if (/HuaweiBrowser|HMSCore|HarmonyOS|OpenHarmony/i.test(ua)) return "huawei";
  if (/Android/.test(ua)) return "android";
  return "ordinateur";
}

/** La version d'iOS (16.4 → 16.4), null hors iPhone. */
export function versionIos(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): number | null {
  const m = /OS (\d+)_(\d+)/.exec(ua);
  if (!m || !estIphone(ua)) return null;
  return Number(m[1]) + Number(m[2]) / 10;
}

/**
 * OÙ EST « PARTAGER » DANS SAFARI (Greg, 27 décembre 2026 : la flèche du guide, au bon endroit). La version de Safari se
 * lit dans « Version/NN » (depuis Safari 26 le numéro d'iOS de l'adresse reste figé à 18) :
 * - iPad, ou iPhone couché : la barre est en haut, Partager en haut à droite ;
 * - iPhone, Safari 15 à 18 : Partager est au milieu de la barre du bas, que l'adresse soit en haut ou en bas ;
 * - iPhone, Safari 26 et plus : la barre du bas est compacte, Partager est derrière « ··· », en bas à droite.
 */
export type CiblePartager = "bas-centre" | "bas-droite" | "haut-droite";
export function versionSafari(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): number | null {
  const m = /Version\/(\d+)/.exec(ua);
  return m ? Number(m[1]) : null;
}
export function ciblePartager(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent, couche: boolean = typeof window !== "undefined" && window.innerWidth > window.innerHeight): CiblePartager {
  if (/iPad/.test(ua) || (!/iPhone|iPod/.test(ua) && estIphone(ua)) || couche) return "haut-droite";
  return (versionSafari(ua) ?? 0) >= 26 ? "bas-droite" : "bas-centre";
}

/** Les notifications marchent sur ce téléphone une fois Mobiiz installé (iPhone : iOS 16.4 au moins). */
export function notificationsPossiblesUneFoisInstallee(ua?: string): boolean {
  const v = versionIos(ua);
  return v === null || v >= 16.4;
}

/* --------------------------------------------------------------------------------------- la mémoire de l'appareil */

const CLE = "mobiiz.installation";
const JOUR = 86_400_000;
interface Memoire {
  plusTard: number;
  plusTardLe: number | null;
  feuilleProposee: boolean;
  nonMerci: number;
  nonMerciLe: number | null;
  installee: boolean;
  /** La croix de la carte de l'accueil (27 décembre 2026) : cachée 30 jours, pas pour toujours. */
  carteCacheeLe: number | null;
}
const VIDE: Memoire = { plusTard: 0, plusTardLe: null, feuilleProposee: false, nonMerci: 0, nonMerciLe: null, installee: false, carteCacheeLe: null };

function lire(): Memoire {
  try {
    return { ...VIDE, ...(JSON.parse(localStorage.getItem(CLE) ?? "{}") as Partial<Memoire>) };
  } catch {
    return VIDE;
  }
}
function ecrire(m: Partial<Memoire>): void {
  try {
    localStorage.setItem(CLE, JSON.stringify({ ...lire(), ...m }));
  } catch {
    // Navigation privée : rien à retenir, rien ne gêne.
  }
}

/** « Plus tard » : on ne redemande pas avant 7 jours ; au troisième, plus jamais la feuille. */
export function direPlusTard(): void {
  const m = lire();
  ecrire({ plusTard: m.plusTard + 1, plusTardLe: Date.now() });
}

/**
 * LA CARTE DE L'ACCUEIL (Greg, 27 décembre 2026). RÈGLE CHANGÉE : avant, sa croix valait un « Plus tard » (7 jours, et plus
 * jamais après trois) → la croix la cache 30 jours, puis elle revient ; jamais « pour toujours », sauf Mobiiz installé.
 */
export const CARTE_CACHEE_JOURS = 30;
export function cacherLaCarte(): void {
  ecrire({ carteCacheeLe: Date.now() });
}
export function carteVisible(maintenant = Date.now()): boolean {
  const le = lire().carteCacheeLe;
  return !le || maintenant - le >= CARTE_CACHEE_JOURS * JOUR;
}

/** La feuille automatique : pas après 3 « Plus tard », pas dans les 7 jours qui suivent un « Plus tard ». */
export function peutProposer(maintenant = Date.now()): boolean {
  const m = lire();
  if (m.plusTard >= 3) return false;
  return !m.plusTardLe || maintenant - m.plusTardLe >= 7 * JOUR;
}

/** Les appareils où l'on propose quelque chose (pas l'ordinateur, pas Huawei, pas Mobiiz déjà installé). */
export const appareilAProposer = (a: Appareil) => a !== "installe" && a !== "ordinateur" && a !== "huawei";

/** LA PREMIÈRE ACTION UTILE (premier quantitatif envoyé aux négoces, premier article ajouté au groupé) : la feuille, une fois. */
export function proposerInstallation(origine: "premiere-action" | "carte" | "profil", options: { apresNavigation?: boolean } = {}): void {
  if (typeof window === "undefined") return;
  if (origine === "premiere-action") {
    const m = lire();
    if (m.feuilleProposee || !peutProposer() || !appareilAProposer(appareil())) return;
    ecrire({ feuilleProposee: true });
  }
  // L'action change d'écran juste après : la feuille attend d'y être (fermée, elle ne ramènerait pas à l'écran d'avant).
  if (options.apresNavigation) {
    try {
      sessionStorage.setItem(CLE_ATTENTE, "1");
    } catch {
      // Sans stockage : la feuille ne s'ouvre pas, rien ne gêne.
    }
    return;
  }
  // Après une première action, un court instant : la feuille de l'action (ajout au groupé) se referme d'abord.
  const ouvrir = () => window.dispatchEvent(new CustomEvent("mobiiz:installer", { detail: { origine } }));
  if (origine === "premiere-action") window.setTimeout(ouvrir, 600);
  else ouvrir();
}

const CLE_ATTENTE = "mobiiz.installation.attente";
/** La feuille en attente d'un changement d'écran : lue une fois, sur le nouvel écran. */
export function feuilleEnAttente(): boolean {
  try {
    if (sessionStorage.getItem(CLE_ATTENTE) !== "1") return false;
    sessionStorage.removeItem(CLE_ATTENTE);
    return true;
  } catch {
    return false;
  }
}

/** « Être prévenu des groupés ? » : « Non merci » est redemandé au plus une fois, 30 jours après. */
export function peutDemanderNotifications(maintenant = Date.now()): boolean {
  const m = lire();
  if (m.nonMerci >= 2) return false;
  return m.nonMerci === 0 || (!!m.nonMerciLe && maintenant - m.nonMerciLe >= 30 * JOUR);
}
export function direNonMerci(): void {
  const m = lire();
  ecrire({ nonMerci: m.nonMerci + 1, nonMerciLe: Date.now() });
}

/* ------------------------------------------------------------------- la vraie fenêtre d'installation (Android) */

interface EvenementInstallation extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
let evenement: EvenementInstallation | null = null;
let ecoute = false;

/** À brancher tôt (l'appli) : Chrome donne sa fenêtre d'installation une fois, quand il le décide. */
export function ecouterLInstallation(): void {
  if (ecoute || typeof window === "undefined") return;
  ecoute = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    evenement = e as EvenementInstallation;
    window.dispatchEvent(new Event("mobiiz:installable"));
  });
  window.addEventListener("appinstalled", () => {
    evenement = null;
    ecrire({ installee: true });
    window.dispatchEvent(new Event("mobiiz:installee"));
  });
}

/** « Installer Mobiiz » : la vraie fenêtre du téléphone. Rend faux si Chrome ne l'a pas donnée (on montre alors les étapes). */
export async function ouvrirLaFenetreDInstallation(): Promise<"accepted" | "dismissed" | "indisponible"> {
  if (!evenement) return "indisponible";
  const e = evenement;
  evenement = null;
  await e.prompt();
  return (await e.userChoice).outcome;
}

/** Android dans Facebook ou Instagram : ouvrir la même page dans Chrome (une adresse « intent »). */
export function lienVersLeNavigateur(url: string = typeof location === "undefined" ? "/" : location.href): string {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
}

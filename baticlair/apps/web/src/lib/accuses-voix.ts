/**
 * LE PETIT « OK » D'UN COLLÈGUE (Greg, 27 décembre 2026 : « la voix de Mobiiz démarre en moins d'une seconde, jamais de silence »).
 * Comprendre la phrase, l'écrire au chantier et fabriquer la voix prend un peu plus d'une seconde : dès qu'il se tait, Mobiiz dit un
 * mot, avec LA MÊME VOIX, déjà prêt sur le téléphone (fabriqué une fois par le serveur, gardé dans le navigateur). Il ne promet rien.
 */
export const ACCUSES = ["Ok.", "D'accord.", "Alors…", "Mmh, ok."] as const;
const JE_REGARDE = "Je regarde…";
const RESERVE = "mobiiz-accuses-v1";

let ctx: AudioContext | null = null;
let sons: { mot: string; son: AudioBuffer }[] = [];
let prets: Promise<void> | null = null;
let rang = 0;
let enCours: AudioBufferSourceNode | null = null;
let finPrevue = 0;
/** Le son de la page, débloqué au toucher ; `null` : pas prêt. */
export const contexteDuSon = (): AudioContext | null => (ctx?.state === "running" ? ctx : null);
/** L'instant où le petit mot se termine (0 : rien ne sonne) : la phrase vient juste après. */
export const finDeLAccuse = (): number => (enCours ? finPrevue : 0);

/** Au toucher qui ouvre la conversation : Safari n'autorise le son qu'à ce moment. */
export function deverrouillerLesAccuses(): void {
  try {
    // 24 kHz : la fréquence de la voix, ses morceaux s'enchaînent sans un clic.
    ctx ??= new AudioContext({ sampleRate: 24_000 });
    void ctx.resume().catch(() => undefined);
  } catch {
    ctx = null;
  }
}

async function charger(mot: string): Promise<ArrayBuffer | null> {
  const cle = `/accuses/${encodeURIComponent(mot)}`;
  const reserve = typeof caches === "undefined" ? null : await caches.open(RESERVE).catch(() => null);
  const garde = await reserve?.match(cle);
  if (garde) return garde.arrayBuffer();
  const entreprise = localStorage.getItem("baticlair.companyId");
  const r = await fetch("/v1/voix", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", ...(entreprise ? { "x-company-id": entreprise } : {}) }, body: JSON.stringify({ texte: mot, conversation: true }) });
  if (!r.ok || r.status === 204) return null;
  await reserve?.put(cle, r.clone()).catch(() => undefined);
  return r.arrayBuffer();
}

/** Préparés pendant que la conversation s'ouvre ; en panne, rien ne casse : Mobiiz répond sans ce petit mot. */
export function preparerLesAccuses(): Promise<void> {
  prets ??= (async () => {
    if (!ctx) return;
    const c = ctx;
    const lus = await Promise.all([...ACCUSES, JE_REGARDE].map(async (mot) => ({ mot, octets: await charger(mot).catch(() => null) })));
    sons = (await Promise.all(lus.map(async ({ mot, octets }) => (octets && octets.byteLength ? { mot, son: await c.decodeAudioData(octets.slice(0)).catch(() => null) } : null)))).flatMap((x) => (x?.son ? [{ mot: x.mot, son: x.son }] : []));
    if (!sons.length) prets = null;
  })().catch(() => {
    prets = null;
  });
  return prets;
}

/** Joue le suivant, tout de suite ; rend le mot dit et sa durée, ou `null` quand rien n'est prêt. */
export function direUnAccuse(fini: () => void): { mot: string; ms: number } | null {
  const petits = sons.filter((s) => s.mot !== JE_REGARDE);
  return petits.length ? jouer(petits[rang++ % petits.length]!, fini) : null;
}
/** Quand la réponse tarde. */
export const direJeRegarde = (fini: () => void): boolean => {
  const s = sons.find((x) => x.mot === JE_REGARDE);
  return s ? jouer(s, fini) !== null : false;
};
function jouer({ mot, son }: { mot: string; son: AudioBuffer }, fini: () => void): { mot: string; ms: number } | null {
  if (!ctx || ctx.state !== "running") return null;
  try {
    taireLAccuse();
    const n = ctx.createBufferSource();
    n.buffer = son;
    n.connect(ctx.destination);
    n.onended = () => {
      if (enCours === n) enCours = null;
      fini();
    };
    n.start();
    performance.mark("mobiiz:accuse");
    finPrevue = ctx.currentTime + son.duration;
    enCours = n;
    return { mot, ms: son.duration * 1000 };
  } catch {
    return null;
  }
}
export function taireLAccuse(): void {
  try {
    enCours?.stop();
  } catch {
    // déjà fini
  }
  enCours = null;
}

/** « Ok, je note… » juste après « Ok. » : le mot n'est pas redit. */
export function sansLAccuse(phrase: string): string {
  const reste = phrase.replace(/^\s*(?:ok(?:ay)?|d['’]accord|bien|très bien|alors|parfait|entendu|c['’]est noté)\s*[,.!:…]+\s*/i, "");
  return reste.length > 2 ? reste.charAt(0).toUpperCase() + reste.slice(1) : phrase;
}
/** Son propre petit mot, revenu par le micro. */
export const estUnAccuse = (texte: string): boolean => /^(?:mm+h?[ ,.]*)?(?:ok(?:ay)?|d accord|alors|je regarde|mm+h?)?$/.test(texte.toLowerCase().replace(/[’']/g, " ").replace(/[.,!…]+/g, " ").replace(/\s+/g, " ").trim());

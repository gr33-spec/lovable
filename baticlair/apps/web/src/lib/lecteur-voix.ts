import { contexteDuSon, finDeLAccuse } from "@/lib/accuses-voix";
import { getActiveCompanyId } from "@/lib/api";

/**
 * LA VOIX N'EST QU'UN LECTEUR (Greg, 27 décembre 2026 : « La voix ne fait qu'écouter et parler. Elle ne décide rien. »). RÈGLE CHANGÉE :
 * avant, le modèle de la conversation à voix haute lisait le texte de Mobiiz, et y ajoutait parfois une phrase à lui (vraie
 * conversation du 27 décembre : « Pour calculer cela, il faut mesurer la différence de niveau… ») → une synthèse vocale dit le texte,
 * et lui seul. Le son arrive au fil de l'eau (`POST /v1/voix/phrase`, du PCM à 24 kHz) et part dès le premier morceau ; chaque phrase est
 * demandée dès qu'elle est écrite, sans attendre la fin de la précédente. Une phrase courte déjà dite reste sur le téléphone.
 */
const FREQUENCE = 24_000;
const RESERVE = "mobiiz-phrases-v1";
const COURTE = 80;

type Suite = { debut: () => void; fin: () => void; echec: () => void };
/** Une phrase demandée : ses morceaux, au fur et à mesure. */
interface Phrase {
  morceaux: Uint8Array[];
  finie: boolean;
  perdue: boolean;
  prevenir: (() => void) | null;
}

const phraseVide = (): Phrase => ({ morceaux: [], finie: false, perdue: false, prevenir: null });
/** Les sons que le serveur envoie avec ses phrases (vitesse, 27 décembre 2026) : la première phrase n'est plus redemandée. */
const duServeur = new Map<string, Phrase>();
let ouvert: LecteurVoix | null = null;
/** Une voix est ouverte et s'entend : le serveur peut envoyer le son avec la phrase. */
export const voixSonore = (): boolean => ouvert?.sEntend === true;
export function sonAnnonce(cle: string) {
  if (duServeur.size > 8) duServeur.clear();
  duServeur.set(cle, phraseVide());
}
export function sonRecu(cle: string, pcm: string | undefined, fin: boolean) {
  const p = duServeur.get(cle);
  if (!p) return;
  if (pcm) p.morceaux.push(Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0)));
  if (fin) {
    p.finie = p.morceaux.length > 0;
    p.perdue = !p.finie;
  }
  p.prevenir?.();
}

export class LecteurVoix {
  sEntend = true;
  private phrases = new Map<string, Phrase>();
  private jeton = 0;
  private sources: AudioBufferSourceNode[] = [];
  private gain: GainNode | null = null;
  private analyse: AnalyserNode | null = null;
  private mesure: Float32Array<ArrayBuffer> | null = null;

  /** `null` : pas de son possible ici, la voix de la conversation reprend. */
  static ouvrir(): LecteurVoix | null {
    const ctx = contexteDuSon();
    return ctx ? (ouvert = new LecteurVoix(ctx)) : null;
  }
  private constructor(private readonly ctx: AudioContext) {
    this.gain = ctx.createGain();
    this.analyse = ctx.createAnalyser();
    this.analyse.fftSize = 1024;
    this.gain.connect(this.analyse);
    this.analyse.connect(ctx.destination);
    this.mesure = new Float32Array(this.analyse.fftSize);
  }

  /** La phrase sera dite bientôt : on la demande tout de suite. */
  preparer(texte: string): Phrase {
    const deja = this.phrases.get(texte);
    if (deja) return deja;
    const p = phraseVide();
    this.phrases.set(texte, p);
    void this.demander(texte, p).catch(() => {
      p.perdue = true;
      p.prevenir?.();
    });
    return p;
  }
  /** Le son annoncé par le serveur ; rien au bout de 1,2 s (ou une panne) : le téléphone le demande lui-même, comme avant. */
  private async parLeServeur(texte: string, p: Phrase): Promise<boolean> {
    const s = duServeur.get(texte);
    if (!s) return false;
    duServeur.delete(texte);
    const passer = () => {
      p.morceaux = s.morceaux;
      p.finie = s.finie;
      p.prevenir?.();
    };
    const arrive = await new Promise<boolean>((ok) => {
      const voir = () => {
        if (s.morceaux.length || s.perdue) ok(!s.perdue);
      };
      s.prevenir = voir;
      setTimeout(() => ok(s.morceaux.length > 0), 1_200);
      voir();
    });
    if (!arrive) return false;
    s.prevenir = passer;
    passer();
    // Le flux coupé en route : ce qui est arrivé est dit.
    if (!s.finie)
      setTimeout(() => {
        s.finie = true;
        passer();
      }, 15_000);
    return true;
  }
  private async demander(texte: string, p: Phrase) {
    if (await this.parLeServeur(texte, p)) return;
    const cle = `/phrases/${encodeURIComponent(texte)}`;
    const reserve = texte.length <= COURTE && typeof caches !== "undefined" ? await caches.open(RESERVE).catch(() => null) : null;
    const garde = await reserve?.match(cle);
    if (garde) p.morceaux.push(new Uint8Array(await garde.arrayBuffer()));
    else {
      const r = await this.laPlusRapide(texte);
      const lecture = r.getReader();
      for (;;) {
        const { value, done } = await lecture.read();
        if (value?.length) {
          p.morceaux.push(value);
          p.prevenir?.();
        }
        if (done) break;
      }
      if (reserve && p.morceaux.length) await reserve.put(cle, new Response(new Blob(p.morceaux as BlobPart[]))).catch(() => undefined);
    }
    if (!p.morceaux.length) throw new Error("voix vide");
    p.finie = true;
    p.prevenir?.();
  }

  /**
   * UNE DEMANDE QUI TRAÎNE EST DOUBLÉE (50 réponses mesurées le 27 décembre 2026 : une sur dix attendait quatre secondes un serveur qui se
   * réveille) : passé 1,2 s sans un son, une seconde part ; la première à répondre est lue, l'autre est abandonnée.
   */
  private async laPlusRapide(texte: string): Promise<ReadableStream<Uint8Array>> {
    const entreprise = getActiveCompanyId();
    const coupes: AbortController[] = [];
    const demander = async () => {
      const coupe = new AbortController();
      coupes.push(coupe);
      setTimeout(() => coupe.abort(), 12_000);
      const r = await fetch("/v1/voix/phrase", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", ...(entreprise ? { "x-company-id": entreprise } : {}) }, body: JSON.stringify({ texte }), signal: coupe.signal });
      if (!r.ok || r.status === 204 || !r.body) throw new Error(`voix ${r.status}`);
      return { coupe, son: r.body };
    };
    const premiere = demander();
    let tard: ReturnType<typeof setTimeout> | undefined;
    const seconde = new Promise<void>((ok) => (tard = setTimeout(ok, 1_200))).then(demander);
    seconde.catch(() => undefined);
    // Un refus net (plafond, panne) ne se redemande pas : la première réponse décide.
    const gagne = await Promise.race([premiere, seconde.catch(() => premiere)]).finally(() => clearTimeout(tard));
    for (const c of coupes) if (c !== gagne.coupe) c.abort();
    return gagne.son;
  }

  /** Dit cette phrase, après le petit mot s'il sonne encore. */
  lire(texte: string, suite: Suite) {
    const jeton = ++this.jeton;
    const p = this.preparer(texte);
    let lu = 0;
    let reste = new Uint8Array(0);
    let quand = 0;
    let dernier: AudioBufferSourceNode | null = null;
    const avancer = () => {
      if (jeton !== this.jeton) return;
      if (p.perdue && !dernier) {
        this.phrases.delete(texte);
        return suite.echec();
      }
      const neufs = p.morceaux.slice(lu);
      lu = p.morceaux.length;
      let octets = reste;
      if (neufs.length) {
        octets = new Uint8Array(reste.length + neufs.reduce((n, m) => n + m.length, 0));
        octets.set(reste);
        let i = reste.length;
        for (const m of neufs) {
          octets.set(m, i);
          i += m.length;
        }
      }
      const fini = p.finie || p.perdue;
      // Le premier morceau part dès 80 ms de son ; ensuite, par quarts de seconde.
      const assez = FREQUENCE * 2 * (dernier ? 0.25 : 0.08);
      if (octets.length < assez && !fini) {
        reste = octets;
        return;
      }
      const n = octets.length >> 1;
      reste = octets.slice(n * 2);
      if (n > 0) {
        const son = this.ctx.createBuffer(1, n, FREQUENCE);
        const canal = son.getChannelData(0);
        const vue = new DataView(octets.buffer, octets.byteOffset, n * 2);
        for (let i = 0; i < n; i++) canal[i] = vue.getInt16(i * 2, true) / 32768;
        const s = this.ctx.createBufferSource();
        s.buffer = son;
        s.connect(this.gain!);
        const maintenant = this.ctx.currentTime;
        const premier = !dernier;
        quand = premier ? Math.max(maintenant + 0.02, finDeLAccuse()) : Math.max(quand, maintenant + 0.01);
        s.start(quand);
        if (premier) {
          performance.mark("mobiiz:voix", { detail: texte });
          suite.debut();
        }
        quand += son.duration;
        this.sources.push(s);
        dernier = s;
      }
      if (fini) {
        p.prevenir = null;
        if (texte.length > COURTE) this.phrases.delete(texte);
        const terminer = () => {
          if (jeton === this.jeton) suite.fin();
        };
        if (!dernier) return suite.echec();
        dernier.onended = terminer;
        this.sources = this.sources.slice(-40);
      }
    };
    p.prevenir = avancer;
    avancer();
  }

  taire() {
    this.jeton += 1;
    for (const s of this.sources)
      try {
        s.onended = null;
        s.stop();
      } catch {
        // déjà fini
      }
    this.sources = [];
  }
  son(oui: boolean) {
    this.sEntend = oui;
    if (this.gain) this.gain.gain.value = oui ? 1 : 0;
  }
  /** Le volume de sa voix, maintenant (0 à 1) : l'onde le suit, et son écho se juge dessus. */
  force(): number {
    if (!this.analyse || !this.mesure) return 0;
    this.analyse.getFloatTimeDomainData(this.mesure);
    let e = 0;
    for (const x of this.mesure) e += x * x;
    return Math.sqrt(e / this.mesure.length);
  }
  fermer() {
    if (ouvert === this) ouvert = null;
    this.taire();
    this.phrases.clear();
    this.gain?.disconnect();
    this.analyse?.disconnect();
  }
}

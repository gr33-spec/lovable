import { api } from "@/lib/api";

/**
 * LA CONVERSATION À VOIX HAUTE, COMME CHATGPT (Greg, 24 décembre 2026 : « un compagnon de travail », « l'autorisation du
 * micro une seule fois », « on peut interrompre l'assistant », « plus aucun blocage après une réponse »).
 * UNE session pour toute la visite (dictée, questions, liste) : le micro est ouvert UNE fois (getUserMedia, écho filtré),
 * le son passe en WebRTC avec OpenAI (l'échange d'ouverture passe par notre serveur, la clé ne vient jamais ici).
 * RÈGLE D'OR : le modèle ne touche au chantier que par l'outil `agir`, branché sur le chemin de l'écran en cours (questions,
 * fiche chantier, moteur) ; il redit ce que le moteur a fait. Sans clé, hors budget, sans WebRTC ou en panne : `null`, et
 * l'écran garde la conversation d'avant (dictée du téléphone, voix du serveur).
 */

export type EvenementVoix =
  | { type: "etat"; etat: "ecoute" | "artisan-parle" | "reflechit" | "parle" | "coupee" }
  | { type: "artisan"; texte: string }
  | { type: "mobiiz"; texte: string; fini: boolean };

export type Agir = (texte: string) => Promise<string>;

/** Le transport (WebRTC en vrai, un double en test) : envoyer un événement, être prévenu des siens. */
export interface Transport {
  envoyer(e: Record<string, unknown>): void;
  surEvenement(f: (e: Record<string, unknown>) => void): void;
  /** Coupe ou rend le micro (pause), sans le refermer. */
  micro(ouvert: boolean): void;
  fermer(): void;
}

type Usage = { audioEntree: number; audioEntreeCache: number; texteEntree: number; texteEntreeCache: number; audioSortie: number; texteSortie: number; secondesTranscrites: number };

const nb = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/** Les jetons d'une réponse (`response.done`), lus avec prudence (un champ absent vaut 0). */
export function usageDeLaReponse(r: unknown): Omit<Usage, "secondesTranscrites"> {
  const u = ((r as { usage?: Record<string, unknown> })?.usage ?? {}) as Record<string, unknown>;
  const ent = (u.input_token_details ?? {}) as Record<string, unknown>;
  const cache = (ent.cached_tokens_details ?? {}) as Record<string, unknown>;
  const sor = (u.output_token_details ?? {}) as Record<string, unknown>;
  const audioCache = nb(cache.audio_tokens);
  const texteCache = nb(cache.text_tokens) || (audioCache ? 0 : nb(ent.cached_tokens));
  return {
    audioEntree: Math.max(0, nb(ent.audio_tokens) - audioCache),
    audioEntreeCache: audioCache,
    texteEntree: Math.max(0, (nb(ent.text_tokens) || (ent.audio_tokens === undefined ? nb(u.input_tokens) : 0)) - texteCache),
    texteEntreeCache: texteCache,
    audioSortie: nb(sor.audio_tokens),
    texteSortie: nb(sor.text_tokens) || (sor.audio_tokens === undefined ? nb(u.output_tokens) : 0),
  };
}

export class SessionVoix {
  private ecouteurs = new Set<(e: EvenementVoix) => void>();
  private agir: Agir | null = null;
  private file: Promise<void> = Promise.resolve();
  private parleDepuis = 0;
  private enAttente = 0;
  ferme = false;
  pause = false;

  constructor(private readonly transport: Transport, private readonly noterUsage: (u: Usage) => void = envoyerUsage) {
    transport.surEvenement((e) => this.recevoir(e));
  }

  ecouter(f: (e: EvenementVoix) => void): () => void {
    this.ecouteurs.add(f);
    return () => this.ecouteurs.delete(f);
  }
  private emettre(e: EvenementVoix) {
    this.ecouteurs.forEach((f) => f(e));
  }

  /** L'écran en cours branche son chemin (questions, fiche chantier) et dit où en est l'artisan. */
  brancher(agir: Agir, ecran: string) {
    if (this.depart) window.clearTimeout(this.depart);
    this.depart = null;
    this.agir = agir;
    this.texteSysteme(`[Écran] ${ecran}`);
  }

  /**
   * L'écran se ferme (on passe des questions à la liste) : la session attend l'écran suivant quelques secondes, puis se
   * ferme d'elle-même (jamais un micro laissé ouvert derrière l'artisan).
   */
  detacher() {
    this.agir = null;
    if (this.depart) window.clearTimeout(this.depart);
    this.depart = window.setTimeout(() => this.fermer(), 15_000);
  }
  private depart: number | null = null;

  /** Mobiiz dit cette phrase maintenant (ouverture, question arrivée plus tard), avec sa voix. */
  dire(phrase: string) {
    if (this.ferme) return;
    this.transport.envoyer({ type: "response.create", response: { instructions: `Dis à l'artisan, naturellement et sans rien ajouter de chiffré : « ${phrase} »` } });
  }

  /** Ce que l'artisan écrit au clavier : le même fil, la même suite. */
  ecrire(texte: string) {
    const t = texte.trim();
    if (!t || this.ferme) return;
    this.emettre({ type: "artisan", texte: t });
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: t }] } });
    this.transport.envoyer({ type: "response.create" });
  }

  /** Ce que Mobiiz voit sur une photo : proposé, l'artisan confirme avant tout ajout. */
  photo(description: string) {
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: `[Photo] ${description}` }] } });
    this.transport.envoyer({ type: "response.create" });
  }

  private texteSysteme(t: string) {
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: t }] } });
  }

  mettreEnPause(oui: boolean) {
    this.pause = oui;
    this.transport.micro(!oui);
    if (oui) this.transport.envoyer({ type: "response.cancel" });
    this.emettre({ type: "etat", etat: oui ? "coupee" : "ecoute" });
  }

  /** Occupé : un outil tourne (la liste se calcule). */
  get occupe(): boolean {
    return this.enAttente > 0;
  }

  fermer() {
    if (this.ferme) return;
    this.ferme = true;
    this.transport.fermer();
    if (actuelle === this) actuelle = null;
  }

  private recevoir(e: Record<string, unknown>) {
    const type = String(e.type ?? "");
    if (type === "input_audio_buffer.speech_started") {
      this.parleDepuis = Date.now();
      this.emettre({ type: "etat", etat: "artisan-parle" });
    } else if (type === "input_audio_buffer.speech_stopped") {
      if (this.parleDepuis) this.secondes += (Date.now() - this.parleDepuis) / 1000;
      this.parleDepuis = 0;
      this.emettre({ type: "etat", etat: "reflechit" });
    } else if (type === "conversation.item.input_audio_transcription.completed") {
      const t = String(e.transcript ?? "").trim();
      if (t) this.emettre({ type: "artisan", texte: t });
    } else if (type === "response.output_audio_transcript.delta" || type === "response.output_text.delta") {
      this.morceau += String(e.delta ?? "");
      this.emettre({ type: "mobiiz", texte: this.morceau, fini: false });
    } else if (type === "response.output_audio_transcript.done" || type === "response.output_text.done") {
      const t = String(e.transcript ?? e.text ?? this.morceau).trim();
      this.morceau = "";
      if (t) this.emettre({ type: "mobiiz", texte: t, fini: true });
    } else if (type === "output_audio_buffer.started" || type === "response.output_audio.delta") {
      this.emettre({ type: "etat", etat: "parle" });
    } else if (type === "output_audio_buffer.stopped" || type === "output_audio_buffer.cleared") {
      if (!this.enAttente && !this.pause) this.emettre({ type: "etat", etat: "ecoute" });
    } else if (type === "response.function_call_arguments.done") {
      this.appeler(String(e.call_id ?? ""), String(e.name ?? ""), String(e.arguments ?? "{}"));
    } else if (type === "response.done") {
      const u = usageDeLaReponse((e as { response?: unknown }).response);
      const secondes = this.secondes;
      this.secondes = 0;
      if (Object.values(u).some((x) => x > 0) || secondes > 0) this.noterUsage({ ...u, secondesTranscrites: secondes });
      const sortie = (((e as { response?: { output?: { type?: string }[] } }).response?.output ?? []) as { type?: string }[]).some((o) => o.type === "function_call");
      if (!sortie && !this.enAttente && !this.pause) this.emettre({ type: "etat", etat: "ecoute" });
    }
  }
  private morceau = "";
  private secondes = 0;

  /** L'outil `agir` : un appel à la fois, dans l'ordre (jamais deux changements qui se croisent sur le chantier). */
  private appeler(callId: string, nom: string, args: string) {
    this.enAttente += 1;
    this.emettre({ type: "etat", etat: "reflechit" });
    this.file = this.file.then(async () => {
      let sortie: string;
      try {
        const texte = String((JSON.parse(args) as { texte?: unknown }).texte ?? "").trim();
        if (nom !== "agir" || !texte) sortie = "Rien à faire : redemande à l'artisan ce qu'il veut.";
        else if (!this.agir) sortie = "L'écran n'est pas prêt : demande à l'artisan de répéter dans un instant.";
        else sortie = await this.agir(texte);
      } catch {
        sortie = "Ça n'est pas passé côté Mobiiz. Demande à l'artisan de redire sa phrase.";
      }
      this.enAttente -= 1;
      if (this.ferme) return;
      this.transport.envoyer({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify({ resultat: sortie }) } });
      this.transport.envoyer({ type: "response.create" });
    });
  }
}

function envoyerUsage(u: Usage) {
  void api("/v1/voix/conversation/usage", { method: "POST", body: u }).catch(() => undefined);
}

/** Le micro, ouvert une fois et gardé deux minutes après la fin d'une conversation (pas de nouvelle demande d'accès). */
let micro: MediaStream | null = null;
let relache: number | null = null;
async function leMicro(): Promise<MediaStream> {
  if (relache) window.clearTimeout(relache);
  relache = null;
  if (micro && micro.getAudioTracks().some((t) => t.readyState === "live")) return micro;
  micro = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return micro;
}
function relacherLeMicro() {
  if (relache) window.clearTimeout(relache);
  relache = window.setTimeout(() => {
    micro?.getTracks().forEach((t) => t.stop());
    micro = null;
    relache = null;
  }, 120_000);
}

/** Le transport WebRTC : le micro part chez OpenAI, sa voix revient dans le lecteur débloqué au toucher. */
async function transportWebRtc(lecteur: HTMLAudioElement | null): Promise<Transport | null> {
  if (typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  const flux = await leMicro();
  const pc = new RTCPeerConnection();
  const piste = flux.getAudioTracks()[0]!;
  piste.enabled = true;
  pc.addTrack(piste, flux);
  const sortie = lecteur ?? new Audio();
  sortie.autoplay = true;
  pc.ontrack = (ev) => {
    sortie.srcObject = ev.streams[0] ?? null;
    void sortie.play().catch(() => undefined);
  };
  const canal = pc.createDataChannel("oai-events");
  const offre = await pc.createOffer();
  await pc.setLocalDescription(offre);
  const r = await api<{ sdp?: string; raison?: string }>("/v1/voix/conversation", { method: "POST", body: { sdp: offre.sdp } }).catch(() => null);
  if (!r?.sdp) {
    pc.close();
    relacherLeMicro();
    return null;
  }
  await pc.setRemoteDescription({ type: "answer", sdp: r.sdp });
  const attente: Record<string, unknown>[] = [];
  const recevoirs: ((e: Record<string, unknown>) => void)[] = [];
  await new Promise<void>((ok, non) => {
    const t = window.setTimeout(() => non(new Error("canal")), 10_000);
    canal.onopen = () => {
      window.clearTimeout(t);
      ok();
    };
  }).catch(() => undefined);
  if (canal.readyState !== "open") {
    pc.close();
    relacherLeMicro();
    return null;
  }
  canal.onmessage = (m) => {
    try {
      const e = JSON.parse(String(m.data)) as Record<string, unknown>;
      recevoirs.forEach((f) => f(e));
    } catch {
      // message illisible : ignoré
    }
  };
  return {
    envoyer: (e) => {
      if (canal.readyState === "open") canal.send(JSON.stringify(e));
      else attente.push(e);
    },
    surEvenement: (f) => void recevoirs.push(f),
    micro: (ouvert) => {
      piste.enabled = ouvert;
    },
    fermer: () => {
      try {
        canal.close();
      } catch {
        // déjà fermé
      }
      pc.close();
      sortie.srcObject = null;
      relacherLeMicro();
    },
  };
}

let disponible: Promise<boolean> | null = null;
/** La conversation à voix haute est-elle branchée sur ce serveur ? (Demandé une fois.) */
export function conversationDisponible(): Promise<boolean> {
  disponible ??= api<{ conversation?: boolean }>("/v1/voix/etat")
    .then((e) => e.conversation === true)
    .catch(() => {
      disponible = null;
      return false;
    });
  return disponible;
}

/** La session de la visite : une seule à la fois, gardée d'un écran à l'autre. */
let actuelle: SessionVoix | null = null;
let enCours: Promise<SessionVoix | null> | null = null;

/** Un double du transport pour les tests (`window.__transportVoix`), sinon WebRTC. */
export async function ouvrirSessionVoix(lecteur: HTMLAudioElement | null): Promise<SessionVoix | null> {
  if (actuelle && !actuelle.ferme) return actuelle;
  if (enCours) return enCours;
  enCours = (async () => {
    try {
      const double = (window as unknown as { __transportVoix?: () => Transport | null }).__transportVoix;
      // Pas de conversation en direct sur ce serveur (pas de clé) : on ne demande même pas le micro.
      if (!double && !(await conversationDisponible())) return null;
      const t = double ? double() : await transportWebRtc(lecteur);
      if (!t) return null;
      actuelle = new SessionVoix(t);
      return actuelle;
    } catch {
      return null;
    } finally {
      enCours = null;
    }
  })();
  return enCours;
}

export function sessionVoixOuverte(): SessionVoix | null {
  return actuelle && !actuelle.ferme ? actuelle : null;
}

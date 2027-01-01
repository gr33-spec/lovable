import { motsEntendus, sansInventionDeTranscription } from "@baticlair/domain";
import { api } from "@/lib/api";
import { etrangerALaLecture, estUnEcho, justeUnArret, parleParDessus, pasDuFrancais, sansEcho, sansLIndice, uneVraieInterruption, veutLeCouper, voixTropCourte } from "@/lib/echo-voix";
import { direJeRegarde, direUnAccuse, estUnAccuse, preparerLesAccuses, sansLAccuse, taireLAccuse } from "@/lib/accuses-voix";
import { enClair, sansLaTele, estOui, phraseEnSuspens, PHRASE_DOUTE, PHRASE_REDIS, pourMobiiz, vientDAilleurs } from "@/lib/pour-mobiiz";
import { lecteurDeNiveau, niveauDeVoix } from "@/lib/resonance";
import { LecteurVoix } from "@/lib/lecteur-voix";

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

/** Ses mots partent au chantier ; `dire` lit chaque phrase de Mobiiz dès qu'elle arrive. Rend ce qui reste à lire (`null` : tout est dit). */
export type Agir = (texte: string, dire: (phrase: string) => void) => Promise<string | null>;

/** Le transport (WebRTC en vrai, un double en test) : envoyer un événement, être prévenu des siens. */
export interface Transport {
  envoyer(e: Record<string, unknown>): void;
  surEvenement(f: (e: Record<string, unknown>) => void): void;
  /** Coupe ou rend le micro (pause), sans le refermer. */
  micro(ouvert: boolean): void;
  /** Coupe ou rend la voix de Mobiiz (l'écoute continue) ; absent dans un double de test. */
  son?(ouvert: boolean): void;
  /** L'intensité réelle de la voix en cours (0 à 1), lue sur la connexion ; `null` : pas de mesure. */
  niveau?(de: "artisan" | "mobiiz"): number | null;
  /** Le volume brut (0 à 1), pour savoir qui parle ; absent ou `null` : pas de mesure. */
  force?(de: "artisan" | "mobiiz"): number | null;
  /** Lit ce texte, et lui seul (`lecteur-voix.ts`) ; absent : la voix de la conversation le lit. */
  lire?(texte: string, suite: { debut: () => void; fin: () => void; echec: () => void }): void;
  /** Cette phrase sera lue bientôt : son audio se prépare. */
  preparer?(texte: string): void;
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

const CONTEXTE_TRANSCRIPTION = "Un artisan couvreur français parle de son chantier.";
/** Les mots que la transcription écorche sans indice (« bandes funnel pain » pour « bandes porte-solin »). */
const MOTS_DU_COUVREUR = "Ses mots : porte-solin, solin, rive, noue, faîtage, arêtier, liteaux, volige, naissance, dauphin, abergement, closoir, chatière, joint debout, Velux MK04, HP10. Ses nombres s'écrivent en chiffres : quatre-vingts mètres carrés = 80 m², trente-deux vingt-deux = 32x22, dix-huit par deux cents = 18x200. Communes : Lannion, Paimpol, Guingamp, Tréguier, Saint-Brieuc.";

/** Une réponse ordinaire arrive avant : ce mot ne se dit que lorsqu'elle tarde vraiment. */
const JE_REGARDE_APRES_MS = 2_600;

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
  /** Où en est la conversation (l'animation « Résonance » la suit). */
  private etat: "ecoute" | "artisan-parle" | "reflechit" | "parle" | "coupee" = "ecoute";
  /** Mobiiz est en train d'être entendu : la réponse est finie d'écrire bien avant que sa voix se taise. */
  private sonne = false;
  /**
   * L'intensité de la voix qui parle en ce moment, pour l'animation (Greg, 26 décembre 2026) : celle de l'artisan quand il
   * parle, celle de Mobiiz quand il répond, sinon `null`. Lue sur la connexion déjà ouverte : ni second micro, ni AudioContext.
   */
  niveau(): number | null {
    if (this.ferme || this.pause) return null;
    if (this.etat === "artisan-parle") return this.transport.niveau?.("artisan") ?? null;
    if (this.etat === "parle") return this.transport.niveau?.("mobiiz") ?? null;
    return null;
  }
  /** Plus rien en cours : l'artisan parle encore, la voix de Mobiiz s'entend encore, un calcul tourne… l'état le dit. */
  private auRepos() {
    if (this.pause || this.parleDepuis || this.sonne) return;
    this.emettre({ type: "etat", etat: this.enAttente ? "reflechit" : "ecoute" });
  }
  private emettre(e: EvenementVoix) {
    if (e.type === "etat") this.etat = e.etat;
    this.ecouteurs.forEach((f) => f(e));
  }

  /** L'écran en cours branche son chemin (questions, fiche chantier) et dit où en est l'artisan. */
  brancher(agir: Agir, ecran: string) {
    if (this.depart) window.clearTimeout(this.depart);
    this.depart = null;
    this.agir = agir;
    if (!this.surveillance) this.surveiller();
    this.ecranPret?.();
    this.texteSysteme(`[Écran] ${ecran}`);
  }

  /** Le chantier s'ouvre : ce qui se dit maintenant attend l'écran suivant (jamais un second chantier, jamais une phrase perdue). */
  changerDEcran() {
    this.agir = null;
  }
  private ecranPret: (() => void) | null = null;
  private async cheminDeLEcran(): Promise<Agir | null> {
    if (!this.agir && !this.ferme) {
      await new Promise<void>((ok) => {
        this.ecranPret = ok;
        window.setTimeout(ok, 12_000);
      });
      this.ecranPret = null;
    }
    return this.agir;
  }

  /**
   * LES VRAIS MOTS DE L'ARTISAN (essai de Greg, 26 décembre 2026 : tout un chantier dit, puis « je n'ai pas trouvé de
   * chantier »). RÈGLE CHANGÉE : avant, le chantier recevait le texte que le modèle de voix ÉCRIVAIT en appelant l'outil, une
   * reformulation (« Oui, c'est bon » devenait « Taille des crochets, 11 cm ; … ») → il reçoit la transcription de ce qui a été
   * dit, tout ce qui n'est pas encore parti, dans l'ordre. Le texte du modèle ne sert que si la transcription manque.
   */
  private dits: { id: string; texte: string | null }[] = [];
  private echo = false;
  /**
   * SA VOIX À LUI, PAS LA TÉLÉ (Greg, 27 décembre 2026) : la force habituelle de sa voix, apprise sur ce qu'il a vraiment dit du
   * chantier. Un son bien plus faible n'interrompt pas Mobiiz, ne tient pas sa phrase ouverte et ne compte pas pour une réponse.
   */
  private saVoix: number | null = null;
  private micros: { quand: number; fort: number }[] = [];
  private forceEntre(debut: number, fin = Date.now()): number | null {
    const x = this.micros.filter((m) => m.quand >= debut && m.quand <= fin && m.fort > 0.012).map((m) => m.fort).sort((a, b) => a - b);
    return x.length ? x[Math.floor(x.length * 0.8)]! : null;
  }
  /** Le seuil d'une voix proche : une part de la sienne, ou de la plus forte entendue ces dernières secondes. */
  private seuilProche(): number {
    const repere = this.saVoix ?? this.forceEntre(Date.now() - 8_000) ?? 0;
    return Math.max(0.03, repere * 0.4);
  }
  /** « C'est à moi que tu parles ? » : ce qu'il avait dit, gardé le temps de sa réponse ; demandé une fois par minute au plus. */
  private doute: { texte: string; quand: number } | null = null;
  private dernierDoute = 0;
  private courteEcartee: { texte: string; quand: number } | null = null;
  /** La question en cours (« C'est à moi que tu parles ? » n'en est pas une). */
  private question = "";
  private transcritUneFois = false;
  private derniereLecture = "";
  private transcrit: (() => void) | null = null;
  private photoMontree = false;
  private noterDit(id: string, texte: string | null) {
    const deja = id ? this.dits.find((d) => d.id === id) : undefined;
    if (deja) deja.texte = texte;
    else this.dits.push({ id, texte });
    if (this.dits.every((d) => d.texte !== null)) this.transcrit?.();
  }
  private oublierDit(id: string) {
    this.dits = this.dits.filter((d) => !id || d.id !== id);
    if (this.dits.every((d) => d.texte !== null)) this.transcrit?.();
  }

  /**
   * MOBIIZ NE SE RÉPOND JAMAIS (Greg, 26 décembre 2026, iPhone : il relisait ses valeurs en boucle). RÈGLE CHANGÉE : avant, tout
   * son capté pendant qu'il parlait coupait sa voix et comptait comme une réponse → le micro reste ouvert (Greg : « comme avec
   * ChatGPT ou Claude, on doit pouvoir l'interrompre à la voix »), mais rien ne part tout seul : ce qui est capté est jugé sur sa
   * transcription ; son écho ou un bruit est oublié, une vraie phrase le coupe et passe.
   */
  private enLecture = false;
  private finLecture: number | null = null;
  private attente: "silence" | "fin-dite" = "fin-dite";
  private commencerLecture() {
    if (this.finLecture) window.clearTimeout(this.finLecture);
    this.finLecture = null;
    if (this.enLecture) return;
    this.enLecture = true;
    this.coupee = false;
    this.tours();
    this.surveiller();
    // Jamais une écoute qui reste filtrée si la fin de sa voix n'est pas annoncée.
    this.secours = window.setTimeout(() => this.rouvrir(), 40_000);
  }
  private secours: number | null = null;
  private rouvrir() {
    if (this.finLecture) window.clearTimeout(this.finLecture);
    if (this.secours) window.clearTimeout(this.secours);
    this.finLecture = null;
    this.secours = null;
    if (!this.enLecture) return;
    this.enLecture = false;
    if (this.ferme) return;
    // Il est en train de parler : le début de sa phrase est gardé ; sinon, le reste d'écho est jeté.
    if (this.parole) this.finDeParole(true);
    else this.transport.envoyer({ type: "input_audio_buffer.clear" });
    this.tours();
  }
  /** Couper Mobiiz d'un toucher sur l'onde (à la voix, une vraie phrase suffit : `entendu`). */
  couper() {
    if (!this.enLecture || this.ferme) return;
    this.aLire = [];
    this.enFabrication = false;
    this.transport.envoyer({ type: "response.cancel" });
    this.transport.envoyer({ type: "output_audio_buffer.clear" });
    this.sonne = false;
    this.coupee = true;
    this.rouvrir();
    this.auRepos();
  }
  private terminerLecture() {
    if (!this.enLecture || this.finLecture) return;
    // Le haut-parleur résonne encore un instant dans le micro.
    this.finLecture = window.setTimeout(() => this.rouvrir(), 400);
  }
  private tours() {
    // PENDANT SA RÉPONSE, LE SERVICE N'ÉCOUTE PLUS LUI-MÊME (vraies conversations du 26 décembre 2026, écho simulé) : même avec
    // `interrupt_response: false`, il vidait la voix de Mobiiz au premier son capté, le sien compris : des phrases coupées net.
    // LA FIN DE SA PHRASE (52 réponses mesurées le 27 décembre 2026) : la détection sémantique attendait parfois quatre secondes après
    // « Vas-y, mets-les ». Au calme, une réponse finit après 0,6 s de silence, toujours ; un chantier raconté, et le bruit (une télé ne
    // se tait jamais), gardent la détection sémantique. Après une question, 0,42 s suffit (vitesse, 27 décembre 2026) : s'il reprend, sa transcription n'est pas
    // encore revenue et la suite part avec (`parleEncore`).
    const calme = this.attente === "silence" && !this.fondSonore();
    const regle = { interrupt_response: false, create_response: false };
    const turn_detection = this.enLecture ? null : calme ? { type: "server_vad", threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: /\?/.test(this.question) ? 420 : 600, ...regle } : { type: "semantic_vad", eagerness: this.attente === "silence" ? "high" : "auto", ...regle };
    this.transport.envoyer({ type: "session.update", session: { type: "realtime", audio: { input: { noise_reduction: { type: "near_field" }, turn_detection, transcription: this.transcription() } } } });
  }
  /**
   * LA QUESTION EN INDICE, JAMAIS UNE RÉPONSE SOUFFLÉE (vraies conversations du 26 décembre 2026). Sans indice, « En zinc » s'écrit
   * « Zik » ; avec, un reste de bruit devenait « Espagne 1er choix », que personne n'avait dit. L'indice n'est donc donné ni pendant
   * sa voix, ni juste après l'avoir coupé, et ce qui est écrit doit tenir dans la voix captée (`voixTropCourte`).
   */
  private transcription() {
    // Dans le bruit, rien tant qu'une voix proche ne parle pas : « On va refaire la toiture en ardoise » a été écrit sur une
    // émission de cinéma. Sans aucun indice, ses mots à lui se perdaient (« Je ne sais pas » écrit « Elle ne bougeait pas »).
    const bruit = this.fondSonore();
    if (this.enLecture || this.coupee || (bruit && !this.parole)) return { model: "gpt-4o-transcribe", language: "fr", prompt: "" };
    // DANS LE BRUIT, AUCUN CHOIX SOUFFLÉ (vraie conversation du 27 décembre 2026, une radio derrière : « Demi-ronde » dit, « Zinc
    // nantaise » écrit, pris dans la question donnée en indice) : la question seule, sans ses réponses.
    const demande = bruit ? (/[^.!?]*\?/.exec(this.question)?.[0] ?? "").trim() : this.question.slice(-300).trim();
    return { model: "gpt-4o-transcribe", language: "fr", prompt: `${CONTEXTE_TRANSCRIPTION}${bruit ? "" : ` ${MOTS_DU_COUVREUR}`}${demande ? ` On vient de lui demander : ${demande}` : ""}` };
  }
  private coupee = false;
  /** Une autre voix, ou un bruit, écarté dans la dernière minute : la télé est allumée. */
  private dernierEcarte = 0;
  private unMotEcarte = 0;
  private fondSonore = () => Date.now() - this.dernierEcarte < 60_000;
  private nettoyes = 0;
  /** Les instants où sa voix s'entend, hors de celle de Mobiiz : la preuve qu'il a parlé, et combien de temps. */
  private voix: number[] = [];
  private debutEcoute = 0;
  private mesureFiable = false;

  /**
   * L'INTERRUPTION, DÉCIDÉE ICI (Greg : « comme avec ChatGPT ou Claude, on doit pouvoir l'interrompre à la voix ») : l'artisan
   * parle quand son micro est nettement plus fort que l'écho de Mobiiz, pendant un quart de seconde ; ce qu'il dit part alors
   * à la transcription, et `entendu` juge les mots. Sans mesure de volume (vieux navigateur), un toucher sur l'onde le coupe.
   */
  private surveillance: number | null = null;
  private parole: { debut: number; fin: number; n: number } | null = null;
  private forts: number[] = [];
  private sien: { quand: number; fort: number }[] = [];
  private vide = 0;
  private entenduParLeService = 0;
  /** Toute la conversation : pendant sa voix, l'interruption ; le reste du temps, le filet des mots que le service n'entend pas. */
  private surveiller() {
    this.parole = null;
    this.forts = [];
    this.vide = Date.now();
    if (this.surveillance || !this.transport.force) return;
    this.surveillance = window.setInterval(() => {
      if (this.pause || this.ferme || !this.transport.force) return;
      const t = Date.now();
      this.sien.push({ quand: t, fort: this.transport.force("mobiiz") ?? 0 });
      while (this.sien[0] && t - this.sien[0].quand > 700) this.sien.shift();
      const micro = this.transport.force("artisan") ?? 0;
      this.micros.push({ quand: t, fort: micro });
      while (this.micros[0] && t - this.micros[0].quand > 60_000) this.micros.shift();
      if (micro > this.seuilProche() && parleParDessus(micro, Math.max(...this.sien.map((x) => x.fort)))) this.forts.push(t);
      while (this.forts[0] !== undefined && t - this.forts[0] > 450) this.forts.shift();
      if (!this.parole && this.forts.length >= 2) {
        this.parole = { debut: t, fin: t, n: 0 };
        if (!this.enLecture && !this.coupee && this.fondSonore()) this.tours();
      }
      if (this.parole && this.forts.length) this.parole.fin = t;
      if (this.parole && this.forts.at(-1) === t) this.parole.n += 1;
      if (!this.enLecture && micro > 0.012) this.voix.push(t);
      while (this.voix[0] !== undefined && t - this.voix[0] > 60_000) this.voix.shift();
      if (!this.enLecture) return this.filet(t);
      if (this.parole && (this.forts.length === 0 || t - this.parole.debut > 1_600)) {
        this.finDeParole(true);
        this.vide = t;
      } else if (!this.parole && this.forts.length === 0 && t - this.vide > 700) {
        // Que de l'écho ou du silence : jeté, il ne se mêlera pas à sa phrase.
        this.transport.envoyer({ type: "input_audio_buffer.clear" });
        this.vide = t;
      }
    }, 80);
  }
  /**
   * UN MOT COURT N'EST JAMAIS PERDU (vraie conversation du 26 décembre 2026 : « En zinc. », dit deux fois, sans aucune réaction du
   * service) : sa voix s'est entendue ici, elle s'est tue depuis une seconde, et le service n'a rien signalé : on l'envoie.
   */
  private filet(t: number) {
    // LA TÉLÉ SEULE EST JETÉE AU FUR ET À MESURE : sans cela, ses mots à lui arrivaient noyés dans vingt secondes de radio. Trois
    // fois de suite au plus : s'il parle de plus loin, il finit toujours par être écouté.
    if (this.fondSonore() && this.saVoix !== null && this.parleDepuis && !this.parole && !this.forts.length && t - this.parleDepuis > 1_500 && this.nettoyes < 3) {
      this.nettoyes += 1;
      this.parleDepuis = t;
      this.debutEcoute = t;
      this.transport.envoyer({ type: "input_audio_buffer.clear" });
      return;
    }
    if (!this.parole || this.forts.length) return;
    const tu = t - this.parole.fin;
    // LA TÉLÉ NE TIENT PAS SA PHRASE OUVERTE (Greg, 27 décembre 2026) : il s'est tu, un fond sonore continue et le service attend
    // toujours une fin qui ne vient pas : sa phrase part.
    if (this.parleDepuis) {
      if (this.parole.n >= 3 && tu > (this.attente !== "silence" ? 3_500 : this.fondSonore() ? 900 : 1_100)) {
        this.parleDepuis = 0;
        this.finDeParole(false);
      }
      return;
    }
    if (this.entenduParLeService >= this.parole.debut - 800) this.parole = null;
    else if (tu > 1_000) this.finDeParole(false);
  }
  private finDeParole(enLecture: boolean) {
    this.committes.push({ enLecture, niveau: this.parole ? this.forceEntre(this.parole.debut - 200, this.parole.fin + 80) : null });
    this.parole = null;
    this.transport.envoyer({ type: "input_audio_buffer.commit" });
  }
  private committes: { enLecture: boolean; niveau: number | null }[] = [];
  /** Il parle encore, maintenant : on attend la fin de sa phrase. */
  private parleEncore() {
    const dernier = this.forts[this.forts.length - 1];
    if (dernier !== undefined && Date.now() - dernier < 300) return true;
    // Son propre « D'accord. », revenu par le haut-parleur (27 décembre 2026 : une seconde d'attente de plus à chaque réponse).
    if (this.transport.force && this.accuse && this.debutEcoute >= this.accuse.quand - 100 && this.debutEcoute < this.accuse.quand + this.accuse.ms + 500) return false;
    // Le service entend encore quelque chose : sans mesure du volume, on le croit ; avec, c'est peut-être la télé.
    return this.parleDepuis > 0 && (!this.transport.force || Date.now() - this.parleDepuis < 1_200);
  }
  /** Les phrases commencées pendant que Mobiiz parlait, et celles que la session n'enverra pas d'elle-même. */
  private commenceeEnLecture = false;
  private voixCaptee(): number | undefined {
    const de = this.voix.filter((t) => t >= this.debutEcoute - 900);
    const ms = de.length ? de.at(-1)! - de[0]! + 80 : 0;
    if (ms > 300) this.mesureFiable = true;
    return this.mesureFiable ? ms : undefined;
  }
  private captees = new Map<string, { enLecture: boolean; niveau: number | null; voixMs?: number }>();
  /** Rien n'est en route : Mobiiz peut parler. */
  private libre = () => !this.ferme && !this.pause && !this.enLecture && !this.enAttente && !this.dits.length;
  /** Sa voix a été captée, ses mots ne sont jamais revenus (service en panne) : il le sait, il redit. */
  private motsPerdus(id: string) {
    const c = this.captees.get(id);
    this.captees.delete(id);
    this.oublierSansUnMot(id);
    if (!c || c.enLecture || !this.libre() || (c.niveau !== null && this.saVoix !== null && c.niveau < this.saVoix * 0.6)) return;
    this.dire(PHRASE_REDIS);
  }
  private oublierSansUnMot(id: string) {
    if (id) this.transport.envoyer({ type: "conversation.item.delete", item_id: id });
    this.oublierDit(id);
    if (this.dits.length) this.lancer();
    else this.auRepos();
  }
  private entendu(id: string, transcrit: string) {
    const c = this.captees.get(id) ?? { enLecture: false, niveau: null, voixMs: undefined };
    this.captees.delete(id);
    let t = motsEntendus(sansInventionDeTranscription(enClair(sansEcho(sansLIndice(transcrit, this.question), this.derniereLecture))), this.question);
    // Ce que la transcription invente sur un bruit (« Sous-titres réalisés par… ») : personne ne l'a dit.
    if (transcrit.trim() && !t.trim()) return this.oublierSansUnMot(id);
    // Sur un silence, la transcription peut rendre son propre contexte : ce n'est pas l'artisan.
    const echo = estUnEcho(t, this.derniereLecture, c.enLecture) || /artisan couvreur français|^ses mots\b|porte-solin, solin|nombres s.écrivent|^communes\b|lannion, paimpol/i.test(t);
    const coupe = c.enLecture && veutLeCouper(t, this.derniereLecture);
    const inventee = c.voixMs !== undefined && this.attente === "silence" && voixTropCourte(t, c.voixMs);
    if (!coupe && (echo || inventee || pasDuFrancais(t) || (c.enLecture && !uneVraieInterruption(t)))) {
      this.echo = true;
      return this.oublierSansUnMot(id);
    }
    // « C'est à moi que tu parles ? » : « oui » reprend sa phrase, « non » l'oublie.
    // Son propre « Ok. », revenu par le haut-parleur : ce n'est pas l'artisan qui dit oui.
    if (this.accuse && this.debutEcoute >= this.accuse.quand - 100 && this.debutEcoute < this.accuse.quand + this.accuse.ms + 500 && estUnAccuse(t)) return this.oublierSansUnMot(id);
    const garde = this.doute && Date.now() - this.doute.quand < 15_000 ? this.doute : null;
    const niveau = c.niveau !== null && this.saVoix ? c.niveau / this.saVoix : null;
    if (garde && (estOui(t) || /^\s*non\b/i.test(t)) && (niveau === null || niveau >= 0.45)) {
      this.doute = null;
      if (!estOui(t)) return this.oublierSansUnMot(id);
      t = garde.texte;
    } else if (!coupe) {
      const verdict = pourMobiiz(t, { question: this.question, niveau, fond: this.fondSonore(), parDessus: c.enLecture, insiste: niveau !== null && niveau > 0.3 && this.courteEcartee?.texte === t.toLowerCase() && Date.now() - this.courteEcartee.quand < 10_000 });
      if (verdict !== "oui") {
        if (niveau !== null && niveau < 0.45 && t.split(/\s+/).length <= 4) {
          // Il a peut-être posé son téléphone : le repère descend doucement, et la même réponse redite passe.
          this.courteEcartee = { texte: t.toLowerCase(), quand: Date.now() };
          this.saVoix = this.saVoix! * 0.93;
        }
        const calme = !this.fondSonore();
        // Pendant sa voix, un écho écorché ne prouve rien ; trois mots qu'il n'a pas dits, oui.
        // UN MOT ISOLÉ N'EST PAS UNE TÉLÉ ALLUMÉE (vraies conversations du 27 décembre 2026 : un reste de bruit écrit « Merci », ou un
        // doute sur SA phrase, rendait Mobiiz sourd pendant une minute) : une phrase plus faible que la sienne, ou deux de suite.
        const present = t.split(/\s+/).length >= 3 ? niveau === null ? verdict === "non" : niveau < 0.8 : Date.now() - this.unMotEcarte < 60_000;
        this.unMotEcarte = Date.now();
        if (present && (!c.enLecture || etrangerALaLecture(t, this.derniereLecture))) this.dernierEcarte = Date.now();
        this.oublierSansUnMot(id);
        if (calme && this.fondSonore() && !this.enLecture) this.tours();
        // Un vrai doute, dit aussi fort que lui : une question, jamais une réponse à côté.
        // UNE PHRASE À LUI A TOUJOURS UNE RÉPONSE (Greg, 27 décembre 2026 : « Une seule » écrit « Une salle », « Et les pointes » oublié,
        // deux silences). RÈGLE CHANGÉE : avant, une phrase courte mal transcrite n'était redemandée qu'après une question, une fois par
        // minute → au calme, avec sa force à lui, elle l'est toujours. Dans le bruit, une fois par minute : la télé parle aussi.
        const fort = niveau !== null && niveau >= 0.7;
        const malEntendue = verdict === "non" && calme && fort && (c.voixMs ?? 400) >= 350 && t.split(/\s+/).length <= 8 && !vientDAilleurs(t);
        if ((verdict === "doute" || malEntendue) && !c.enLecture && this.libre() && (calme ? niveau === null || niveau >= 0.6 : niveau !== null && niveau >= 0.8) && Date.now() - this.dernierDoute > (calme && fort ? 8_000 : 60_000)) {
          this.dernierDoute = Date.now();
          this.doute = verdict === "doute" ? { texte: t, quand: Date.now() } : null;
          this.dire(verdict === "doute" ? PHRASE_DOUTE : PHRASE_REDIS);
        }
        return;
      }
      this.doute = null;
    }
    if (this.fondSonore() && !coupe && !garde) t = sansLaTele(t, { question: this.question });
    this.courteEcartee = null;
    if (c.niveau !== null && !c.enLecture && (this.saVoix === null || c.niveau > this.saVoix * 0.5)) this.saVoix = this.saVoix === null ? c.niveau : this.saVoix * 0.7 + c.niveau * 0.3;
    const arret = justeUnArret(t) || (coupe && (pasDuFrancais(t) || t.split(/\s+/).length <= 3));
    if (c.enLecture && this.enLecture) {
      // Une vraie phrase par-dessus sa voix : il se tait.
      this.aLire = [];
      this.enFabrication = false;
      this.transport.envoyer({ type: "response.cancel" });
      this.transport.envoyer({ type: "output_audio_buffer.clear" });
      this.sonne = false;
      this.coupee = true;
      this.rouvrir();
    }
    // « Attends », « stop » : il écoute, il n'y a rien à répondre.
    if (arret) return this.oublierSansUnMot(id);
    // Une fois l'interruption passée, la question redevient l'indice de la transcription (elle entend mieux dans le bruit).
    if (this.coupee && !c.enLecture) {
      this.coupee = false;
      this.tours();
    }
    this.emettre({ type: "artisan", texte: t });
    this.noterDit(id, t);
    if (this.fondSonore()) this.accuser();
    this.lancer();
  }

  /** « Ok. », avec sa voix, dès que l'artisan se tait (`accuses-voix.ts`). Jamais deux de suite sans réponse entre les deux. */
  private accuse: { quand: number; ms: number; sert: boolean } | null = null;
  private accuser() {
    if (this.ferme || this.pause || this.muette || this.enLecture || this.sonne || this.parleDepuis || (this.accuse?.sert && Date.now() - this.accuse.quand < 6_000)) return;
    const dit = direUnAccuse(() => this.auRepos());
    if (!dit) return;
    const accuse = { quand: Date.now(), ms: dit.ms, sert: true };
    this.accuse = accuse;
    this.emettre({ type: "etat", etat: "parle" });
    // JAMAIS DE SILENCE (Greg : « au besoin, « Je regarde… » ») : la réponse tarde et le chantier travaille encore.
    window.setTimeout(() => {
      if (this.accuse !== accuse || !accuse.sert || !this.occupe || this.ferme || this.pause || this.muette || this.enLecture || this.sonne || this.parleDepuis) return;
      if (direJeRegarde(() => this.auRepos())) this.emettre({ type: "etat", etat: "parle" });
    }, JE_REGARDE_APRES_MS);
  }

  /**
   * CE QU'IL A DIT PART AU CHANTIER, TOUT DE SUITE. RÈGLE CHANGÉE (Greg, 27 décembre 2026) : avant, le service répondait à chaque son
   * capté (un appel du modèle de voix, la télé comprise), et une autre voix pouvait couper cette réponse en route → rien ne part tant
   * que la phrase n'est pas reconnue comme la sienne ; elle va alors droit au moteur, sans passer par le modèle. S'il parle encore, ou
   * si sa phrase est en suspens (« dix mètres de »), la suite est attendue et part avec.
   */
  private minuterie: number | null = null;
  private lancer() {
    if (this.minuterie) window.clearTimeout(this.minuterie);
    const depuis = Date.now();
    const essayer = () => {
      this.minuterie = null;
      if (this.ferme || !this.dits.length) return;
      const dernier = this.dits[this.dits.length - 1]!.texte;
      const passe = Date.now() - depuis;
      const suspens = dernier !== null && phraseEnSuspens(dernier) ? 3_000 : 0;
      if ((this.parleEncore() && passe < 20_000) || (this.dits.some((d) => d.texte === null) && passe < 6_000) || passe < suspens) {
        this.minuterie = window.setTimeout(essayer, 50);
        return;
      }
      if (this.photoMontree) return this.repondre();
      this.executer("agir", "", null);
    };
    essayer();
  }
  private repondre() {
    this.enFabrication = true;
    this.prepare();
    this.transport.envoyer({ type: "response.create" });
  }
  /** `null` : rien n'a été dit (Mobiiz s'est entendu lui-même) : il se tait et écoute. */
  private async cequiAEteDit(duModele: string): Promise<string | null> {
    if (this.dits.some((d) => d.texte === null))
      await new Promise<void>((ok) => {
        this.transcrit = ok;
        window.setTimeout(ok, 5_000);
      });
    this.transcrit = null;
    const dits = this.dits.splice(0);
    const echo = this.echo;
    this.echo = false;
    // Rien de neuf : son écho, ou une phrase déjà partie.
    if (dits.length === 0 && (echo || this.transcritUneFois)) return null;
    // Après une photo, le modèle joint ce qu'il a vu à l'accord de l'artisan : son texte est le bon.
    if (this.photoMontree && duModele) {
      this.photoMontree = false;
      return duModele;
    }
    if (dits.length === 0 || dits.some((d) => d.texte === null)) return [...dits.flatMap((d) => (d.texte ? [d.texte] : [])), duModele].filter(Boolean).join(" ") || null;
    this.transcritUneFois = true;
    return dits.map((d) => d.texte!.trim()).filter(Boolean).join(" ");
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
    this.prepare();
    this.lire(phrase);
  }

  /**
   * LA VOIX LIT, ELLE N'INVENTE PAS (vraies conversations du 26 décembre 2026 : « 8 mètres de gouttière ajoutés » alors que le
   * serveur avait refusé, « l'artisan demande… » au lieu de lui parler). Le texte vient de Mobiiz, mot pour mot, sans l'historique
   * (`input: []`) : rien à raconter à sa façon.
   */
  /**
   * PHRASE PAR PHRASE (Greg, 27 décembre 2026 : « la voix démarre en moins d'une seconde ») : la première part dès que le cerveau l'a
   * écrite ; les suivantes attendent leur tour (le service n'en fabrique qu'une à la fois), leur son s'enchaîne sans blanc.
   */
  private aLire: string[] = [];
  private enFabrication = false;
  /** @internal */
  lireALaSuite(texte: string) {
    // Pendant sa voix, le petit mot est déjà dit presque toujours : la même règle ici et sur le serveur, qui envoie le son avec la phrase.
    const phrase = sansLAccuse(texte);
    this.aLire.push(phrase);
    if (!this.muette) this.transport.preparer?.(phrase);
    if (this.accuse) this.accuse.sert = false;
    this.suivante();
  }
  private suivante() {
    if (this.enFabrication || this.ferme) return;
    const t = this.aLire.shift();
    if (t) this.lire(t, true);
  }
  private lire(texte: string, suite = false) {
    this.enFabrication = true;
    // Son écho se juge sur tout ce qu'il vient de dire, pas sur la seule dernière phrase.
    this.derniereLecture = suite && this.enLecture ? `${this.derniereLecture} ${texte}`.slice(-600) : texte;
    if (texte !== PHRASE_DOUTE && texte !== PHRASE_REDIS && (!suite || /\?/.test(texte))) this.question = texte;
    this.commencerLecture();
    if (!this.transport.lire) return this.lireParLaConversation(texte);
    const ecrite = () => this.recevoir({ type: "response.output_audio_transcript.done", transcript: texte });
    const finie = () => {
      this.enFabrication = false;
      // La suivante s'enchaîne sans rouvrir l'écoute entre les deux.
      if (this.aLire.length) this.suivante();
      else this.recevoir({ type: "output_audio_buffer.stopped" });
    };
    if (this.muette) {
      ecrite();
      return finie();
    }
    this.transport.lire(texte, {
      debut: () => {
        this.recevoir({ type: "output_audio_buffer.started" });
        ecrite();
      },
      fin: finie,
      echec: () => this.lireParLaConversation(texte),
    });
  }
  /** En secours seulement (la lecture est en panne) : la voix de la conversation lit le texte. */
  private lireParLaConversation(texte: string) {
    this.transport.envoyer({
      type: "response.create",
      response: { input: [], tool_choice: "none", max_output_tokens: 1500, instructions: `Tu es la voix de Mobiiz. Dis en français, d'un ton naturel et d'un bon rythme, ce texte et lui seul, sans l'annoncer ni le commenter. Ton tout premier mot est "${texte.split(/\s+/)[0]}". MOT POUR MOT : « ${texte} »` },
    });
  }

  /**
   * LE BON RYTHME (vraies conversations du 26 décembre 2026 : jusqu'à 8 secondes d'attente après « En zinc »). Une réponse à une
   * question part dès qu'elle est dite ; un chantier qu'on raconte n'est jamais coupé (Greg, 21 décembre 2026).
   */
  rythme(attente: "silence" | "fin-dite") {
    this.attente = attente;
    this.tours();
  }

  /** Mobiiz prépare sa réponse (sauf si l'artisan parle, ou si sa voix s'entend déjà). */
  private prepare() {
    if (!this.pause && !this.parleDepuis && !this.sonne) this.emettre({ type: "etat", etat: "reflechit" });
  }

  /** Ce que l'artisan écrit au clavier : le même fil, la même suite. */
  ecrire(texte: string) {
    const t = texte.trim();
    if (!t || this.ferme) return;
    this.emettre({ type: "artisan", texte: t });
    this.doute = null;
    if (this.sonne) this.couper();
    this.noterDit("", t);
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: t }] } });
    this.lancer();
  }

  /** Ce que Mobiiz voit sur une photo : proposé, l'artisan confirme avant tout ajout. */
  photo(description: string) {
    this.photoMontree = true;
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: `[Photo] ${description}` }] } });
    this.prepare();
    // Il propose ce qu'il voit ; rien ne part au chantier avant l'accord de l'artisan.
    this.transport.envoyer({ type: "response.create", response: { tool_choice: "none" } });
  }

  private texteSysteme(t: string) {
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: t }] } });
  }

  mettreEnPause(oui: boolean) {
    this.pause = oui;
    this.transport.micro(!oui);
    if (oui) this.transport.envoyer({ type: "response.cancel" });
    if (oui && this.transport.lire && this.enLecture) {
      this.aLire = [];
      this.enFabrication = false;
      this.recevoir({ type: "output_audio_buffer.stopped" });
    }
    this.emettre({ type: "etat", etat: oui ? "coupee" : "ecoute" });
  }

  /**
   * COUPER LA VOIX D'UN GESTE (Greg, 26 décembre 2026) : Mobiiz se tait tout de suite et répond par écrit dans le fil ; il
   * écoute toujours. Le modèle ne fabrique plus de son (rien de dépensé pour une voix qu'on n'entend pas).
   */
  muette = false;
  couperLaVoix(oui: boolean) {
    this.muette = oui;
    this.transport.son?.(!oui);
    if (oui) {
      this.transport.envoyer({ type: "output_audio_buffer.clear" });
      if (this.transport.lire && this.enLecture) {
        // La phrase coupée ne finira pas : ce qui restait à dire est écrit, il écoute de nouveau.
        const reste = this.aLire;
        this.aLire = [];
        this.enFabrication = false;
        for (const t of reste) this.recevoir({ type: "response.output_audio_transcript.done", transcript: t });
        this.recevoir({ type: "output_audio_buffer.stopped" });
      }
    }
    this.transport.envoyer({ type: "session.update", session: { type: "realtime", output_modalities: [oui ? "text" : "audio"] } });
  }

  /** Occupé : un outil tourne (la liste se calcule). */
  get occupe(): boolean {
    return this.enAttente > 0;
  }

  fermer() {
    if (this.ferme) return;
    this.ferme = true;
    if (this.surveillance) window.clearInterval(this.surveillance);
    if (this.minuterie) window.clearTimeout(this.minuterie);
    taireLAccuse();
    // Ce qui a été transcrit sans réponse (la télé) est compté aussi.
    if (this.secondes > 0) this.noterUsage({ audioEntree: 0, audioEntreeCache: 0, texteEntree: 0, texteEntreeCache: 0, audioSortie: 0, texteSortie: 0, secondesTranscrites: this.secondes });
    this.secondes = 0;
    this.transport.fermer();
    if (actuelle === this) actuelle = null;
  }

  private recevoir(e: Record<string, unknown>) {
    const type = String(e.type ?? "");
    if (type === "input_audio_buffer.speech_started") {
      this.commenceeEnLecture = this.enLecture;
      this.debutEcoute = Date.now();
      this.entenduParLeService = Date.now();
      this.debutDuSon = Date.now();
      // Capté pendant qu'il parle : peut-être sa propre voix, l'animation reste sur la sienne.
      if (!this.enLecture) {
        this.parleDepuis = Date.now();
        this.emettre({ type: "etat", etat: "artisan-parle" });
      }
    } else if (type === "input_audio_buffer.speech_stopped") {
      if (this.debutDuSon) this.secondes += (Date.now() - this.debutDuSon) / 1000;
      this.debutDuSon = 0;
      this.parleDepuis = 0;
      // Un fond sonore s'est tu : il écoute toujours, il ne réfléchit pas.
      const force = this.forceEntre(this.debutEcoute - 300);
      const lui = force === null || this.saVoix === null || force >= this.saVoix * 0.45;
      if (!this.commenceeEnLecture) this.emettre({ type: "etat", etat: lui ? "reflechit" : "ecoute" });
      // Dans le calme, sa voix à lui, assez longue pour une vraie phrase : un petit mot tout de suite. Une télé est allumée : pas avant
      // d'avoir reconnu ses mots (`entendu`).
      if (lui && !this.commenceeEnLecture && !this.fondSonore() && Date.now() - this.debutEcoute > 350) this.accuser();
    } else if (type === "conversation.item.input_audio_transcription.completed") {
      this.entendu(String(e.item_id ?? ""), String(e.transcript ?? "").trim());
    } else if (type === "input_audio_buffer.committed") {
      const id = String(e.item_id ?? "");
      const notre = this.committes.shift();
      this.nettoyes = 0;
      this.captees.set(id, { enLecture: notre?.enLecture ?? (this.enLecture || this.commenceeEnLecture), niveau: notre ? notre.niveau : this.forceEntre(this.debutEcoute - 300), voixMs: notre ? undefined : this.voixCaptee() });
      this.noterDit(id, null);
      window.setTimeout(() => {
        if (this.captees.has(id)) this.motsPerdus(id);
      }, 7_000);
    } else if (type === "conversation.item.input_audio_transcription.failed") {
      this.motsPerdus(String(e.item_id ?? ""));
    } else if (type === "response.output_audio_transcript.delta" || type === "response.output_text.delta") {
      this.morceau += String(e.delta ?? "");
      this.emettre({ type: "mobiiz", texte: this.morceau, fini: false });
    } else if (type === "response.output_audio_transcript.done" || type === "response.output_text.done") {
      const t = String(e.transcript ?? e.text ?? this.morceau).trim();
      this.morceau = "";
      if (t) {
        if (!this.derniereLecture.includes(t)) this.derniereLecture = t;
        if (t !== PHRASE_DOUTE && t !== PHRASE_REDIS && /\?/.test(t)) this.question = t;
        this.emettre({ type: "mobiiz", texte: t, fini: true });
      }
    } else if (type === "output_audio_buffer.started") {
      this.sonne = true;
      this.commencerLecture();
      if (!this.pause) this.emettre({ type: "etat", etat: "parle" });
    } else if (type === "output_audio_buffer.stopped" || type === "output_audio_buffer.cleared") {
      this.sonne = false;
      if (this.aLire.length || this.enFabrication) return;
      this.terminerLecture();
      this.auRepos();
    } else if (type === "error") {
      this.enFabrication = false;
      // Un envoi refusé (rien à transcrire) ne compte pas : sinon sa réponse suivante passerait pour une interruption.
      if (/commit_empty|committing input audio buffer/i.test(JSON.stringify(e.error ?? ""))) this.committes.pop();
      if (!this.sonne) this.terminerLecture();
    } else if (type === "response.function_call_arguments.done") {
      let texte = "";
      try {
        texte = String((JSON.parse(String(e.arguments ?? "{}")) as { texte?: unknown }).texte ?? "").trim();
      } catch {
        // arguments illisibles : ses mots transcrits suffisent
      }
      this.executer(String(e.name ?? ""), texte, String(e.call_id ?? ""));
    } else if (type === "response.done") {
      this.enFabrication = false;
      const u = usageDeLaReponse((e as { response?: unknown }).response);
      const secondes = this.secondes;
      this.secondes = 0;
      if (Object.values(u).some((x) => x > 0) || secondes > 0) this.noterUsage({ ...u, secondesTranscrites: secondes });
      const sortie = (((e as { response?: { output?: { type?: string }[] } }).response?.output ?? []) as { type?: string }[]).some((o) => o.type === "function_call");
      // La réponse est écrite, sa voix s'entend encore : l'état reste « il répond » jusqu'à son dernier mot.
      if (!sortie && this.aLire.length) return this.suivante();
      if (!sortie) {
        if (!this.sonne) this.terminerLecture();
        this.auRepos();
      }
    }
  }
  private morceau = "";
  private secondes = 0;
  private debutDuSon = 0;

  /** Au chantier : un appel à la fois, dans l'ordre (jamais deux changements qui se croisent). `callId` : le modèle l'a demandé (après une photo). */
  private executer(nom: string, duModele: string, callId: string | null) {
    this.enAttente += 1;
    this.prepare();
    this.file = this.file.then(async () => {
      let sortie: string | null;
      const suite = new FileDeLecture(this);
      try {
        const texte = await this.cequiAEteDit(duModele);
        const agir = await this.cheminDeLEcran();
        // Ces phrases sont LUES telles quelles à l'artisan (avant : « redemande à l'artisan ce qu'il veut », dit à voix haute).
        if (texte === null) sortie = null;
        else if (nom !== "agir" || !texte) sortie = "Je n'ai pas bien entendu. Tu peux me le redire ?";
        else if (!agir) sortie = "Ton chantier met du temps à s'ouvrir. Redis-moi ça dans un instant.";
        else sortie = await agir(texte, (p) => suite.dire(p));
      } catch {
        sortie = "Ça n'est pas passé de mon côté. Tu peux me le redire ?";
      }
      this.enAttente -= 1;
      if (this.ferme) return;
      if (callId) this.transport.envoyer({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify({ resultat: sortie ?? "" }) } });
      if (sortie !== null) suite.dire(sortie);
      else if (!suite.aParle) this.auRepos();
    });
  }
}

/** Les phrases d'un même tour, lues l'une après l'autre. */
class FileDeLecture {
  aParle = false;
  constructor(private readonly session: SessionVoix) {}
  dire(phrase: string) {
    if (!phrase.trim()) return;
    this.aParle = true;
    this.session.lireALaSuite(phrase.trim());
  }
}

function envoyerUsage(u: Usage) {
  void api("/v1/voix/conversation/usage", { method: "POST", body: u }).catch(() => undefined);
}

/** Le micro, ouvert une fois et gardé deux minutes après la fin d'une conversation (pas de nouvelle demande d'accès). */
let micro: MediaStream | null = null;
let relache: number | null = null;
/**
 * LE SON DE LA PAGE SUR IPHONE (test réel de Greg, 26 décembre 2026 : le gros micro ne donnait que la dictée, jamais la
 * conversation). Cause : au toucher, la page passait en « playback » (la voix même en silencieux, 23 décembre), et Safari refuse
 * alors le micro à `getUserMedia` (WebKit, `MediaDevices::getUserMedia` : InvalidStateError « AudioSession category is not
 * compatible with audio capture ») ; l'ouverture échouait sans rien dire, avant même d'appeler le serveur. Désormais la page
 * passe en « play-and-record » AVANT de demander le micro : on parle, on entend, sonnerie coupée ou non.
 */
export function modeDuSon(type: "play-and-record" | "playback" | "auto") {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = type;
  } catch {
    // navigateur sans réglage du son : rien à faire
  }
}
async function leMicro(): Promise<MediaStream> {
  if (relache) window.clearTimeout(relache);
  relache = null;
  modeDuSon("play-and-record");
  if (micro && micro.getAudioTracks().some((t) => t.readyState === "live")) return micro;
  micro = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...({ voiceIsolation: true } as MediaTrackConstraints) } });
  return micro;
}
function relacherLeMicro() {
  if (relache) window.clearTimeout(relache);
  relache = window.setTimeout(rendreLeMicro, 120_000);
}
/** Le micro rendu tout de suite : la dictée du téléphone en a besoin (Safari n'en prête qu'un à la fois). */
export function rendreLeMicro() {
  if (relache) window.clearTimeout(relache);
  relache = null;
  if (!micro || sessionVoixOuverte()) return;
  micro.getTracks().forEach((t) => t.stop());
  micro = null;
}

/** Pourquoi la conversation ne s'est pas ouverte : écrit dans les journaux du serveur (jamais plus un échec muet). */
export type EtapeEchec = "webrtc" | "micro_refuse" | "micro" | "coupee" | "plafond" | "credit" | "panne" | "reseau" | "canal" | "trop_long";
class EchecVoix extends Error {
  constructor(
    readonly etape: EtapeEchec,
    readonly detail = "",
  ) {
    super(etape);
  }
}
function signalerEchec(etape: EtapeEchec, detail: string) {
  void api("/v1/voix/conversation/echec", { method: "POST", body: { etape, detail: detail.slice(0, 200) } }).catch(() => undefined);
}

/** « Conversation vocale indisponible, je passe en dictée » : dit une seule fois par visite (`AvisVoix`, dans l'appli). */
export const AVIS_REPLI = "Conversation vocale indisponible, je passe en dictée.";
export const EVENEMENT_REPLI = "mobiiz:voix-indisponible";
let avisDonne = false;
/** Le crédit d'IA est vide : la phrase de Greg, pas « je passe en dictée » (la dictée ne serait pas comprise non plus). */
let sansCredit = false;
export function direLeRepli() {
  if (avisDonne || typeof window === "undefined") return;
  avisDonne = true;
  window.dispatchEvent(new CustomEvent(EVENEMENT_REPLI, { detail: sansCredit ? "Mobiiz est momentanément indisponible, réessaie plus tard." : AVIS_REPLI }));
}

/** Le transport WebRTC : le micro part chez OpenAI, sa voix revient dans le lecteur débloqué au toucher. */
async function transportWebRtc(lecteur: HTMLAudioElement | null, microPret: () => void): Promise<Transport> {
  if (typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia) throw new EchecVoix("webrtc");
  const flux = await leMicro().catch((e: unknown) => {
    const nom = (e as { name?: string })?.name ?? "";
    throw new EchecVoix(nom === "NotAllowedError" ? "micro_refuse" : "micro", `${nom} ${(e as Error)?.message ?? ""}`.trim());
  });
  microPret();
  const pc = new RTCPeerConnection();
  const piste = flux.getAudioTracks()[0]!;
  piste.enabled = true;
  const emetteur = pc.addTrack(piste, flux);
  // LE NIVEAU DES VOIX (Greg, 26 décembre 2026) : la connexion le mesure déjà, dans les deux sens. (`getSynchronizationSources` ne
  // donnait rien pour la voix de Mobiiz : l'onde respirait pendant qu'il parlait, vu sur une vraie conversation.)
  const niveaux = {
    artisan: lecteurDeNiveau(() => emetteur.getStats(), "media-source"),
    mobiiz: lecteurDeNiveau(async () => (await pc.getReceivers()[0]?.getStats()) ?? new Map(), "inbound-rtp"),
  };
  const brut = (x: number | null) => x;
  const forces = {
    artisan: lecteurDeNiveau(() => emetteur.getStats(), "media-source", brut),
    mobiiz: lecteurDeNiveau(async () => (await pc.getReceivers()[0]?.getStats()) ?? new Map(), "inbound-rtp", brut),
  };
  const sortie = lecteur ?? new Audio();
  sortie.autoplay = true;
  pc.ontrack = (ev) => {
    sortie.srcObject = ev.streams[0] ?? null;
    void sortie.play().catch(() => undefined);
  };
  const canal = pc.createDataChannel("oai-events");
  const rater = (etape: EtapeEchec, detail = ""): never => {
    pc.close();
    throw new EchecVoix(etape, detail);
  };
  await pc.setLocalDescription(await pc.createOffer());
  const r = await api<{ sdp?: string; raison?: string }>("/v1/voix/conversation", { method: "POST", body: { sdp: pc.localDescription?.sdp } }).catch(() => null);
  if (!r) return rater("reseau");
  if (!r.sdp) return rater(r.raison === "coupee" || r.raison === "plafond" || r.raison === "credit" ? r.raison : "panne");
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
  if (canal.readyState !== "open") return rater("canal", pc.iceConnectionState);
  canal.onmessage = (m) => {
    try {
      const e = JSON.parse(String(m.data)) as Record<string, unknown>;
      recevoirs.forEach((f) => f(e));
    } catch {
      // message illisible : ignoré
    }
  };
  const lit = LecteurVoix.ouvrir();
  return {
    envoyer: (e) => {
      if (e.type === "response.cancel" || e.type === "output_audio_buffer.clear") lit?.taire();
      if (canal.readyState === "open") canal.send(JSON.stringify(e));
      else attente.push(e);
    },
    surEvenement: (f) => void recevoirs.push(f),
    micro: (ouvert) => {
      piste.enabled = ouvert;
    },
    son: (ouvert) => {
      sortie.muted = !ouvert;
      lit?.son(ouvert);
    },
    ...(lit ? { lire: (texte: string, suite: Parameters<LecteurVoix["lire"]>[1]) => lit.lire(texte, suite), preparer: (texte: string) => void lit.preparer(texte) } : {}),
    niveau: (de) => (de === "mobiiz" && lit ? Math.max(niveaux.mobiiz() ?? 0, niveauDeVoix(lit.force()) ?? 0) : niveaux[de]()),
    force: (de) => (de === "mobiiz" && lit ? Math.max(forces.mobiiz() ?? 0, lit.force()) : forces[de]()),
    fermer: () => {
      lit?.fermer();
      try {
        canal.close();
      } catch {
        // déjà fermé
      }
      pc.close();
      sortie.srcObject = null;
      sortie.muted = false;
      relacherLeMicro();
      modeDuSon("auto");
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

/**
 * Ouvre la conversation (un double du transport pour les tests, `window.__transportVoix`, sinon WebRTC) ; `null` si elle ne
 * s'ouvre pas. Le temps que l'artisan met à toucher « Autoriser » ne compte pas ; ensuite, `DELAI_OUVERTURE_MS` au plus. RÈGLE
 * CHANGÉE (26 décembre 2026) : avant, l'écran passait en dictée au bout de 6 s, demande d'autorisation comprise, et la
 * conversation s'ouvrait quand même derrière, sans personne.
 */
export const DELAI_OUVERTURE_MS = 15_000;
export async function ouvrirSessionVoix(lecteur: HTMLAudioElement | null): Promise<SessionVoix | null> {
  if (actuelle && !actuelle.ferme) return actuelle;
  if (enCours) return enCours;
  enCours = (async () => {
    let abandon = false;
    let minuteur: number | undefined;
    try {
      const double = (window as unknown as { __transportVoix?: () => Transport | null }).__transportVoix;
      // Pas de conversation en direct sur ce serveur (pas de clé) : on ne demande même pas le micro.
      // Réseau lent : au bout de six secondes sans réponse, la dictée prend la suite (jamais un écran qui attend).
      if (!double && !(await Promise.race([conversationDisponible(), new Promise<false>((ok) => window.setTimeout(() => ok(false), 6_000))]))) return null;
      let t: Transport | null;
      if (double) t = double();
      else {
        const tropLong = new Promise<never>((_, non) => {
          abandon = false;
          departDuDelai = () => {
            minuteur = window.setTimeout(() => {
              abandon = true;
              non(new EchecVoix("trop_long"));
            }, DELAI_OUVERTURE_MS);
          };
        });
        const ouverture = transportWebRtc(lecteur, () => departDuDelai());
        // Ouverte trop tard (la dictée a déjà pris la suite) : refermée aussitôt, jamais une conversation sans personne.
        void ouverture.then((x) => abandon && x.fermer()).catch(() => undefined);
        t = await Promise.race([ouverture, tropLong]);
      }
      if (!t) return null;
      actuelle = new SessionVoix(t);
      if (!double) void preparerLesAccuses();
      return actuelle;
    } catch (e) {
      const echec = e instanceof EchecVoix ? e : new EchecVoix("panne", (e as Error)?.message ?? "");
      sansCredit = echec.etape === "credit";
      signalerEchec(echec.etape, echec.detail);
      rendreLeMicro();
      return null;
    } finally {
      window.clearTimeout(minuteur);
      enCours = null;
    }
  })();
  return enCours;
}
let departDuDelai: () => void = () => undefined;

export function sessionVoixOuverte(): SessionVoix | null {
  return actuelle && !actuelle.ferme ? actuelle : null;
}

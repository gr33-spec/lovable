import { api } from "@/lib/api";
import { estUnEcho, justeUnArret, parleParDessus, pasDuFrancais, sansEcho, uneVraieInterruption, veutLeCouper, voixTropCourte } from "@/lib/echo-voix";
import { lecteurDeNiveau } from "@/lib/resonance";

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
  /** Coupe ou rend la voix de Mobiiz (l'écoute continue) ; absent dans un double de test. */
  son?(ouvert: boolean): void;
  /** L'intensité réelle de la voix en cours (0 à 1), lue sur la connexion ; `null` : pas de mesure. */
  niveau?(de: "artisan" | "mobiiz"): number | null;
  /** Le volume brut (0 à 1), pour savoir qui parle ; absent ou `null` : pas de mesure. */
  force?(de: "artisan" | "mobiiz"): number | null;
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
  private malEntendu = false;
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
    const turn_detection = this.enLecture ? null : { type: "semantic_vad", eagerness: this.attente === "silence" ? "high" : "low", interrupt_response: true, create_response: true };
    this.transport.envoyer({ type: "session.update", session: { type: "realtime", audio: { input: { turn_detection, transcription: this.transcription() } } } });
  }
  /**
   * LA QUESTION EN INDICE, JAMAIS UNE RÉPONSE SOUFFLÉE (vraies conversations du 26 décembre 2026). Sans indice, « En zinc » s'écrit
   * « Zik » ; avec, un reste de bruit devenait « Espagne 1er choix », que personne n'avait dit. L'indice n'est donc donné ni pendant
   * sa voix, ni juste après l'avoir coupé, et ce qui est écrit doit tenir dans la voix captée (`voixTropCourte`).
   */
  private transcription() {
    if (this.enLecture || this.coupee) return { model: "gpt-4o-transcribe", language: "fr", prompt: "" };
    const demande = this.derniereLecture.slice(-300).trim();
    return { model: "gpt-4o-transcribe", language: "fr", prompt: `${CONTEXTE_TRANSCRIPTION}${demande ? ` On vient de lui demander : ${demande}` : ""}` };
  }
  private coupee = false;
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
      if (parleParDessus(micro, Math.max(...this.sien.map((x) => x.fort)))) this.forts.push(t);
      while (this.forts[0] !== undefined && t - this.forts[0] > 450) this.forts.shift();
      if (!this.parole && this.forts.length >= 2) this.parole = { debut: t, fin: t, n: 0 };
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
    if (!this.parole || this.forts.length) return;
    if (this.parleDepuis || this.entenduParLeService >= this.parole.debut - 800) this.parole = null;
    else if (t - this.parole.fin > 1_000) this.finDeParole(false);
  }
  private finDeParole(enLecture: boolean) {
    this.committes.push({ enLecture, franche: (this.parole?.n ?? 0) >= 8 });
    this.parole = null;
    this.transport.envoyer({ type: "input_audio_buffer.commit" });
  }
  private committes: { enLecture: boolean; franche: boolean }[] = [];
  /** Il parle encore, maintenant : on attend la fin de sa phrase. */
  private parleEncore() {
    const dernier = this.forts[this.forts.length - 1];
    return this.parleDepuis > 0 || (dernier !== undefined && Date.now() - dernier < 300);
  }
  /** Les phrases commencées pendant que Mobiiz parlait, et celles que la session n'enverra pas d'elle-même. */
  private commenceeEnLecture = false;
  private voixCaptee(): number | undefined {
    const de = this.voix.filter((t) => t >= this.debutEcoute - 900);
    const ms = de.length ? de.at(-1)! - de[0]! + 80 : 0;
    if (ms > 300) this.mesureFiable = true;
    return this.mesureFiable ? ms : undefined;
  }
  private captees = new Map<string, { enLecture: boolean; aLancer: boolean; franche?: boolean; voixMs?: number }>();
  private entendu(id: string, transcrit: string) {
    const t = sansEcho(transcrit, this.derniereLecture);
    this.transcritUneFois = true;
    const c = this.captees.get(id) ?? { enLecture: false, aLancer: false, franche: false, voixMs: undefined };
    this.captees.delete(id);
    // Sur un silence, la transcription peut rendre son propre contexte : ce n'est pas l'artisan.
    const echo = estUnEcho(t, this.derniereLecture, c.enLecture) || /artisan couvreur français/i.test(t);
    const coupe = c.enLecture && veutLeCouper(t, this.derniereLecture);
    const inventee = !echo && c.voixMs !== undefined && this.attente === "silence" && voixTropCourte(t, c.voixMs);
    const bruit = !echo && !coupe && (inventee || pasDuFrancais(t) || (c.enLecture && !uneVraieInterruption(t)));
    // « Stop » fini de dire après l'avoir coupé : il écoute déjà, il n'y a rien à répondre.
    const dejaTu = !c.aLancer && justeUnArret(t);
    // Une voix franche par-dessus la sienne, mais des mots illisibles : il se tait et il écoute, rien n'est noté.
    const coupeSansMots = bruit && c.enLecture && !!c.franche && this.enLecture;
    if (coupeSansMots) this.couper();
    if ((echo && !coupe) || bruit || dejaTu) {
      if (echo || c.enLecture || dejaTu) this.echo = true;
      else this.malEntendu = true;
      if (id) this.transport.envoyer({ type: "conversation.item.delete", item_id: id });
      this.oublierDit(id);
      return;
    }
    const arret = c.aLancer && (justeUnArret(t) || (coupe && (pasDuFrancais(t) || t.split(/\s+/).length <= 3)));
    this.emettre({ type: "artisan", texte: arret ? "Stop." : t });
    if (!c.aLancer) return this.noterDit(id, t);
    // Une vraie phrase par-dessus sa voix : il se tait.
    this.transport.envoyer({ type: "response.cancel" });
    this.transport.envoyer({ type: "output_audio_buffer.clear" });
    this.sonne = false;
    this.coupee = true;
    const encore = this.parleEncore();
    this.rouvrir();
    // « Attends », « stop » : il écoute, il n'y a rien à répondre.
    if (arret) {
      this.oublierDit(id);
      return this.auRepos();
    }
    this.noterDit(id, t);
    if (encore) {
      // La suite de sa phrase est prise par l'écoute normale, qui répondra à l'ensemble ; s'il s'arrête là, on répond.
      window.setTimeout(() => {
        if (!this.ferme && !this.parleDepuis && this.dits.some((d) => d.id === id)) this.repondre();
      }, 1_500);
      return;
    }
    this.repondre();
  }
  private repondre() {
    this.prepare();
    this.transport.envoyer({ type: "response.create" });
  }
  /** `null` : rien n'a été dit (Mobiiz s'est entendu lui-même) : il se tait et écoute. */
  private async cequiAEteDit(duModele: string): Promise<string | null> {
    const pris = this.dits.length;
    if (this.dits.some((d) => d.texte === null))
      await new Promise<void>((ok) => {
        this.transcrit = ok;
        window.setTimeout(ok, 5_000);
      });
    this.transcrit = null;
    const dits = this.dits.splice(0, Math.max(pris, this.dits.length));
    const echo = this.echo;
    const mal = this.malEntendu;
    this.echo = false;
    this.malEntendu = false;
    if (dits.length === 0) {
      if (mal && !/pas bien entendu/.test(this.derniereLecture)) return "";
      // Rien de neuf : son écho, ou une phrase déjà partie avec l'appel d'avant.
      if (echo || mal || this.transcritUneFois) return null;
    }
    // Après une photo, le modèle joint ce qu'il a vu à l'accord de l'artisan : son texte est le bon.
    if (this.photoMontree) {
      this.photoMontree = false;
      return duModele;
    }
    if (dits.length === 0 || dits.some((d) => d.texte === null)) return [...dits.flatMap((d) => (d.texte ? [d.texte] : [])), duModele].filter(Boolean).join(" ");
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
  private lire(texte: string) {
    this.derniereLecture = texte;
    this.commencerLecture();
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
    this.noterDit("", t);
    this.prepare();
    this.transport.envoyer({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: t }] } });
    this.transport.envoyer({ type: "response.create" });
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
    if (oui) this.transport.envoyer({ type: "output_audio_buffer.clear" });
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
      if (!this.commenceeEnLecture) this.emettre({ type: "etat", etat: "reflechit" });
    } else if (type === "conversation.item.input_audio_transcription.completed") {
      this.entendu(String(e.item_id ?? ""), String(e.transcript ?? "").trim());
    } else if (type === "input_audio_buffer.committed") {
      const id = String(e.item_id ?? "");
      const notre = this.committes.shift();
      this.captees.set(id, { enLecture: notre?.enLecture ?? (this.enLecture || this.commenceeEnLecture), aLancer: notre !== undefined || this.enLecture, franche: notre?.franche, voixMs: notre ? undefined : this.voixCaptee() });
      this.noterDit(id, null);
    } else if (type === "conversation.item.input_audio_transcription.failed") {
      this.transcritUneFois = false;
      this.oublierDit(String(e.item_id ?? ""));
    } else if (type === "response.output_audio_transcript.delta" || type === "response.output_text.delta") {
      this.morceau += String(e.delta ?? "");
      this.emettre({ type: "mobiiz", texte: this.morceau, fini: false });
    } else if (type === "response.output_audio_transcript.done" || type === "response.output_text.done") {
      const t = String(e.transcript ?? e.text ?? this.morceau).trim();
      this.morceau = "";
      if (t) {
        this.derniereLecture = t;
        this.emettre({ type: "mobiiz", texte: t, fini: true });
      }
    } else if (type === "output_audio_buffer.started") {
      this.sonne = true;
      this.commencerLecture();
      if (!this.pause) this.emettre({ type: "etat", etat: "parle" });
    } else if (type === "output_audio_buffer.stopped" || type === "output_audio_buffer.cleared") {
      this.sonne = false;
      this.terminerLecture();
      this.auRepos();
    } else if (type === "error") {
      // Un envoi refusé (rien à transcrire) ne compte pas : sinon sa réponse suivante passerait pour une interruption.
      if (/commit_empty|committing input audio buffer/i.test(JSON.stringify(e.error ?? ""))) this.committes.pop();
      if (!this.sonne) this.terminerLecture();
    } else if (type === "response.function_call_arguments.done") {
      this.appeler(String(e.call_id ?? ""), String(e.name ?? ""), String(e.arguments ?? "{}"));
    } else if (type === "response.done") {
      const u = usageDeLaReponse((e as { response?: unknown }).response);
      const secondes = this.secondes;
      this.secondes = 0;
      if (Object.values(u).some((x) => x > 0) || secondes > 0) this.noterUsage({ ...u, secondesTranscrites: secondes });
      const sortie = (((e as { response?: { output?: { type?: string }[] } }).response?.output ?? []) as { type?: string }[]).some((o) => o.type === "function_call");
      // La réponse est écrite, sa voix s'entend encore : l'état reste « il répond » jusqu'à son dernier mot.
      if (!sortie) {
        if (!this.sonne) this.terminerLecture();
        this.auRepos();
      }
    }
  }
  private morceau = "";
  private secondes = 0;
  private debutDuSon = 0;

  /** L'outil `agir` : un appel à la fois, dans l'ordre (jamais deux changements qui se croisent sur le chantier). */
  private appeler(callId: string, nom: string, args: string) {
    this.enAttente += 1;
    this.prepare();
    this.file = this.file.then(async () => {
      let sortie: string | null;
      try {
        const texte = await this.cequiAEteDit(String((JSON.parse(args) as { texte?: unknown }).texte ?? "").trim());
        const agir = await this.cheminDeLEcran();
        // Ces phrases sont LUES telles quelles à l'artisan (avant : « redemande à l'artisan ce qu'il veut », dit à voix haute).
        if (texte === null) sortie = null;
        else if (nom !== "agir" || !texte) sortie = "Je n'ai pas bien entendu. Tu peux me le redire ?";
        else if (!agir) sortie = "Ton chantier met du temps à s'ouvrir. Redis-moi ça dans un instant.";
        else sortie = await agir(texte);
      } catch {
        sortie = "Ça n'est pas passé de mon côté. Tu peux me le redire ?";
      }
      this.enAttente -= 1;
      if (this.ferme) return;
      this.transport.envoyer({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify({ resultat: sortie ?? "" }) } });
      if (sortie === null) this.auRepos();
      else this.lire(sortie);
    });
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
  micro = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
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
export type EtapeEchec = "webrtc" | "micro_refuse" | "micro" | "coupee" | "plafond" | "panne" | "reseau" | "canal" | "trop_long";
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
export function direLeRepli() {
  if (avisDonne || typeof window === "undefined") return;
  avisDonne = true;
  window.dispatchEvent(new Event(EVENEMENT_REPLI));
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
  if (!r.sdp) return rater(r.raison === "coupee" || r.raison === "plafond" ? r.raison : "panne");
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
  return {
    envoyer: (e) => {
      if (canal.readyState === "open") canal.send(JSON.stringify(e));
      else attente.push(e);
    },
    surEvenement: (f) => void recevoirs.push(f),
    micro: (ouvert) => {
      piste.enabled = ouvert;
    },
    son: (ouvert) => {
      sortie.muted = !ouvert;
    },
    niveau: (de) => niveaux[de](),
    force: (de) => forces[de](),
    fermer: () => {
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
      return actuelle;
    } catch (e) {
      const echec = e instanceof EchecVoix ? e : new EchecVoix("panne", (e as Error)?.message ?? "");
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

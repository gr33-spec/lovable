"use client";

import { AudioLines, Camera, ChevronRight, Images, ClipboardList, FileText, Layers, Mic, PencilLine, Tag, Package, X } from "lucide-react";
import { prenomAffiche } from "@/lib/prenom";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnalysisScreen } from "@/components/journey";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { fichiersEnAttente, reprendreLesFichiers } from "@/lib/fichiers-en-attente";
import { lireDescription, type LigneDecrite } from "../../../../packages/domain/src/assistant/assistant";
import { choisirProduit, choisirValeur, confirmer, designationFinale, etapeSuivante, laisserAPreciser, refuser, type ArticleCompris } from "../../../../packages/domain/src/assistant/article-compris";
import { precisionsLisibles } from "../../../../packages/domain/src/groupe/precisions-lisibles";
import { natureDuDocument } from "../../../../packages/domain/src/documents/nature";
import { PHRASE_PHOTO_CHANTIER, phraseDesConstats } from "../../../../packages/domain/src/assistant/assistant-ia";
import { CONVERSATION_OUVERTE, deverrouillerLaVoix, ModeConversation } from "@/components/mode-conversation";
import { surfaceDeDeuxLongueurs } from "../../../../packages/domain/src/assistant/reponses-libres-numerotees";
import { horsSujetALaSuite, reponseHorsSujet } from "../../../../packages/domain/src/assistant/hors-sujet";
import { texteDuPdf } from "@/components/pdf-pages";
import { SaisirMaListe } from "@/components/saisir-ma-liste";
import { InfoAnalyse } from "@/components/coup-de-main-ia";
import { api, ApiError, apiEnDirect, EVENEMENT_ABONNEMENT_REQUIS, MAX_DOCUMENT_BYTES, messageErreur, newActionKey, type Project, type Quantitatif } from "@/lib/api";
import { PHRASES_DICTEE, useDictee } from "@/lib/dictee";
import { NEW_PROJECT_NAME } from "@/lib/project-name";
import { useSession } from "@/lib/session";
import { attachFile } from "@/lib/upload";
import { AuFil, BarreSaisie, Bulle, COULEURS_CHAT, EcouteEnCours, EnTeteChat, EtapesIa, TexteMobiiz, useChampDicte, useFil, useZoneVisible, type EtapeIa } from "./chat-mobiiz";

/**
 * NOUVEAU QUANTITATIF, UNE SEULE PORTE (Greg, 7 novembre 2026, captures « Mobiiz | Assistant » : « deux parcours distincts
 * mais reliés », partie 1) : une conversation. L'artisan écrit ou dicte un ou plusieurs articles (« 1 000 ardoises 32×22
 * Espagne 1er choix et 950 crochets inox 100 mm ») : le CODE les lit (aucun appel IA, aucun quota) et répond « J'ai
 * compris » article par article ; rien n'entre dans la liste sans « Ajouter à ma liste ». Le « + » ouvre « Ajouter » :
 * photos (plusieurs d'un coup), devis ou PDF, catalogue. Un document est lu par l'IA, son coût dit avant, comme avant ;
 * jamais une quantité ni une caractéristique inventée : ce qui manque reste à préciser sur la ligne.
 */
type LigneCarte = LigneDecrite & {
  /** la ligne de la liste en cours qui lui ressemble (doublon possible) ; elle est alors décochée d'office. */
  doublon?: string;
  decochee?: boolean;
  /** la question de CETTE ligne (jamais posée une seconde fois en bulle). */
  question?: { texte: string; choix: string[] };
};

const aPlatCourt = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[×*]/g, "x")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** Un doublon possible : même premier mot (à ses 5 premières lettres) et mêmes nombres écrits. Jamais fusionné : signalé. */
function doublonDe(libelle: string, existantes: readonly string[]): string | undefined {
  const cle = (t: string) => {
    const m = aPlatCourt(t).split(" ");
    return `${(m.find((x) => /^[a-z]{3,}/.test(x)) ?? "").slice(0, 5)}|${m.filter((x) => /\d/.test(x)).sort().join(",")}`;
  };
  const c = cle(libelle);
  return existantes.find((e) => cle(e) === c);
}
/** Les questions du modèle rangées avec leur ligne ; celles sans ligne restent pour la conversation. */
function rangerLesQuestions(lignes: LigneCarte[], questions: { texte: string; choix: string[]; ligne?: number | null }[], existantes: readonly string[]) {
  const avec = lignes.map((l, i) => {
    const q = questions.find((x) => x.ligne === i);
    const doublon = doublonDe(l.libelle, existantes);
    return { ...l, ...(q ? { question: { texte: q.texte, choix: q.choix } } : {}), ...(doublon ? { doublon, decochee: true } : {}) };
  });
  return { lignes: avec, generales: questions.filter((q) => q.ligne === null || q.ligne === undefined || q.ligne >= lignes.length) };
}
type SansId = { de: "etapes"; etapes: EtapeIa[]; fini: boolean } | { de: "mobiiz"; texte: string; reconnecter?: boolean; choix?: string[]; lien?: { href: string; texte: string }; fil?: boolean; attente?: boolean; reessayer?: () => void } | { de: "moi"; texte: string; apercu?: string } | { de: "compris"; texte: string; lignes: LigneCarte[]; propose?: boolean; titre?: string; etat: "ouvert" | "ajoute" | "corrige"; comprises?: (ArticleCompris | null)[] } | { de: "vu"; lignes: VuSurLaPhoto[]; questions: { texte: string; choix: string[] }[]; envoye: boolean };
/** Ce que Mobiiz voit sur une photo de toit (Greg, 21 décembre 2026) : à cocher, le nombre se corrige, rien n'entre sans « C'est bon ». */
type VuSurLaPhoto = { libelle: string; quantite: string | null; garde: boolean };
type Element = SansId & { id: number };

const EXEMPLE = "Ex. : 1 000 ardoises 32×22 Espagne 1er choix et 950 crochets inox 100 mm";

/** Une quantité dite sans unité devant le nom d'un article (« 1 000 ardoises ») se compte en pièces : c'est ce qui a été dit. */
const avecUnite = (l: LigneDecrite): LigneDecrite => (l.quantite && !l.unite && /^\d+$/.test(l.quantite) ? { ...l, unite: "pièces" } : l);
interface VuePhoto {
  ia: boolean;
  nature: "texte" | "chantier" | "liste" | "devis" | "autre" | null;
  message: string;
  lignes?: { libelle: string; quantite: string | null; unite: string | null }[];
  questions?: { texte: string; choix: string[] }[];
}

/** Une photo réduite sur le téléphone (1 568 px au plus, JPEG) : assez pour reconnaître un matériau, légère à envoyer. */
async function reduirePhoto(f: File): Promise<Blob> {
  const image = await createImageBitmap(f);
  const echelle = Math.min(1, 1568 / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.max(1, Math.round(image.width * echelle));
  toile.height = Math.max(1, Math.round(image.height * echelle));
  toile.getContext("2d")!.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return new Promise((ok, non) => toile.toBlob((b) => (b ? ok(b) : non(new Error("photo illisible"))), "image/jpeg", 0.82));
}

/** Les photos envoyées à l'assistant, avec la conversation en cours ; rien n'est gardé côté serveur. */
/** Seulement des photos (aucun PDF ni tableur) : le filet de sécurité de la photo de chantier peut jouer. */
function queDesPhotos(fs: File[]): boolean {
  return fs.length > 0 && fs.every((f) => f.type.startsWith("image/"));
}

async function voirLesPhotos(images: File[], echanges: { de: string; texte: string }[]): Promise<VuePhoto> {
  const form = new FormData();
  for (const f of images) form.append("file", await reduirePhoto(f), f.name.replace(/\.[^.]+$/, "") + ".jpg");
  form.append("echanges", JSON.stringify(echanges.slice(-18)));
  return api<VuePhoto>("/v1/assistant/photo", { method: "POST", body: form });
}


const nombreFr = (q: string) => (/^\d+$/.test(q) ? Number(q).toLocaleString("fr-FR") : q.replace(".", ","));

/**
 * Direction A (Greg, 12 novembre 2026) : `surAjout` ouvre l'assistant DEPUIS une liste en cours de saisie : ce que l'artisan
 * valide rejoint cette liste (rien n'est créé à part), et « Revenir à ma liste » le ramène où il était.
 */
const PAS_DE_RESEAU = "Pas de réseau : ton message reste dans la case. Renvoie-le dès que le réseau revient.";

export function NouveauQuantitatif({ onFermer, surAjout, existantes = [], versListe = (id) => `/chantiers/${id}` }: { onFermer?: () => void; surAjout?: (lignes: LigneDecrite[]) => void; existantes?: readonly string[]; /** Où mène la liste une fois créée (16 novembre 2026 : depuis « Publier un besoin », l'écran où l'on coche les lignes à grouper). */ versListe?: (projetId: string) => string } = {}) {
  const [ajoutes, setAjoutes] = useState(0);
  const router = useRouter();
  const { me, company } = useSession();
  const params = useSearchParams();
  const reprise = params.get("liste") === "1";
  /** Accueil premium (Greg, 20 novembre 2026) : « Un devis », « Une photo » ouvrent la feuille « Ajouter » ; « Dicter » lance la dictée. */
  const entree = params.get("entree");
  const prenom = prenomAffiche(me.companies[0]?.prenom, me.user.name) ?? "";
  const [elements, setElements] = useState<Element[]>([]);
  const [liste, setListe] = useState<{ id: string; projetId: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  // « Déposer mon devis » (Greg, 13 décembre 2026) : le fichier choisi sur l'écran d'avant part à l'analyse ; sans lui
  // (page rechargée), la feuille « Ajouter » s'ouvre.
  const [feuille, setFeuille] = useState(() => entree === "devis" || entree === "photo" || (entree === "fichier" && !fichiersEnAttente()));
  // « À LA VOIX » (Greg, 27 novembre 2026) : décrire son chantier en parlant, dès le départ d'un nouveau quantitatif.
  const [aLaVoix, setALaVoix] = useState(() => !surAjout && (entree === "voix" || entree === "dictee"));
  const [discussion, setDiscussion] = useState(false);
  const [catalogue, setCatalogue] = useState(reprise);
  const [aConfirmer, setAConfirmer] = useState<{ fichiers: File[]; nature: "devis" | "liste" } | null>(null);
  // « devis » : l'écran « Je lis ton devis » s'ouvre aussitôt (une seule transition, Greg, 6 décembre 2026).
  const [lecture, setLecture] = useState<false | "devis" | "liste">(false);
  const champ = useChampDicte();
  const dictee = useDictee(champ.surVoix);
  const { fil, enBas } = useFil([elements.length, occupe, lecture]);
  const zone = useZoneVisible(enBas);
  const compteur = useRef(0);
  const ids = { photo: useId(), galerie: useId(), document: useId() };
  const cleDepot = useRef(newActionKey());
  // Plein écran par-dessus l'app : l'en-tête et le menu derrière deviennent inertes (ni touchés, ni lus) tant qu'elle est ouverte.
  useEffect(() => {
    // ouvert à côté d'une liste (ordinateur), il ne fige pas la liste, qui reste lisible et modifiable.
    if (surAjout) return;
    const inertes: HTMLElement[] = [];
    for (let el = zone.current as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
      for (const frere of Array.from(el.parentElement?.children ?? [])) {
        // Dans la page : tout le reste (en-tête, bandeaux). Hors de la page : seulement le menu, jamais le guide de première
        // visite ni l'afficheur de fichiers, qui s'ouvrent par-dessus la conversation.
        const dansLaPage = !!el.parentElement?.closest("main");
        const menu = frere.tagName === "NAV" || !!frere.querySelector?.('nav[aria-label="Navigation principale"]');
        if (frere !== el && frere instanceof HTMLElement && !frere.inert && frere.tagName !== "SCRIPT" && !(frere instanceof HTMLInputElement) && (dansLaPage || menu)) {
          frere.inert = true;
          inertes.push(frere);
        }
      }
    }
    return () => inertes.forEach((e) => (e.inert = false));
  });
  // L'identifiant est pris tout de suite (jamais dans la mise à jour, qui s'exécute plus tard) : une réponse du serveur
  // retrouve ainsi sa carte.
  const ajouterElement = (e: SansId) => {
    const id = ++compteur.current;
    setElements((xs) => [...xs, { ...e, id }]);
    return id;
  };
  const dire = (texte: string) => ajouterElement({ de: "mobiiz", texte });
  /** Une réponse de l'assistant : elle s'écrit au fil de l'eau. */
  const direAuFil = (texte: string) => ajouterElement({ de: "mobiiz", texte, fil: true });
  /** Une phrase d'état (« Pas de réseau ») ne se répète pas à chaque appui. */
  const direUneFois = (texte: string) => {
    const id = ++compteur.current;
    setElements((xs) => {
      const dernier = xs.at(-1);
      return dernier?.de === "mobiiz" && dernier.texte === texte ? xs : [...xs, { de: "mobiiz" as const, texte, id }];
    });
  };
  const pathname = usePathname();

  /**
   * L'ASSISTANT CONNECTÉ À L'IA (Greg, 12 novembre 2026 : « Ici, je veux une IA connectée […] l'IA doit poser des questions
   * si besoin, comme un salarié de comptoir ») : ce qui est dit part au serveur avec la conversation en cours (les phrases
   * de l'artisan et les questions posées depuis la dernière carte ajoutée). Le modèle découpe en articles et questionne ;
   * le serveur revalide (aucune quantité, aucun article non dit). Éteint, plafond atteint ou sans réseau : le code lit la
   * phrase ici, comme avant.
   */
  const texteDejaDit = useRef(new Set<string>());
  const echecDuMoteur = useRef<string | null>(null);
  const conversation = useRef<{ echanges: { de: "artisan" | "assistant"; texte: string }[]; carte: number | null }>({ echanges: [], carte: null });

  /**
   * LE QUANTITATIF À LA VOIX (Greg, 28 novembre 2026) : une description qui nomme un ouvrage (« 50 m² d'ardoise 32x22, une
   * gouttière bandeau de 25… ») part au MOTEUR, comme un devis : le quantitatif s'ouvre sur les questions, puis le calcul,
   * les suggestions et la liste. Jamais des m² recopiés dans une liste. Rend `false` quand la description ne nomme aucun
   * ouvrage (des articles comptés : « 10 sacs de colle ») : la conversation habituelle les prend.
   */
  async function versLeMoteur(texte: string, dejaAuPropre?: boolean, parLIa?: boolean): Promise<boolean> {
    if (surAjout) return false;
    echecDuMoteur.current = null;
    const propre = dejaAuPropre ? { texte, versLeMoteur: true } : await api<{ texte: string; versLeMoteur: boolean; iaIndisponible?: string; cause?: string }>("/v1/quantitatifs/dictee/au-propre", { method: "POST", body: { texte } }).catch(() => null);
    // JAMAIS DE DÉGRADATION SILENCIEUSE (Greg, 13 décembre 2026) : sans IA, rien n'est commencé : « Je saisis ma liste » s'ouvre, avec la phrase.
    if (propre && "iaIndisponible" in propre && propre.iaIndisponible) {
      router.push(saisieSansIa(propre.cause));
      return true;
    }
    if (!propre?.versLeMoteur) return false;
    setOccupe(true);
    // PAS DE TEMPS MORT (Greg, 5 décembre 2026) : ce qui est dit s'affiche aussitôt en bulle, puis ce que fait Mobiiz
    // (« Je lis ton chantier… », « Je calcule ta liste… ») ; passé 5 s, « J'analyse ton chantier, encore un instant… » ;
    // en cas d'échec, la raison et « Réessayer ». Le serveur lit puis calcule dans le même appel.
    if (!dejaAuPropre || !texteDejaDit.current.has(propre.texte)) {
      texteDejaDit.current.add(propre.texte);
      ajouterElement({ de: "moi", texte: propre.texte });
    }
    const id = ajouterElement({ de: "mobiiz", texte: "Je lis ton chantier…", attente: true });
    const changer = (texte: string) => setElements((xs) => xs.map((x) => (x.id === id && x.de === "mobiiz" ? { ...x, texte } : x)));
    const minuteurs = [setTimeout(() => changer("Je calcule ta liste…"), 1500), setTimeout(() => changer("J'analyse ton chantier, encore un instant…"), 5000)];
    try {
      // JAMAIS « RIEN N'EST CRÉÉ » QUAND LA LISTE EXISTE (Greg, 21 décembre 2026 : « j'ai eu une erreur, et finalement il y
      // avait un quantitatif créé »). La lecture et le calcul sont longs : le réseau du téléphone peut couper avant la réponse
      // alors que le serveur a fini. On redemande avec LA MÊME clé : le serveur rend la liste déjà créée (ou dit qu'il y
      // travaille encore), jamais une seconde liste. Seule une vraie erreur s'affiche.
      const cle = newActionKey();
      const corps = { dictee: propre.texte, ...(parLIa ? { propre: true } : {}) };
      const q = await creerAvecLaMemeCle(() => api<Quantitatif>("/v1/quantitatifs?ecran=1", { method: "POST", body: corps, idempotencyKey: cle }));
      changer("C'est prêt, j'ouvre ta liste.");
      router.push(versListe(q.projetId));
      return true;
    } catch (e) {
      setElements((xs) => xs.flatMap((x) => (x.id === id ? [] : [x])));
      echecDuMoteur.current = messageErreur(e);
      if (e instanceof ApiError && e.reason === "ia_indisponible") router.push(saisieSansIa(/analyses/.test(e.phrase ?? "") ? "compte" : /minuit/.test(e.phrase ?? "") ? "budget" : "panne"));
      else ajouterElement({ de: "mobiiz", texte: `Rien n'est créé : ${messageErreur(e)}`, reessayer: () => void versLeMoteur(propre.texte, true, parLIa) });
      return true;
    } finally {
      minuteurs.forEach(clearTimeout);
      setOccupe(false);
    }
  }

  async function envoyer(dit?: string) {
    const texte = (dit ?? champ.saisie).trim();
    if (!texte || occupe) return;
    dictee.arreter();
    if (!liste && (await versLeMoteur(texte))) {
      champ.setSaisie("");
      return;
    }
    // Recette n° 2 du 14 novembre 2026 (G21) : sans réseau, on le dit et la case garde ce qui est écrit ; rien n'est
    // répondu à l'aveugle (avant : une réponse fausse, la case vidée, pas un mot sur la coupure).
    if (typeof navigator !== "undefined" && navigator.onLine === false) return void direUneFois(PAS_DE_RESEAU);
    champ.setSaisie("");
    ajouterElement({ de: "moi", texte });
    const echanges = [...conversation.current.echanges, { de: "artisan" as const, texte }];
    setOccupe(true);
    // Greg, 14 novembre 2026 : ce qui se passe se voit EN DIRECT (« Réflexion… », « Lecture de ta demande… », « Vérification des
    // quantités… », « Terminé »), dépliable. Les étapes viennent du serveur, une à une ; si le flux ne passe pas, l'appel
    // simple répond comme avant.
    type ReponseIa = { ia: boolean; horsSujet?: boolean; lignes: LigneDecrite[]; questions: { texte: string; choix: string[]; ligne?: number | null }[]; message: string };
    const idEtapes = ajouterElement({ de: "etapes", etapes: [], fini: false });
    const corps = { echanges: echanges.slice(-20) };
    let ia: ReponseIa | "reseau" | null = await apiEnDirect<{ etape?: EtapeIa; fin?: ReponseIa }>("/v1/assistant/description/flux", corps, (e) => {
      if (e.etape) setElements((xs) => xs.map((x) => (x.id === idEtapes && x.de === "etapes" ? { ...x, etapes: [...x.etapes, e.etape!] } : x)));
    })
      .then((dernier) => dernier?.fin ?? null)
      .catch((e: unknown) => (e instanceof ApiError && e.status === 0 ? ("reseau" as const) : null));
    if (ia === null) ia = await api<ReponseIa>("/v1/assistant/description", { method: "POST", body: corps }).catch((e: unknown) => (e instanceof ApiError && e.status === 0 ? ("reseau" as const) : null));
    // Les étapes restent dans le fil, repliées ; sans aucune étape reçue, rien ne reste.
    setElements((xs) => xs.flatMap((x) => (x.id === idEtapes && x.de === "etapes" ? (x.etapes.length ? [{ ...x, fini: true }] : []) : [x])));
    setOccupe(false);
    // Le réseau a lâché en route : le message revient dans la case, et on le dit.
    if (ia === "reseau") {
      champ.setSaisie(texte);
      return void direUneFois(PAS_DE_RESEAU);
    }
    // L'ARTISAN PARLE À MOBIIZ (Greg, 21 décembre 2026) : la réponse du serveur (écrite par le code, sans IA) ramène au
    // quantitatif ; la conversation est gardée pour que Mobiiz recadre, puis « raccroche », s'il insiste. Jamais un article.
    const parle = ia?.horsSujet ? ia.message : ia === null ? reponseHorsSujet(texte, { deja: horsSujetALaSuite(conversation.current.echanges.filter((x) => x.de === "artisan").map((x) => x.texte)) }) : null;
    if (parle) {
      conversation.current = { echanges: [...echanges, { de: "assistant" as const, texte: parle }], carte: conversation.current.carte };
      return direAuFil(parle);
    }
    let lignes: LigneCarte[];
    if (ia?.ia) {
      // La carte en cours est remplacée par la liste à jour (la réponse à une question complète l'article).
      const ancienne = conversation.current.carte;
      if (ancienne !== null) setElements((xs) => xs.filter((x) => x.id !== ancienne));
      lignes = ia.lignes.map(avecUnite);
      conversation.current = { echanges: [...echanges, ...ia.questions.map((q) => ({ de: "assistant" as const, texte: q.choix.length ? `${q.texte} (${q.choix.join(", ")})` : q.texte }))], carte: null };
      if (lignes.length === 0 && ia.questions.length === 0) return direAuFil(ia.message || "Je n'ai pas trouvé de matériau. Dis-le avec sa quantité, par exemple « 10 sacs de colle », ou touche + pour une photo de ton toit, de ton devis ou de tes notes.");
    } else {
      conversation.current = { echanges: [], carte: null };
      const r = lireDescription(texte);
      lignes = [...r.lignes, ...r.aConfirmer].map(avecUnite);
      if (lignes.length === 0) return dire("Je n'ai pas trouvé de matériau. Dis-le avec sa quantité, par exemple « 10 sacs de colle », ou touche + pour une photo de ton toit, de ton devis ou de tes notes.");
    }
    if (ia?.ia && ia.message) direAuFil(ia.message);
    if (lignes.length === 0) {
      for (const q of ia?.questions ?? []) ajouterElement({ de: "mobiiz", texte: q.texte, choix: q.choix, fil: true });
      return;
    }
    if (ia?.ia) {
      // chaque question va AVEC sa ligne, dans la carte ; la conversation dit seulement pourquoi il manque quelque
      // chose. Les questions du catalogue ne sont pas reposées par-dessus (jamais deux fois la même information).
      const r = rangerLesQuestions(lignes, ia.questions, existantes);
      conversation.current.carte = ajouterElement({ de: "compris", texte, lignes: r.lignes, etat: "ouvert", propose: true });
      for (const q of r.generales) ajouterElement({ de: "mobiiz", texte: q.texte, choix: q.choix, fil: true });
      return;
    }
    const id = ajouterElement({ de: "compris", texte, lignes, etat: "ouvert" });
    // Greg, 8 novembre 2026 (« 36 mètres de Lito ») : chaque article est rapproché du catalogue métier, sans appel IA ; une
    // interprétation à confirmer et les questions utiles s'affichent dans la carte. Sans réponse du serveur : rien ne change.
    void api<{ articles: (ArticleCompris | null)[] }>("/v1/catalogue/comprendre", { method: "POST", body: { lignes: lignes.map((l) => ({ libelle: l.libelle, unite: l.unite })) } })
      .then((r) => setElements((xs) => xs.map((x) => (x.id === id && x.de === "compris" ? { ...x, comprises: r.articles } : x))))
      .catch(() => undefined);
  }

  function changerCompris(id: number, i: number, c: ArticleCompris | null) {
    setElements((xs) => xs.map((x) => (x.id === id && x.de === "compris" ? { ...x, comprises: (x.comprises ?? x.lignes.map(() => null)).map((y, j) => (j === i ? c : y)) } : x)));
  }

  /** « Ajouter à ma liste » : la liste naît avec ces lignes, ou les reçoit. */
  async function ajouter(id: number, lignes: LigneDecrite[]) {
    if (surAjout) {
      surAjout(lignes.map(({ libelle, quantite, unite }) => ({ libelle, quantite, unite })));
      setElements((xs) => xs.map((x) => (x.id === id && x.de === "compris" ? { ...x, etat: "ajoute" } : x)));
      conversation.current = { echanges: [], carte: null };
      setAjoutes((n) => n + lignes.length);
      dire("C'est dans ta liste en cours. Autre chose ? Sinon, reviens à ta liste : tu peux encore tout modifier.");
      return;
    }
    setOccupe(true);
    try {
      let n = liste?.n ?? 0;
      if (!liste) {
        const q = await api<Quantitatif>("/v1/quantitatifs", { method: "POST", body: { lignes: lignes.map((l) => ({ libelle: l.libelle, quantite: l.quantite, unite: l.unite })) }, idempotencyKey: newActionKey() });
        n = lignes.length;
        setListe({ id: q.id, projetId: q.projetId, n });
      } else {
        for (const l of lignes) await api(`/v1/quantitatifs/${encodeURIComponent(liste.id)}/corrections`, { method: "POST", body: { action: "ajouter", ligne: { libelle: l.libelle, quantite: l.quantite, unite: l.unite } } });
        n += lignes.length;
        setListe({ ...liste, n });
      }
      setElements((xs) => xs.map((x) => (x.id === id && x.de === "compris" ? { ...x, etat: "ajoute" } : x)));
      // Ces articles sont dans la liste : la conversation avec le modèle repart de zéro.
      conversation.current = { echanges: [], carte: null };
      dire(`C'est ajouté. Ta liste compte ${n} article${n > 1 ? "s" : ""}. Autre chose ? Quand c'est complet, touche « Voir ma liste ».`);
    } catch (e) {
      dire(`Rien n'est ajouté : ${messageErreur(e)}`);
    } finally {
      setOccupe(false);
    }
  }

  function corriger(id: number, texte: string) {
    setElements((xs) => xs.map((x) => (x.id === id && x.de === "compris" ? { ...x, etat: "corrige" } : x)));
    conversation.current = { echanges: [], carte: null };
    champ.setSaisie(texte);
  }

  /** Les fichiers choisis (une ou plusieurs photos, ou un PDF) : le type est reconnu, le coût dit avant l'analyse. */
  async function fichiers(fs: File[]) {
    setFeuille(false);
    if (fs.length === 0) return;
    const pdfs = fs.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    const images = fs.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (pdfs.length + images.length !== fs.length) return dire("Ce fichier n'est ni une photo ni un PDF.");
    if (pdfs.length > 1 || (pdfs.length === 1 && images.length > 0)) return dire("Un PDF à la fois, ou plusieurs photos ensemble.");
    if (fs.some((f) => f.size > MAX_DOCUMENT_BYTES)) return dire("C'est trop volumineux pour être envoyé. Envoie une photo plus légère ou un PDF de moins de pages.");
    const nature = fs.length === 1 ? natureDuDocument({ type: fs[0]!.type, nom: fs[0]!.name }, pdfs.length ? await texteDuPdf(fs[0]!) : null) : "liste";
    // LA PHOTO : jusqu'à trois photos partent d'abord à l'assistant, qui dit ce qu'elles montrent. Une liste ou un devis :
    // la lecture de document. RÈGLE CHANGÉE (Greg, 7 décembre 2026, « éviter le malentendu ») : avant, une photo de chantier
    // donnait ses matériaux « vus sur ta photo », à confirmer → une photo de toit, de chantier ou de bâtiment ne crée RIEN :
    // la phrase du serveur (`PHRASE_PHOTO_CHANTIER`), puis la saisie à la voix (ou au clavier) s'ouvre.
    if (!liste && pdfs.length === 0 && images.length > 0 && images.length <= 3) {
      setOccupe(true);
      const vue = await voirLesPhotos(images, conversation.current.echanges).catch(() => null);
      setOccupe(false);
      // RÈGLE CHANGÉE (Greg, 21 décembre 2026) : avant, une photo de toit ne donnait rien (« Je lis les devis et les notes »)
      // → ce que Mobiiz voit (matériaux, fenêtres de toit, chatières, faîtage…), à cocher et à corriger, puis la question de
      // ce que la photo ne montre pas ; « C'est bon, on continue » envoie le tout au moteur, qui pose ses questions.
      if (vue?.ia && vue.nature === "chantier" && vue.lignes?.length) {
        ajouterElement({ de: "moi", texte: images.length > 1 ? `${images.length} photos` : "Photo", apercu: URL.createObjectURL(images[0]!) });
        dire(vue.message);
        ajouterElement({ de: "vu", lignes: vue.lignes.map((l) => ({ libelle: l.libelle, quantite: l.quantite, garde: true })), questions: vue.questions ?? [], envoye: false });
        setALaVoix(false);
        return;
      }
      if (vue?.ia && (vue.nature === "chantier" || vue.nature === "autre")) {
        ajouterElement({ de: "moi", texte: images.length > 1 ? `${images.length} photos` : "Photo", apercu: URL.createObjectURL(images[0]!) });
        dire(vue.message || "Je ne vois ni devis ni notes sur cette photo. Reprends-la, ou dis-moi ce qu'il te faut.");
        if (vue.nature === "chantier") setALaVoix(true);
        return;
      }
      if (vue?.ia && (vue.nature === "liste" || vue.nature === "devis")) return setAConfirmer({ fichiers: fs, nature: vue.nature });
    }
    setAConfirmer({ fichiers: fs, nature });
  }
  // « Déposer mon devis » : le fichier choisi sur l'écran d'avant part à l'analyse, une seule fois, à l'arrivée.
  const fichierRepris = useRef(false);
  useEffect(() => {
    if (entree !== "fichier" || fichierRepris.current) return;
    fichierRepris.current = true;
    const fs = reprendreLesFichiers();
    if (fs?.length) window.setTimeout(() => void fichiers(fs), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, à l'arrivée
  }, [entree]);

  // FILET DE SÉCURITÉ (Greg, 7 décembre 2026) : assistant éteint, une photo de toit part à la lecture de document ; si
  // elle n'y trouve rien de lisible, la même phrase qu'avec l'assistant, puis la saisie à la voix, jamais un échec muet.
  // Une photo de devis floue reçoit en plus comment la reprendre.
  function photoSansRienDeLisible() {
    dire(PHRASE_PHOTO_CHANTIER);
    dire("Si c'était ton devis ou tes notes, reprends la photo bien à plat, bien éclairée.");
    setALaVoix(true);
  }

  async function analyser(fs: File[], nature: "devis" | "liste") {
    // depuis une liste en cours, le document est LU SANS RIEN CRÉER ; ses lignes sont proposées à part, les
    // doublons possibles signalés et décochés ; rien n'écrase une ligne de la liste, rien n'entre sans accord.
    if (surAjout) {
      ajouterElement({ de: "moi", texte: fs.length > 1 ? `${fs.length} photos` : fs[0]!.name });
      setOccupe(true);
      try {
        const form = new FormData();
        if (fs.length === 1) await attachFile(form, fs[0]!);
        else for (const f of fs) form.append("file", f);
        // Une clé par document choisi : un double clic ou un nouvel essai ne relit pas et ne décompte pas deux fois.
        const r = await api<{ nature: string; lignes: LigneDecrite[] }>("/v1/assistant/document", { method: "POST", body: form, idempotencyKey: newActionKey() });
        const rangees = rangerLesQuestions(r.lignes.map(avecUnite), [], existantes);
        const doublons = rangees.lignes.filter((l) => l.doublon).length;
        dire(`J'ai lu ${r.lignes.length} lignes dans ton document.${doublons ? ` ${doublons > 1 ? `${doublons} ressemblent` : "Une ressemble"} à une ligne de ta liste : je l${doublons > 1 ? "es" : "a"} laisse décochée${doublons > 1 ? "s" : ""}, à toi de voir.` : ""} Rien n'est ajouté pour l'instant.`);
        ajouterElement({ de: "compris", texte: "", lignes: rangees.lignes, etat: "ouvert", propose: true, titre: "Lu dans ton document" });
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError("internal_error", 500);
        // Le quota de scans est pris : rien n'a été lu ni dépensé ; la phrase de la formule est celle du serveur.
        if (err.code === "abonnement_requis") ajouterElement({ de: "mobiiz", texte: `${err.phrase ?? "Tes analyses offertes sont utilisées."} Ta liste en cours n'a pas bougé : tu peux continuer à la main.`, choix: [], lien: { href: "/abonnement", texte: "Voir les formules" } });
        else if (err.reason === "nothing_read" && queDesPhotos(fs)) photoSansRienDeLisible();
        else if (err.reason === "nothing_read") dire("Je n'ai rien lu sur ce document. Reprends la photo bien à plat, bien éclairée, ou envoie un PDF. Ta liste en cours n'a pas bougé.");
        else if (err.code === "ai_unavailable" || err.code === "analysis_failed") dire("La lecture de document n'est pas disponible pour le moment. Ta liste en cours n'a pas bougé : continue à la main, ou réessaie plus tard. Rien n'a été décompté.");
        else if (err.code === "unauthenticated") ajouterElement({ de: "mobiiz", texte: `Le document n'est pas lu : ${messageErreur(err)}`, reconnecter: true });
        else dire(`Je n'ai pas pu lire ce document : ${messageErreur(err)} Ta liste en cours n'a pas bougé, et rien n'a été décompté.`);
      } finally {
        setOccupe(false);
      }
      return;
    }
    setLecture(nature === "devis" ? "devis" : "liste");
    ajouterElement({ de: "moi", texte: fs.length > 1 ? `${fs.length} photos` : fs[0]!.name });
    try {
      const trade = company?.trades.find((t) => t !== "other") ?? null;
      const projet = await api<Project>("/v1/projects", { method: "POST", body: { name: NEW_PROJECT_NAME, clientName: null, address: null, trade }, idempotencyKey: cleDepot.current });
      const form = new FormData();
      if (nature === "liste") {
        if (fs.length === 1) await attachFile(form, fs[0]!);
        else for (const f of fs) form.append("file", f);
        await api(`/v1/projects/${encodeURIComponent(projet.id)}/liste?ecran=1`, { method: "POST", body: form });
        const jour = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
        await api(`/v1/projects/${encodeURIComponent(projet.id)}`, { method: "PATCH", body: { name: `Ma liste du ${jour}` } }).catch(() => undefined);
      } else {
        form.append("purpose", "client_quote");
        if (fs.length === 1) await attachFile(form, fs[0]!);
        else for (const f of fs) form.append("file", f);
        await api(`/v1/projects/${encodeURIComponent(projet.id)}/documents`, { method: "POST", body: form });
      }
      router.replace(nature === "devis" ? `/chantiers/${projet.id}?lecture=1` : `/chantiers/${projet.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError("internal_error", 500);
      if (err.reason === "nothing_read" && queDesPhotos(fs)) photoSansRienDeLisible();
      else if (err.reason === "nothing_read") dire("Je n'ai rien lu sur ce fichier. Reprends la photo bien à plat, bien éclairée, ou envoie un PDF.");
      // Plan « finition », bloc 6 : une session expirée dit quoi faire, avec le lien qui ramène ici après la connexion.
      else ajouterElement({ de: "mobiiz", texte: `Le document n'est pas lu : ${messageErreur(err)}`, ...(err.code === "unauthenticated" ? { reconnecter: true } : {}) });
      // La même clé au nouvel essai : un seul chantier, quel que soit le nombre d'essais (cas limites, bloc 6).
      setLecture(false);
    }
  }

  if (catalogue) return <SaisirMaListe onFermer={() => setCatalogue(false)} />;
  const prendre = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fs = [...(e.target.files ?? [])];
    e.target.value = "";
    void fichiers(fs);
  };
  // Les champs de fichier restent dans la page (la feuille « Ajouter » ne fait que les ouvrir) ; désactivés une fois la
  // liste commencée : un document ouvre une nouvelle liste.
  const champs = (
    <>
      <input id={ids.photo} type="file" accept="image/*" capture="environment" multiple className="sr-only" aria-label="Prendre une photo" aria-hidden="true" tabIndex={-1} disabled={Boolean(lecture)} onChange={prendre} />
      <input id={ids.galerie} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only" aria-label="Choisir une photo" aria-hidden="true" tabIndex={-1} disabled={Boolean(lecture)} onChange={prendre} />
      <input id={ids.document} type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only" aria-label="Choisir un PDF ou un fichier" aria-hidden="true" tabIndex={-1} disabled={Boolean(lecture)} onChange={prendre} />
    </>
  );

  // « Un seul geste » (Greg, 11 décembre 2026) : tant que rien n'est encore dit ni lu, « À la voix » prend tout l'écran.
  const voixPleinEcran = aLaVoix && elements.length === 0 && !lecture && !liste;
  return (
    <div ref={zone} role="dialog" aria-modal="true" aria-label="Nouveau quantitatif" className={`fixed top-0 left-0 z-50 flex h-[100dvh] w-full flex-col text-[var(--chat-texte)] ${surAjout ? "lg:left-1/2 lg:w-1/2 lg:border-l lg:border-[var(--chat-texte)]/15" : ""}`} style={{ backgroundColor: COULEURS_CHAT.fond }}>
      {champs}
      {discussion ? (
        <ModeConversation
          attente="fin-dite"
          ouverture={`Bonjour${prenom ? ` ${prenom}` : ""} ! Décris-moi ton chantier, prends ton temps. Quand tu as fini, dis : c'est tout.`}
          onDire={async (texte) => {
            // La conversation continue sur les questions, puis sur la liste.
            window.sessionStorage.setItem(CONVERSATION_OUVERTE, "1");
            const parti = await versLeMoteur(texte);
            // Une vraie erreur se DIT (avant : « Je prépare ton chantier » même quand rien n'était créé).
            if (parti && echecDuMoteur.current) {
              window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
              return `Ça n'a pas marché : ${echecDuMoteur.current} Redis-moi ton chantier quand tu veux.`;
            }
            if (parti) return "C'est noté, j'ouvre ton chantier.";
            window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
            // « Tu m'entends ? », « bonjour » : la réponse du code, sans IA, puis on revient au chantier.
            const hors = reponseHorsSujet(texte, { prenom });
            if (hors) return hors;
            return "Je n'ai pas trouvé de chantier dans ce que tu as dit. Dis-moi le matériau et la surface, par exemple 80 mètres carrés d'ardoise à Paimpol.";
          }}
          onFermer={() => {
            window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
            setDiscussion(false);
          }}
          onEcrire={() => {
            window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
            setDiscussion(false);
            setALaVoix(false);
          }}
        />
      ) : null}
      <EnTeteChat onFermer={onFermer ?? (() => router.push("/chantiers/nouveau"))} />
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
        <div ref={fil} className={`${voixPleinEcran ? "hidden" : "flex"} min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4`}>
          {liste ? (
            <button type="button" onClick={() => router.push(versListe(liste.projetId))} className="pressable flex min-h-11 items-center gap-2 self-end rounded-full border-2 px-4 text-[15px] font-bold" style={{ borderColor: COULEURS_CHAT.jaune }}>
              <ClipboardList size={18} aria-hidden="true" style={{ color: "var(--chat-jaune-texte)" }} /> Ma liste · {liste.n}
            </button>
          ) : null}
          <Bulle de="mobiiz">
            <TexteMobiiz>{surAjout ? "Je complète ta liste en cours. Donne-moi ce que tu as, tu vérifies avant d'ajouter." : `Bonjour${prenom ? ` ${prenom}` : ""}. Donne-moi ce que tu as : je prépare, tu vérifies.`}</TexteMobiiz>
          </Bulle>
          {/* Greg, 14 novembre 2026 : plus de gros boutons en vrac ; comme dans Claude ou ChatGPT, tout passe par la barre du
              bas : le « + » (photo, document), le micro, le clavier. (Avant : quatre grands boutons sous le bonjour.) */}
          <p className="pl-10 text-[14px] text-[var(--chat-texte)]/70">{EXEMPLE}</p>
          {elements.map((e) =>
            e.de === "moi" ? (
              <Bulle key={e.id} de="moi">
                {/* eslint-disable-next-line @next/next/no-img-element -- la photo que l'artisan vient de prendre, lue sur son téléphone */}
                {e.apercu ? <img src={e.apercu} alt={e.texte} className="mb-1 max-h-48 w-auto rounded-xl" /> : null}
                {e.texte}
              </Bulle>
            ) : e.de === "etapes" ? (
              <EtapesIa key={e.id} etapes={e.etapes} fini={e.fini} />
            ) : e.de === "vu" ? (
              <CarteVuSurLaPhoto
                key={e.id}
                lignes={e.lignes}
                questions={e.questions}
                envoye={e.envoye}
                occupe={occupe}
                onChanger={(lignes) => setElements((xs) => xs.map((x) => (x.id === e.id && x.de === "vu" ? { ...x, lignes } : x)))}
                onContinuer={(reponses, surface) => {
                  setElements((xs) => xs.map((x) => (x.id === e.id && x.de === "vu" ? { ...x, envoye: true } : x)));
                  // Déjà au propre : la phrase est faite par le code, elle part au moteur telle quelle.
                  void versLeMoteur(phraseDesConstats(e.lignes.filter((l) => l.garde), reponses, surface), true);
                }}
              />
            ) : e.de === "mobiiz" ? (
              <Bulle key={e.id} de="mobiiz">
                <TexteMobiiz>{e.fil ? <AuFil texte={e.texte} surAvance={enBas} /> : e.attente ? <span role="status" className="animate-pulse">{e.texte}</span> : e.texte}</TexteMobiiz>
                {e.reessayer ? (
                  <button type="button" disabled={occupe} onClick={e.reessayer} className="pressable mt-2 inline-flex min-h-11 items-center rounded-full bg-[#FED206] px-4 font-semibold text-[#111111] disabled:opacity-50">
                    Réessayer
                  </button>
                ) : null}
                {e.choix?.length ? (
                  <div role="group" aria-label={`Réponses à : ${e.texte}`} className="mt-2 flex flex-wrap gap-2">
                    {e.choix.map((c) => (
                      <button key={c} type="button" disabled={occupe} onClick={() => void envoyer(c)} className="pressable min-h-11 rounded-full border-2 border-[#FED206] px-4 text-[15px] font-bold disabled:opacity-50">
                        {c}
                      </button>
                    ))}
                  </div>
                ) : null}
                {e.lien ? (
                  <Link href={e.lien.href} className="mt-2 inline-flex min-h-11 items-center rounded-full bg-[#FED206] px-4 font-semibold text-[#111111]">
                    {e.lien.texte}
                  </Link>
                ) : null}
                {e.reconnecter ? (
                  <Link href={`/connexion?retour=${encodeURIComponent(pathname)}`} className="mt-2 inline-flex min-h-11 items-center rounded-full bg-[#FED206] px-4 font-semibold text-[#111111]">
                    Me reconnecter
                  </Link>
                ) : null}
              </Bulle>
            ) : (
              <CarteCompris
                key={e.id}
                lignes={e.lignes}
                comprises={e.comprises}
                onCompris={(i, c) => changerCompris(e.id, i, c)}
                etat={e.etat}
                occupe={occupe}
                onAjouter={() => void ajouter(e.id, lignesRetenues(e.lignes, e.comprises).filter((_, i) => !e.lignes[i]!.decochee))}
                onCorriger={() => corriger(e.id, e.texte)}
                propose={e.propose === true}
                titre={e.titre}
                onBasculer={(i) => setElements((xs) => xs.map((x) => (x.id === e.id && x.de === "compris" ? { ...x, lignes: x.lignes.map((l, j) => (j === i ? { ...l, decochee: !l.decochee } : l)) } : x)))}
                onRepondre={(i, valeur) => (valeur === null ? setElements((xs) => xs.map((x) => (x.id === e.id && x.de === "compris" ? { ...x, lignes: x.lignes.map((l, j) => (j === i ? { ...l, question: undefined } : l)) as LigneCarte[] } : x))) : void envoyer(valeur))}
                onRetirer={(i) =>
                  setElements((xs) =>
                    xs.flatMap((x) => {
                      if (x.id !== e.id || x.de !== "compris") return [x];
                      const lignes = x.lignes.filter((_, j) => j !== i);
                      return lignes.length ? [{ ...x, lignes, ...(x.comprises ? { comprises: x.comprises.filter((_, j) => j !== i) } : {}) }] : [];
                    }),
                  )
                }
                onMoiMeme={liste || surAjout ? undefined : () => setCatalogue(true)}
              />
            ),
          )}
          {lecture === "liste" ? <p className="pl-10 text-[14px] text-[var(--chat-texte)]/70">J&apos;envoie ton document… la lecture continue sur ta liste.</p> : null}
          {lecture === "devis" ? <AnalysisScreen /> : null}
        </div>
        {aLaVoix ? (
          <ALaVoix
            plein={voixPleinEcran}
            occupe={occupe || Boolean(lecture)}
            onEnvoyer={(texte, auMoteur, parLIa) => {
              setALaVoix(false);
              void (auMoteur ? versLeMoteur(texte, true, parLIa) : Promise.resolve(false)).then((parti) => (parti ? undefined : envoyer(texte)));
            }}
            onEcrire={() => setALaVoix(false)}
            photoId={ids.photo}
            galerieId={ids.galerie}
            onDiscuter={
              surAjout || liste
                ? undefined
                : () => {
                    deverrouillerLaVoix();
                    setDiscussion(true);
                  }
            }
          />
        ) : (
        <BarreSaisie
          valeur={champ.saisie}
          onChange={champ.setSaisie}
          onEnvoyer={() => void envoyer()}
          occupe={occupe || Boolean(lecture)}
          ecoute={dictee.ecoute}
          probleme={dictee.probleme}
          onDicter={() => {
            champ.avantDictee();
            dictee.demarrer();
          }}
          onArreter={dictee.arreter}
          onAnnulerDictee={() => {
            dictee.annuler();
            champ.rendre();
          }}
          onPlus={() => setFeuille(true)}
          onConversation={
            surAjout || liste
              ? undefined
              : () => {
                  dictee.annuler();
                  deverrouillerLaVoix();
                  setDiscussion(true);
                }
          }
          invite={liste ? "Écris ou dicte…" : "Décris ton besoin…"}
          avant={
            surAjout ? (
              <button type="button" onClick={onFermer} className="pressable mb-2 flex min-h-12 w-full items-center justify-center rounded-2xl text-[16px] font-extrabold text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
                {ajoutes > 0 ? `Revenir à ma liste · ${ajoutes} ajouté${ajoutes > 1 ? "s" : ""}` : "Revenir à ma liste"}
              </button>
            ) : liste ? (
              <button type="button" onClick={() => router.push(versListe(liste.projetId))} className="pressable mb-2 flex min-h-12 w-full items-center justify-center rounded-2xl text-[16px] font-extrabold text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
                Voir ma liste ({liste.n})
              </button>
            ) : undefined
          }
        />
        )}
      </div>
      {feuille ? <FeuilleAjouter liste={liste !== null} ids={ids} onListe={liste ? () => router.push(versListe(liste.projetId)) : undefined} onFermer={() => setFeuille(false)} /> : null}
      {aConfirmer ? (
        <ConfirmerAnalyse
          nature={aConfirmer.nature}
          nombre={aConfirmer.fichiers.length}
          onChanger={() => setAConfirmer((c) => (c ? { ...c, nature: c.nature === "devis" ? "liste" : "devis" } : c))}
          onAnnuler={() => setAConfirmer(null)}
          onAnalyser={() => {
            const c = aConfirmer;
            setAConfirmer(null);
            void analyser(c.fichiers, c.nature);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * « À LA VOIX » (Greg, 27 novembre 2026) : l'artisan décrit son chantier en parlant. Un toucher sur « Parler » ; pendant
 * qu'il parle, l'onde jaune au rythme de sa voix, le chrono, le gros bouton rouge et « Annuler » ; aucun texte. À l'arrêt,
 * ce qu'il a dit arrive dans une bulle qu'il corrige, puis « Envoyer à l'analyse ». Rien ne part tout seul : ni au silence
 * (Safari coupe l'écoute, elle repart et garde tout), ni à l'arrêt. « Annuler » efface ce qui a été dit.
 */
/** La saisie à la main, proposée quand l'IA n'est pas disponible (Greg, 13 décembre 2026). */
const LIEN_SAISIE_A_LA_MAIN = "/chantiers/nouveau?mode=manuel";
const saisieSansIa = (cause: unknown) => `${LIEN_SAISIE_A_LA_MAIN}${typeof cause === "string" && /^(compte|budget|panne)$/.test(cause) ? `&ia=${cause}` : ""}`;

function ALaVoix({ occupe, onEnvoyer, onEcrire, plein = false, photoId, galerieId, onDiscuter }: { occupe: boolean; onEnvoyer: (texte: string, auMoteur: boolean, parLIa: boolean) => void; onEcrire: () => void; /** Rien d'autre dans le fil : l'écran entier est à la voix. */ plein?: boolean; /** PHOTO DU TOIT (Greg, 21 décembre 2026) : le champ photo de la page, ouvert d'ici. */ photoId?: string; /** Le champ « galerie » de la page (photos déjà prises). */ galerieId?: string; /** Le mode conversation (Greg, 21 décembre 2026). */ onDiscuter?: () => void }) {
  const [etape, setEtape] = useState<"pret" | "ecoute" | "relire">("pret");
  const [texte, setTexte] = useState("");
  // Greg, 28 novembre 2026 : la dictée recopie des sons (« châtia ») ; le texte est remis au propre avec les mots du métier
  // AVANT d'arriver dans la bulle. RÈGLE CHANGÉE (Greg, 11 décembre 2026, nuit : « Tu as dit coup : c'est corps, coude… ? »
  // pour « du coup ») : plus aucune question mot par mot avant l'envoi ; la phrase entière est comprise après, dans son
  // contexte, et un vrai doute qui change les quantités se demande alors, avec des boutons.
  const [auMoteur, setAuMoteur] = useState(false);
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : avant, le texte brut sous « Relis et corrige » → la dictée récrite par Mobiiz en
  // mots de couvreur, sous « Ce que j'ai compris », modifiable au doigt (`parLIa` : le serveur l'a récrite ; sinon le texte dit).
  const [parLIa, setParLIa] = useState(false);
  // Greg, 13 décembre 2026 : l'IA indisponible se dit tout de suite, avec la saisie à la main (rien n'est rangé en silence).
  const routeur = useRouter();
  const caseTexte = useRef<HTMLTextAreaElement>(null);
  // Le cadre « Relis et corrige » prend la hauteur de tout le texte (Safari ne connaît pas `field-sizing`).
  useEffect(() => {
    const c = caseTexte.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${c.scrollHeight + 2}px`;
  });
  // « Je transcris… » s'affiche dès l'arrêt (aucun temps mort, Greg, 5 décembre 2026), puis la bulle remise au propre ;
  // sans réponse du serveur, la bulle garde ce que la dictée a entendu.
  const [transcrit, setTranscrit] = useState(false);
  const remettreAuPropre = useCallback((brut: string) => {
    setTexte(brut);
    setAuMoteur(false);
    setParLIa(false);
    if (!brut) return;
    setTranscrit(true);
    void api<{ texte: string; versLeMoteur: boolean; parLIa?: boolean; iaIndisponible?: string; cause?: string }>("/v1/quantitatifs/dictee/au-propre", { method: "POST", body: { texte: brut } })
      .then((r) => {
        if (r.iaIndisponible) return void routeur.push(saisieSansIa(r.cause));
        setTexte(r.texte);
        setAuMoteur(r.versLeMoteur);
        setParLIa(r.parLIa === true);
      })
      .catch(() => undefined)
      .finally(() => setTranscrit(false));
  }, [routeur]);
  const dit = useRef("");
  const annulee = useRef(false);
  // Ce qui a été entendu : il s'écrit à l'écran pendant qu'il parle (Greg, 11 décembre 2026, nuit).
  const [entendu, setEntendu] = useState("");
  const dictee = useDictee(
    useCallback((t: string) => {
      dit.current = t;
      setEntendu(t);
    }, []),
    { continu: true },
  );
  const ecoutait = useRef(false);
  // PAUSE ET REPRISE (Greg, 21 décembre 2026) : en pause, le micro est rendu mais rien ne part ; « Reprendre » continue la phrase.
  const [enPause, setEnPause] = useState(false);
  const pause = useRef(false);
  useEffect(() => {
    if (dictee.ecoute) {
      ecoutait.current = true;
      return;
    }
    if (!ecoutait.current) return;
    ecoutait.current = false;
    if (annulee.current || pause.current) return;
    remettreAuPropre(dit.current.trim());
    setEtape("relire");
  }, [dictee.ecoute, remettreAuPropre]);
  const parler = () => {
    dit.current = "";
    setEntendu("");
    annulee.current = false;
    pause.current = false;
    setEnPause(false);
    setEtape("ecoute");
    dictee.demarrer();
  };
  const probleme = dictee.probleme && dictee.probleme !== PHRASES_DICTEE.rien ? dictee.probleme : null;
  return (
    <div className={`${plein ? "flex min-h-0 flex-1 flex-col" : "shrink-0"} px-4 pt-2 pb-[max(env(safe-area-inset-bottom),12px)] lg:px-6`} style={{ backgroundColor: COULEURS_CHAT.fond }}>
      {probleme ? (
        <p role="alert" className="px-2 pb-2 text-[14px] font-semibold text-[#FF8A6B]">
          {probleme}
        </p>
      ) : null}
      {etape === "ecoute" && (dictee.ecoute || enPause) ? (
        <EcouteEnCours
          activite={dictee.activite}
          enDirect={entendu}
          enPause={enPause}
          onPause={() => {
            pause.current = true;
            setEnPause(true);
            dictee.arreter();
          }}
          onReprendre={() => {
            pause.current = false;
            setEnPause(false);
            dictee.reprendre();
          }}
          onArreter={() => {
            if (!pause.current) return dictee.arreter();
            // Arrêter pendant la pause : on passe tout de suite à la relecture, avec tout ce qui a été dit.
            pause.current = false;
            setEnPause(false);
            remettreAuPropre(dit.current.trim());
            setEtape("relire");
          }}
          onAnnuler={() => {
            annulee.current = true;
            pause.current = false;
            setEnPause(false);
            dit.current = "";
            dictee.annuler();
            setEtape("pret");
          }}
        />
      ) : etape === "relire" ? (
        <section aria-label={parLIa ? "Ce que j'ai compris" : "Ce que tu as dit"} className="flex flex-col gap-2 rounded-[28px] p-3" style={{ backgroundColor: "var(--chat-carte)" }}>
          {transcrit ? (
            <p role="status" className="animate-pulse px-1 py-3 text-[16px] font-semibold text-[#111111]">
              Je transcris…
            </p>
          ) : texte ? (
            <>
              <label className="px-1 text-[14px] font-semibold text-[#111111]/70" htmlFor="ce-que-tu-as-dit">
                {parLIa ? "Ce que j'ai compris (corrige au doigt si besoin) :" : "Relis et corrige si besoin :"}
              </label>
              {/* Le cadre grandit avec le texte (Greg, 11 décembre 2026, nuit : « tout le texte visible, sans défilement dans le cadre »). */}
              <textarea ref={caseTexte} id="ce-que-tu-as-dit" value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} className="w-full resize-none overflow-hidden rounded-[20px] px-4 py-3 text-[17px] leading-snug text-[#111111] [field-sizing:content]" style={{ backgroundColor: COULEURS_CHAT.jaune }} />
              <button type="button" disabled={occupe || !texte.trim()} onClick={() => onEnvoyer(texte.trim(), auMoteur, parLIa)} className="pressable min-h-12 rounded-full bg-[#111111] px-5 text-[16px] font-extrabold text-white disabled:opacity-50">
                Envoyer
              </button>
            </>
          ) : (
            <p role="status" className="px-1 text-[15px] text-[#111111]/80">
              Je n&apos;ai rien entendu. Réessaie en parlant près du téléphone.
            </p>
          )}
          <button type="button" onClick={parler} className="pressable min-h-11 rounded-full px-4 text-[15px] font-semibold text-[#111111]/75">
            Recommencer
          </button>
        </section>
      ) : (
        // DICTÉE « UN SEUL GESTE » (Greg, 11 décembre 2026, direction A validée) : un titre, une phrase, un énorme micro jaune
        // qui pulse doucement, « Écrire plutôt » en vrai bouton et l'exemple replié. Avant : une carte claire, l'exemple en
        // italique, un micro de 64 px et « Écrire plutôt » en lien.
        <section aria-label="À la voix" className={`flex flex-col items-center gap-3 ${plein ? "flex-1 justify-between pt-4" : "py-3"}`}>
          <div className="flex flex-col items-center gap-1.5 text-center">
            <h2 className={`font-extrabold tracking-[-0.02em] ${plein ? "text-[28px] leading-tight" : "text-[20px]"}`}>Dis-moi ton chantier</h2>
            <p className="max-w-[22rem] text-[16px] leading-snug text-[var(--chat-texte)]/75">Surface, pente, matériaux, longueurs, commune. Comme au comptoir.</p>
          </div>
          {onDiscuter ? (
            // COMME CHATGPT OU CLAUDE (Greg, 23 décembre 2026 : « je veux discuter avec Mobiiz dès que je touche le bouton ;
            // le petit bouton avec les ondes ») : le gros rond aux ondes lance la discussion à voix haute (Mobiiz répond et pose
            // ses questions en parlant) ; le micro, à côté, fait la retranscription (on relit avant d'envoyer).
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={onDiscuter}
                aria-label="Parler avec Mobiiz"
                className={`micro-pulse pressable flex items-center justify-center rounded-full text-[#111111] ${plein ? "size-[140px]" : "size-24"}`}
                style={{ backgroundColor: COULEURS_CHAT.jaune }}
              >
                <AudioLines size={plein ? 60 : 42} strokeWidth={2.2} aria-hidden="true" />
              </button>
              <p aria-hidden="true" className="text-[17px] font-bold">
                Parler avec Mobiiz
              </p>
              <p className="-mt-2 max-w-[20rem] text-center text-[15px] leading-snug text-[var(--chat-texte)]/70">Il te répond à voix haute et te pose ses questions.</p>
              <button type="button" onClick={parler} aria-label="Dicter" className="pressable flex min-h-12 items-center gap-2 rounded-full border-2 px-5 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.trait }}>
                <Mic size={20} aria-hidden="true" /> Dicter (tu relis avant d&apos;envoyer)
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={parler}
                aria-label="Dicter"
                className={`micro-pulse pressable flex items-center justify-center rounded-full text-[#111111] ${plein ? "size-[140px]" : "size-24"}`}
                style={{ backgroundColor: COULEURS_CHAT.jaune }}
              >
                <Mic size={plein ? 56 : 40} strokeWidth={2.2} aria-hidden="true" />
              </button>
              <p aria-hidden="true" className="text-[17px] font-bold">
                Touche pour parler
              </p>
            </div>
          )}
          <div className="flex w-full flex-col items-center gap-1">
            <button type="button" onClick={onEcrire} className="pressable min-h-13 w-full max-w-md rounded-full border-2 px-5 text-[17px] font-bold" style={{ borderColor: COULEURS_CHAT.trait }}>
              Écrire plutôt
            </button>
            {photoId ? (
              // GALERIE (Greg, 21 décembre 2026 : « il faut aussi pouvoir accéder à la galerie », sa photo de chantier y est
              // déjà) : « Prendre une photo » ouvre l'appareil, « Ma galerie » les photos du téléphone.
              <div className="flex w-full max-w-md gap-2">
                <label htmlFor={photoId} className="pressable flex min-h-13 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border-2 px-3 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.trait }}>
                  <Camera size={20} aria-hidden="true" /> Prendre une photo
                </label>
                {galerieId ? (
                  <label htmlFor={galerieId} className="pressable flex min-h-13 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border-2 px-3 text-[16px] font-bold" style={{ borderColor: COULEURS_CHAT.trait }}>
                    <Images size={20} aria-hidden="true" /> Ma galerie
                  </label>
                ) : null}
              </div>
            ) : null}
            <details className="group w-full max-w-md text-center">
              <summary className="mx-auto inline-flex min-h-11 cursor-pointer list-none items-center text-[15px] font-semibold text-[var(--chat-texte)]/75 underline underline-offset-4">Voir un exemple</summary>
              <p className="px-2 pb-1 text-[15px] leading-snug text-[var(--chat-texte)]/80">« 54 m² d&apos;ardoise 32×22, pente 45°, 12 m de gouttière zinc de 25, chantier à Paimpol. »</p>
            </details>
          </div>
        </section>
      )}
    </div>
  );
}

/** La désignation retenue : celle du catalogue une fois l'interprétation confirmée, sinon les mots de l'artisan. */
const designationRetenue = (l: LigneDecrite, c: ArticleCompris | null | undefined) => (c && c.confirme && c.choixProduit !== null ? designationFinale(c) : l.libelle);
const lignesRetenues = (lignes: LigneDecrite[], comprises?: (ArticleCompris | null)[]) => lignes.map((l, i) => ({ ...l, libelle: designationRetenue(l, comprises?.[i]) }));

/** « J'ai compris » : chaque article lu, ses caractéristiques reconnues, sa quantité ; rien d'ajouté sans le bouton. */
function CarteCompris({ lignes, comprises, onCompris, etat, occupe, onAjouter, onCorriger, onMoiMeme, propose = false, onRetirer, titre, onBasculer, onRepondre }: { propose?: boolean; titre?: string | undefined; onBasculer?: (i: number) => void; onRepondre?: (i: number, valeur: string | null) => void; onRetirer?: (i: number) => void; lignes: LigneCarte[]; comprises?: (ArticleCompris | null)[] | undefined; onCompris: (i: number, c: ArticleCompris | null) => void; etat: "ouvert" | "ajoute" | "corrige"; occupe: boolean; onAjouter: () => void; onCorriger: () => void; onMoiMeme?: (() => void) | undefined }) {
  // Une question à la fois (Greg, 8 novembre 2026) : celle du premier article qui en a encore une.
  const enCours = etat === "ouvert" ? lignes.findIndex((l, i) => { const c = comprises?.[i]; return !!c && etapeSuivante(c, l.quantite, l.unite) !== null; }) : -1;
  return (
    <div className="flex flex-col gap-2">
      <section aria-label="J'ai compris" className="ml-10 flex flex-col gap-3 rounded-[22px] bg-[var(--chat-carte)] p-4 text-[#111111]">
        <p className="text-[18px] font-extrabold">{propose ? `${titre ?? "Mobiiz propose"} · ${lignes.length > 1 ? `${lignes.length} articles` : "1 article"}` : `J'ai compris${lignes.length > 1 ? ` ${lignes.length} articles` : ""}`}</p>
        {/* une proposition n'est pas une information validée ; elle le dit, et rien n'entre sans le bouton. */}
        {propose && etat === "ouvert" ? <p className="-mt-2 text-[14px] text-[#111111]/70">Vérifie chaque ligne. Rien n&apos;entre dans ta liste sans ton accord.</p> : null}
        <ul className="flex flex-col gap-3">
          {lignes.map((l0, i) => {
            const c = comprises?.[i];
            const l = { ...l0, libelle: designationRetenue(l0, c) };
            const precisions = precisionsLisibles(l.libelle);
            return (
              <li key={i} className="flex flex-col gap-1 border-b border-[#111111]/10 pb-2 last:border-b-0 last:pb-0">
                <span className="flex items-start gap-2 text-[16px] font-bold">
                  {propose && etat === "ouvert" && onBasculer ? (
                    <input type="checkbox" checked={!l0.decochee} onChange={() => onBasculer(i)} aria-label={`Ajouter à ma liste : ${l.libelle}`} className="mt-0.5 size-5 shrink-0 accent-[#111111]" />
                  ) : (
                    <Layers size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
                  )}{" "}
                  <span className="min-w-0 flex-1">{l.libelle}</span>
                  {etat === "ouvert" && onRetirer ? (
                    <button type="button" onClick={() => onRetirer(i)} aria-label={`Retirer : ${l.libelle}`} className="pressable -mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-[#111111]/60">
                      <X size={18} aria-hidden="true" />
                    </button>
                  ) : null}
                </span>
                {/* Le catalogue comme source (Greg, 13 novembre 2026, « cœur métier ») : la famille probable de l'article
                    proposé ; et, quand rien ne correspond, « Article à vérifier » : les mots de l'artisan sont gardés tels
                    quels, jamais forcés vers un autre article. */}
                {(() => {
                  if (!comprises) return null;
                  if (c === null) return <span className="self-start rounded-full bg-[#FFE9D6] px-2.5 py-0.5 text-[13px] font-bold text-[#8A3D06]">Article à vérifier · gardé tel que tu l&apos;as écrit</span>;
                  const p = c ? (c.choixProduit !== null ? c.produits[c.choixProduit] : c.produits.length === 1 ? c.produits[0] : null) : null;
                  return p?.contexte ? <span className="text-[13px] font-semibold text-[#111111]/65">{p.contexte}</span> : null;
                })()}
                {l0.doublon ? <span className="self-start rounded-xl bg-[#FFE9D6] px-2.5 py-1 text-[13px] font-bold text-[#8A3D06]">Peut-être déjà dans ta liste : « {l0.doublon} ». Coche pour l&apos;ajouter quand même.</span> : null}
                {precisions.length ? (
                  <span className="flex items-center gap-2 text-[14px] text-[#111111]/75">
                    <Tag size={16} aria-hidden="true" className="shrink-0" />
                    {precisions.join(" · ")}
                  </span>
                ) : null}
                <span className="flex items-center gap-2 text-[15px] font-semibold">
                  <Package size={16} aria-hidden="true" className="shrink-0" />
                  {l.quantite ? `${nombreFr(l.quantite)}${l.unite ? ` ${l.unite}` : ""}` : <span className="text-[#B5560F]">Quantité à préciser</span>}
                </span>
                {l0.question && etat === "ouvert" && onRepondre ? (
                  <div role="group" aria-label={`Question de Mobiiz : ${l.libelle}`} className="mt-1 flex flex-col gap-2 rounded-2xl bg-[#111111]/5 p-3">
                    <p className="text-[15px] font-bold">{l0.question.texte}</p>
                    <div className="flex flex-wrap gap-2">
                      {l0.question.choix.map((x) => (
                        <button key={x} type="button" disabled={occupe} onClick={() => onRepondre(i, x)} className="pressable min-h-11 rounded-full border border-[#111111]/25 bg-white px-4 text-[15px] font-semibold">
                          {x}
                        </button>
                      ))}
                    </div>
                    <p className="text-[13px] text-[#111111]/70">Tu peux aussi l&apos;écrire ou le dicter en bas.</p>
                    <button type="button" onClick={() => onRepondre(i, null)} className="min-h-11 self-start px-1 text-[15px] font-semibold underline underline-offset-4">
                      Laisser « À préciser »
                    </button>
                  </div>
                ) : null}
                {i === enCours && c ? <QuestionArticle key={`${c.choixProduit}|${c.confirme}|${c.valeurs.join("|")}|${c.produits.length}`} c={c} ligne={l0} onCompris={(x) => onCompris(i, x)} /> : null}
              </li>
            );
          })}
        </ul>
        {etat === "ouvert" ? (
          <>
            <button type="button" disabled={occupe || lignes.every((l) => l.decochee)} onClick={onAjouter} className="pressable min-h-12 rounded-2xl text-[16px] font-extrabold disabled:opacity-60" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
              {(() => {
                const n = lignes.filter((l) => !l.decochee).length;
                return n === 0 ? "Coche au moins une ligne" : n > 1 ? `Ajouter les ${n} à ma liste` : "Ajouter à ma liste";
              })()}
            </button>
            <button type="button" disabled={occupe} onClick={onCorriger} className="pressable min-h-12 rounded-2xl border-2 border-[#111111] text-[16px] font-bold">
              Corriger
            </button>
          </>
        ) : (
          <p className="text-[14px] font-semibold text-[#111111]/70">{etat === "ajoute" ? "Ajouté à ta liste." : "À corriger dans la case du bas."}</p>
        )}
      </section>
      {etat === "ouvert" && onMoiMeme ? (
        <button type="button" onClick={onMoiMeme} className="ml-10 flex min-h-11 items-center gap-2 self-start text-[15px] font-semibold" style={{ color: "var(--chat-jaune-texte)" }}>
          <PencilLine size={18} aria-hidden="true" /> Ce n&apos;est pas ça : je l&apos;écris moi-même
        </button>
      ) : null}
    </div>
  );
}

/**
 * LA QUESTION DE L'ARTICLE (Greg, 8 novembre 2026) : « Tu veux dire 36 mètres linéaires de liteaux ? » (Oui / Non), puis
 * l'article exact s'il y en a plusieurs, puis chaque caractéristique utile (« Quelle section ? ») avec les valeurs du
 * catalogue, « Autre » (ses mots) et « Passer ». Rien n'est inventé ; « Ajouter à ma liste » reste la validation finale.
 */
function QuestionArticle({ c, ligne, onCompris }: { c: ArticleCompris; ligne: LigneDecrite; onCompris: (c: ArticleCompris | null) => void }) {
  const [autre, setAutre] = useState<string | null>(null);
  const etape = etapeSuivante(c, ligne.quantite, ligne.unite);
  if (!etape) return null;
  const puce = "pressable min-h-11 rounded-full border border-[#111111]/25 bg-white px-4 text-[15px] font-semibold";
  const lien = "min-h-11 px-2 text-[15px] font-semibold underline underline-offset-4";
  return (
    <div role="group" aria-label="Question de Mobiiz" className="mt-1 flex flex-col gap-2 rounded-2xl bg-[#111111]/5 p-3">
      {etape.type === "confirmer" ? (
        <>
          <p className="text-[16px] font-bold">{etape.phrase}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${puce} border-[#111111] bg-[#FED206]`} onClick={() => onCompris(confirmer(c))}>
              Oui
            </button>
            <button type="button" className={puce} onClick={() => onCompris(refuser(c))}>
              Non
            </button>
          </div>
        </>
      ) : etape.type === "produit" ? (
        <>
          <p className="text-[16px] font-bold">{etape.question}</p>
          <div className="flex flex-wrap gap-2">
            {etape.choix.map((x, j) => (
              <button key={x} type="button" className={puce} onClick={() => onCompris(choisirProduit(c, j))}>
                {x}
              </button>
            ))}
          </div>
          <button type="button" className={`${lien} self-start`} onClick={() => onCompris(null)}>
            Aucun : garder « {c.dit} »
          </button>
        </>
      ) : (
        <>
          <p className="text-[16px] font-bold">{etape.question}</p>
          <div className="flex flex-wrap gap-2">
            {etape.choix.map((x) => (
              <button key={x} type="button" className={puce} onClick={() => onCompris(choisirValeur(c, etape.index, x))}>
                {x}
              </button>
            ))}
            <button type="button" className={puce} onClick={() => setAutre("")}>
              Autre
            </button>
          </div>
          {autre !== null ? (
            <form
              className="flex gap-2"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (autre.trim()) {
                  onCompris(choisirValeur(c, etape.index, autre));
                  setAutre(null);
                }
              }}
            >
              <input aria-label={etape.question} autoFocus value={autre} onChange={(ev) => setAutre(ev.target.value)} maxLength={80} className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#111111]/25 bg-white px-3 text-[16px]" />
              <button type="submit" className={`${puce} border-[#111111]`}>
                OK
              </button>
            </form>
          ) : null}
          {/* Greg, 13 novembre 2026 : « Laisser à préciser », comme en saisie manuelle : la ligne dit ce qui reste à préciser. */}
          <button type="button" aria-label="Laisser à préciser" className={`${lien} flex flex-col items-start self-start text-left`} onClick={() => onCompris(laisserAPreciser(c, etape.index))}>
            <span>Laisser à préciser</span>
            <span className="text-[13px] font-normal">Ton négoce te le demandera.</span>
          </button>
        </>
      )}
    </div>
  );
}

/** « Ajouter » : photos (plusieurs), document ; les champs de fichier restent dans la page. */
function FeuilleAjouter({ liste, ids, onListe, onFermer }: { liste: boolean; ids: { photo: string; galerie: string; document: string }; onListe?: (() => void) | undefined; onFermer: () => void }) {
  useFermerAuRetour(true, onFermer);
  const option = "pressable flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-[#111111]/10 px-4 text-[17px] font-bold active:bg-black/5";
  return (
    <div className="fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div role="dialog" aria-modal="true" aria-label="Ajouter" onClick={(e) => e.stopPropagation()} className="flex w-full max-w-md flex-col gap-2 rounded-t-[28px] bg-surface p-4 pb-[max(env(safe-area-inset-bottom),16px)] text-[#111111] lg:rounded-[28px]">
        <span className="mx-auto mb-1 h-1.5 w-12 rounded-full bg-[#111111]/80" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-extrabold">Ajouter</h2>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {liste ? (
          <>
            <p className="text-[14px] text-[#111111]/70">Un document ou des photos ouvrent une nouvelle liste. Pour compléter celle-ci, écris ou dicte dans la conversation.</p>
            {onListe ? (
              <button type="button" onClick={onListe} className={option}>
                <ClipboardList size={22} aria-hidden="true" /> <span className="flex-1 text-left">Voir ma liste</span> <ChevronRight size={20} aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : (
          <>
            <label htmlFor={ids.photo} className={option} onClick={() => setTimeout(onFermer, 0)}>
              <Camera size={22} aria-hidden="true" /> <span className="flex-1">Photo de ton toit, de ton devis ou de tes notes</span> <ChevronRight size={20} aria-hidden="true" />
            </label>
            <label htmlFor={ids.galerie} className={option} onClick={() => setTimeout(onFermer, 0)}>
              <Images size={22} aria-hidden="true" /> <span className="flex-1">Choisir dans ma galerie</span> <ChevronRight size={20} aria-hidden="true" />
            </label>
            <label htmlFor={ids.document} className={option} onClick={() => setTimeout(onFermer, 0)}>
              <FileText size={22} aria-hidden="true" /> <span className="flex-1">Choisir un document</span> <ChevronRight size={20} aria-hidden="true" />
            </label>
            {/* Le catalogue n'est plus ici (Greg, 13 novembre 2026, « cœur métier » : « ne duplique pas le catalogue dans
                l'assistant […] le bouton doit rester dans le parcours manuel prévu ») : il s'ouvre par « Je saisis ma liste ». */}
            {/* Greg, 14 novembre 2026 : plus de bloc de compteurs ici ; les analyses restantes se disent au moment où une
                analyse va être utilisée (fenêtre « Analyser ce document ? »). La phrase et « Comment fonctionne l'analyse ? » restent. */}
            <InfoAnalyse />
          </>
        )}
        <p className="pt-1 text-center text-[14px] text-[#111111]/75">Tu peux aussi écrire directement dans la conversation.</p>
      </div>
    </div>
  );
}

/** Avant de consommer une analyse (Greg, 1er novembre 2026) : le type reconnu et son coût ; « Annuler » ne décompte rien. */
function ConfirmerAnalyse({ nature, nombre, onChanger, onAnnuler, onAnalyser }: { nature: "devis" | "liste"; nombre: number; onChanger: () => void; onAnnuler: () => void; onAnalyser: () => void }) {
  useFermerAuRetour(true, onAnnuler);
  const devis = nature === "devis";
  // Greg, 15 novembre 2026 : ni compteur ni barre. Seul un compte GRATUIT lit ici ce qui reste de ses analyses offertes,
  // au moment où l'une d'elles va servir ; un abonné n'a aucun nombre (`jauge` nulle).
  const [jauge, setJauge] = useState<{ restantes: number } | null>(null);
  useEffect(() => {
    let vivant = true;
    api<{ jauge?: { restantes: number } | null }>("/v1/ai-usage/jauge")
      .then((r) => (vivant ? setJauge(r.jauge ?? null) : undefined))
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, []);
  const restantes = jauge ? jauge.restantes : null;
  const cout = restantes !== null ? " Son analyse utilisera 1 de tes analyses offertes." : "";
  return (
    <div className="fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 p-4 lg:items-center" onClick={onAnnuler}>
      <div role="alertdialog" aria-modal="true" aria-label="Analyser ce document ?" onClick={(e) => e.stopPropagation()} className="flex w-full max-w-md flex-col gap-3 rounded-3xl bg-[var(--chat-carte)] p-5 pb-[max(env(safe-area-inset-bottom),20px)] text-[#111111]">
        <h2 className="text-[18px] font-extrabold">{nombre > 1 ? `Analyser ces ${nombre} photos ?` : "Analyser ce document ?"}</h2>
        <p className="text-[16px] leading-snug">
          {devis ? `${nombre > 1 ? "Ces photos semblent être un devis" : "Ce document semble être un devis"}.${cout}` : `${nombre > 1 ? "Ces photos semblent être une liste" : "Ce document semble être une liste"}.${cout}`}
        </p>
        {restantes !== null ? (
          <p role="status" className="-mt-1 text-[14px] text-[#111111]/70">
            {restantes > 0 ? `Il t'en reste ${restantes}.` : "Tu n'en as plus : note ta liste à la main, c'est gratuit, ou passe à Pro."}
          </p>
        ) : null}
        <button type="button" onClick={onChanger} className="min-h-11 self-start text-[14px] font-semibold underline underline-offset-4">
          {devis ? "C'est une liste ? L'analyser comme une liste" : "C'est un devis ? L'analyser comme un devis"}
        </button>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <button type="button" onClick={onAnnuler} className="pressable min-h-12 rounded-xl border border-[#111111]/20 px-3 text-[15px] font-semibold">
            Annuler
          </button>
          {/* Check UX, point 10 (Greg, 8 décembre 2026) : plus d'analyse offerte, « Analyser » devient « Passer en Pro », qui ouvre
              la même fenêtre Pro que partout (`OffrePro`, par l'événement de l'abonnement requis). */}
          {restantes === 0 ? (
            <button
              type="button"
              onClick={() => {
                onAnnuler();
                window.dispatchEvent(new CustomEvent(EVENEMENT_ABONNEMENT_REQUIS, { detail: { phrase: null } }));
              }}
              className="pressable min-h-12 rounded-xl px-3 text-[15px] font-bold"
              style={{ backgroundColor: COULEURS_CHAT.jaune }}
            >
              Passer en Pro
            </button>
          ) : (
            <button type="button" onClick={onAnalyser} className="pressable min-h-12 rounded-xl px-3 text-[15px] font-bold" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
              Analyser le document
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * « VU SUR TA PHOTO » (Greg, 21 décembre 2026) : ce que Mobiiz voit sur la photo du toit, une ligne par élément, cochée ; un
 * nombre (fenêtres de toit, chatières…) se corrige avec « − / + » ; une question sur ce que la photo ne montre pas (l'arrière
 * du toit), avec ses boutons. « C'est bon, on continue » : la phrase part au moteur, qui pose ensuite ses questions
 * (surface, format, crochets…). Jamais une surface ni une dimension tirée d'une photo.
 */
function CarteVuSurLaPhoto({ lignes, questions, envoye, occupe, onChanger, onContinuer }: { lignes: VuSurLaPhoto[]; questions: { texte: string; choix: string[] }[]; envoye: boolean; occupe: boolean; onChanger: (l: VuSurLaPhoto[]) => void; onContinuer: (reponses: string[], surface: string | null) => void }) {
  const [reponses, setReponses] = useState<(string | null)[]>(() => questions.map(() => null));
  // La surface ne se voit pas sur une photo : elle se dit, en boutons, ou tapée (« 80 », « 17 par 6 »). « Je ne sais pas » : le
  // moteur la demandera.
  const [surface, setSurface] = useState<string | null>(null);
  const [autreSurface, setAutreSurface] = useState(false);
  const [saisieSurface, setSaisieSurface] = useState("");
  const surfaceTapee = (() => {
    const deux = surfaceDeDeuxLongueurs(saisieSurface);
    if (deux !== null) return String(deux);
    const n = saisieSurface.replace(/\s/g, "").match(/\d+(?:[.,]\d+)?/)?.[0];
    return n ? n.replace(",", ".") : null;
  })();
  const couvertureVue = lignes.some((l) => l.garde && l.quantite === null && /couverture|toiture|ardoise|tuile|bac|zinc/i.test(l.libelle));
  const changer = (i: number, l: Partial<VuSurLaPhoto>) => onChanger(lignes.map((x, j) => (j === i ? { ...x, ...l } : x)));
  const pret = lignes.some((l) => l.garde) && reponses.every((r) => r !== null) && (!couvertureVue || surface !== null);
  return (
    <section aria-label="Vu sur ta photo" className="ml-10 flex flex-col gap-3 rounded-[22px] bg-[var(--chat-carte)] p-4 text-[#111111]">
      <p className="text-[18px] font-extrabold">Vu sur ta photo</p>
      <p className="text-[14px] text-[#111111]/70">Décoche ce qui ne va pas. La surface, dis-la-moi : une photo ne mesure rien.</p>
      <ul className="flex flex-col gap-2">
        {lignes.map((l, i) => (
          <li key={l.libelle} className="flex min-h-12 items-center gap-3">
            <label className="flex grow items-center gap-3 text-[16px] font-semibold">
              <input type="checkbox" checked={l.garde} disabled={envoye} onChange={() => changer(i, { garde: !l.garde })} className="size-6 accent-[#111111]" />
              <span className={l.garde ? "" : "line-through opacity-50"}>{l.libelle}</span>
            </label>
            {l.quantite !== null ? (
              <span className="flex items-center gap-1">
                <button type="button" disabled={envoye || Number(l.quantite) <= 1} aria-label={`Une de moins : ${l.libelle}`} onClick={() => changer(i, { quantite: String(Number(l.quantite) - 1) })} className="pressable flex size-11 items-center justify-center rounded-full border-2 border-[#111111]/20 text-[18px] font-bold disabled:opacity-40">
                  −
                </button>
                <span className="w-7 text-center text-[18px] font-extrabold tabular-nums" aria-label={`Nombre : ${l.libelle}`}>
                  {l.quantite}
                </span>
                <button type="button" disabled={envoye} aria-label={`Une de plus : ${l.libelle}`} onClick={() => changer(i, { quantite: String(Number(l.quantite) + 1) })} className="pressable flex size-11 items-center justify-center rounded-full border-2 border-[#111111]/20 text-[18px] font-bold disabled:opacity-40">
                  +
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {questions.map((q, i) => (
        <div key={q.texte} role="group" aria-label={q.texte} className="flex flex-col gap-2 rounded-[18px] bg-[#111111]/5 p-3">
          <p className="text-[16px] font-bold">{q.texte}</p>
          <div className="flex flex-wrap gap-2">
            {q.choix.map((c) => (
              <button key={c} type="button" disabled={envoye} aria-pressed={reponses[i] === c} onClick={() => setReponses((r) => r.map((x, j) => (j === i ? c : x)))} className={`pressable min-h-11 rounded-full border-2 px-4 text-[15px] font-bold ${reponses[i] === c ? "border-[#111111] bg-[#111111] text-white" : "border-[#111111]/25"}`}>
                {c}
              </button>
            ))}
          </div>
        </div>
      ))}
      {couvertureVue ? (
        <div role="group" aria-label="Surface du toit à refaire ?" className="flex flex-col gap-2 rounded-[18px] bg-[#111111]/5 p-3">
          <p className="text-[16px] font-bold">Surface du toit à refaire ?</p>
          <div className="flex flex-wrap gap-2">
            {["50", "80", "100", "150"].map((v) => (
              <button key={v} type="button" disabled={envoye} aria-pressed={surface === v && !autreSurface} onClick={() => { setAutreSurface(false); setSurface(v); }} className={`pressable min-h-11 rounded-full border-2 px-4 text-[15px] font-bold ${surface === v && !autreSurface ? "border-[#111111] bg-[#111111] text-white" : "border-[#111111]/25"}`}>
                {v} m²
              </button>
            ))}
            <button type="button" disabled={envoye} aria-pressed={autreSurface} onClick={() => { setAutreSurface(true); setSurface(surfaceTapee); }} className={`pressable min-h-11 rounded-full border-2 px-4 text-[15px] font-bold ${autreSurface ? "border-[#111111] bg-[#111111] text-white" : "border-[#111111]/25"}`}>
              Autre
            </button>
            <button type="button" disabled={envoye} aria-pressed={surface === "" && !autreSurface} onClick={() => { setAutreSurface(false); setSurface(""); }} className={`pressable min-h-11 rounded-full border-2 px-4 text-[15px] font-bold ${surface === "" && !autreSurface ? "border-[#111111] bg-[#111111] text-white" : "border-[#111111]/25"}`}>
              Je ne sais pas
            </button>
          </div>
          {autreSurface ? (
            <input
              aria-label="Surface du toit, en m²"
              inputMode="text"
              placeholder="Ex. : 85, ou 17 par 6"
              value={saisieSurface}
              disabled={envoye}
              onChange={(e) => {
                setSaisieSurface(e.target.value);
                const deux = surfaceDeDeuxLongueurs(e.target.value);
                const n = e.target.value.replace(/\s/g, "").match(/\d+(?:[.,]\d+)?/)?.[0];
                setSurface(deux !== null ? String(deux) : n ? n.replace(",", ".") : null);
              }}
              className="min-h-12 rounded-[14px] border-2 border-[#111111]/20 bg-white px-3 text-[16px]"
            />
          ) : null}
        </div>
      ) : null}
      {envoye ? (
        <p className="text-[15px] font-semibold text-[#111111]/70">C&apos;est parti : je prépare ta liste.</p>
      ) : (
        <button type="button" disabled={!pret || occupe} onClick={() => onContinuer(reponses.filter((r): r is string => r !== null), surface ? surface : null)} className="pressable min-h-12 rounded-full bg-[#FED206] px-5 text-[16px] font-extrabold text-[#111111] disabled:opacity-50">
          C&apos;est bon, on continue
        </button>
      )}
    </section>
  );
}

/**
 * Une création longue (dictée lue puis calculée) : une coupure ou un « encore en cours » ne vaut pas un échec. On redemande
 * avec la même clé (le serveur rend ce qu'il a créé, jamais un doublon), toutes les 3 s pendant 2 minutes au plus.
 */
export async function creerAvecLaMemeCle<T>(appel: () => Promise<T>, attente = 3000, essais = 40): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await appel();
    } catch (e) {
      if (!(e instanceof ApiError) || !e.retryable || n >= essais) throw e;
      await new Promise((ok) => setTimeout(ok, attente));
    }
  }
}

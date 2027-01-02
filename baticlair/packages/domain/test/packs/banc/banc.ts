import { createHash } from "node:crypto";
import {
  PACKS,
  PACKS_PROMPT,
  affinerLeRemplissage,
  appliquerLeTour,
  calculerLaListe,
  ficheVide,
  lireSansIa,
  messageDeRemplissage,
  ouvrageDuPack,
  remplirParLeCode,
  remplissageDeLIa,
  type FichePacks,
  type ListeDePacks,
  type Remplissage,
  type RemplissageIa,
  type TourDePack,
} from "../../../src/packs/index.js";

/**
 * LE BANC D'ESSAI DES PACKS MÉTIER (Greg, 24 décembre 2026). Un cas = un artisan simulé : ce qu'il dit de lui-même
 * (`tours`), ce qu'il répond quand Mobiiz lui pose une question (`reponses`, par ouvrage et par donnée), et la liste qu'un
 * négoce doit recevoir (`attendu`, écrite À LA MAIN par quelqu'un qui n'a pas lu le moteur). Deux notes sur 10 :
 * la JUSTESSE (chaque ligne attendue est là, à la bonne quantité, et aucune autre) et le GUIDAGE (pas de question sur ce
 * qui est déjà dit, pas de question en trop, jamais « je n'ai pas saisi », la conversation aboutit).
 */
export interface CasDeBanc {
  id: string;
  metiers: string[];
  /** presse | perdu | brouillon | document | negoce | multi */
  persona: string;
  titre: string;
  /** Ce que l'artisan dit de lui-même, dans l'ordre. Entre deux, il répond aux questions jusqu'à ce qu'il n'y en ait plus. */
  tours: { dit: string; document?: string }[];
  /**
   * Ses réponses aux questions : clé « ouvrage.donnee » (« gouttiere.longueur ») ; pour le 2e ouvrage du même type,
   * « gouttiere#2.longueur ». « ? » = « Je ne sais pas ». Une donnée absente d'ici = « Je ne sais pas » aussi, et le
   * guidage le compte comme une question inattendue.
   */
  reponses: Record<string, string>;
  /** À une valeur inhabituelle : « oui » (il garde) ou la valeur corrigée par donnée. Défaut : oui. */
  confirmations?: Record<string, string>;
  /** À une contradiction : la valeur qu'il garde, par clé « ouvrage.donnee ». */
  tranche?: Record<string, string>;
  /** La liste attendue, complète : désignation exacte et quantité commandable exacte (`null` = sans quantité, à préciser). */
  attendu: { designation: string; texte: string | null }[];
  /** Les données qu'il a dites dans ses phrases : les redemander est une faute de guidage. */
  jamaisDemander?: string[];
  /** Le nombre de questions qu'un bon vendeur de comptoir poserait au plus. */
  questionsMax: number;
}

export type Remplisseur = (fiche: FichePacks, message: string, document: string | null) => Promise<Remplissage | null> | Remplissage | null;

export interface PasDeBanc {
  qui: "artisan" | "mobiiz";
  texte: string;
  boutons?: string[];
  lecteur?: "bouton" | "ia" | "code";
}

export interface NoteDeBanc {
  id: string;
  metiers: string[];
  persona: string;
  justesse: number;
  guidage: number;
  fautes: string[];
  questions: number;
  appelsIa: number;
  fil: PasDeBanc[];
  liste: ListeDePacks;
}

/** La clé d'un appel de remplissage : la consigne et le message exact. Sert à rejouer une réponse enregistrée de l'IA. */
export function cleDeRejeu(fiche: FichePacks, message: string, document: string | null): string {
  return createHash("sha256").update(`${PACKS_PROMPT}\n${messageDeRemplissage(PACKS, fiche, message, document)}`).digest("hex").slice(0, 16);
}

/** Les réponses enregistrées de la vraie IA, rejouées sans rien dépenser. Une réponse absente : le code lit seul. */
export interface Enregistrement {
  /** Le modèle et la consigne qui ont répondu. */
  modele: string;
  prompt: string;
  appels: Record<string, RemplissageIa>;
  /** Le texte recopié par l'IA de chaque document du cas (par rang de tour). */
  documents: Record<string, string>;
}

export function rejeu(enregistrement: Enregistrement | null): Remplisseur {
  return (fiche, message, document) => {
    const e = enregistrement?.appels[cleDeRejeu(fiche, message, document)];
    return e ? remplissageDeLIa(e) : null;
  };
}

const TOURS_MAX = 60;

/** La lecture d'un document (photo, PDF) : rend le texte recopié par l'IA, ou null pour garder le texte du cas. */
export type LecteurDeDocument = (texte: string, rang: number) => Promise<string | null> | string | null;

export async function jouerLeCas(cas: CasDeBanc, remplir: Remplisseur, lire?: LecteurDeDocument): Promise<NoteDeBanc> {
  let fiche = ficheVide();
  let tour: TourDePack = { fiche, reponse: "", question: null, liste: calculerLaListe(PACKS, fiche), refus: [] };
  const fil: PasDeBanc[] = [];
  const fautesGuidage: string[] = [];
  let questions = 0;
  let appelsIa = 0;
  let pasSaisi = 0;
  let boucle = false;
  const posees = new Map<string, number>();

  const envoyer = async (message: string, document: string | null = null): Promise<void> => {
    fil.push({ qui: "artisan", texte: document ? `${message}\n[document]\n${document}` : message });
    const direct = document ? null : lireSansIa(PACKS, fiche, message);
    let lecteur: PasDeBanc["lecteur"] = "bouton";
    let r = direct;
    if (!r) {
      const parIa = await remplir(fiche, message, document);
      if (parIa) {
        appelsIa++;
        lecteur = "ia";
        r = affinerLeRemplissage(PACKS, fiche, document ? `${message}\n${document}` : message, parIa);
      } else {
        lecteur = "code";
        r = remplirParLeCode(PACKS, fiche, document ? `${message}\n${document}` : message);
      }
    }
    tour = appliquerLeTour(PACKS, fiche, message, r, document);
    fiche = tour.fiche;
    if (/Je n'ai pas saisi/.test(tour.reponse)) pasSaisi++;
    fil.push({ qui: "mobiiz", texte: tour.reponse, ...(tour.question ? { boutons: tour.question.boutons } : {}), lecteur });
  };

  /** La clé « ouvrage.donnee » (ou « ouvrage#2.donnee ») de la question en attente. */
  const cleDeLAttente = (n: number, cle: string): string => {
    const o = fiche.ouvrages.find((x) => x.n === n)!;
    const rang = fiche.ouvrages.filter((x) => x.pack === o.pack && x.ouvrage === o.ouvrage && x.n <= n).length;
    return `${o.ouvrage}${rang > 1 ? `#${rang}` : ""}.${cle}`;
  };

  let dernierTour = false;
  const repondre = async (): Promise<void> => {
    let gardeFou = 0;
    while (fiche.attente && gardeFou++ < TOURS_MAX) {
      const a = fiche.attente;
      if (a.genre === "travaux") return; // Il n'a rien dit de compris : la suite de ses phrases, ou la fin.
      const cle = cleDeLAttente(a.n, a.cle);
      const vue = `${a.genre}:${cle}`;
      posees.set(vue, (posees.get(vue) ?? 0) + 1);
      if ((posees.get(vue) ?? 0) > 2) {
        boucle = true;
        return;
      }
      if (a.genre === "confirmer") {
        const c = cas.confirmations?.[cle] ?? "oui";
        await envoyer(c === "oui" ? "Oui, je garde" : c);
        continue;
      }
      if (a.genre === "contradiction") {
        const garde = cas.tranche?.[cle];
        if (garde === undefined) fautesGuidage.push(`contradiction inattendue sur ${cle}`);
        await envoyer(garde ?? tour.question!.boutons[0]!);
        continue;
      }
      // Une donnée qu'il s'apprête à donner (phrase ou document à venir) et qu'on lui demande avant : pas une question en trop.
      if (!(cas.jamaisDemander?.includes(cle) && cas.reponses[cle] !== undefined && !dernierTour)) questions++;
      // « Déjà dit » se juge quand il l'a dit : une donnée qu'il ne donne que dans une phrase ou un document à venir (il a
      // une réponse prête pour elle) peut se demander avant.
      if ((posees.get(vue) ?? 0) === 1 && cas.jamaisDemander?.includes(cle) && (dernierTour || cas.reponses[cle] === undefined)) fautesGuidage.push(`redemande ${cle}, déjà dit`);
      if ((posees.get(vue) ?? 0) === 2) fautesGuidage.push(`repose ${cle}`);
      const rep = cas.reponses[cle];
      if (rep === undefined && !cas.jamaisDemander?.includes(cle)) fautesGuidage.push(`question inattendue : ${cle}`);
      await envoyer(rep === undefined || rep === "?" ? "Je ne sais pas" : rep);
    }
    if (gardeFou >= TOURS_MAX) boucle = true;
  };

  for (const [i, t] of cas.tours.entries()) {
    dernierTour = i === cas.tours.length - 1;
    const document = t.document ? ((await lire?.(t.document, i)) ?? t.document) : null;
    await envoyer(t.dit, document);
    await repondre();
  }

  // LA JUSTESSE : la liste entière, ligne à ligne.
  const fautes: string[] = [];
  const recues = tour.liste.lignes.map((l) => ({ designation: l.designation, texte: l.quantite === null ? null : l.texte, prise: false }));
  for (const a of cas.attendu) {
    const r = recues.find((x) => !x.prise && x.designation === a.designation);
    if (!r) {
      fautes.push(`ligne manquante : ${a.designation} · ${a.texte ?? "à préciser"}`);
      continue;
    }
    r.prise = true;
    if (r.texte !== a.texte) fautes.push(`ligne fausse : ${a.designation} · reçu ${r.texte ?? "à préciser"}, attendu ${a.texte ?? "à préciser"}`);
  }
  for (const r of recues.filter((x) => !x.prise)) fautes.push(`ligne en trop : ${r.designation} · ${r.texte ?? "à préciser"}`);
  if (tour.liste.enAttente.length > 0) fautes.push(`ouvrage resté sans réponse : ${tour.liste.enAttente.map((e) => e.libelle).join(", ")}`);
  const justesse = Math.max(0, 10 - 3 * fautes.length);

  // LE GUIDAGE.
  if (boucle) fautesGuidage.push("la conversation tourne en rond");
  if (fiche.attente?.genre === "travaux" && cas.attendu.length > 0) fautesGuidage.push("rien de compris à la fin");
  if (pasSaisi > 0) fautesGuidage.push(`« Je n'ai pas saisi » ${pasSaisi} fois`);
  if (questions > cas.questionsMax) fautesGuidage.push(`${questions} questions, ${cas.questionsMax} au plus attendues`);
  for (const p of fil) if (p.qui === "mobiiz" && p.texte.length > 400) fautesGuidage.push("réponse trop longue");
  const cout = (f: string): number => (/tourne en rond|rien de compris/.test(f) ? 5 : /redemande|repose/.test(f) ? 2 : 1);
  const guidage = Math.max(0, 10 - fautesGuidage.reduce((s, f) => s + cout(f), 0));

  return { id: cas.id, metiers: cas.metiers, persona: cas.persona, justesse, guidage, fautes: [...fautes, ...fautesGuidage.map((f) => `guidage : ${f}`)], questions, appelsIa, fil, liste: tour.liste };
}

/** Un cas mal écrit (ouvrage ou donnée inconnus des packs) est une faute du cas, pas du moteur : on la dit tout de suite. */
export function fautesDuCas(cas: CasDeBanc): string[] {
  const fautes: string[] = [];
  const cles = [...Object.keys(cas.reponses), ...(cas.jamaisDemander ?? []), ...Object.keys(cas.tranche ?? {}), ...Object.keys(cas.confirmations ?? {})];
  for (const c of cles) {
    const [ouvrage, donnee] = c.replace(/#\d+/, "").split(".");
    const def = PACKS.flatMap((p) => (cas.metiers.includes(p.id) ? [ouvrageDuPack(PACKS, p.id, ouvrage ?? "")] : [])).find(Boolean);
    if (!def) fautes.push(`ouvrage inconnu : ${c}`);
    else if (!def.champs.some((x) => x.cle === donnee)) fautes.push(`donnée inconnue : ${c}`);
  }
  if (cas.tours.length === 0) fautes.push("aucun tour");
  return fautes;
}

export function filLisible(n: NoteDeBanc): string {
  return n.fil.map((p) => (p.qui === "artisan" ? `ARTISAN : ${p.texte}` : `MOBIIZ${p.lecteur ? ` (${p.lecteur})` : ""} : ${p.texte}${p.boutons?.length ? `\n         [${p.boutons.join("] [")}]` : ""}`)).join("\n");
}

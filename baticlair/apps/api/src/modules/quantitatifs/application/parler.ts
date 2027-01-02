import type { ChantierDeLIa } from "../../ai-usage/index.js";
import {
  appliquerALaFiche,
  demandeUnControle,
  PHRASE_SANS_CONTROLE,
  appliquerLesGestes,
  boutonDuNombre,
  consigneDuCerveau,
  DOUTE_EN_ATTENTE,
  douteEnAttente,
  dossierDuTour,
  ETAPE_OUBLIS,
  LecteurDuFlux,
  LISTE_SORTIE,
  oubliesParLeTour,
  phraseDesAjouts,
  phraseIaIndisponible,
  phrasePermise,
  poserLaQuestion,
  premiereQuestion,
  prochaineQuestion,
  questionEnCours,
  reponseDuDebutant,
  refermer,
  reponseSansModele,
  sansInventionDeTranscription,
  tableauDuChantier,
  validerModifications,
  vueDeLaFiche,
  type calculerLaFiche,
  type FicheDeChantier,
  type Geste,
  type LigneDuTableau,
  type MessageDeLaConversation,
  type Modification,
  type QuestionDeMobiiz,
  type Referential,
} from "@baticlair/domain";
import type { ConversationIa } from "../../interpretation/index.js";

/** Ce que l'écran et la voix reçoivent, dans l'ordre, au fil de l'eau. */
export type EvenementDeConversation =
  /** Une phrase à dire et à écrire. */
  | { type: "dit"; texte: string; /** Le son de cette phrase suit (`son`) : le téléphone n'a pas à le demander. */ son?: string }
  /** Un morceau de voix (PCM 24 kHz, base 64) ; `fin` : c'était le dernier. */
  | { type: "son"; cle: string; pcm?: string; fin?: true }
  /** Un article vient d'être dit : sa ligne apparaît tout de suite, avant même le calcul. */
  | { type: "ligne"; texte: string }
  /** Le tableau recalculé, et la question suivante s'il y en a une. */
  | { type: "tableau"; lignes: LigneDuTableau[]; question: QuestionDeMobiiz | null; fini: boolean }
  | { type: "fin"; quantitatif: unknown }
  | { type: "erreur"; raison: string; phrase: string };

export interface TourDemande {
  ref: Referential;
  fiche: FicheDeChantier;
  calculer: (f: FicheDeChantier) => ReturnType<typeof calculerLaFiche>;
  messages: readonly MessageDeLaConversation[];
  /** Ses mots, ou une réponse touchée (un bouton, une case du tableau). */
  phrase: string;
  touche?: { cle: string; valeur: string | null } | undefined;
  /** Rien n'est dit encore : Mobiiz ouvre la conversation sur un document lu (sa phrase d'accueil, puis la première question). */
  accueil?: string | undefined;
  qui: { companyId: string; userId: string | null; chantier?: ChantierDeLIa };
  /** Les droits, demandés pendant que la fiche se lisait (vitesse, 27 décembre 2026) ; sinon relus ici. */
  droits?: ReturnType<ConversationIa["pourquoiPas"]>;
}

export interface TourFait {
  fiche: FicheDeChantier;
  /** Ce que Mobiiz a dit, la question suivante comprise. */
  message: string;
  question: QuestionDeMobiiz | null;
  fini: boolean;
  gestes: Geste[];
  refus: string[];
  modele: string | null;
  microUsd: number | null;
  premierMs: number | null;
  dureeMs: number;
}

/** Un appel, plus une correction silencieuse quand quelque chose de dit manque encore. */
const COMBIEN = 2;

const appliquerLeBouton = (ref: Referential, fiche: FicheDeChantier, ecran: ReturnType<typeof calculerLaFiche>, modifications: readonly Modification[]): FicheDeChantier => appliquerALaFiche(ref, fiche, validerModifications(ref, vueDeLaFiche(ref, fiche, ecran), modifications).valides);

/**
 * UN TOUR DE CONVERSATION (Greg, 27 décembre 2026), le même pour la voix, le clavier, un bouton, une photo ou un devis :
 * le code répond seul à ce qu'il comprend sans hésiter (un bouton, « je sais pas », « sors-moi la liste ») ; sinon le cerveau parle
 * et remplit, en un appel. Le code vérifie, le moteur calcule, et la question suivante est posée une seule fois.
 * Rien n'est enregistré ici : la fiche rendue l'est par l'appelant.
 */
export async function unTourDeConversation(ia: ConversationIa, demande: TourDemande, emettre: (e: EvenementDeConversation) => void): Promise<TourFait> {
  const debut = Date.now();
  // CE QUE LA TRANSCRIPTION INVENTE (« Sous-titres réalisés par la communauté d'Amara.org », « Merci d'avoir regardé cette vidéo ») n'a
  // été dit par personne : retiré avant tout. Une phrase qui n'était que cela ne coûte aucun appel et ne touche à rien.
  const entendu = sansInventionDeTranscription(demande.phrase);
  const d: TourDemande = entendu === demande.phrase ? demande : { ...demande, phrase: entendu };
  if (demande.phrase.trim() && !entendu && !d.touche && d.accueil === undefined) {
    const message = "Je t'écoute.";
    emettre({ type: "dit", texte: message });
    emettre({ type: "tableau", lignes: d.fiche.lecture.lignes.length ? tableauDuChantier(d.ref, d.fiche, d.calculer(d.fiche)) : [], question: null, fini: false });
    return { fiche: d.fiche, message, question: null, fini: false, gestes: [], refus: [], modele: null, microUsd: null, premierMs: null, dureeMs: Date.now() - debut };
  }
  const { ref, calculer } = d;
  let ecran = calculer(d.fiche);
  const depart = ecran;
  const enCours = questionEnCours(d.fiche.donnees);
  const doute = douteEnAttente(d.fiche);
  const dit = [...d.messages.filter((m) => m.de === "artisan").map((m) => m.texte), d.phrase, d.touche?.valeur ?? "", enCours?.texte ?? "", doute?.question ?? "", ...d.fiche.lecture.lignes.map((l) => `${l.designation} ${l.quantite ?? ""}`)].join(" \n ");
  const phrases: string[] = [];
  const dire = (texte: string) => {
    if (!texte) return;
    phrases.push(texte);
    emettre({ type: "dit", texte });
  };
  const gestes: Geste[] = [];
  let refus: string[] = [];
  let fiche = d.fiche;
  let modele: string | null = null;
  let microUsd: number | null = null;
  let premierMs: number | null = null;
  let sortie = false;
  let question: QuestionDeMobiiz | null = null;

  // LE CERVEAU REMPLIT LA FICHE, IL N'ÉCRIT PLUS DE LIGNES (Greg, 28 décembre 2026) : du vrai cerveau du couvreur, seuls les gestes
  // structurés (`pose`, `chantier`) entrent ; une ligne libre est refusée et il la refait. Le double des tests garde ses lignes.
  const appliquer = (g: readonly Geste[], e: typeof ecran, duCerveau = false) => {
    const r = appliquerLesGestes(ref, fiche, g, { dit, calculer, ecran: e, phrase: d.phrase, ...(duCerveau && ref.trade === "roofing" && modele !== null && modele !== "fake-conversation" ? { structure: true } : {}) });
    fiche = r.fiche;
    sortie ||= r.sortie;
    refus = r.refus;
    ecran = calculer(fiche);
    return r;
  };

  // UN DOUTE SE POSE UNE FOIS : sa réponse l'efface, comprise ou non. Un bouton du code vaut ses modifications ; un « oui » ou un
  // « non » dit désigne le bouton qui commence ainsi ; le reste part au cerveau, qui lit la question et la réponse.
  const reponse = (d.touche?.valeur ?? d.phrase).trim().toLowerCase();
  const ouiNon = /^(?:oui|ouais|ok|vas[- ]y|d'accord|carrément)(?![\p{L}])/u.test(reponse) ? "oui" : /^(?:non|nan|pas besoin)(?![\p{L}])/u.test(reponse) ? "non" : null;
  const bouton = doute?.boutons.find((b) => b.label.toLowerCase() === reponse) ?? (ouiNon && reponse.split(/\s+/).length <= 4 ? doute?.boutons.find((b) => b.label.toLowerCase().startsWith(ouiNon)) : undefined) ?? (doute ? boutonDuNombre(doute.boutons, reponse) : undefined);
  const parLeCode = doute !== null && doute.boutons.some((b) => b.modifications.length > 0);
  if (doute) {
    const donnees = { ...fiche.donnees };
    delete donnees[DOUTE_EN_ATTENTE];
    fiche = { ...fiche, donnees };
  }
  // LE DÉBUTANT (Greg, 1er janvier 2027) : la fiche est vide, la question « en quoi est ton toit ? » a ses réponses toutes prêtes.
  const debutant = ref.trade === "roofing" && d.fiche.lecture.lignes.length === 0 && d.accueil === undefined ? reponseDuDebutant(d.messages, d.phrase, d.touche) : null;
  const direct: Geste[] | null = debutant ? ("gestes" in debutant ? debutant.gestes : []) : d.touche && d.touche.cle !== "doute" ? gestesDuToucher(d.touche, enCours) : doute ? null : reponseSansModele(enCours, d.phrase);
  if (d.accueil !== undefined) dire(d.accueil);
  else if (bouton && parLeCode) {
    if (bouton.modifications.length) fiche = appliquerLeBouton(ref, fiche, ecran, bouton.modifications);
    ecran = calculer(fiche);
    dire(bouton.modifications.length ? (phraseDesAjouts(depart.purchase, ecran.purchase) ?? "C'est fait.") : "Ok, on n'y touche pas.");
  } else if (direct) {
    gestes.push(...direct);
    appliquer(direct, ecran);
    const ajoute = direct.some((g) => g.g === "suggestions" && g.prend.length > 0);
    if (direct.length > 0 && direct.every((g) => g.g === "laisse")) dire("Ok, on passe.");
    if (ajoute) dire(phraseDesAjouts(depart.purchase, ecran.purchase) ?? "C'est ajouté.");
    if (debutant) {
      if ("dire" in debutant) dire(debutant.dire);
      else if ("question" in debutant) question = debutant.question;
    }
  } else {
    const cause = await (d.droits ?? ia.pourquoiPas(d.qui));
    if (cause) {
      const phrase = phraseIaIndisponible(cause);
      emettre({ type: "erreur", raison: cause, phrase });
      return { fiche: d.fiche, message: phrase, question: enCours, fini: false, gestes, refus, modele, microUsd, premierMs, dureeMs: Date.now() - debut };
    }
    const entendre = (parler: boolean) => {
      const recus: Geste[] = [];
      const lecteur = new LecteurDuFlux(
        (p) => {
          if (parler && phrasePermise(p) && !/\?\s*$/.test(p.replace(/c['’ ]est à moi que tu parles \?/i, ""))) dire(p);
        },
        (g) => {
          recus.push(g);
          if (g.g === "ajoute") emettre({ type: "ligne", texte: g.ligne });
        },
      );
      return { recus, lecteur };
    };
    for (let essai = 0; essai < COMBIEN; essai += 1) {
      const { recus, lecteur } = entendre(essai === 0);
      const r = await ia.repondre(d.qui, { systeme: consigneDuCerveau(ref.trade), message: dossierDuTour(ref, essai === 0 && doute ? { ...fiche, donnees: { ...fiche.donnees, [DOUTE_EN_ATTENTE]: d.fiche.donnees[DOUTE_EN_ATTENTE]! } } : fiche, ecran, d.messages, d.phrase, refus), phrase: d.phrase, contexte: { ref, vue: vueDeLaFiche(ref, fiche, ecran) } }, (t) => lecteur.recevoir(t));
      lecteur.finir();
      modele = r?.model ?? modele;
      microUsd = (microUsd ?? 0) + (r?.microUsd ?? 0);
      premierMs ??= r?.premierMs ?? null;
      if (!r || (r.status !== "success" && recus.length === 0 && phrases.length === 0)) {
        if (essai > 0) break;
        // LE CRÉDIT VIENT DE SE VIDER (Greg, 27 décembre 2026) : la même phrase claire que si on le savait déjà, jamais « redis-le-moi » sans fin.
        const vide = (await ia.pourquoiPas(d.qui)) === "credit";
        const phrase = vide ? phraseIaIndisponible("credit") : "Je n'ai pas eu de réponse. Redis-le-moi, rien n'est perdu.";
        emettre({ type: "erreur", raison: vide ? "credit" : (r?.status ?? "panne"), phrase });
        return { fiche: d.fiche, message: phrase, question: enCours, fini: false, gestes, refus, modele, microUsd, premierMs, dureeMs: Date.now() - debut };
      }
      gestes.push(...recus);
      const fait = recus.length > 0 ? appliquer(recus, ecran, true) : null;
      if (fait === null) refus = [];
      if (fait?.doute) break;
      // RIEN DE DIT NE SE PERD : ce que le code n'a pas pris, et les articles nommés qui ne sont nulle part, une fois, sans parler.
      const oublies = essai === 0 ? oubliesParLeTour(d.phrase, ecran, vueDeLaFiche(ref, fiche, ecran)) : [];
      refus = [...refus, ...oublies.map((o) => `il a dit « ${o} » et ce n'est noté nulle part`)];
      if (refus.length === 0) break;
    }
  }

  // « Si la pente pose problème, tu me le dis » : une phrase, une fois ; la liste sort quand même (examen final, 27 décembre 2026).
  if (demandeUnControle(d.phrase) && !d.messages.some((m) => m.de === "mobiiz" && m.texte.includes(PHRASE_SANS_CONTROLE))) dire(PHRASE_SANS_CONTROLE);

  // LA QUESTION SUIVANTE, choisie par le code : jamais deux fois la même.
  const douteApres = douteEnAttente(fiche);
  let fini = false;
  if (douteApres) {
    // Un conflit avec le devis né de ce tour : rien n'est encore changé, « Ok, je passe la gouttière à 30 m » ne se dit pas avant sa question.
    if ((douteApres as { dit?: boolean }).dit === true && d.fiche.donnees[DOUTE_EN_ATTENTE] === undefined) phrases.length = 0;
    question = { cle: "doute", texte: douteApres.question, boutons: douteApres.boutons.map((b) => ({ label: b.label, valeur: b.label })), unite: null, libre: true };
  } else if (fiche.lecture.lignes.length === 0 && ref.trade === "roofing") {
    // « Je dois refaire un toit », et rien d'autre : UNE question, des réponses toutes prêtes ; jamais deux fois.
    question ??= debutant || d.accueil !== undefined ? null : premiereQuestion(d.messages, d.phrase);
  } else {
    question = prochaineQuestion(ref, fiche, ecran, calculer);
    if (!question && fiche.lecture.lignes.length > 0) {
      fiche = refermer(ref, fiche, ecran);
      ecran = calculer(fiche);
      fini = true;
    }
    fiche = poserLaQuestion(fiche, question);
  }
  const deja = d.fiche.donnees[LISTE_SORTIE] !== undefined || enCours === null;
  if (question) dire(question.texte);
  // « Ok, voilà ta liste. Voilà ta liste. » (banc vocal, 1er janvier 2027) : ce que le cerveau vient de dire ne se redit pas.
  else if (fini && (sortie || !deja || enCours?.cle === ETAPE_OUBLIS) && !phrases.some((p) => /voil[àa] ta liste/i.test(p))) dire("Voilà ta liste.");
  else if (phrases.length === 0) dire(fiche.lecture.lignes.length > 0 ? "C'est noté." : "Raconte-moi ton chantier : le toit, sa surface, ce que tu poses.");
  emettre({ type: "tableau", lignes: tableauDuChantier(ref, fiche, ecran), question, fini });
  return { fiche, message: phrases.join(" "), question, fini, gestes, refus, modele, microUsd, premierMs, dureeMs: Date.now() - debut };
}

function gestesDuToucher(t: { cle: string; valeur: string | null }, enCours: QuestionDeMobiiz | null): Geste[] {
  if (t.cle === ETAPE_OUBLIS) return [{ g: "suggestions", prend: t.valeur === "tout" ? ["*"] : t.valeur && t.valeur !== "rien" ? t.valeur.split(",") : [], laisse: t.valeur === "tout" ? [] : ["*"] }];
  // Une case du tableau corrigée du doigt : la quantité d'un article, ou la ligne retirée.
  if (t.cle.startsWith("quantite:") && t.valeur) {
    const m = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(t.valeur.trim());
    return m ? [{ g: "quantite", id: t.cle.slice(9), quantite: m[1]!, unite: m[2] || null } as Geste] : [];
  }
  if (t.cle.startsWith("retire:")) return [{ g: "retire", id: t.cle.slice(7) }];
  if (t.cle === "liste") return [{ g: "liste" }];
  if (t.valeur === null) return [{ g: "laisse", cle: t.cle }];
  if (t.cle.startsWith("mesure:")) return [{ g: "change", id: t.cle.slice(7), quantite: t.valeur, unite: enCours?.unite ?? "m²" }];
  return [{ g: "donnee", cle: t.cle, valeur: t.valeur }];
}

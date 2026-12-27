"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LigneDuTableau, QuestionDeMobiiz } from "@baticlair/domain";
import { api, ApiError, getActiveCompanyId, type Quantitatif } from "@/lib/api";
import type { MessageDuChantier } from "@/lib/discussion-chantier";
import { sonAnnonce, sonRecu, voixSonore } from "@/lib/lecteur-voix";

/**
 * LA CONVERSATION D'UN CHANTIER (Greg, 27 décembre 2026 : « le tableau se remplit sous ses yeux »). UN SEUL CHEMIN pour la voix,
 * le clavier, un bouton, une case du tableau ou un document : `POST /v1/quantitatifs/parler`, lu au fil de l'eau. Le serveur garde
 * tout (messages, chantier, question) : l'écran ne fait que montrer. RÈGLE CHANGÉE : avant, quatre écrans avaient chacun leur
 * conversation, leurs questions et leur façon de répondre.
 */
export type LigneAffichee = LigneDuTableau & { /** Elle vient d'apparaître ou de se remplir : elle s'allume un instant. */ neuve?: "ajoutee" | "remplie" };
export type Bulle = { id: string; de: "artisan" | "mobiiz"; texte: string; piece?: string };
export type Parole = { texte: string; canal?: "voix" | "texte"; touche?: { cle: string; valeur: string | null }; ouvre?: boolean };

type Evenement =
  | { type: "dit"; texte: string; son?: string }
  | { type: "son"; cle: string; pcm?: string; fin?: true }
  | { type: "ligne"; texte: string }
  | { type: "tableau"; lignes: LigneDuTableau[]; question: QuestionDeMobiiz | null; fini: boolean }
  | { type: "fin"; quantitatif: Quantitatif }
  | { type: "erreur"; raison: string; phrase: string };

const memeNom = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 3)[0] ?? t;

/** Ce qui change d'un tableau à l'autre : les lignes neuves, et celles dont une case vient de se remplir. */
export function marquerLesNouveautes(avant: readonly LigneDuTableau[], apres: readonly LigneDuTableau[]): LigneAffichee[] {
  const vues = new Map(avant.map((l) => [l.id, l]));
  return apres.map((l) => {
    const v = vues.get(l.id);
    if (!v) return { ...l, neuve: "ajoutee" as const };
    return v.quantite !== l.quantite || v.nom !== l.nom || (v.etat !== l.etat && l.etat === "remplie") ? { ...l, neuve: "remplie" as const } : l;
  });
}

/** Le petit mot du téléphone : « Ligne ajoutée : gouttière zinc dév. 25 ». */
export function motDuTableau(lignes: readonly LigneAffichee[]): string | null {
  const ajoutees = lignes.filter((l) => l.neuve === "ajoutee");
  const remplies = lignes.filter((l) => l.neuve === "remplie");
  if (ajoutees.length === 1) return `Ligne ajoutée : ${ajoutees[0]!.nom}`;
  if (ajoutees.length > 1) return `${ajoutees.length} lignes ajoutées`;
  if (remplies.length === 1) return `${remplies[0]!.nom} : ${remplies[0]!.quantite ?? "à préciser"}`;
  return remplies.length > 1 ? `${remplies.length} lignes mises à jour` : null;
}

export function useConversation(depart: { quantitatifId?: string | null; projetId?: string | null; surChantier?: (q: Quantitatif) => void }) {
  const [id, setId] = useState(depart.quantitatifId ?? null);
  const [bulles, setBulles] = useState<Bulle[]>([]);
  const [lignes, setLignes] = useState<LigneAffichee[]>([]);
  const [question, setQuestion] = useState<QuestionDeMobiiz | null>(null);
  const [fini, setFini] = useState(false);
  const [reflechit, setReflechit] = useState(false);
  /** L'IA n'est pas là (limite du mois, panne) : la phrase est dite, la saisie à la main se propose. */
  const [sansIa, setSansIa] = useState<string | null>(null);
  const [mot, setMot] = useState<{ cle: number; texte: string } | null>(null);
  const [chargee, setChargee] = useState(!depart.quantitatifId);
  const etat = useRef({ id, lignes, bulles });
  useEffect(() => {
    etat.current = { id, lignes, bulles };
  });
  const surChantier = useRef(depart.surChantier);
  useEffect(() => {
    surChantier.current = depart.surChantier;
  });
  const file = useRef<Promise<void>>(Promise.resolve());
  const compteur = useRef(0);
  const cle = () => `b${(compteur.current += 1)}`;

  const poser = useCallback((t: { lignes: LigneDuTableau[]; question: QuestionDeMobiiz | null; fini: boolean }) => {
    const avant = etat.current.lignes.filter((l) => !l.id.startsWith("vient:"));
    const marquees = marquerLesNouveautes(avant, t.lignes);
    etat.current.lignes = marquees;
    setLignes(marquees);
    setQuestion(t.question);
    setFini(t.fini);
    const texte = motDuTableau(marquees);
    if (texte) setMot({ cle: Date.now(), texte });
  }, []);

  /** Une phrase, un bouton, une case : dans l'ordre, une à la fois. `surDit` : chaque phrase de Mobiiz, dès qu'elle arrive (la voix la lit). */
  const parler = useCallback(
    (p: Parole, surDit?: (phrase: string) => void): Promise<void> => {
      if (p.texte) setBulles((b) => [...b, { id: cle(), de: "artisan", texte: p.texte }]);
      const tour = async () => {
        setReflechit(true);
        setSansIa(null);
        setQuestion(null);
        const sienne = cle();
        let dit = "";
        const dire = (t: string) => {
          dit = dit ? `${dit} ${t}` : t;
          setReflechit(false);
          setBulles((b) => (b.some((x) => x.id === sienne) ? b.map((x) => (x.id === sienne ? { ...x, texte: dit } : x)) : [...b, { id: sienne, de: "mobiiz", texte: dit }]));
          surDit?.(t);
        };
        try {
          const fil = etat.current.bulles.filter((b) => b.texte !== p.texte).slice(-40).map((b) => ({ de: b.de, texte: b.texte }));
          const r = await fetch("/v1/quantitatifs/parler", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json", ...(getActiveCompanyId() ? { "x-company-id": getActiveCompanyId()! } : {}) },
            body: JSON.stringify({ ...(etat.current.id ? { id: etat.current.id } : { fil, ...(depart.projetId ? { projetId: depart.projetId } : {}) }), texte: p.texte, canal: p.canal ?? "texte", ...(p.canal === "voix" && voixSonore() ? { sonore: true } : {}), ...(p.touche ? { touche: p.touche } : {}), ...(p.ouvre ? { ouvre: true } : {}) }),
          });
          if (!r.ok || !r.body) {
            const e = (await r.json().catch(() => null)) as { error?: { code?: string; details?: { phrase?: string } } } | null;
            dire(e?.error?.details?.phrase ?? (r.status === 429 ? "Doucement, laisse-moi une seconde. Redis-le-moi." : "Je n'ai pas pu t'entendre. Redis-le-moi, rien n'est perdu."));
            return;
          }
          const lecteur = r.body.getReader();
          const texteur = new TextDecoder();
          let reste = "";
          const recevoir = (e: Evenement) => {
            if (e.type === "son") sonRecu(e.cle, e.pcm, e.fin === true);
            else if (e.type === "dit") {
              if (e.son) sonAnnonce(e.son);
              dire(e.texte);
            }
            else if (e.type === "ligne") {
              // Dès qu'il est dit, l'article a sa ligne ; le calcul la remplit un instant après.
              if (etat.current.lignes.some((l) => memeNom(l.nom) === memeNom(e.texte))) return;
              const l: LigneAffichee = { id: `vient:${e.texte}`, nom: e.texte.replace(/,\s*\d[^,]*$/, ""), quantite: null, etat: "a_completer", manque: null, cle: null, infos: [], neuve: "ajoutee" };
              etat.current.lignes = [...etat.current.lignes, l];
              setLignes(etat.current.lignes);
            } else if (e.type === "tableau") poser(e);
            else if (e.type === "erreur") {
              setSansIa(e.raison);
              dire(e.phrase);
            }
            else if (e.type === "fin") {
              enregistre();
              const nouveau = etat.current.id !== e.quantitatif.id;
              etat.current.id = e.quantitatif.id;
              setId(e.quantitatif.id);
              if (nouveau || e.quantitatif.phase) surChantier.current?.(e.quantitatif);
            }
          };
          let enregistre = () => {};
          const range = new Promise<void>((ok) => (enregistre = ok));
          const lire = async () => {
            for (;;) {
              const { value, done } = await lecteur.read();
              reste += texteur.decode(value, { stream: !done });
              for (let i = reste.indexOf("\n"); i >= 0; i = reste.indexOf("\n")) {
                const l = reste.slice(0, i).trim();
                reste = reste.slice(i + 1);
                if (l) recevoir(JSON.parse(l) as Evenement);
              }
              if (done) return;
            }
          };
          const lecture = lire();
          lecture.catch(() => undefined);
          // Le chantier est rangé : la phrase suivante peut partir, la fin du son arrive derrière.
          await Promise.race([lecture, range]);
        } catch {
          dire("Le réseau a coupé. Redis-le-moi, rien n'est perdu.");
        } finally {
          setReflechit(false);
        }
      };
      const suite = file.current.then(tour, tour);
      file.current = suite;
      return suite;
    },
    [depart.projetId, poser],
  );

  /** Reprendre là où il en était : tout vient du serveur. */
  const reprendre = useCallback(
    async (quantitatifId: string) => {
      const c = await api<{ etat: "lecture" | "prete"; messages: MessageDuChantier[]; tableau: LigneDuTableau[]; question: QuestionDeMobiiz | null; fini: boolean }>(`/v1/quantitatifs/${quantitatifId}/conversation`);
      if (c.etat !== "prete") return c.etat;
      etat.current = { id: quantitatifId, lignes: c.tableau, bulles: c.messages.map((m) => ({ id: m.id, de: m.de, texte: m.texte, ...(m.piece ? { piece: m.piece.nom } : {}) })) };
      setId(quantitatifId);
      setBulles(etat.current.bulles);
      setLignes(c.tableau);
      setQuestion(c.question);
      setFini(c.fini);
      setChargee(true);
      // Un document lu, jamais commenté encore : Mobiiz ouvre la conversation (ce qu'il a lu, puis sa première question).
      if (!c.fini && !c.question) await parler({ texte: "", ouvre: true });
      return c.etat;
    },
    [parler],
  );
  useEffect(() => {
    if (!depart.quantitatifId || etat.current.id === depart.quantitatifId && chargee) return;
    void reprendre(depart.quantitatifId).catch((e: unknown) => {
      setChargee(true);
      setBulles([{ id: "souci", de: "mobiiz", texte: e instanceof ApiError && e.status === 404 ? "Je ne retrouve pas ce chantier." : "Je n'arrive pas à rouvrir ta conversation. Recharge la page, rien n'est perdu." }]);
    });
    // Une seule fois par chantier.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depart.quantitatifId]);

  return { id, bulles, lignes, question, fini, reflechit, mot, sansIa, chargee, parler, reprendre, enregistre: () => file.current, ajouterBulle: (b: Omit<Bulle, "id">) => setBulles((x) => [...x, { ...b, id: cle() }]) };
}

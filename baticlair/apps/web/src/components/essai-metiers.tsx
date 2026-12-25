"use client";

import { ArrowUp, ChevronDown, Paperclip, RotateCcw } from "lucide-react";
import { notFound } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/*
 * ESSAI DES AUTRES MÉTIERS (décision de Greg, 24 décembre 2026) : écran CACHÉ, réservé aux comptes de test. Le serveur
 * décide (`GET /v1/packs` : 200 pour un compte de test, 404 sinon) ; pour tout autre compte, cet écran rend la page
 * « introuvable » de l'app, sans un mot qui dise qu'il existe. Rien n'est enregistré côté serveur : la fiche vit ici et
 * revient à chaque tour. Les types ci-dessous recopient le strict nécessaire de `packages/domain/src/packs` (types seuls).
 */
type Valeur = number | string;
type Attente =
  | { genre: "champ"; n: number; cle: string }
  | { genre: "contradiction"; n: number; cle: string; valeurs: Valeur[] }
  | { genre: "confirmer"; n: number; cle: string; valeur: number }
  | { genre: "travaux"; pack: string | null };
interface Fiche {
  ouvrages: { n: number; pack: string; ouvrage: string; nom?: string; donnees: Record<string, Valeur>; inconnus: string[]; confirmes: string[] }[];
  lignes: { n: number; mots: string; quantite: number | null; unite: string | null }[];
  attente: Attente | null;
  suivant: number;
}
interface Question {
  texte: string;
  boutons: string[];
}
interface Ligne {
  cle: string;
  pack: string;
  designation: string;
  quantite: number | null;
  unite: string;
  texte: string;
  calcul: string;
  etat: "calcule" | "dit" | "a_preciser";
  aPreciser?: string;
  ouvrages: number[];
}
interface Liste {
  lignes: Ligne[];
  rappels: string[];
  enAttente: { n: number; libelle: string; manque: string[] }[];
}
interface Reponse {
  fiche: Fiche;
  reponse: string;
  question: Question | null;
  liste: Liste;
  lu?: boolean;
}
interface Pack {
  id: string;
  nom: string;
  accueil: string;
  ouvrages: { id: string; libelle: string }[];
}
interface Bulle {
  de: "mobiiz" | "moi";
  texte: string;
}
type Action = { genre: "tour"; message: string } | { genre: "document"; fichier: File };

const ficheVide = (): Fiche => ({ ouvrages: [], lignes: [], attente: null, suivant: 1 });
const listeVide = (): Liste => ({ lignes: [], rappels: [], enAttente: [] });
const PREMIER: Bulle = { de: "mobiiz", texte: "Dis-moi ton chantier." };
const CLE = "mobiiz.essai-metiers";
const MAX_OCTETS = 4_000_000;
const CARTE = "rounded-[20px] bg-surface text-ink shadow-card";

interface Garde {
  fiche: Fiche;
  fil: Bulle[];
  question: Question | null;
  liste: Liste;
}

function relire(): Garde | null {
  try {
    const g = JSON.parse(sessionStorage.getItem(CLE) ?? "null") as Garde | null;
    return g && Array.isArray(g.fil) && g.fiche && Array.isArray(g.fiche.ouvrages) && g.liste && Array.isArray(g.liste.lignes) ? g : null;
  } catch {
    return null;
  }
}

function garder(g: Garde | null): void {
  try {
    if (g) sessionStorage.setItem(CLE, JSON.stringify(g));
    else sessionStorage.removeItem(CLE);
  } catch {
    /* navigation privée : on se passe de mémorisation */
  }
}

export function EssaiMetiers() {
  const [acces, setAcces] = useState<"attente" | "refuse" | "ouvert">("attente");
  const [packs, setPacks] = useState<Pack[]>([]);
  const [fiche, setFiche] = useState<Fiche>(ficheVide);
  const [fil, setFil] = useState<Bulle[]>([PREMIER]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [liste, setListe] = useState<Liste>(listeVide);
  const [texte, setTexte] = useState("");
  const [occupe, setOccupe] = useState<null | "tour" | "document">(null);
  const [panne, setPanne] = useState<{ phrase: string; action: Action | null } | null>(null);
  const [listeOuverte, setListeOuverte] = useState(false);
  const [confirme, setConfirme] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const arret = new AbortController();
    api<{ packs: Pack[] }>("/v1/packs", { signal: arret.signal })
      .then((r) => {
        const g = relire();
        if (g) {
          setFiche(g.fiche);
          setFil(g.fil.length ? g.fil : [PREMIER]);
          setQuestion(g.question);
          setListe(g.liste);
        }
        setPacks(Array.isArray(r?.packs) ? r.packs : []);
        setAcces("ouvert");
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        garder(null);
        setAcces("refuse");
      });
    return () => arret.abort();
  }, []);

  useEffect(() => {
    if (acces === "ouvert") fin.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [acces, fil, occupe, panne]);

  const lancer = useCallback(
    async (action: Action, depuis: Fiche, filAvant: Bulle[]) => {
      setPanne(null);
      setOccupe(action.genre);
      try {
        let r: Reponse;
        if (action.genre === "tour") {
          r = await api<Reponse>("/v1/packs/tour", { method: "POST", body: { fiche: depuis, message: action.message } });
        } else {
          const form = new FormData();
          form.append("file", action.fichier);
          form.append("fiche", JSON.stringify(depuis));
          r = await api<Reponse>("/v1/packs/document", { method: "POST", body: form });
        }
        const dit = (r.reponse || r.question?.texte || "C'est noté.").trim();
        const suite: Bulle[] = [...filAvant, { de: "mobiiz", texte: dit }];
        setFiche(r.fiche);
        setFil(suite);
        setQuestion(r.question);
        setListe(r.liste);
        garder({ fiche: r.fiche, fil: suite, question: r.question, liste: r.liste });
      } catch (e) {
        // Un compte qui n'a plus le droit (interrupteur coupé en route) : l'écran disparaît, comme s'il n'existait pas.
        if (e instanceof ApiError && e.status === 404) {
          garder(null);
          setAcces("refuse");
          return;
        }
        const phrase =
          e instanceof ApiError && (e.status === 413 || e.code === "payload_too_large")
            ? "Ce fichier est trop lourd : 4 Mo au plus."
            : e instanceof ApiError && e.reason === "document_illisible"
              ? "Je ne lis que les photos (JPEG, PNG, WebP) et les PDF."
              : e instanceof ApiError && e.status === 429
                ? "Tu vas trop vite pour moi. Attends un instant, puis réessaie."
                : "Ça n'est pas passé (connexion ou serveur). Rien n'est perdu.";
        setPanne({ phrase, action: e instanceof ApiError && (e.reason === "document_illisible" || e.status === 413) ? null : action });
      } finally {
        setOccupe(null);
      }
    },
    [],
  );

  const dire = (message: string) => {
    const m = message.trim().slice(0, 1000);
    if (!m || occupe) return;
    const suite: Bulle[] = [...fil, { de: "moi", texte: m }];
    setFil(suite);
    setTexte("");
    garder({ fiche, fil: suite, question, liste });
    void lancer({ genre: "tour", message: m }, fiche, suite);
  };

  const joindre = (fichier: File) => {
    if (occupe) return;
    const suite: Bulle[] = [...fil, { de: "moi", texte: `Document : ${fichier.name}` }];
    setFil(suite);
    if (fichier.size > MAX_OCTETS) return setPanne({ phrase: "Ce fichier est trop lourd : 4 Mo au plus.", action: null });
    void lancer({ genre: "document", fichier }, fiche, suite);
  };

  const recommencer = () => {
    garder(null);
    setFiche(ficheVide());
    setFil([PREMIER]);
    setQuestion(null);
    setListe(listeVide());
    setPanne(null);
    setConfirme(false);
    setTexte("");
  };

  if (acces === "refuse") notFound();
  if (acces === "attente") return <p role="status" className="py-10 text-center text-[15px] text-muted">Un instant…</p>;

  const n = liste.lignes.length;
  const debut = fil.length === 1;
  const boutons = !occupe && !panne && question ? question.boutons : [];

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <section aria-label="Conversation" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="rounded-full border border-line px-3 py-1 text-[13px] text-muted">Métiers à l&apos;essai · visible seulement par les comptes de test</p>
          {confirme ? (
            <span className="flex flex-wrap items-center gap-2 text-[14px]">
              Tout effacer ?
              <button type="button" onClick={recommencer} className="pressable min-h-11 rounded-full bg-accent px-4 font-bold text-on-accent">
                Oui, effacer
              </button>
              <button type="button" onClick={() => setConfirme(false)} className="pressable min-h-11 rounded-full border border-line px-4 font-semibold">
                Non
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirme(true)} disabled={debut || !!occupe} className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-[14px] font-semibold disabled:opacity-40">
              <RotateCcw size={16} aria-hidden="true" />
              Recommencer
            </button>
          )}
        </div>

        <button type="button" onClick={() => setListeOuverte((v) => !v)} aria-expanded={listeOuverte} aria-controls="essai-liste" className={`pressable flex min-h-12 items-center justify-between gap-3 px-4 text-left text-[15px] font-bold lg:hidden ${CARTE}`}>
          <span>
            Ma liste · {n} ligne{n > 1 ? "s" : ""}
          </span>
          <ChevronDown size={20} aria-hidden="true" className={listeOuverte ? "rotate-180" : ""} />
        </button>
        {listeOuverte ? (
          <div className="lg:hidden">
            <ListeDesFournitures liste={liste} />
          </div>
        ) : null}

        <ol aria-live="polite" className="flex flex-col gap-2">
          {fil.map((b, i) => (
            <li key={i} className={`max-w-[88%] rounded-[20px] px-4 py-3 text-[16px] leading-snug break-words whitespace-pre-wrap ${b.de === "moi" ? "self-end bg-accent text-on-accent" : "self-start bg-surface text-ink shadow-card"}`}>
              <span className="sr-only">{b.de === "moi" ? "Toi : " : "Mobiiz : "}</span>
              {b.texte}
            </li>
          ))}
          {occupe ? (
            <li role="status" className="self-start rounded-[20px] bg-surface px-4 py-3 text-[15px] text-muted shadow-card">
              {occupe === "document" ? "Je lis ton document…" : "Je regarde…"}
            </li>
          ) : null}
        </ol>

        {panne ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[20px] bg-danger-bg px-4 py-3 text-[15px] text-danger">
            <span className="min-w-0 flex-1">{panne.phrase}</span>
            {panne.action ? (
              <button type="button" onClick={() => panne.action && void lancer(panne.action, fiche, fil)} className="pressable min-h-11 rounded-full bg-surface px-4 font-bold text-ink">
                Réessayer
              </button>
            ) : null}
          </div>
        ) : null}

        {debut && !occupe && packs.length ? (
          <ul aria-label="Exemples" className="flex flex-wrap gap-2">
            {packs.slice(0, 6).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setTexte(`${p.nom} : `);
                    champ.current?.focus();
                  }}
                  className="pressable min-h-11 rounded-full border border-line px-4 text-[15px] font-semibold"
                >
                  {p.nom}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {boutons.length ? (
          <div role="group" aria-label="Réponses proposées" className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {boutons.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => dire(b)}
                className={`pressable min-h-12 max-w-full rounded-2xl px-4 py-2.5 text-left text-[16px] leading-snug font-bold break-words whitespace-normal ${b === "Je ne sais pas" ? "border border-dashed border-line font-semibold text-muted" : "bg-surface text-ink shadow-card"}`}
              >
                {b}
              </button>
            ))}
          </div>
        ) : null}

        <div ref={fin} className="scroll-mb-[calc(var(--nav-space)+6rem)]" />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            dire(texte);
          }}
          className={`sticky bottom-(--nav-space) z-10 flex items-end gap-2 p-2 lg:bottom-4 ${CARTE}`}
        >
          <label className="pressable flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full" title="Photo ou PDF, 4 Mo au plus">
            <Paperclip size={20} aria-hidden="true" />
            <span className="sr-only">Joindre une photo ou un PDF (4 Mo au plus)</span>
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={!!occupe}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) joindre(f);
              }}
            />
          </label>
          <textarea {...TEXTE_LIBRE}
            ref={champ}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                dire(texte);
              }
            }}
            rows={1}
            maxLength={1000}
            aria-label="Ta réponse"
            placeholder="Écris ta réponse…"
            className="max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[16px] text-ink outline-none placeholder:text-muted"
          />
          <button type="submit" aria-label="Envoyer" disabled={!texte.trim() || !!occupe} className="pressable flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-40">
            <ArrowUp size={22} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </form>
      </section>

      <aside id="essai-liste" aria-label="Ma liste" className="hidden min-w-0 lg:sticky lg:top-6 lg:block">
        <h2 className="mb-2 text-[17px] font-extrabold">
          Ma liste · {n} ligne{n > 1 ? "s" : ""}
        </h2>
        <ListeDesFournitures liste={liste} />
      </aside>
    </div>
  );
}

function ListeDesFournitures({ liste }: { liste: Liste }) {
  if (!liste.lignes.length && !liste.enAttente.length) return <p className={`px-4 py-4 text-[15px] text-muted ${CARTE}`}>Ta liste se remplit au fil de tes réponses.</p>;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {liste.lignes.length ? (
        <ul data-liste-essai className={`flex flex-col divide-y divide-line ${CARTE}`}>
          {liste.lignes.map((l) => {
            const flou = l.etat === "a_preciser";
            return (
              <li key={l.cle} className="flex min-w-0 flex-col gap-1 px-4 py-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span aria-hidden="true" className={`mt-[7px] size-2.5 shrink-0 rounded-full ${flou ? "bg-mark-warn" : "bg-mark-ok"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-snug break-words">{l.designation}</p>
                    {l.quantite !== null ? <p className="text-[16px] font-extrabold break-words">{l.texte}</p> : null}
                    {flou ? <p className="text-[14px] font-semibold text-warn">À préciser avec ton négoce{l.aPreciser ? ` : ${l.aPreciser}` : ""}</p> : l.aPreciser ? <p className="text-[13px] text-muted">À dire à ton négoce : {l.aPreciser}</p> : null}
                  </div>
                </div>
                {l.calcul ? (
                  <details className="pl-5 text-[13px] text-muted">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold">Voir le calcul</summary>
                    <p className="pb-1 break-words whitespace-pre-wrap">{l.calcul}</p>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {liste.enAttente.length ? <p className="text-[14px] text-muted">Il me manque encore une réponse pour : {liste.enAttente.map((e) => e.libelle.toLowerCase()).join(", ")}.</p> : null}
      {liste.rappels.length ? (
        <ul className="flex flex-col gap-1 text-[13px] text-muted">
          {liste.rappels.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

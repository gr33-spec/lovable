"use client";

import { RenvoyerLeLien } from "@/components/renvoyer-le-lien";
import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { phraseDesConstats } from "@baticlair/domain";
import { api, EVENEMENT_ABONNEMENT_REQUIS, messageErreur, type Quantitatif } from "@/lib/api";
import { envoyerUnePiece } from "@/lib/discussion-chantier";
import { useConversation, type Parole } from "@/lib/conversation";
import { useFondInerte } from "@/lib/fond-inerte";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { BarreConversation } from "./barre-conversation";
import { Bulle, COULEURS_CHAT, EnTeteChat, Reflexion, TexteMobiiz, useFil, useZoneVisible } from "./chat-mobiiz";
import { deverrouillerLaVoix, ModeConversation } from "./mode-conversation";
import { TableauChantier } from "./tableau-chantier";

/**
 * L'ÉCRAN DE LA CONVERSATION (Greg, 27 décembre 2026 : « la conversation à gauche, le tableau du chantier à droite, qui se remplit
 * sous ses yeux »). UN SEUL ÉCRAN pour décrire un chantier, compléter un devis lu et changer une liste, à la voix ou par écrit.
 * RÈGLE CHANGÉE : avant, quatre écrans (description, questions une par une, suggestions, assistant de la liste).
 * Rien ne recouvre rien : sur téléphone, « Mon chantier » ouvre le tableau en plein écran ; un petit mot dit chaque ligne ajoutée,
 * dans sa propre rangée, au-dessus de la saisie.
 */
const EXEMPLES = ["80 m² d'ardoise 32x22 à Paimpol, 12 m de gouttière zinc", "Toit en HP10, 2 pans de 60 m², rampant 6 m, une gouttière"];

type Vue = { nature: string | null; message: string; lignes?: { libelle: string; quantite: string | null }[]; questions?: { texte: string; choix: string[] }[] };

async function reduire(f: File): Promise<Blob> {
  const image = await createImageBitmap(f);
  const e = Math.min(1, 1568 / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.round(image.width * e);
  toile.height = Math.round(image.height * e);
  toile.getContext("2d")!.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return new Promise((ok, non) => toile.toBlob((b) => (b ? ok(b) : non(new Error("photo illisible"))), "image/jpeg", 0.82));
}

export function Conversation({
  quantitatifId = null,
  projetId = null,
  prenom = "",
  enVoix = false,
  phrase,
  onFermer,
  onListe,
  surChantier,
  onDocument,
}: {
  quantitatifId?: string | null;
  projetId?: string | null;
  prenom?: string;
  /** Il vient de toucher le micro : la conversation à voix haute s'ouvre avec l'écran. */
  enVoix?: boolean;
  /** Déjà dit ailleurs (une photo confirmée, un exemple) : part tout de suite. */
  phrase?: string;
  /** « Retour ». La promesse : ce qu'il vient de dire est rangé par le serveur (la liste derrière se relit à ce moment-là). */
  onFermer: (enregistre: Promise<void>) => void;
  /** « Voir ma liste » : la liste à vérifier et à envoyer. */
  onListe: (projetId: string | null) => void;
  surChantier?: (q: Quantitatif) => void;
  /** Une photo de devis ou de liste : elle se lit ligne par ligne, par le chemin des documents. */
  onDocument?: (f: File) => void;
}) {
  const projet = useRef(projetId);
  const c = useConversation({
    quantitatifId,
    projetId,
    surChantier: (q) => {
      projet.current = q.projetId ?? projet.current;
      surChantier?.(q);
    },
  });
  const [saisie, setSaisie] = useState("");
  const [voix, setVoix] = useState(enVoix);
  const [replis, setReplis] = useState(0);
  const [tableau, setTableau] = useState(false);
  const [vu, setVu] = useState<{ phrase: string } | null>(null);
  const [regarde, setRegarde] = useState(false);
  const photo = useId();
  useFermerAuRetour(tableau, () => setTableau(false));
  const { fil, enBas } = useFil([c.bulles.length, c.bulles.at(-1)?.texte ?? "", c.question?.cle ?? "", c.reflechit, vu]);
  const zone = useZoneVisible(enBas);
  useFondInerte(zone);
  const [ouvre, setOuvre] = useState(false);
  const { parler } = c;

  const dire = useCallback((p: Parole, surDit?: (t: string) => void) => (setVu(null), parler(p, surDit)), [parler]);
  const parti = useRef(false);
  useEffect(() => {
    if (!phrase || parti.current) return;
    parti.current = true;
    void parler({ texte: phrase });
  }, [phrase, parler]);

  /** Un PDF ou une photo de devis sur un chantier commencé : il complète le même tableau (rien en double, un doute se demande). */
  const completer = async (id: string, f: File) => {
    const q = await envoyerUnePiece(id, f);
    if (!q) return c.ajouterBulle({ de: "mobiiz", texte: "Je n'arrive pas à lire ce document. Reprends-le en photo, bien à plat." });
    await c.reprendre(id);
  };
  const montrer = async (f: File) => {
    setRegarde(true);
    if (f.type === "application/pdf") {
      try {
        if (c.id) await completer(c.id, f);
        else onDocument?.(f);
      } catch (e) {
        c.ajouterBulle({ de: "mobiiz", texte: messageErreur(e) });
      } finally {
        setRegarde(false);
      }
      return;
    }
    c.ajouterBulle({ de: "artisan", texte: "Voici une photo." });
    try {
      const form = new FormData();
      form.append("file", await reduire(f), "photo.jpg");
      form.append("echanges", JSON.stringify([{ de: "artisan", texte: "Voici une photo de mon chantier." }]));
      if (c.id) form.append("quantitatif", c.id);
      const v = await api<Vue>("/v1/assistant/photo", { method: "POST", body: form });
      // `null` : la photo n'a pas été regardée ; elle est lue comme un document (et le serveur dit pourquoi s'il refuse).
      if (v.nature === "devis" || v.nature === "liste" || v.nature === null) {
        if (c.id) return await completer(c.id, f);
        if (onDocument) return onDocument(f);
      }
      if (v.nature === "chantier" && v.lignes?.length) {
        c.ajouterBulle({ de: "mobiiz", texte: `Je vois : ${v.lignes.map((l) => (l.quantite ? `${l.quantite} ${l.libelle.toLowerCase()}` : l.libelle.toLowerCase())).join(", ")}. Je le note ?` });
        setVu({ phrase: phraseDesConstats(v.lignes) });
      } else c.ajouterBulle({ de: "mobiiz", texte: v.message });
    } catch {
      c.ajouterBulle({ de: "mobiiz", texte: "Je n'arrive pas à lire cette photo. Reprends-la bien éclairée, ou décris-moi ton toit." });
    } finally {
      setRegarde(false);
    }
  };

  // La liste s'affiche avant d'être enregistrée (CI du 27 décembre 2026 : un doigt rapide lisait l'ancien état, « Ta liste se
  // prépare » au-dessus d'elle) : on attend la fin du tour, puis on ouvre.
  const voirMaListe = () => {
    setOuvre(true);
    void c.enregistre().finally(() => {
      setOuvre(false);
      onListe(projet.current);
    });
  };
  const accueil = c.bulles.length === 0 && !c.id && !voix && !c.reflechit;
  const derniere = c.bulles.at(-1);
  const enAttente = (c.reflechit && derniere?.de !== "mobiiz") || regarde || !c.chargee;
  const q = c.reflechit ? null : c.question;
  const BOUTON = "pressable min-h-[52px] rounded-[18px] border-2 px-4 text-[16px] font-bold text-[var(--chat-texte)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chat-jaune-texte)]";
  const surToucher = (texte: string, touche: { cle: string; valeur: string | null }) => void dire({ texte, touche });

  return (
    <div ref={zone} role="dialog" aria-modal="true" aria-label="Conversation du chantier" data-conversation="" className="fixed top-0 left-0 z-50 flex h-[100dvh] w-full flex-col text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <EnTeteChat
        onFermer={() => onFermer(c.enregistre())}
        libelleFermer="Retour"
        apres={
          <button type="button" onClick={() => setTableau(true)} className="pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[14px] min-[375px]:gap-2 min-[375px]:px-3.5 font-bold whitespace-nowrap lg:hidden" style={{ borderColor: "var(--chat-trait-fort)" }}>
            <ClipboardList size={17} aria-hidden="true" className="text-[var(--chat-jaune-texte)]" />
            Mon chantier{c.lignes.length ? ` · ${c.lignes.length}` : ""}
          </button>
        }
      />
      <div className="flex min-h-0 w-full flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:w-[42%] lg:flex-none">
          <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
            {accueil ? (
              <div className="flex min-h-0 flex-1 flex-col justify-center gap-7 overflow-y-auto px-5 py-6">
                <h1 className="max-w-[17ch] text-[clamp(30px,8.6vw,40px)] leading-[1.12] font-extrabold tracking-[-0.03em] text-balance">Décris-moi ton chantier, ou envoie une photo.</h1>
                <ul aria-label="Exemples" className="flex flex-col items-start gap-2.5">
                  {EXEMPLES.map((x) => (
                    <li key={x}>
                      <button type="button" onClick={() => setSaisie(x)} className="pressable min-h-12 rounded-[24px] border px-4 py-2.5 text-left text-[16px] leading-snug font-semibold" style={{ borderColor: "var(--chat-trait-fort)" }}>
                        {x}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div ref={fil} data-fil-voix="" aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4 lg:px-5">
                {c.bulles.map((b) => (
                  <Bulle key={b.id} de={b.de === "artisan" ? "moi" : "mobiiz"}>
                    {b.de === "artisan" ? b.texte : <TexteMobiiz>{b.texte}</TexteMobiiz>}
                  </Bulle>
                ))}
                {enAttente ? <Reflexion phrases={!c.chargee ? ["J'ouvre ton chantier…"] : ["Je regarde…", "Je calcule…"]} /> : null}
                {vu ? (
                  <div role="group" aria-label="Ce que je vois sur la photo" className="flex flex-wrap gap-2 pl-10">
                    <button type="button" onClick={() => void dire({ texte: vu.phrase })} className={BOUTON} style={{ borderColor: "#FED206" }}>
                      C&apos;est bon
                    </button>
                    <button type="button" onClick={() => setVu(null)} className={BOUTON} style={{ borderColor: "var(--chat-trait-fort)" }}>
                      Non, je te dis
                    </button>
                  </div>
                ) : null}
                {c.sansIa === "email" ? (
                  <div className="ml-10 flex max-w-sm flex-col gap-2">
                    <RenvoyerLeLien ensuite="redis ta phrase" />
                  </div>
                ) : null}
                {c.sansIa === "offertes" ? (
                  <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(EVENEMENT_ABONNEMENT_REQUIS, { detail: { phrase: null } }))} className="pressable ml-10 min-h-[52px] self-start rounded-full bg-[#FED206] px-6 text-[16px] font-extrabold text-[#111111]">
                    Passer à Pro
                  </button>
                ) : null}
                {c.sansIa ? (
                  <Link href={c.id ? "#" : "/chantiers/nouveau?mode=manuel"} onClick={(e) => c.id && (e.preventDefault(), onListe(projet.current))} className="pressable ml-10 inline-flex min-h-[52px] items-center self-start rounded-[18px] bg-[#FED206] px-5 text-[16px] font-bold text-[#111111]">
                    {c.id ? "Compléter ma liste à la main" : "Je saisis ma liste"}
                  </Link>
                ) : null}
                {q ? (
                  <div role="group" aria-label={`Réponses à : ${q.texte}`} className="flex flex-wrap gap-2 pl-10">
                    {q.boutons.map((b) => (
                      <button key={b.valeur} type="button" onClick={() => surToucher(b.label, { cle: q.cle, valeur: b.valeur })} className={BOUTON} style={{ borderColor: "#FED206" }}>
                        {b.label}
                      </button>
                    ))}
                    {q.cle !== "oublis" && q.cle !== "doute" ? (
                      <button type="button" onClick={() => surToucher("Je ne sais pas", { cle: q.cle, valeur: null })} className={`${BOUTON} border-dashed`} style={{ borderColor: "var(--chat-trait-fort)" }}>
                        Je ne sais pas
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
            {/* Le mot de chaque ligne ajoutée ou remplie, dans sa rangée à lui (téléphone : le tableau n'est pas à l'écran). */}
            {c.mot ? (
              <p key={c.mot.cle} role="status" className="mot-du-tableau mx-3 truncate text-[14px] leading-7 font-semibold text-[var(--chat-texte)]/80 lg:hidden">
                <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-[#FED206]" />
                {c.mot.texte}
              </p>
            ) : null}
            {c.fini && c.lignes.length && !c.reflechit ? (
              <div className="px-3 pt-1 lg:px-5" data-fin-conversation="">
                <button type="button" disabled={ouvre} onClick={voirMaListe} className="pressable flex min-h-[54px] w-full items-center justify-center rounded-[18px] bg-[#FED206] text-[17px] font-extrabold text-[#111111]">
                  Voir ma liste
                </button>
              </div>
            ) : null}
            <div data-barre-questions="">
              <BarreConversation
                valeur={saisie}
                onChange={setSaisie}
                occupe={regarde || !c.chargee}
                idPhoto={photo}
                onParlerFini={replis}
                parler={() => {
                  deverrouillerLaVoix();
                  setVoix(true);
                }}
                onEnvoyer={(texte, dicte) => {
                  setSaisie("");
                  void dire(dicte ? { texte, canal: "voix" } : { texte });
                }}
              />
              <input id={photo} type="file" accept="image/*,application/pdf" className="sr-only" aria-label="Une photo ou un PDF du chantier" onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void montrer(f);
              }} />
            </div>
          </div>
        </div>
        <aside aria-label="Mon chantier" className="hidden min-h-0 flex-1 flex-col border-l lg:flex" style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: "var(--chat-voile)" }}>
          <TableauChantier lignes={c.lignes} surToucher={surToucher} />
        </aside>
      </div>
      {tableau ? (
        <div role="dialog" aria-modal="true" aria-label="Mon chantier" className="fixed top-0 left-0 z-[55] flex h-[100dvh] w-full flex-col lg:hidden" style={{ backgroundColor: COULEURS_CHAT.fond, paddingBottom: "var(--panneau-voix, env(safe-area-inset-bottom))" }}>
          <EnTeteChat onFermer={() => setTableau(false)} libelleFermer="Revenir à la conversation" />
          <TableauChantier lignes={c.lignes} surToucher={surToucher} />
        </div>
      ) : null}
      {voix ? (
        <ModeConversation
          quantitatif={c.id}
          attente={c.question || c.lignes.length ? "silence" : "fin-dite"}
          listeADroite
          ouverture={c.bulles.length ? (c.question?.texte ?? "Je t'écoute.") : `Salut${prenom ? ` ${prenom}` : ""} ! Raconte-moi ton chantier.`}
          repli={() => {
            setVoix(false);
            setReplis((n) => n + 1);
          }}
          onDire={async (texte, surDit) => {
            await dire({ texte, canal: "voix" }, surDit);
            return null;
          }}
          onFermer={() => setVoix(false)}
          onEcrire={() => setVoix(false)}
        />
      ) : null}
    </div>
  );
}

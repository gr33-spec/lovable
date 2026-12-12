"use client";

import { ArrowUp, ChevronDown, File as FichierIcone, FileText, Image as ImageIcone, Paperclip } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { apercuEmail, estImageDeSignature, initialesExpediteur, lireEmail, paragraphesDuTexte, sansChevrons } from "../../../../packages/domain/src/messagerie/citation";
import { tailleLisible } from "@/lib/missions";
import { CARTE } from "./ux-kit";

/**
 * UN FIL D'E-MAILS COMME APPLE MAIL ET OUTLOOK (Greg, 12 décembre 2026) : chaque message est une carte (avatar, expéditeur,
 * date, pièces jointes en haut, texte) ; le plus récent est ouvert, en haut ; les anciens sont repliés sur une ligne (nom,
 * date, début du texte) et s'ouvrent d'un toucher. Dans chaque message, la citation de l'échange d'avant et la signature
 * reconnue sans risque sont repliées (« Afficher le message précédent ») : on ne cache jamais le texte nouveau.
 */

export interface MessageDuFil {
  cle: string;
  /** L'identifiant du message (pour ouvrir ses pièces jointes). */
  id: string;
  /** « envoye » : l'artisan (« Toi »). */
  sens: "recu" | "envoye";
  /** Le nom lisible : le négoce s'il est connu, sinon le nom de l'e-mail, sinon l'adresse. */
  nom: string;
  /** Une précision sous le nom (« Demande de prix »). */
  detail?: string | null;
  texte: string;
  le: string;
  fichiers: FichierDuFil[];
}

export interface FichierDuFil {
  id: string | null;
  nom: string;
  type: string | null;
  taille: number | null;
}

const quandCourt = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(iso));

/** Des teintes foncées où le blanc se lit (contraste AA), aucune brune. */
const TEINTES_AVATAR = ["#1e3a8a", "#0b6b43", "#6b21a8", "#0f766e", "#9f1239", "#374151", "#1d4ed8"];
const teinteDe = (nom: string) => TEINTES_AVATAR[[...nom].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % TEINTES_AVATAR.length];

export function AvatarExpediteur({ nom, envoye = false }: { nom: string; envoye?: boolean }) {
  if (envoye) {
    return (
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
        <ArrowUp size={18} strokeWidth={2.6} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" style={{ backgroundColor: teinteDe(nom) }} className="flex size-10 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold text-white">
      {initialesExpediteur(nom)}
    </span>
  );
}

/** Le texte en paragraphes : liens cliquables (sauf indésirables), gras, retours à la ligne. */
export function TexteFormate({ texte, liens = true, className = "" }: { texte: string; liens?: boolean; className?: string }) {
  const paragraphes = paragraphesDuTexte(texte);
  return (
    <div className={`flex flex-col gap-3 text-[16px] leading-snug break-words ${className}`}>
      {paragraphes.map((p, i) => (
        <p key={i} className="whitespace-pre-line">
          {p.map((m, j) =>
            m.sorte === "gras" ? (
              <strong key={j} className="font-extrabold">
                {m.texte}
              </strong>
            ) : m.sorte === "lien" ? (
              liens ? (
                <a key={j} href={m.url} target="_blank" rel="noopener noreferrer nofollow" title={m.url} className="font-semibold break-all text-ink underline decoration-accent decoration-2 underline-offset-2">
                  {m.texte}
                </a>
              ) : (
                <span key={j} className="break-all">
                  {m.texte}
                </span>
              )
            ) : (
              <Fragment key={j}>{m.texte}</Fragment>
            ),
          )}
        </p>
      ))}
    </div>
  );
}

function Replie({ libelle, libelleOuvert, children }: { libelle: string; libelleOuvert: string; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)} className="pressable inline-flex min-h-11 items-center gap-1 self-start rounded-full border border-line px-3 text-[14px] font-semibold text-muted">
        <span aria-hidden="true" className="tracking-widest">
          ···
        </span>
        {ouvert ? libelleOuvert : libelle}
      </button>
      {ouvert ? <div className="border-l-[3px] border-line pl-3 text-muted">{children}</div> : null}
    </div>
  );
}

/** Le corps d'un e-mail : le texte nouveau, puis la signature et la citation repliées. */
export function CorpsEmail({ texte, liens = true }: { texte: string; liens?: boolean }) {
  const lu = lireEmail(texte);
  if (!lu.nouveau) return <p className="text-[16px] text-muted">Ce message n&apos;a pas de texte.</p>;
  return (
    <div className="flex flex-col gap-3">
      <TexteFormate texte={lu.nouveau} liens={liens} />
      {lu.signature ? (
        <Replie libelle="Afficher la signature" libelleOuvert="Masquer la signature">
          <TexteFormate texte={lu.signature} liens={liens} className="text-[14px]" />
        </Replie>
      ) : null}
      {lu.cite ? (
        <Replie libelle="Afficher le message précédent" libelleOuvert="Masquer le message précédent">
          <TexteFormate texte={sansChevrons(lu.cite)} liens={liens} className="text-[15px]" />
        </Replie>
      ) : null}
    </div>
  );
}

/** Les pièces jointes, en haut de la carte : icône, nom, taille ; un toucher les ouvre. Les logos de signature n'y sont pas. */
export function PiecesJointes({ fichiers, ouvrir }: { fichiers: FichierDuFil[]; ouvrir?: (f: FichierDuFil) => void }) {
  const vraies = fichiers.filter((f) => !estImageDeSignature(f));
  if (!vraies.length) return null;
  return (
    <ul aria-label="Pièces jointes" className="flex flex-col gap-2">
      {vraies.map((f, i) => {
        const pdf = /pdf/i.test(f.type ?? "") || /\.pdf$/i.test(f.nom);
        const image = /^image\//i.test(f.type ?? "") || /\.(png|jpe?g|gif|webp|heic)$/i.test(f.nom);
        const icone = pdf ? (
          <span aria-hidden="true" className="flex h-10 w-9 shrink-0 flex-col items-center justify-center rounded-md bg-[#dc2626] text-[10px] font-black text-white">
            <FileText size={16} />
            PDF
          </span>
        ) : (
          <span aria-hidden="true" className="flex h-10 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink">
            {image ? <ImageIcone size={18} /> : <FichierIcone size={18} />}
          </span>
        );
        const contenu = (
          <>
            {icone}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-extrabold">{f.nom}</span>
              {f.taille != null ? <span className="text-[13px] text-muted">{tailleLisible(f.taille)}</span> : null}
            </span>
          </>
        );
        return (
          <li key={f.id ?? `${f.nom}-${i}`}>
            {f.id && ouvrir ? (
              <button type="button" onClick={() => ouvrir(f)} aria-label={`Ouvrir ${f.nom}`} className="pressable flex w-full items-center gap-3 rounded-xl border border-line p-2.5 text-left">
                {contenu}
                <span className="shrink-0 text-[14px] font-extrabold text-ok">Ouvrir</span>
              </button>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-line p-2.5">{contenu}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Le fil : le plus récent en haut et ouvert, les autres repliés ; « N messages » en tête. */
export function FilEmails({ messages, ouvrirFichier, liens = true }: { messages: MessageDuFil[]; ouvrirFichier?: (m: MessageDuFil, f: FichierDuFil) => void; liens?: boolean }) {
  const ordre = [...messages].sort((a, b) => b.le.localeCompare(a.le));
  const plusRecent = ordre[0]?.cle;
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set(plusRecent ? [plusRecent] : []));
  // Un nouveau message arrive (la réponse qu'on vient d'envoyer, un message reçu) : il s'ouvre, en haut.
  const [dernierVu, setDernierVu] = useState(plusRecent);
  if (plusRecent !== dernierVu) {
    setDernierVu(plusRecent);
    if (plusRecent) setOuverts((s) => new Set([...s, plusRecent]));
  }
  const basculer = (cle: string) =>
    setOuverts((s) => {
      const n = new Set(s);
      if (n.has(cle)) n.delete(cle);
      else n.add(cle);
      return n;
    });
  return (
    <section aria-label="Fil des messages" className="flex flex-col gap-2">
      {ordre.length > 1 ? <p className="text-[14px] font-bold text-muted">{ordre.length} messages</p> : null}
      <ol className="flex flex-col gap-2">
        {ordre.map((m) => {
          const ouvert = ouverts.has(m.cle) || ordre.length === 1;
          const nom = m.sens === "envoye" ? "Toi" : m.nom;
          const nbPieces = m.fichiers.filter((f) => !estImageDeSignature(f)).length;
          const entete = (
            <>
              <AvatarExpediteur nom={nom} envoye={m.sens === "envoye"} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[16px] font-extrabold">{nom}</span>
                  <span className="shrink-0 text-[13px] text-muted">{quandCourt(m.le)}</span>
                </span>
                {ouvert ? (
                  m.detail ? <span className="truncate text-[13px] text-muted">{m.detail}</span> : null
                ) : (
                  <span className="flex min-w-0 items-center gap-1 truncate text-[14px] text-muted">
                    {nbPieces ? <Paperclip size={13} aria-label="Pièce jointe" className="shrink-0" /> : null}
                    {apercuEmail(m.texte) || (nbPieces ? `${nbPieces} pièce${nbPieces > 1 ? "s" : ""} jointe${nbPieces > 1 ? "s" : ""}` : "Sans texte")}
                  </span>
                )}
              </span>
              {ordre.length > 1 ? <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-muted transition-transform ${ouvert ? "rotate-180" : ""}`} /> : null}
            </>
          );
          return (
            <li key={m.cle} data-message-fil={m.cle} data-ouvert={ouvert ? "oui" : "non"} className={`flex flex-col ${CARTE} ${m.sens === "envoye" ? "border-accent/60" : ""}`}>
              {ordre.length > 1 ? (
                <button type="button" aria-expanded={ouvert} aria-label={`${ouvert ? "Replier" : "Ouvrir"} le message de ${nom}, ${quandCourt(m.le)}`} onClick={() => basculer(m.cle)} className="pressable flex w-full items-center gap-3 rounded-[20px] p-3 text-left">
                  {entete}
                </button>
              ) : (
                <div className="flex items-center gap-3 p-3">{entete}</div>
              )}
              {ouvert ? (
                <div className="flex flex-col gap-3 px-4 pb-4">
                  <PiecesJointes fichiers={m.fichiers} ouvrir={ouvrirFichier ? (f) => ouvrirFichier(m, f) : undefined} />
                  <CorpsEmail texte={m.texte} liens={liens} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

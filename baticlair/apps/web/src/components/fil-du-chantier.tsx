"use client";

import { Camera, FileText, ImageIcon } from "lucide-react";
import { useId, useState } from "react";
import { MAX_DOCUMENT_BYTES, messageErreur } from "@/lib/api";
import { envoyerUnePiece, type MessageDuChantier, type QuantitatifDit } from "@/lib/discussion-chantier";
import { Bulle, TexteMobiiz } from "./chat-mobiiz";

/**
 * LE FIL DU CHANTIER, TEL QUE LE SERVEUR LE GARDE (Greg, 24 décembre 2026 : « une conversation par chantier, que je retrouve
 * comme je l'ai laissée »). Les mêmes bulles que la conversation en cours : ce que l'artisan a dit, écrit ou envoyé (une
 * photo, un devis : sa vignette ou son nom), ce que Mobiiz a répondu, et chaque geste à la main en une note discrète
 * (« Modifié à la main : Longueur du rampant 10 m → 8 m »). Aucun mot de métier ici : tout vient des messages.
 */
export type PieceDuFil = { nom: string; type: string; apercu?: string };

/** Une note au milieu du fil : un geste à la main, une version envoyée. */
export function NoteDuFil({ children }: { children: React.ReactNode }) {
  return (
    <p role="note" className="max-w-[92%] self-center rounded-full px-3.5 py-1.5 text-center text-[13px] leading-snug text-[var(--chat-texte)]/80" style={{ backgroundColor: "var(--chat-voile)" }}>
      {children}
    </p>
  );
}

/** La pièce jointe dans la bulle de l'artisan : la photo en vignette quand on l'a encore, sinon son nom. */
export function PieceJointe({ piece }: { piece: PieceDuFil }) {
  const image = piece.type.startsWith("image/");
  if (image && piece.apercu) {
    // eslint-disable-next-line @next/next/no-img-element -- la photo que l'artisan vient de prendre, lue sur son téléphone
    return <img src={piece.apercu} alt={`Photo envoyée : ${piece.nom}`} className="mb-1 max-h-48 w-auto rounded-xl" />;
  }
  const Icone = image ? ImageIcon : FileText;
  return (
    <span className="mb-1 flex items-center gap-2 rounded-xl bg-[#111111]/10 px-2.5 py-1.5 text-[14px] font-semibold">
      <Icone size={18} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 break-all">{piece.nom}</span>
    </span>
  );
}

export function FilDuChantier({ messages }: { messages: readonly MessageDuChantier[] }) {
  return (
    <>
      {messages.map((m) =>
        m.canal === "main" ? (
          <NoteDuFil key={m.id}>{m.texte}</NoteDuFil>
        ) : m.de === "artisan" ? (
          <Bulle key={m.id} de="moi">
            {m.piece ? <PieceJointe piece={m.piece} /> : null}
            {m.texte}
          </Bulle>
        ) : (
          <Bulle key={m.id} de="mobiiz" label="Message de MOBIIZ">
            <TexteMobiiz>{m.texte}</TexteMobiiz>
          </Bulle>
        ),
      )}
    </>
  );
}

/** Ce qu'on peut joindre en cours de discussion : une photo ou un devis PDF. Rend la phrase du refus, ou null. */
export function refusDeLaPiece(f: File): string | null {
  const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const image = f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
  if (!pdf && !image) return "Ce fichier n'est ni une photo ni un PDF.";
  if (f.size > MAX_DOCUMENT_BYTES) return "C'est trop volumineux pour être envoyé. Envoie une photo plus légère ou un PDF de moins de pages.";
  return null;
}

/**
 * LE BOUTON PHOTO DE LA BARRE, PARTOUT LE MÊME (Greg, 24 décembre 2026 : « une seule barre en bas, toujours : photo, texte,
 * micro ») : un seul bouton, sans « capture » : le téléphone propose l'appareil ET la galerie ; le PDF d'un devis passe aussi.
 * Le champ de fichier reste dans la page (jamais dans la barre, qui se redessine pendant la dictée).
 */
export function ChampDePiece({ id, occupe, onFichier }: { id: string; occupe: boolean; onFichier: (f: File) => void }) {
  return (
    <input
      id={id}
      type="file"
      accept="image/*,application/pdf"
      className="sr-only"
      aria-label="Photo ou devis à ajouter au chantier"
      aria-hidden="true"
      tabIndex={-1}
      disabled={occupe}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) onFichier(f);
      }}
    />
  );
}

export function BoutonPhoto({ idPhoto, occupe }: { idPhoto: string; occupe: boolean }) {
  return (
    <label htmlFor={idPhoto} aria-label="Envoyer une photo" className={`pressable grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-[#111111] focus-within:outline-2 ${occupe ? "pointer-events-none opacity-40" : ""}`}>
      <Camera size={23} aria-hidden="true" />
    </label>
  );
}

/**
 * UNE PHOTO OU UN DEVIS EN COURS DE ROUTE (lot A2), le même geste aux questions et sur la liste : la pièce devient une bulle
 * de l'artisan (sa vignette ou son nom), elle complète la MÊME fiche, Mobiiz répond en une ligne ; deux pièces qui se
 * contredisent font une question à deux boutons, comme les autres. Un serveur qui ne sait pas encore le dit en une phrase.
 */
export function useEnvoiDePiece({ quantitatifId, ajouter, onMaj }: { quantitatifId: string | null | undefined; ajouter: (m: { de: "mobiiz" | "moi"; texte: string; piece?: { nom: string; type: string }; boutons?: string[]; attend?: boolean }) => void; onMaj?: ((q: QuantitatifDit) => void) | undefined }) {
  const idPhoto = useId();
  const [apercus, setApercus] = useState<Record<string, string>>({});
  const [enCours, setEnCours] = useState(false);
  const joindre = async (f: File) => {
    const refus = refusDeLaPiece(f);
    if (refus) return ajouter({ de: "mobiiz", texte: refus });
    if (!quantitatifId) return;
    const image = f.type.startsWith("image/");
    if (image) setApercus((a) => ({ ...a, [f.name]: URL.createObjectURL(f) }));
    ajouter({ de: "moi", texte: image ? "Photo envoyée" : "Devis envoyé", piece: { nom: f.name, type: f.type || "application/pdf" } });
    setEnCours(true);
    try {
      const q = await envoyerUnePiece(quantitatifId, f);
      if (!q) return ajouter({ de: "mobiiz", texte: "Je ne peux pas encore lire une pièce ajoutée en cours de route. Dis-moi ce qu'elle contient, je l'ajoute." });
      onMaj?.(q);
      const t = q.message ?? "C'est ajouté à ton chantier.";
      ajouter({ de: "mobiiz", texte: t, ...(q.boutons?.length ? { boutons: q.boutons } : {}), ...(/\?\s*$/.test(t) ? { attend: true } : {}) });
    } catch (e) {
      ajouter({ de: "mobiiz", texte: messageErreur(e) });
    } finally {
      setEnCours(false);
    }
  };
  const avecApercu = (piece: { nom: string; type: string }): PieceDuFil => ({ ...piece, ...(apercus[piece.nom] ? { apercu: apercus[piece.nom]! } : {}) });
  return { idPhoto, enCours, joindre, avecApercu };
}

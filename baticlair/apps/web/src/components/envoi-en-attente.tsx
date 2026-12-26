"use client";

import { MailCheck, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { EVENEMENT_EMAIL_A_CONFIRMER } from "@/lib/envoi-en-attente";
import { useSession } from "@/lib/session";

interface Etat {
  confirme: boolean;
  enAttente: number;
  projectId: string | null;
  /** Des envois ratés pendant la confirmation : « Mes alertes » dit lesquels. */
  rates?: number;
}

/** L'état est relu toutes les 4 secondes, et tout de suite au retour sur l'écran (l'artisan revient de sa messagerie). */
const RELIRE_MS = 4000;

/**
 * « CONFIRME TON E-MAIL POUR ENVOYER » (Greg, 26 décembre 2026) : une feuille au moment de l'envoi, puis un bandeau tant que
 * la demande attend. Dès que l'adresse est confirmée, la demande part toute seule et l'écran le dit.
 */
export function EnvoiEnAttente() {
  const { me } = useSession();
  const aConfirmer = !me.user.emailVerified;
  const [etat, setEtat] = useState<Etat | null>(null);
  const [ouverte, setOuverte] = useState(false);
  const [partie, setPartie] = useState(false);
  const [lien, setLien] = useState<{ pending: boolean; texte: string | null; rate: boolean }>({ pending: false, texte: null, rate: false });
  const attendait = useRef(false);
  const feuille = useRef<HTMLDialogElement>(null);

  const relire = useCallback(async () => {
    const e = await api<Etat>("/v1/envois-en-attente").catch(() => null);
    if (!e) return;
    if (e.enAttente > 0) attendait.current = true;
    if (e.confirme && e.enAttente > 0) {
      // La confirmation n'a pas pu tout faire partir : l'écran termine. Le serveur n'envoie jamais deux fois.
      await api("/v1/envois-en-attente/partir", { method: "POST" }).catch(() => undefined);
      return;
    }
    if (e.confirme && attendait.current) {
      attendait.current = false;
      setPartie(true);
    }
    setEtat(e);
  }, []);

  useEffect(() => {
    if (!aConfirmer) return;
    const t = window.setTimeout(() => void relire(), 0);
    const ouvrir = () => {
      attendait.current = true;
      setLien({ pending: false, texte: null, rate: false });
      setOuverte(true);
      void relire();
    };
    window.addEventListener(EVENEMENT_EMAIL_A_CONFIRMER, ouvrir);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener(EVENEMENT_EMAIL_A_CONFIRMER, ouvrir);
    };
  }, [aConfirmer, relire]);

  const enAttente = (etat?.enAttente ?? 0) > 0;
  useEffect(() => {
    if (!aConfirmer || partie || !(enAttente || ouverte)) return;
    const t = window.setInterval(() => document.visibilityState === "visible" && void relire(), RELIRE_MS);
    const retour = () => document.visibilityState === "visible" && void relire();
    document.addEventListener("visibilitychange", retour);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", retour);
    };
  }, [aConfirmer, partie, enAttente, ouverte, relire]);

  const montree = ouverte || partie;
  useEffect(() => {
    const d = feuille.current;
    if (montree && d && !d.open) d.showModal();
  }, [montree]);

  async function renvoyer() {
    setLien({ pending: true, texte: null, rate: false });
    try {
      await api("/v1/envois-en-attente/lien", { method: "POST" });
      setLien({ pending: false, texte: "Lien renvoyé. Regarde aussi tes spams.", rate: false });
    } catch (e) {
      setLien({ pending: false, texte: messageErreur(e), rate: true });
    }
  }
  const fermer = () => {
    feuille.current?.close();
    setOuverte(false);
    // La demande est partie : le chantier est relu pour le montrer.
    if (partie) window.location.reload();
  };
  const bouton = (
    <>
      <Button variant="secondary" pending={lien.pending} onClick={() => void renvoyer()} className="self-start">
        Renvoyer le lien
      </Button>
      {lien.texte ? (
        <p role={lien.rate ? "alert" : "status"} className={`text-[15px] font-semibold ${lien.rate ? "text-danger" : "text-ok"}`}>
          {lien.texte}
        </p>
      ) : null}
      <Link href="/compte/informations" onClick={fermer} className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold underline underline-offset-4">
        Mauvaise adresse ? La corriger
      </Link>
    </>
  );

  return (
    <>
      {aConfirmer && enAttente && !montree ? (
        <section aria-label="Demande en attente" className="flex flex-col gap-2 rounded-2xl border border-accent/45 bg-surface p-4 shadow-card">
          <p className="text-[16px] font-bold">Confirme ton e-mail pour envoyer (lien envoyé).</p>
          <p className="text-[15px] text-muted">Ta demande est prête : elle part toute seule dès que tu ouvres le lien reçu à {me.user.email}.</p>
          {bouton}
        </section>
      ) : null}
      {montree ? (
        <dialog
          ref={feuille}
          aria-label={partie ? (etat?.rates ? "Un envoi n'est pas parti" : "Ta demande est partie") : "Confirme ton e-mail pour envoyer"}
          onCancel={(e) => {
            e.preventDefault();
            fermer();
          }}
          className="m-0 mt-auto w-full max-w-none rounded-t-[28px] border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-black/55 sm:m-auto sm:max-w-md sm:rounded-[28px]"
        >
          <div className="relative flex flex-col gap-3 px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <button type="button" onClick={fermer} aria-label="Fermer" className="pressable absolute top-3 right-3 grid size-11 place-items-center rounded-full text-muted">
              <X size={20} aria-hidden="true" />
            </button>
            <MailCheck size={34} aria-hidden="true" />
            {partie ? (
              <>
                <h2 className="pr-10 text-[22px] leading-tight font-extrabold">{etat?.rates ? "C'est confirmé, mais un envoi n'est pas parti" : "C'est confirmé, ta demande est partie"}</h2>
                {etat?.rates ? <p className="text-[16px]">Ouvre ta demande et touche « Envoyer » pour le négoce concerné.</p> : null}
                <Button variant="accent" onClick={fermer}>Voir ma demande</Button>
              </>
            ) : (
              <>
                <h2 className="pr-10 text-[22px] leading-tight font-extrabold">Confirme ton e-mail pour envoyer (lien envoyé)</h2>
                <p className="text-[16px]">
                  Ouvre le lien reçu à <strong className="break-all">{me.user.email}</strong>. Ta demande part ensuite toute seule.
                </p>
                {bouton}
              </>
            )}
          </div>
        </dialog>
      ) : null}
    </>
  );
}

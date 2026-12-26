"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorNotice, PageTitle } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { NOM_APP } from "@/lib/nom";

/**
 * « Ne plus recevoir ces e-mails » (RGPD, 24 octobre 2026) : le lien en bas de chaque e-mail de notification. Rien ne
 * change au chargement ; le bouton coupe les e-mails de l'entreprise (les bons de commande partent quand même). Compte →
 * E-mails les remet.
 * RÈGLE CHANGÉE (recette « public », 25 décembre 2026) : avant, la page était titrée « Groupé » et parlait des « e-mails du
 * groupé », alors que le bouton coupe TOUS les e-mails de notification ; et une panne du serveur disait « Ce lien n'est plus
 * valable ». Maintenant le titre et la phrase disent ce qui est coupé, et une panne propose « Réessayer ».
 */
export default function EmailsStopPage() {
  const { jeton } = useParams<{ jeton: string }>();
  const [page, setPage] = useState<{ entreprise: string; coupes: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const [fait, setFait] = useState(false);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    api<{ entreprise: string; coupes: boolean }>(`/v1/emails/stop/${encodeURIComponent(jeton)}`)
      .then((p) => {
        setErreur(null);
        setPage(p);
      })
      .catch((e: unknown) => setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500)));
  }, [jeton, essai]);
  async function confirmer() {
    setPending(true);
    try {
      await api(`/v1/emails/stop/${encodeURIComponent(jeton)}`, { method: "POST" });
      setFait(true);
    } catch (e) {
      setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <PageTitle>E-mails de {NOM_APP}</PageTitle>
      {erreur && erreur.code !== "not_found" ? (
        <ErrorNotice error={erreur} onRetry={() => setEssai((n) => n + 1)} />
      ) : erreur ? (
        <p role="status" className="rounded-xl bg-warn-bg p-4 font-semibold text-warn">
          Ce lien n&apos;est plus valable.
        </p>
      ) : fait || page?.coupes ? (
        <p role="status" className="rounded-xl bg-ok-bg p-4 font-semibold text-ok">
          C&apos;est fait : tu ne recevras plus les e-mails de notification de {NOM_APP}. Les e-mails de ton compte et les bons de commande partent quand même. Tu peux les remettre depuis ton profil.
        </p>
      ) : page ? (
        <>
          <p className="text-[16px] leading-relaxed">
            Ne plus recevoir les e-mails de notification de {NOM_APP} (messages, groupé, rappels){page.entreprise.trim() ? ` pour ${page.entreprise}` : ""} ? Tu verras toujours tout dans l&apos;application.
          </p>
          <Button pending={pending} onClick={confirmer}>
            Ne plus recevoir ces e-mails
          </Button>
        </>
      ) : null}
    </>
  );
}

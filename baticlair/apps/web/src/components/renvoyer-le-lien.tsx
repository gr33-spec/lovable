"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";

/** L'e-mail pas encore confirmé : renvoyer le lien d'un toucher, puis « Réessayer » une fois le lien ouvert. */
export function RenvoyerLeLien({ ensuite = "touche « Réessayer »" }: { ensuite?: string }) {
  const [etat, setEtat] = useState<"pret" | "envoi" | "envoye" | "echec">("pret");
  async function renvoyer() {
    setEtat("envoi");
    try {
      const me = await api<{ user: { email: string } }>("/v1/me");
      await api("/v1/auth/send-verification-email", { method: "POST", body: { email: me.user.email, callbackURL: window.location.href } });
      setEtat("envoye");
    } catch {
      setEtat("echec");
    }
  }
  if (etat === "envoye") return <p role="status" className="text-[15px] leading-snug text-muted">C&apos;est envoyé. Ouvre le lien reçu par e-mail (regarde aussi dans les indésirables), puis {ensuite}.</p>;
  return (
    <>
      <Button variant="secondary" className="min-h-12 w-full" pending={etat === "envoi"} onClick={() => void renvoyer()}>
        Renvoyer le lien de confirmation
      </Button>
      {etat === "echec" ? <p role="alert" className="text-[15px] text-muted">Le lien n&apos;est pas parti. Réessaie dans un instant.</p> : null}
    </>
  );
}

"use client";

import { Bell, Check, MapPin, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useCommunaute } from "@/components/communaute-accueil";
import { Button, PageTitle } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import type { OuvertureGroupe } from "@/lib/ag-v1";

const sansAbonnement = () => () => undefined;

/**
 * L'ONGLET GROUPÉS DANS UN DÉPARTEMENT PAS ENCORE OUVERT (Greg, 26 décembre 2026, mot pour mot) : la phrase, « Me prévenir à
 * l'ouverture » (un toucher) et « Invite un collègue couvreur ». Rien d'autre : aucun article à ajouter, aucune session,
 * rien qui laisse croire à un groupé actif. Le quantitatif, les négoces, la messagerie et le site marchent comme partout.
 */
export function GroupeBientot({ ouverture, surChange }: { ouverture: OuvertureGroupe; surChange: (o: OuvertureGroupe) => void }) {
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const communaute = useCommunaute().data;
  const partageNatif = useSyncExternalStore(sansAbonnement, () => typeof navigator !== "undefined" && typeof navigator.share === "function", () => false);
  const phrase = ouverture.phrase;

  async function attendre() {
    setPending(true);
    setErreur(null);
    try {
      surChange(await api<OuvertureGroupe>("/v1/ag/ouverture/attente", { method: "POST", body: {} }));
    } catch (x) {
      setErreur(messageErreur(x));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 lg:w-full lg:max-w-[44rem]" data-testid="groupe-bientot">
      <div className="flex flex-col gap-1">
        <PageTitle>Achats groupés</PageTitle>
        {ouverture.nom ? (
          <p className="inline-flex items-center gap-1.5 text-[13px] text-muted">
            <MapPin size={14} aria-hidden="true" /> {ouverture.nom} ({ouverture.departement})
          </p>
        ) : null}
      </div>
      <section aria-labelledby="t-groupe-bientot" className="flex flex-col gap-4 rounded-[20px] bg-surface p-5 shadow-card">
        <h2 id="t-groupe-bientot" className="text-[20px] leading-tight font-extrabold tracking-[-0.01em]">
          {phrase?.titre}
        </h2>
        <p className="text-[16px] leading-relaxed">
          {phrase?.texte} <span className="font-semibold">{phrase?.pourLInstant}</span>
        </p>
        {ouverture.attente ? (
          <p role="status" className="inline-flex items-center gap-2 self-start rounded-2xl bg-ok-bg px-3 py-2 text-[15px] font-semibold text-ok">
            <Check size={17} aria-hidden="true" /> C&apos;est noté : on te prévient dès l&apos;ouverture.
          </p>
        ) : (
          <Button onClick={() => void attendre()} pending={pending} className="self-start">
            <Bell size={18} aria-hidden="true" /> Me prévenir à l&apos;ouverture
          </Button>
        )}
        {erreur ? (
          <p role="alert" className="text-[14px] font-semibold text-danger">
            {erreur}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <p className="text-[15px] leading-snug text-muted">Plus vous êtes de couvreurs dans ton département, plus vite on ouvre.</p>
          {partageNatif && communaute ? (
            <button
              type="button"
              onClick={() => void navigator.share({ title: "Mobiiz", text: communaute.invitation.message }).catch(() => undefined)}
              className="pressable inline-flex min-h-12 items-center gap-2 self-start rounded-full border border-line bg-surface px-5 text-[15px] font-semibold"
            >
              <UserPlus size={18} aria-hidden="true" /> Invite un collègue couvreur
            </button>
          ) : (
            <Link href="/compte/inviter" className="pressable inline-flex min-h-12 items-center gap-2 self-start rounded-full border border-line bg-surface px-5 text-[15px] font-semibold">
              <UserPlus size={18} aria-hidden="true" /> Invite un collègue couvreur
            </Link>
          )}
        </div>
      </section>
      <p className="text-[14px] leading-relaxed text-muted">
        En attendant, tout le reste marche chez toi : ton quantitatif, tes demandes de prix à tes négoces, tes messages et ton site.
      </p>
    </div>
  );
}

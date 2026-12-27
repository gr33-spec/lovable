"use client";

import { useBack } from "@/lib/history";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChoixCreation } from "@/components/choix-creation";
import { NouveauQuantitatif } from "@/components/nouveau-quantitatif";
import { SaisirMaListe } from "@/components/saisir-ma-liste";
import { CarteIaBientot, useIaOuverte } from "@/components/communaute-accueil";
import { ChevronLeft, PencilLine } from "lucide-react";
import Link from "next/link";
import { estCauseIaIndisponible, phraseIaIndisponible } from "@baticlair/domain";

/** L'adresse du parcours « Publier un besoin groupé » : sous « Achats groupés », du début à la fin (lot E). */
export const PUBLIER_BESOIN = "/achats-groupes/publier";

/**
 * Direction A (Greg, 12 novembre 2026) : « Créer un quantitatif » n'ouvre plus l'assistant d'office. Sans mode : le choix
 * (« Je saisis ma liste » ou « Mobiiz m'aide »). `?mode=manuel` (et l'ancien `?liste=1`) : la saisie à la main.
 * `?mode=assistant` : l'assistant, avec ses façons d'entrer visibles.
 *
 * UN SEUL OUTIL DE SAISIE (Greg, 16 novembre 2026) : « Créer mon besoin » (achats groupés) ouvre exactement ce même outil ;
 * la liste créée mène alors à l'écran où l'on coche les lignes à grouper. LOT E (Greg, 15 novembre 2026) : ce parcours vit
 * à son adresse, `/achats-groupes/publier` : l'onglet « Achats groupés » reste allumé, le titre dit « Publier un besoin
 * groupé », Retour et le bouton précédent du navigateur ramènent aux achats groupés, un lien profond rouvre le bon écran.
 * L'ancienne adresse (`/chantiers/nouveau?pour=achat-groupe`) y renvoie.
 */
export function PorteCreation({ pour = null }: { pour?: "achat-groupe" | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const mode = params.get("mode") ?? (params.get("liste") === "1" ? "manuel" : null);
  // Une conversation commencée ici, puis la page rechargée : son chantier existe, on la rouvre où elle en est (27 décembre 2026).
  const [commencee] = useState(() => (/^[0-9a-f-]{36}$/.test(params.get("chantier") ?? "") ? params.get("chantier") : null));
  useEffect(() => {
    if (commencee) router.replace(`/chantiers/${commencee}?discussion=1`);
  }, [commencee, router]);
  const ancienne = !pour && params.get("pour") === "achat-groupe";
  useEffect(() => {
    if (ancienne) router.replace(`${PUBLIER_BESOIN}${mode ? `?mode=${mode}` : ""}`);
  }, [ancienne, mode, router]);
  const retour = pour ? PUBLIER_BESOIN : "/chantiers/nouveau";
  // Greg, 19 novembre 2026 : `nouvelle=1` fait marquer la liste « achat-groupe » (elle vit dans Demandes › Groupées).
  const versListe = pour ? (id: string) => `/achats-groupes/quantitatif/${id}?nouvelle=1` : undefined;
  // Règle des retours (Greg, 8 décembre 2026) : ouvert depuis l'accueil (« Photo », « Mon devis », « À la voix »), « Retour »
  // ramène à l'accueil ; depuis l'écran de choix (qui se remplace), à l'écran de choix, comme avant.
  const versAccueil = useBack("/");
  // Depuis l'écran de choix (Greg, 8 décembre 2026) : « Retour » fait comme la flèche du navigateur, il y revient.
  const versChoix = useBack(retour);
  const fermer = params.get("depuis") === "accueil" ? versAccueil : versChoix;
  const ia = useIaOuverte();
  if (ancienne || commencee) return null;
  // Greg, 13 décembre 2026 : l'IA indisponible pendant une dictée ouvre la saisie à la main, avec la phrase qui le dit.
  const sansIa = params.get("ia");
  if (mode === "manuel") return <SaisirMaListe onFermer={fermer} versListe={versListe} pourGroupe={pour === "achat-groupe"} avis={estCauseIaIndisponible(sansIa) ? phraseIaIndisponible(sansIa) : undefined} />;
  // Métier pas encore ouvert (Greg, 11 décembre 2026) : devis, photo et voix « Bientôt », la saisie à la main à la place.
  if (mode === "assistant" && !ia) return <IaBientot base={pour ? PUBLIER_BESOIN : "/chantiers/nouveau"} onFermer={fermer} />;
  if (mode === "assistant") return <NouveauQuantitatif onFermer={fermer} versListe={versListe} />;
  return <ChoixCreation pour={pour} />;
}

/** Devis, photo ou voix demandés par un métier pas encore ouvert : jamais un écran vide, la saisie à la main à la place. */
function IaBientot({ base, onFermer }: { base: string; onFermer: () => void }) {
  return (
    <div className="flex flex-col gap-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:max-w-[40rem] lg:pb-0">
      <button type="button" onClick={onFermer} className="pressable bouton-nuit inline-flex min-h-11 items-center gap-1 self-start rounded-full pr-4 pl-3 text-[14px] font-semibold">
        <ChevronLeft size={18} aria-hidden="true" />
        Retour
      </button>
      <h1 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.03em]">Ton métier arrive bientôt</h1>
      <CarteIaBientot />
      <Link href={`${base}?mode=manuel`} replace className="pressable flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-[17px] font-extrabold text-on-accent">
        <PencilLine size={20} aria-hidden="true" />
        Je saisis ma liste
      </Link>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { BarreEnregistrer } from "@/components/admin-menu";
import {
  Card,
  ErrorNotice,
  INPUT,
  SectionTitle,
  Spinner,
} from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

interface EtatPacks {
  actif: boolean;
  comptesDeTest: string[];
  source: "admin" | "defaut";
}

/**
 * LES MÉTIERS À L'ESSAI (Greg, 24 décembre 2026 : « Les autres métiers sont préparés derrière un interrupteur, visibles
 * seulement sur les comptes de test. Aucun artisan ne doit les voir tant que je ne les ouvre pas. »). L'interrupteur et la
 * liste des comptes de test (une adresse par ligne, e-mail confirmé obligatoire). Éteint, ou pour tout autre compte :
 * l'écran d'essai et ses routes répondent « introuvable ». Appliqué en quinze secondes, noté au journal de l'admin.
 */
export function ReglagePacks() {
  const charger = useCallback(
    (signal: AbortSignal) =>
      api<EtatPacks>("/v1/admin/vue/reglages/packs", { signal }),
    [],
  );
  const { data, error, reload } = useResource(charger);
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Métiers à l&apos;essai (comptes de test)</SectionTitle>
      {error ? (
        <ErrorNotice error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <Formulaire
          key={`${data.actif}:${data.comptesDeTest.join(",")}`}
          data={data}
          reload={reload}
        />
      )}
    </Card>
  );
}

function Formulaire({ data, reload }: { data: EtatPacks; reload: () => void }) {
  const [actif, setActif] = useState(data.actif);
  const [comptes, setComptes] = useState(data.comptesDeTest.join("\n"));
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(
    null,
  );
  const liste = comptes
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const change =
    actif !== data.actif || liste.join("\n") !== data.comptesDeTest.join("\n");
  async function enregistrer() {
    if (occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/packs", {
        method: "POST",
        body: { actif, comptes: liste },
      });
      setMessage({
        ok: true,
        texte: actif
          ? `Enregistré : ${liste.length} compte${liste.length > 1 ? "s" : ""} de test ${liste.length > 1 ? "voient" : "voit"} les métiers à l'essai.`
          : "Enregistré : plus personne ne voit les métiers à l'essai.",
      });
      reload();
    } catch (x) {
      setMessage({
        ok: false,
        texte: `Rien n'est changé : ${messageErreur(x)}`,
      });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void enregistrer();
      }}
    >
      <p className="text-[15px] text-muted">
        Zinguerie seule, charpente, isolation et plaquiste, menuiserie,
        maçonnerie, peinture, plomberie, électricité. Aucun artisan ne les voit
        : seulement les comptes de test ci-dessous, sur l&apos;écran{" "}
        <Link href="/essai-metiers" className="underline">
          Essai des métiers
        </Link>
        .
      </p>
      <label className="flex min-h-11 items-center gap-3 text-[16px] font-semibold">
        <input
          type="checkbox"
          className="size-6"
          checked={actif}
          onChange={(e) => setActif(e.target.checked)}
        />
        Montrer les métiers à l&apos;essai aux comptes de test
      </label>
      <label className="flex flex-col gap-1 text-[15px] font-semibold">
        Comptes de test (une adresse e-mail par ligne)
        <textarea {...TEXTE_LIBRE}
          className={`${INPUT} min-h-24`}
          value={comptes}
          onChange={(e) => setComptes(e.target.value)}
          placeholder="adresse@exemple.fr"
          spellCheck={false}
          autoCapitalize="none"
        />
      </label>
      <p className="text-[14px] text-muted">
        L&apos;adresse doit être celle du compte, e-mail confirmé. 50 comptes au
        plus.
      </p>
      <BarreEnregistrer
        type="submit"
        change={change}
        pending={occupe}
        message={message}
      >
        Enregistrer les métiers à l&apos;essai
      </BarreEnregistrer>
    </form>
  );
}

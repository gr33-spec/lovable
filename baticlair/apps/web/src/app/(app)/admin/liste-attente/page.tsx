"use client";

import Link from "next/link";
import { useCallback } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Inscrits {
  total: number;
  essai: number;
  parMetier: { metier: string; libelle: string; nombre: number; essai: number }[];
  parDepartement: { code: string | null; nom: string; nombre: number; essai: number }[];
}
interface ListeAttente {
  inscritsParMetier: Inscrits;
  total: number;
  /** Greg, 12 décembre 2026 : les entreprises à prévenir à l'ouverture de Missions. */
  missions: number;
  parMetier: { metier: string; libelle: string; nombre: number }[];
  parDepartement: { code: string | null; nom: string; nombre: number }[];
  inscrits: { id: string; email: string; metier: string; libelle: string; departement: string | null; nomDepartement: string | null; source: string | null; le: string; etat: "inscrit" | "prevenu" | "desinscrit"; compte: boolean }[];
}
const quand = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/**
 * LA LISTE D'ATTENTE DES MÉTIERS (Greg, 19 novembre 2026) : les artisans d'un métier pas encore ouvert qui ont laissé
 * leur e-mail à l'inscription. Le décompte par métier et par département d'abord, puis les inscrits. Lecture seule ;
 * chaque consultation est au journal de l'admin.
 */
export default function AdminListeAttente() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/liste-attente" />
      <PorteAdmin>
        <Liste />
      </PorteAdmin>
    </div>
  );
}

function Decompte({ titre, lignes, id }: { titre: string; lignes: { cle: string; libelle: string; nombre: number }[]; id: string }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby={id}>
      <h2 id={id} className="text-[20px] font-extrabold">
        {titre}
      </h2>
      <Card className="p-0">
        <ul className="divide-y divide-line">
          {lignes.map((l) => (
            <li key={l.cle} className="flex min-h-12 items-center justify-between gap-3 px-4 text-[15px]">
              <span className="font-semibold">{l.libelle}</span>
              <span className="tabular-nums font-extrabold">{l.nombre}</span>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function Liste() {
  const charger = useCallback((signal: AbortSignal) => api<ListeAttente>("/v1/admin/liste-attente", { signal }), []);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const i = data.inscritsParMetier;
  const inscrits = (
    <>
      <Link href="/admin/prevenir" className="pressable inline-flex min-h-12 items-center self-start rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent">
        Prévenir les inscrits d&apos;un métier
      </Link>
      <Link href="/admin/invitations" className="flex min-h-11 items-center self-start text-[16px] font-semibold underline underline-offset-4">
        Qui a invité qui
      </Link>
      <p className="text-[16px]">
        <strong className="text-[22px] tabular-nums">{i.total}</strong> entreprise{i.total > 1 ? "s" : ""} inscrite{i.total > 1 ? "s" : ""}, dont{" "}
        <strong className="tabular-nums">{i.essai}</strong> par la carte (nouvel onboarding).
      </p>
      <Decompte id="t-inscrits-metiers" titre="Inscrits par métier" lignes={i.parMetier.map((m) => ({ cle: m.metier, libelle: m.libelle, nombre: m.nombre }))} />
      <Decompte
        id="t-inscrits-departements"
        titre="Inscrits par département"
        lignes={i.parDepartement.map((d) => ({ cle: d.code ?? "aucun", libelle: d.code ? `${d.code} · ${d.nom}` : d.nom, nombre: d.nombre }))}
      />
    </>
  );
  // Missions fermée au lancement (Greg, 12 décembre 2026) : combien d'entreprises ont touché « Préviens-moi à l'ouverture ».
  const missions = (
    <Card className="flex flex-col gap-1 border-accent/50 p-4" aria-labelledby="t-missions">
      <h2 id="t-missions" className="text-[17px] font-extrabold">
        Préviens-moi Missions
      </h2>
      <p className="text-[16px]">
        <strong className="text-[26px] tabular-nums">{data.missions}</strong> entreprise{data.missions > 1 ? "s" : ""} à prévenir à l&apos;ouverture de Missions.
      </p>
      <p className="text-[14px] text-muted">Leurs adresses sont dans « Les inscrits » (Missions (préviens-moi)).</p>
    </Card>
  );
  if (data.total === 0)
    return (
      <>
        {missions}
        {inscrits}
      </>
    );
  return (
    <>
      {missions}
      {inscrits}
      <h2 className="mt-4 text-[22px] font-extrabold">Liste d&apos;attente (e-mail d&apos;ouverture)</h2>
      <p className="text-[16px]">
        <strong className="text-[22px] tabular-nums">{data.total}</strong> artisan{data.total > 1 ? "s" : ""} en attente d&apos;un métier.
      </p>
      <Decompte id="t-metiers" titre="En attente, par métier" lignes={data.parMetier.map((m) => ({ cle: m.metier, libelle: m.libelle, nombre: m.nombre }))} />
      <Decompte id="t-departements" titre="En attente, par département" lignes={data.parDepartement.map((d) => ({ cle: d.code ?? "aucun", libelle: d.code ? `${d.code} · ${d.nom}` : d.nom, nombre: d.nombre }))} />
      <section className="flex flex-col gap-2" aria-labelledby="t-inscrits">
        <h2 id="t-inscrits" className="text-[20px] font-extrabold">
          Les inscrits
        </h2>
        <ul className="flex flex-col gap-2">
          {data.inscrits.map((i) => (
            <li key={i.id}>
              <Card className="flex flex-col gap-0.5 p-4 text-[15px]">
                <span className="font-semibold break-all">{i.email}</span>
                <span className="text-muted">
                  {i.libelle} · {i.nomDepartement ?? "Département non indiqué"} · {quand(i.le)}
                  {i.compte ? " · a un compte" : i.source && i.source !== "inscription" ? ` · depuis /${i.source}` : ""}
                  {i.etat === "prevenu" ? " · prévenu" : i.etat === "desinscrit" ? " · désinscrit" : ""}
                </span>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

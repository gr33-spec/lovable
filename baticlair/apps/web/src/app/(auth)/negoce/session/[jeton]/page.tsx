"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorNotice, INPUT, PageTitle, Skeleton } from "@/components/ui";
import { api, ApiError, messageErreur } from "@/lib/api";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/** Ce que l'API rend pour le lien d'un négoce (`GET /v1/negoce-session/:jeton`). */
interface PageSession {
  negoce: string;
  session: number;
  famille: string;
  departement: { code: string; nom: string };
  ouverte: boolean;
  reponsesAvant: string | null;
  references: { referenceId: string; libelle: string; quantite: number; enClair?: string; unite: string }[];
  livraisons: { nombre: number; retraits: number; communes: string[]; codesPostaux?: { codePostal: string; commune: string | null; chantiers: number }[] };
  informations: string[];
  refuse: boolean;
  repriseOuverte?: boolean;
  offre: null | {
    siret: string;
    lignes: { referenceId: string; prixUnitaireHt: number | null; conditionnement: string; disponibilite: "stock" | "delai" | null; delaiJours: number | null }[];
    livraison: { fraisParLivraisonHt: number | null; fraisParCodePostal?: Record<string, number>; villeDepot?: string; francoAPartirDeHt: number | null; retraitPossible: boolean; conditions: string };
    validiteJusquau: string;
    totalHt: number | null;
    applicableIndividuellement: boolean;
    pdfNom: string;
    deposeLe: string;
  };
}

/** Le devis PDF : 10 Mo au plus ; au-delà de 3 Mo il part en morceaux (Vercel refuse toute requête de plus de 4,5 Mo). */
const PDF_MAX = 10 * 1024 * 1024;
const MORCEAU = 3 * 1024 * 1024;
const TROP_LOURD = "Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger.";
const PAS_UN_PDF = "Format non accepté : déposez votre devis en PDF.";
const VIDE = "Ce fichier est vide. Choisissez-en un autre.";
const idEnvoi = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-envoi`);
const dateHeure = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

const lisible = (t: string) => t.replace(/ /g, " ");
const nombre = (q: number) => lisible(q.toLocaleString("fr-FR", { maximumFractionDigits: 3 }));
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }) : "—");
const nb = (v: string) => (v.trim() ? Number(v.replace(/\s/g, "").replace(",", ".")) : null);
const texte = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

interface Ligne { prix: string; conditionnement: string; disponibilite: "stock" | "delai" | ""; delai: string }

/**
 * LE FORMULAIRE DU NÉGOCE (Greg, 29 novembre 2026) : un lien sécurisé, sans compte. Le tableau identique pour tous les
 * négoces (totaux par référence), les livraisons à chiffrer (communes seulement), ce que le négoce doit savoir, puis
 * SIRET, prix HT, conditionnements, disponibilités, livraison, validité, total, devis PDF obligatoire et la case de
 * conformité. Vouvoiement (texte destiné aux négoces).
 */
export default function PageNegoceSession() {
  const { jeton } = useParams<{ jeton: string }>();
  const [page, setPage] = useState<PageSession | null>(null);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const [siret, setSiret] = useState("");
  const [lignes, setLignes] = useState<Record<string, Ligne>>({});
  // LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : un prix de livraison par code postal de chantier, sur une ligne à part.
  const [fraisCp, setFraisCp] = useState<Record<string, string>>({});
  const [ville, setVille] = useState("");
  const [franco, setFranco] = useState("");
  const [conditions, setConditions] = useState("");
  const [validite, setValidite] = useState("");
  const [total, setTotal] = useState("");
  const [individuel, setIndividuel] = useState(false);
  const [conforme, setConforme] = useState(false);
  const [pdf, setPdf] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [avance, setAvance] = useState<string | null>(null);
  const champPdf = useRef<HTMLInputElement>(null);
  // Rejeu du 25 décembre 2026 : le refus du dernier fichier choisi reste dit à « Envoyer mon offre », sans aucune requête
  // (avant : le message s'effaçait et le serveur répondait « Le devis PDF officiel est obligatoire »).
  const [refusPdf, setRefusPdf] = useState<string | null>(null);

  /** Le fichier choisi ou lâché : vérifié ICI, avant tout envoi (recette du 25 décembre 2026). */
  function choisirPdf(f: File | null) {
    if (!f) {
      setRefusPdf(null);
      return setPdf(null);
    }
    const refus = f.type !== "application/pdf" && !/\.pdf$/i.test(f.name) ? PAS_UN_PDF : f.size === 0 ? VIDE : f.size > PDF_MAX ? TROP_LOURD : null;
    setRefusPdf(refus);
    if (refus) {
      setPdf(null);
      if (champPdf.current) champPdf.current.value = "";
      return setMsg({ ok: false, texte: refus });
    }
    setMsg(null);
    setPdf(f);
  }
  // Un fichier lâché n'importe où sur la page ne la remplace jamais par le PDF : il devient le devis joint.
  const lacher = useRef<(f: File | null) => void>(() => undefined);
  useEffect(() => {
    lacher.current = choisirPdf;
  });
  useEffect(() => {
    const avecFichier = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const survole = (e: DragEvent) => {
      if (avecFichier(e)) e.preventDefault();
    };
    const lache = (e: DragEvent) => {
      if (!avecFichier(e)) return;
      e.preventDefault();
      if (champPdf.current) lacher.current(e.dataTransfer?.files?.[0] ?? null);
    };
    window.addEventListener("dragover", survole);
    window.addEventListener("drop", lache);
    return () => {
      window.removeEventListener("dragover", survole);
      window.removeEventListener("drop", lache);
    };
  }, []);

  function remplir(p: PageSession) {
    setPage(p);
    const o = p.offre;
    if (!o) return;
    setSiret(o.siret);
    setLignes(Object.fromEntries(o.lignes.map((l) => [l.referenceId, { prix: texte(l.prixUnitaireHt), conditionnement: l.conditionnement, disponibilite: l.disponibilite ?? "", delai: texte(l.delaiJours) }])));
    setFraisCp(Object.fromEntries((p.livraisons.codesPostaux ?? []).map((c) => [c.codePostal, texte(o.livraison.fraisParCodePostal?.[c.codePostal] ?? o.livraison.fraisParLivraisonHt)])));
    setVille(o.livraison.villeDepot ?? "");
    setFranco(texte(o.livraison.francoAPartirDeHt));
    setConditions(o.livraison.conditions);
    setValidite(o.validiteJusquau);
    setTotal(texte(o.totalHt));
    setIndividuel(o.applicableIndividuellement);
  }
  useEffect(() => {
    const c = new AbortController();
    api<PageSession>(`/v1/negoce-session/${jeton}`, { signal: c.signal }).then(remplir, (e: unknown) => setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500)));
    return () => c.abort();
  }, [jeton]);

  if (erreur) return <ErrorNotice error={erreur} vous />;
  if (!page) return <Skeleton card="h-60" label="Chargement…" />;
  const ligne = (id: string): Ligne => lignes[id] ?? { prix: "", conditionnement: "", disponibilite: "", delai: "" };
  const majLigne = (id: string, m: Partial<Ligne>) => setLignes((l) => ({ ...l, [id]: { ...ligne(id), ...m } }));
  const detail = page.references.reduce((t, r) => t + (nb(ligne(r.referenceId).prix) ?? 0) * r.quantite, 0);

  async function envoyer() {
    if (!page) return;
    if (refusPdf && !pdf) return setMsg({ ok: false, texte: refusPdf });
    setPending(true);
    setMsg(null);
    const offre = {
      siret: siret.replace(/\s/g, ""),
      lignes: page.references.map((r) => {
        const l = ligne(r.referenceId);
        return { referenceId: r.referenceId, prixUnitaireHt: nb(l.prix), conditionnement: l.conditionnement, disponibilite: l.disponibilite || null, delaiJours: l.disponibilite === "delai" ? nb(l.delai) : null };
      }),
      livraison: {
        fraisParCodePostal: Object.fromEntries(Object.entries(fraisCp).flatMap(([cp, v]) => (nb(v) === null ? [] : [[cp, nb(v)]]))),
        villeDepot: ville,
        francoAPartirDeHt: nb(franco),
        retraitPossible: true,
        conditions,
      },
      validiteJusquau: validite,
      totalHt: nb(total),
      applicableIndividuellement: individuel,
      confirmeConforme: conforme,
    };
    const corps = new FormData();
    corps.set("offre", JSON.stringify(offre));
    try {
      if (pdf && pdf.size <= MORCEAU) corps.set("pdf", pdf);
      else if (pdf) {
        const envoi = idEnvoi();
        const morceaux = Math.ceil(pdf.size / MORCEAU);
        for (let rang = 0; rang < morceaux; rang++) {
          setAvance(`Envoi du devis… ${Math.round((rang / morceaux) * 100)} %`);
          const m = new FormData();
          m.append("envoi", envoi);
          m.append("rang", String(rang));
          m.append("morceau", pdf.slice(rang * MORCEAU, (rang + 1) * MORCEAU), "morceau");
          await api(`/v1/negoce-session/${jeton}/morceau`, { method: "POST", body: m });
        }
        corps.set("envoi", envoi);
        corps.set("morceaux", String(morceaux));
        corps.set("nom", pdf.name);
      }
      remplir(await api<PageSession>(`/v1/negoce-session/${jeton}`, { method: "POST", body: corps }));
      setPdf(null);
      if (champPdf.current) champPdf.current.value = "";
      setMsg({ ok: true, texte: "Merci, votre offre est enregistrée. Vous pouvez la corriger jusqu'à l'échéance." });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError("internal_error", 500);
      // Jamais « Erreur 500 » ni « Cette demande n'est pas acceptée » pour une question de taille (25 décembre 2026).
      setMsg({
        ok: false,
        texte:
          err.status === 413
            ? TROP_LOURD
            : err.status === 0
              ? "Pas de connexion internet : réessayez dès que le réseau revient. Votre saisie est gardée."
              : err.status >= 500 || err.code === "internal_error"
                ? "Un problème est survenu de notre côté. Votre saisie est gardée, réessayez dans un instant."
                : messageErreur(err, { pdf_requis: "Le devis PDF officiel est obligatoire.", pdf_invalide: PAS_UN_PDF, pdf_trop_lourd: TROP_LOURD, envoi_incomplet: "L'envoi a été interrompu. Réessayez dans un instant.", delai_passe: "Le délai de réponse est passé." }, { vous: true }),
      });
    } finally {
      setAvance(null);
      setPending(false);
    }
  }
  async function refuser() {
    if (!window.confirm("Vous ne chiffrez pas cette demande ? Vous ne serez plus relancé pour celle-ci.")) return;
    await api(`/v1/negoce-session/${jeton}/refus`, { method: "POST" });
    setPage({ ...page!, refuse: true, ouverte: false });
  }
  // « Revenir sur mon refus » (Greg, 26 décembre 2026) : tant que le délai court, le formulaire revient.
  async function reprendre() {
    setPending(true);
    setMsg(null);
    try {
      setPage(await api(`/v1/negoce-session/${jeton}/reprendre`, { method: "POST" }));
    } catch (e) {
      setMsg({ ok: false, texte: messageErreur(e, { delai_passe: "Le délai de réponse est passé." }, { vous: true }) });
    } finally {
      setPending(false);
    }
  }

  return (
    <div data-page-negoce className="flex flex-col gap-5">
      <PageTitle>Demande de prix groupée</PageTitle>
      <p className="text-[16px]">
        Bonjour {page.negoce}, voici une demande de prix regroupée de plusieurs artisans du département {page.departement.nom} ({page.departement.code}) : {page.famille.toLowerCase()}. Votre prix est attendu avant le <strong>{date(page.reponsesAvant)}</strong>.
      </p>
      {page.refuse ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-ground p-4">
          <p className="text-[16px] font-semibold">Vous avez indiqué ne pas chiffrer cette demande. Merci de votre réponse.</p>
          {page.repriseOuverte !== false ? (
            <Button variant="secondary" className="self-start" pending={pending} onClick={() => void reprendre()}>
              Revenir sur mon refus
            </Button>
          ) : null}
          {msg && !msg.ok ? (
            <p role="alert" className="text-[15px] font-semibold text-danger">
              {msg.texte}
            </p>
          ) : null}
        </div>
      ) : null}
      {/* Recette du 25 décembre 2026 : le négoce qui a répondu le lit, avant comme après le délai. */}
      {page.offre && !page.refuse ? (
        <section aria-label="Votre offre" className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
          <p role="status" className="text-[17px] font-extrabold">
            Votre offre a bien été reçue le {dateHeure(page.offre.deposeLe)}.
          </p>
          <p className="text-[15px] text-muted">
            Devis joint : {page.offre.pdfNom}
            {page.offre.totalHt != null ? ` · total ${lisible(page.offre.totalHt.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} € HT` : ""}.
          </p>
          <p className="text-[15px] text-muted">{page.ouverte ? "Vous pouvez la corriger ci-dessous jusqu'à l'échéance." : "Le délai de réponse est passé : elle ne se modifie plus."}</p>
        </section>
      ) : null}
      {!page.ouverte && !page.refuse && !page.offre ? <p className="rounded-2xl bg-ground p-4 text-[16px] font-semibold">Le délai de réponse est passé.</p> : null}

      <section aria-labelledby="t-besoins" className="flex flex-col gap-2">
        <h2 id="t-besoins" className="text-[18px] font-extrabold">
          Les quantités totales
        </h2>
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
          {page.references.map((r) => (
            <li key={r.referenceId} className="flex flex-col p-3">
              <span className="text-[16px] font-bold">{r.libelle}</span>
              <span className="text-[15px] text-muted">
                {r.enClair ?? nombre(r.quantite)} · prix demandé {r.unite}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-[15px] text-muted">
          {page.livraisons.nombre} livraison{page.livraisons.nombre > 1 ? "s" : ""} sur chantier{page.livraisons.communes.length ? ` (${page.livraisons.communes.join(", ")})` : ""}
          {page.livraisons.retraits ? `, ${page.livraisons.retraits} retrait${page.livraisons.retraits > 1 ? "s" : ""} au dépôt` : ""}. La livraison se chiffre à part, pour chaque code postal.
        </p>
      </section>

      <section aria-labelledby="t-savoir" className="flex flex-col gap-2 rounded-2xl bg-warn-bg p-4">
        <h2 id="t-savoir" className="text-[17px] font-extrabold">
          À savoir avant de chiffrer
        </h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
          {page.informations.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </section>

      {page.ouverte ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void envoyer();
          }}
        >
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            SIRET de votre établissement
            <input className={INPUT} inputMode="numeric" autoComplete="off" value={siret} onChange={(e) => setSiret(e.target.value)} placeholder="14 chiffres" required />
          </label>
          {page.references.map((r) => {
            const l = ligne(r.referenceId);
            return (
              <fieldset key={r.referenceId} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
                <legend className="px-1 text-[16px] font-bold">{r.libelle}</legend>
                <label className="flex flex-col gap-1 text-[15px] font-semibold">
                  Prix unitaire HT ({r.unite})
                  <input className={INPUT} inputMode="decimal" value={l.prix} onChange={(e) => majLigne(r.referenceId, { prix: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1 text-[15px] font-semibold">
                  Unité de vente et conditionnement
                  <input className={INPUT} value={l.conditionnement} onChange={(e) => majLigne(r.referenceId, { conditionnement: e.target.value })} placeholder="Comme sur votre devis (palette, botte, paquet…)" />
                </label>
                <label className="flex flex-col gap-1 text-[15px] font-semibold">
                  Disponibilité
                  <select className={INPUT} value={l.disponibilite} onChange={(e) => majLigne(r.referenceId, { disponibilite: e.target.value as Ligne["disponibilite"] })}>
                    <option value="">Choisir</option>
                    <option value="stock">En stock</option>
                    <option value="delai">Sous un délai</option>
                  </select>
                </label>
                {l.disponibilite === "delai" ? (
                  <label className="flex flex-col gap-1 text-[15px] font-semibold">
                    Délai (jours)
                    <input className={INPUT} inputMode="numeric" value={l.delai} onChange={(e) => majLigne(r.referenceId, { delai: e.target.value })} />
                  </label>
                ) : null}
              </fieldset>
            );
          })}
          <fieldset className="flex flex-col gap-2 rounded-2xl border border-line p-3">
            <legend className="px-1 text-[16px] font-bold">Livraison</legend>
            {(page.livraisons.codesPostaux ?? []).map((c) => (
              <label key={c.codePostal} className="flex flex-col gap-1 text-[15px] font-semibold">
                Livraison {c.codePostal}
                {c.commune ? ` ${c.commune}` : ""}
                {c.chantiers > 1 ? ` (${c.chantiers} chantiers)` : ""}, HT par livraison (0 si franco)
                <input className={INPUT} inputMode="decimal" value={fraisCp[c.codePostal] ?? ""} onChange={(e) => setFraisCp((x) => ({ ...x, [c.codePostal]: e.target.value }))} />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-[15px] font-semibold">
              Ville de votre dépôt (où l&apos;artisan peut venir chercher)
              <input className={INPUT} value={ville} maxLength={80} autoComplete="address-level2" onChange={(e) => setVille(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[15px] font-semibold">
              Franco à partir de (HT par commande, facultatif)
              <input className={INPUT} inputMode="decimal" value={franco} onChange={(e) => setFranco(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[15px] font-semibold">
              Conditions (délai, zone, horaires…)
              <textarea {...TEXTE_LIBRE} className={`${INPUT} min-h-24 py-3`} value={conditions} onChange={(e) => setConditions(e.target.value)} maxLength={600} />
            </label>
          </fieldset>
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Offre valable jusqu&apos;au
            <input className={INPUT} type="date" value={validite} onChange={(e) => setValidite(e.target.value)} required />
          </label>
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Montant total HT de votre devis
            <input className={INPUT} inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
            {detail > 0 ? <span className="text-[14px] font-normal text-muted">D&apos;après vos prix : {lisible(detail.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} € HT hors livraison.</span> : null}
          </label>
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Votre devis PDF officiel (obligatoire{page.offre ? " ; déjà reçu : " + page.offre.pdfNom : ""})
            <input ref={champPdf} type="file" accept="application/pdf" className="text-[15px]" onChange={(e) => choisirPdf(e.target.files?.[0] ?? null)} />
            <span className="text-[14px] font-normal text-muted">
              PDF, 10 Mo au plus.<span className="souris-seulement"> Vous pouvez aussi glisser le fichier sur cette page.</span>
              {pdf ? ` Fichier choisi : ${pdf.name}.` : ""}
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-2 text-[16px]">
            <input type="checkbox" className="mt-1" checked={individuel} onChange={(e) => setIndividuel(e.target.checked)} /> Mon tarif s&apos;applique aussi à un artisan qui commande seul.
          </label>
          <label className="flex min-h-11 items-start gap-2 text-[16px] font-semibold">
            <input type="checkbox" className="mt-1" checked={conforme} onChange={(e) => setConforme(e.target.checked)} required /> Les informations saisies correspondent à mon devis PDF joint.
          </label>
          {msg ? (
            <p role={msg.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>
              {msg.texte}
            </p>
          ) : null}
          <Button type="submit" pending={pending} disabled={!conforme}>
            {page.offre ? "Mettre à jour mon offre" : "Envoyer mon offre"}
          </Button>
          {avance ? (
            <p role="status" className="text-center text-[14px] text-muted tabular-nums">
              {avance}
            </p>
          ) : null}
          {!page.offre ? (
            <button type="button" className="min-h-11 self-center text-[15px] font-semibold underline underline-offset-4" onClick={() => void refuser()}>
              Je ne chiffre pas cette demande
            </button>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

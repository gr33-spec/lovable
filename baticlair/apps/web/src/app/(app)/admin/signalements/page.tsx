"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { BarreEnregistrer, EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Button, Card, ErrorNotice, INPUT, Spinner } from "@/components/ui";
import { api, getActiveCompanyId, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

type Statut = "nouveau" | "en_cours" | "corrige";
interface Signalement {
  id: string;
  createdAt: string;
  statut: Statut;
  origine: string;
  page: string;
  message: string;
  email: string | null;
  contexte: string | null;
  capture: boolean;
  resume: string | null;
  gravite: "bloquant" | "genant" | "detail" | null;
  correctionValidee: string | null;
  corrigeLe: string | null;
  mailCorrigeLe: string | null;
  prevenuLe: string | null;
  messagePrevenu: string | null;
  artisan: { id: string; entreprise: string } | null;
  messagePropose: string;
}
interface Erreur {
  id: string;
  sorte: "ecran" | "serveur" | "envoi";
  page: string;
  message: string;
  nombre: number;
  premiereLe: string;
  derniereLe: string;
  statut: "nouveau" | "en_cours" | "regle";
  artisan: { id: string; entreprise: string };
}
const SORTES: Record<string, string> = { ecran: "Plantage d'un écran", serveur: "Erreur serveur", envoi: "Échec d'un envoi" };
const STATUTS: { id: Statut; libelle: string }[] = [
  { id: "nouveau", libelle: "Nouveau" },
  { id: "en_cours", libelle: "En cours" },
  { id: "corrige", libelle: "Corrigé" },
];
const ORIGINES: Record<string, string> = { artisan: "Artisan", negoce: "Négoce", public: "Page publique" };
const quand = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * LES SIGNALEMENTS (Greg, 13 novembre 2026) : la liste par statut (nouveau, en cours, corrigé), la page et la capture
 * jointes, le résumé du réparateur, « Valider la correction » (rien n'est corrigé avant), puis « Marquer corrigé ».
 * RÈGLE CHANGÉE (Greg, 9 décembre 2026) : « Marquer corrigé » propose un message déjà rempli et modifiable ; « Envoyer » le
 * met dans la cloche de l'artisan et dans un e-mail, « Ne pas prévenir » marque corrigé sans rien envoyer. Chaque
 * signalement dit qui l'a envoyé (lien vers sa fiche), l'écran et l'heure ; les erreurs techniques ont leur onglet.
 */
export default function AdminSignalementsPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin/pilotage" />
      <EnteteAdmin href="/admin/signalements" />
      <PorteAdmin>
        <Suspense fallback={<Spinner />}>
          <Vues />
        </Suspense>
      </PorteAdmin>
    </div>
  );
}

function Vues() {
  const params = useSearchParams();
  const [vue, setVue] = useState<"signalements" | "erreurs">(params.get("vue") === "erreurs" ? "erreurs" : "signalements");
  return (
    <>
      <div role="tablist" aria-label="Remontées" className="flex gap-2 border-b border-line">
        {(["signalements", "erreurs"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={vue === v} onClick={() => setVue(v)} className={`min-h-11 border-b-2 px-3 text-[16px] font-bold ${vue === v ? "border-ink" : "border-transparent text-muted"}`}>
            {v === "signalements" ? "Signalements" : "Erreurs techniques"}
          </button>
        ))}
      </div>
      {vue === "signalements" ? <Liste seul={params.get("id")} /> : <Erreurs />}
    </>
  );
}

function Liste({ seul }: { seul: string | null }) {
  const [statut, setStatut] = useState<Statut | null>(null);
  const [tous, setTous] = useState(!seul);
  const charger = useCallback((signal: AbortSignal) => api<{ signalements: Signalement[]; comptes: Record<Statut, number> }>(`/v1/admin/signalements${statut ? `?statut=${statut}` : ""}`, { signal }), [statut]);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const liste = tous || !seul ? data.signalements : data.signalements.filter((s) => s.id === seul);
  return (
    <>
      {!tous && seul ? (
        <button type="button" onClick={() => setTous(true)} className="min-h-11 self-start text-[15px] font-semibold text-accent-text underline">
          Voir tous les signalements
        </button>
      ) : null}
      <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={statut === null} onClick={() => setStatut(null)} className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold ${statut === null ? "border-ink bg-ink text-white" : "border-line"}`}>
          Tous
        </button>
        {STATUTS.map((s) => (
          <button key={s.id} type="button" aria-pressed={statut === s.id} onClick={() => setStatut(s.id)} className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold ${statut === s.id ? "border-ink bg-ink text-white" : "border-line"}`}>
            {s.libelle} · {data.comptes[s.id]}
          </button>
        ))}
      </div>
      {liste.length === 0 ? (
        <Card className="p-5 text-[16px]">Aucun signalement ici.</Card>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Signalements">
          {liste.map((s) => (
            <li key={s.id}>
              <Ligne s={s} onFait={reload} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Ligne({ s, onFait }: { s: Signalement; onFait: () => void }) {
  const [resume, setResume] = useState(s.resume ?? "");
  const [gravite, setGravite] = useState(s.gravite ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [prevenir, setPrevenir] = useState<string | null>(null);
  const changeResume = resume.trim() !== (s.resume ?? "").trim() || gravite !== (s.gravite ?? "");
  async function suivre(geste: string, body: Record<string, unknown>) {
    setErreur(null);
    setEnregistre(false);
    setEnvoi(geste);
    try {
      await api(`/v1/admin/signalements/${s.id}`, { method: "PUT", body });
      if (geste === "resume") setEnregistre(true);
      if (geste === "corrige" || geste === "prevenir") setPrevenir(null);
      onFait();
    } catch (e) {
      setErreur(messageErreur(e, { correction_non_validee: "Valide d'abord la correction proposée." }));
    } finally {
      setEnvoi(null);
    }
  }
  async function voirLaCapture() {
    const companyId = getActiveCompanyId();
    const r = await fetch(`/v1/admin/signalements/${s.id}/capture`, { headers: companyId ? { "x-company-id": companyId } : {}, credentials: "same-origin" }).catch(() => null);
    if (r?.ok) setImage(URL.createObjectURL(await r.blob()));
    else setErreur("La capture ne s'ouvre pas.");
  }
  const libelleStatut = STATUTS.find((x) => x.id === s.statut)?.libelle ?? s.statut;
  return (
    <Card className="flex flex-col gap-3 p-5" aria-label={`Signalement du ${quand(s.createdAt)}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
        <span className="rounded-full border border-line px-3 py-1 text-[13px] font-bold text-ink">{libelleStatut}</span>
        <span>Le {quand(s.createdAt)}</span>
        <span>{ORIGINES[s.origine] ?? s.origine}</span>
        {s.email ? <span className="break-all">{s.email}</span> : <span>sans e-mail</span>}
      </div>
      <p className="text-[15px]">
        Envoyé par{" "}
        {s.artisan ? (
          <Link href={`/admin/artisans/${s.artisan.id}`} className="font-bold text-accent-text underline">
            {s.artisan.entreprise}
          </Link>
        ) : (
          <span className="font-semibold">{s.origine === "negoce" ? "un négoce" : "un visiteur sans compte"}</span>
        )}
      </p>
      <p className="text-[15px] font-semibold break-all">Écran : {s.page}</p>
      <p className="text-[16px] whitespace-pre-wrap">{s.message}</p>
      {s.contexte ? <p className="text-[13px] text-muted break-all">{s.contexte}</p> : null}
      {s.capture ? (
        image ? (
          // eslint-disable-next-line @next/next/no-img-element -- une image protégée, lue avec la session de l'admin
          <img src={image} alt="Capture d'écran du signalement" className="max-h-[70vh] w-auto self-start rounded-xl border border-line" />
        ) : (
          <button type="button" onClick={() => void voirLaCapture()} className="min-h-11 self-start text-[15px] font-semibold text-accent-text underline">
            Voir la capture d&apos;écran
          </button>
        )
      ) : (
        <p className="text-[14px] text-muted">Pas de capture d&apos;écran.</p>
      )}
      <label htmlFor={`resume-${s.id}`} className="text-[15px] font-semibold">
        Résumé du réparateur (ce qui se passe, pourquoi, la correction proposée)
      </label>
      <textarea {...TEXTE_LIBRE} id={`resume-${s.id}`} value={resume} onChange={(e) => setResume(e.target.value)} rows={4} maxLength={5000} className={`${INPUT} py-3`} />
      <select aria-label="Gravité" value={gravite} onChange={(e) => setGravite(e.target.value as typeof gravite)} className={`${INPUT} self-start`}>
        <option value="">Gravité à estimer</option>
        <option value="bloquant">Bloquant</option>
        <option value="genant">Gênant</option>
        <option value="detail">Détail</option>
      </select>
      <BarreEnregistrer
        change={changeResume}
        pending={envoi === "resume"}
        invalide={envoi !== null || resume.trim().length === 0}
        message={enregistre ? { ok: true, texte: "Enregistré." } : null}
        onClick={() => void suivre("resume", { resume, ...(gravite ? { gravite } : {}) })}
      >
        Enregistrer le résumé
      </BarreEnregistrer>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {s.statut === "nouveau" ? (
          <Button variant="ink" disabled={envoi !== null} onClick={() => void suivre("en_cours", { statut: "en_cours" })}>
            Passer en cours
          </Button>
        ) : null}
        {s.correctionValidee ? (
          <span className="text-[15px] font-semibold">Correction validée le {quand(s.correctionValidee)}</span>
        ) : s.statut !== "corrige" ? (
          <Button variant="ink" disabled={envoi !== null} onClick={() => void suivre("valider", { validerLaCorrection: true })}>
            Valider la correction
          </Button>
        ) : null}
        {s.statut !== "corrige" ? (
          prevenir === null ? (
            <Button variant="ink" disabled={envoi !== null || !s.correctionValidee} onClick={() => setPrevenir(s.messagePropose)}>
              Marquer corrigé
            </Button>
          ) : null
        ) : (
          <span className="text-[15px] font-semibold">{s.prevenuLe ? `Artisan prévenu le ${quand(s.prevenuLe)}.` : s.mailCorrigeLe ? `« C'est corrigé, merci » envoyé le ${quand(s.mailCorrigeLe)}.` : "Corrigé, sans prévenir."}</span>
        )}
      </div>
      {s.statut !== "corrige" && !s.correctionValidee ? <p className="text-[14px] text-muted">Valide d&apos;abord la correction, puis marque-la corrigée une fois en ligne.</p> : null}
      {prevenir !== null ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-4" aria-label="Prévenir l'artisan">
          <label htmlFor={`prevenir-${s.id}`} className="text-[15px] font-semibold">
            Message à {s.artisan ? s.artisan.entreprise : "l'utilisateur"} (cloche et e-mail)
          </label>
          <textarea {...TEXTE_LIBRE} id={`prevenir-${s.id}`} value={prevenir} onChange={(e) => setPrevenir(e.target.value)} rows={6} maxLength={2000} className={`${INPUT} py-3`} />
          <div className="flex flex-wrap gap-2">
            <Button pending={envoi === "prevenir"} disabled={envoi !== null || prevenir.trim().length < 5} onClick={() => void suivre("prevenir", { statut: "corrige", prevenir: prevenir.trim() })}>
              Envoyer
            </Button>
            <Button variant="secondary" pending={envoi === "corrige"} disabled={envoi !== null} onClick={() => void suivre("corrige", { statut: "corrige" })}>
              Ne pas prévenir
            </Button>
            <Button variant="ghost" disabled={envoi !== null} onClick={() => setPrevenir(null)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : null}
      {s.messagePrevenu ? <p className="rounded-2xl bg-ground p-3 text-[14px] whitespace-pre-wrap text-muted">{s.messagePrevenu}</p> : null}
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-[#a3261a]">
          {erreur}
        </p>
      ) : null}
    </Card>
  );
}

function Erreurs() {
  const charger = useCallback((signal: AbortSignal) => api<{ erreurs: Erreur[] }>("/v1/admin/vue/erreurs", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [envoi, setEnvoi] = useState<string | null>(null);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  async function regler(id: string) {
    setEnvoi(id);
    try {
      await api(`/v1/admin/vue/erreurs/${id}`, { method: "POST", body: { statut: "regle" } });
      reload();
    } finally {
      setEnvoi(null);
    }
  }
  return (
    <>
      <p className="text-[15px] text-muted">Les plantages d&apos;écran, envois ratés et erreurs serveur, rattachés à l&apos;artisan connecté. Le strict nécessaire seulement : jamais le contenu d&apos;un devis ni d&apos;un message.</p>
      {data.erreurs.length === 0 ? (
        <Card className="p-5 text-[16px]">Aucune erreur rattachée à un artisan.</Card>
      ) : (
        <ul aria-label="Erreurs techniques" className="flex flex-col gap-3">
          {data.erreurs.map((e) => (
            <li key={e.id}>
              <Card className="flex flex-col gap-2 p-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
                  <span className="rounded-full border border-line px-3 py-1 text-[13px] font-bold text-ink">{e.statut === "regle" ? "Réglé" : e.statut === "en_cours" ? "En cours" : "Nouveau"}</span>
                  <span className="font-semibold text-ink">{SORTES[e.sorte] ?? e.sorte}</span>
                  <span>Le {quand(e.derniereLe)}</span>
                  {e.nombre > 1 ? <span>· {e.nombre} fois depuis le {quand(e.premiereLe)}</span> : null}
                </div>
                <p className="text-[15px]">
                  Artisan :{" "}
                  <Link href={`/admin/artisans/${e.artisan.id}`} className="font-bold text-accent-text underline">
                    {e.artisan.entreprise || "Sans nom"}
                  </Link>
                </p>
                <p className="text-[15px] font-semibold break-all">Écran : {e.page}</p>
                <p className="text-[15px] break-words">{e.message}</p>
                {e.statut !== "regle" ? (
                  <Button variant="ink" className="self-start" pending={envoi === e.id} disabled={envoi !== null} onClick={() => void regler(e.id)}>
                    Marquer réglé
                  </Button>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

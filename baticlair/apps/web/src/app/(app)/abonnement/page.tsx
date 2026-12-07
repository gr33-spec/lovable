"use client";

import { useCallback, useEffect, useState } from "react";
import { ContenuPaywall, continuerAbonnement, useAbonnement } from "@/components/abonnement";
import { ChoixFormule } from "@/components/choix-formule";
import { BackButton, Button, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, type Abonnement, type FactureAbonnement } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { TARIFS } from "../../../../../../packages/domain/src/groupe/tarifs";

const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)) : "");
const asError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("internal_error", 500));

/**
 * « MON ABONNEMENT » ET « MES FACTURES » (Greg, 24 octobre 2026) : l'état (essai, abonné, paiement refusé, terminé), « Je
 * continue », la résiliation en deux clics (effet en fin de période), le n° de TVA, et les factures émises par BATI INVEST.
 * Deux formules (Greg, 15 novembre 2026) : Pro et Pro Max au choix, et le passage de Pro à Pro Max à tout moment, au
 * prorata.
 */
export default function AbonnementPage() {
  const { data, setData, error, reload } = useAbonnement();
  const [onglet, setOnglet] = useState<"abonnement" | "factures">("abonnement");
  // Recette du 13 novembre 2026 (B4) : au retour du paiement (`?paiement=ok`), la confirmation du prestataire peut avoir
  // quelques secondes de retard. On le dit, on relit l'état, et le bouton de paiement ne revient pas pendant ce temps.
  const [attente, setAttente] = useState(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("paiement") === "ok" ? 1 : 0));
  const active = data?.acces === "abonne";
  useEffect(() => {
    if (attente === 0 || active || attente > 10) return;
    const t = setTimeout(() => {
      reload();
      setAttente((n) => n + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [attente, active, reload]);
  const enActivation = attente > 0 && attente <= 10 && !active;
  return (
    <div className="flex flex-col gap-4">
      {/* Audit UX (1er novembre 2026) : le retour rond à côté du titre, comme dans les rubriques de Profil. */}
      <div className="flex items-center gap-2">
        <BackButton fallback="/compte" compact />
        <h1 className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.02em]">Mon abonnement</h1>
      </div>
      {data?.modeTest ? (
        <p role="status" className="rounded-xl bg-danger px-4 py-3 text-[15px] font-bold text-white">
          {data.modeTest}
        </p>
      ) : null}
      <div role="tablist" aria-label="Abonnement" className="flex gap-2">
        {(["abonnement", "factures"] as const).map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            aria-selected={onglet === o}
            onClick={() => setOnglet(o)}
            className={`min-h-11 rounded-full px-4 text-[15px] font-semibold ${onglet === o ? "bg-accent text-on-accent shadow-card" : "border border-line bg-transparent text-ink"}`}
          >
            {o === "abonnement" ? "Mon abonnement" : "Mes factures"}
          </button>
        ))}
      </div>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      {!data && !error ? <Spinner /> : null}
      {data && enActivation && onglet === "abonnement" ? (
        <p role="status" className="rounded-xl border border-line bg-surface px-4 py-3 text-[16px] font-semibold">
          Paiement reçu. On active ton abonnement, ça prend quelques secondes. Ne paie pas une seconde fois.
        </p>
      ) : null}
      {data && onglet === "abonnement" && !enActivation ? <Etat abonnement={data} onChange={setData} /> : null}
      {onglet === "factures" ? <Factures /> : null}
    </div>
  );
}

function Etat({ abonnement: a, onChange }: { abonnement: Abonnement; onChange: (a: Abonnement) => void }) {
  const [confirmer, setConfirmer] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tva, setTva] = useState(a.tvaIntra ?? "");
  const [passer, setPasser] = useState(false);
  const [reparti, setReparti] = useState(false);
  const [reabonner, setReabonner] = useState(false);
  async function run(cle: string, f: () => Promise<Abonnement | void>) {
    setPending(cle);
    setError(null);
    try {
      const r = await f();
      if (r) onChange(r);
    } catch (e) {
      setError(asError(e));
    } finally {
      setPending(null);
    }
  }
  if (!a.actif) return <Card className="p-5 text-[16px]">Tout est ouvert : aucun abonnement n&apos;est demandé pour l&apos;instant.</Card>;
  if (a.acces === "bloque") {
    return (
      <Card className="p-5">
        <ContenuPaywall abonnement={a} onFermer={() => history.back()} />
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorNotice error={error} /> : null}
      <Card className="flex flex-col gap-3 p-5">
        {/* APRÈS LA FIN D'UN ABONNEMENT (Greg, 7 décembre 2026 ; avant : « Gratuit » et le choix des formules, sans un mot
            sur l'abonnement fini) : « Ton abonnement est terminé. » et « Me réabonner », qui ouvre le panneau Pro (au mois ou à
            l'année) ; le prix est celui de l'offre en cours (le prix de lancement tant qu'elle dure). */}
        {a.acces === "gratuit" && a.statut === "resilie" ? (
          <>
            <p className="text-[20px] font-extrabold">Ton abonnement est terminé.</p>
            {!reabonner ? (
              <Button onClick={() => setReabonner(true)} className="self-start">
                Me réabonner
              </Button>
            ) : (
              <ChoixFormule abonnement={a} />
            )}
          </>
        ) : a.acces === "gratuit" ? (
          <>
            <p className="text-[20px] font-extrabold">Gratuit</p>
            <p className="text-[16px]">{TARIFS.enUneLigne}</p>
            <ChoixFormule abonnement={a} />
          </>
        ) : null}
        {a.acces === "grace" ? (
          <>
            {/* Recette n° 2 du 14 novembre 2026 (G4) : une fois résilié, l'écran ne dit plus « Paiement refusé » en rouge. */}
            {a.resiliationProgrammee || a.statut === "resilie" ? (
              <p className="text-[20px] font-extrabold">Abonnement résilié</p>
            ) : (
              // Recette n° 2 du 14 novembre 2026 : entre la fin du mois et le renouvellement, rien n'a été refusé ; l'écran le
              // dit calmement, sans rouge ni « Mettre à jour ma carte ».
              a.renouvellementEnCours ? (
                <>
                  <p className="text-[20px] font-extrabold">Abonnement en cours de renouvellement</p>
                  <p className="text-[16px]">Ton accès continue. Rien à faire de ton côté.</p>
                </>
              ) : (
              <>
                <p className="text-[20px] font-extrabold text-danger">Paiement refusé</p>
                <p className="text-[16px]">{a.bandeau}</p>
              </>
              )
            )}
            {a.resiliationProgrammee || a.statut === "resilie" || a.renouvellementEnCours ? null : (
              // « Mettre à jour ma carte » repart de la formule ET de la périodicité choisies (avant : la première formule, au mois).
              <Button onClick={() => void run("payer", a.paiement === "stripe" ? async () => window.location.assign((await api<{ url: string }>("/v1/abonnement/portail", { method: "POST" })).url) : () => continuerAbonnement(a.formule, a.periodicite))} pending={pending === "payer"} className="self-start">
                Mettre à jour ma carte
              </Button>
            )}
            {/* Recette du 13 novembre 2026 (G4) : on peut résilier même quand le paiement est refusé, et l'écran le dit. */}
            {a.resiliationProgrammee || a.statut === "resilie" ? (
              <p className="text-[16px] font-semibold">Résiliation enregistrée : rien ne sera plus prélevé.</p>
            ) : !confirmer ? (
              <button type="button" onClick={() => setConfirmer(true)} className="min-h-11 self-start text-[15px] font-semibold text-muted underline">
                Résilier
              </button>
            ) : (
              <div className="flex flex-col gap-3 rounded-xl bg-ground p-4">
                <p className="text-[15px]">Résilier ? Rien ne sera plus prélevé.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="ink" onClick={() => void run("resilier", () => api<Abonnement>("/v1/abonnement/resilier", { method: "POST" }))} pending={pending === "resilier"}>
                    Oui, résilier
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirmer(false)}>
                    Garder mon abonnement
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : null}
        {a.acces === "abonne" ? (
          <>
            <p className="text-[20px] font-extrabold">{a.formule === "promax" ? "Abonné Pro Max" : "Abonné Pro"}</p>
            <p className="text-[16px]">{a.periodicite === "annuel" ? `${a.prixHt} HT par an (${a.prixTtc} TTC), payés en une fois pour douze mois.` : `${a.prixHt} HT par mois (${a.prixTtc} TTC), sans engagement.`}</p>
            {/* Offre de lancement (Greg, 28 novembre 2026) : l'abonné au prix de lancement lit qu'il le garde. */}
            {a.garantie && !(a.resiliationProgrammee || a.statut === "resilie") ? <p className="text-[16px] font-semibold">{a.garantie}</p> : null}
            {/* PENDANT LA PÉRIODE RESTANTE (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, « reviens ici après cette date et
                choisis ta formule », sans bouton) : « Annuler la résiliation », un toucher, l'abonnement continue tel quel. */}
            {a.resiliationProgrammee || a.statut === "resilie" ? (
              <>
                <p className="text-[16px] font-semibold">Ton abonnement s&apos;arrête le {date(a.periodeFin)}.</p>
                {a.statut === "actif" ? (
                  <Button
                    onClick={() =>
                      void run("reprendre", async () => {
                        const r = await api<Abonnement>("/v1/abonnement/annuler-resiliation", { method: "POST" });
                        setReparti(true);
                        setConfirmer(false);
                        return r;
                      })
                    }
                    pending={pending === "reprendre"}
                    className="self-start"
                  >
                    Annuler la résiliation
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                {reparti ? (
                  <p role="status" className="rounded-xl bg-ok-bg p-4 text-[16px] font-semibold text-ok">
                    C&apos;est reparti, ton abonnement continue.
                  </p>
                ) : null}
                <p className="text-[16px] text-muted">
                  Prochain renouvellement le {date(a.periodeFin)}.
                </p>
                {a.bascule ? (
                  <div className="flex flex-col gap-3 rounded-xl bg-accent-soft p-4">
                    <p className="text-[16px] font-bold">Passe à Pro Max : une limite d&apos;usage bien plus haute pour tes analyses.</p>
                    <p className="text-[15px]">
                      {a.offres.find((o) => o.formule === "promax")?.prix}. Ce qui reste de ton mois ({a.bascule.credit}) est déduit : tu paies {a.bascule.aPayerHt} HT ({a.bascule.aPayerTtc} TTC) aujourd&apos;hui, pour un mois de Pro Max jusqu&apos;au {date(a.bascule.jusquau)}.
                    </p>
                    {!passer ? (
                      <Button variant="secondary" onClick={() => setPasser(true)} className="self-start">
                        Passer à Pro Max
                      </Button>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button onClick={() => void run("promax", () => api<Abonnement>("/v1/abonnement/promax", { method: "POST" }))} pending={pending === "promax"}>
                          Oui, payer {a.bascule.aPayerTtc} TTC
                        </Button>
                        <Button variant="secondary" onClick={() => setPasser(false)}>
                          Rester en Pro
                        </Button>
                      </div>
                    )}
                  </div>
                ) : null}
                {/* G3 : changer de formule ou de rythme (mois, année) se fait à la fin de la période payée ; on le dit. */}
                <p className="text-[15px] text-muted">
                  {a.formule === "promax" ? "Pour revenir à Pro" : "Pour changer de formule"} ou changer de rythme (au mois, à l&apos;année) : résilie, garde ton accès jusqu&apos;au {date(a.periodeFin)}, puis choisis ta nouvelle formule ici.
                </p>
                {a.paiement === "stripe" ? (
                  <Button variant="secondary" onClick={() => void run("portail", async () => window.location.assign((await api<{ url: string }>("/v1/abonnement/portail", { method: "POST" })).url))} className="self-start">
                    Changer de carte
                  </Button>
                ) : null}
                {!confirmer ? (
                  <button type="button" onClick={() => setConfirmer(true)} className="min-h-11 self-start text-[15px] font-semibold text-muted underline">
                    Résilier
                  </button>
                ) : (
                  <div className="flex flex-col gap-3 rounded-xl bg-ground p-4">
                    <p className="text-[15px]">
                      Résilier ? Ton accès reste jusqu&apos;au {date(a.periodeFin)}, puis rien ne sera plus prélevé.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="ink" onClick={() => void run("resilier", () => api<Abonnement>("/v1/abonnement/resilier", { method: "POST" }))} pending={pending === "resilier"}>
                        Oui, résilier
                      </Button>
                      <Button variant="secondary" onClick={() => setConfirmer(false)}>
                        Garder mon abonnement
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        ) : null}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <label htmlFor="tva" className="text-[15px] font-semibold">
          N° de TVA intracommunautaire (facultatif)
        </label>
        <input id="tva" value={tva} onChange={(e) => setTva(e.target.value)} placeholder="FR12345678901" autoComplete="off" className="min-h-12 rounded-xl border border-line bg-surface px-4 text-[16px]" />
        <p className="text-[14px] text-muted">Écrit sur tes prochaines factures.</p>
        <Button variant="secondary" onClick={() => void run("tva", () => api<Abonnement>("/v1/abonnement/tva", { method: "PUT", body: { tvaIntra: tva.trim() || null } }))} pending={pending === "tva"} className="self-start">
          Enregistrer
        </Button>
      </Card>
    </div>
  );
}

function Factures() {
  const charger = useCallback((signal: AbortSignal) => api<{ factures: FactureAbonnement[] }>("/v1/abonnement/factures", { signal }), []);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  if (data.factures.length === 0) return <Card className="p-5 text-[16px] text-muted">Pas encore de facture : la première arrive avec ton premier paiement.</Card>;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface" aria-label="Mes factures">
      {data.factures.map((f) => (
        <li key={f.id} className="flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 flex-col">
            <span className="font-bold">
              {f.numero}
              {f.test ? <span className="ml-2 rounded-full bg-danger-bg px-2 py-0.5 text-[12px] text-danger">TEST</span> : null}
            </span>
            <span className="text-[14px] text-muted">
              {f.periode} · {f.ttc} TTC
            </span>
          </div>
          <a href={`/v1/abonnement/factures/${f.id}/pdf`} className="min-h-11 shrink-0 content-center text-[15px] font-semibold underline">
            Télécharger
          </a>
        </li>
      ))}
    </ul>
  );
}

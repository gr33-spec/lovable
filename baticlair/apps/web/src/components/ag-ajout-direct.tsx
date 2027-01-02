"use client";

import { TEXTE_LIBRE } from "@/lib/texte-libre";
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { AgCodePostal, codePostalDuLieu } from "@/components/ag-code-postal";
import { ChoixCaracteristiques } from "@/components/ag-v1-choix";
import { VerificationEntreprise } from "@/components/ag-v1-commun";
import { pasDuType } from "@/components/ag-v1-mes-besoins";
import { FeuilleValidation, type BesoinAValider } from "@/components/ag-validation";
import { Button } from "@/components/ui";
import { api, ApiError, messageErreur, newActionKey } from "@/lib/api";
import { dateCourte, jourDans, nomDArticle, type BesoinV1, type CompatibiliteV1, type EtatV1 } from "@/lib/ag-v1";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { proposerInstallation } from "@/lib/installation";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { lireNombreFr, uniteSeCompte, verdictQuantiteGroupe } from "@baticlair/domain";

const nf = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/ | /g, " ");

export interface ReferenceGroupe {
  id: string;
  libelle: string;
  type: string;
  attributs: Record<string, string>;
  unite: string;
}
export interface FamilleGroupe {
  id: string;
  nom: string;
  prochaineCloture: string;
  references: ReferenceGroupe[];
}

/**
 * « AJOUTER AU GROUPÉ », EN TROIS CHOIX (Greg, 27 décembre 2026, version finale) : ardoise ou bois (deux gros boutons),
 * quel produit (les références du catalogue en boutons, et « Autre »), combien. Le lieu est déjà rempli (le dernier lieu
 * connu, sinon l'adresse de l'entreprise) et se change d'un toucher : jamais une zone à choisir. RÈGLE CHANGÉE : avant, un
 * catalogue à parcourir dans l'onglet, puis une feuille (quantité, code postal, case « vrai besoin »), puis « Tu t'apprêtes
 * à valider ». La case « vrai besoin » n'existe plus : la phrase « tu ne commandes rien » le dit. La feuille de validation ne
 * s'ouvre que s'il reste quelque chose à confirmer (le code SMS de la première fois, une quantité inhabituelle).
 */
export function AjoutDirect({ etat: etat0, familles, lieuConnu, initial = null, onFermer, onAjoute }: { etat: EtatV1; familles: FamilleGroupe[]; lieuConnu: string | null; /** Venu d'un lien vers un article : la feuille s'ouvre sur « Combien ? ». */ initial?: { famille: FamilleGroupe; reference: ReferenceGroupe } | null; onFermer: () => void; onAjoute: (phrase: string) => void }) {
  useFermerAuRetour(true, onFermer);
  const [etat, setEtat] = useState(etat0);
  const seule = familles.length === 1 ? familles[0]! : null;
  const [famille, setFamille] = useState<FamilleGroupe | null>(initial?.famille ?? seule);
  const [reference, setReference] = useState<ReferenceGroupe | null>(initial?.reference ?? (seule && seule.references.length === 1 ? seule.references[0]! : null));
  const [autre, setAutre] = useState(false);
  const [texteAutre, setTexteAutre] = useState("");
  const [autreEnvoye, setAutreEnvoye] = useState(false);
  const [attributs, setAttributs] = useState<Record<string, string>>(initial?.reference.attributs ?? {});
  const [saisie, setSaisie] = useState("");
  const [lieu, setLieu] = useState(lieuConnu ?? etat0.lieuConnu ?? "");
  const [changerLieu, setChangerLieu] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cle] = useState(newActionKey);
  const [aValider, setAValider] = useState<BesoinAValider[] | null>(null);
  const feuille = useRef<HTMLDivElement>(null);
  usePiegeAFocus(feuille, { onEchap: onFermer });

  const etape = !famille ? 1 : !reference ? 2 : 3;
  const produit = reference ? (etat.produits.find((p) => p.type === reference.type) ?? null) : null;
  const unite = produit?.unite ?? { code: reference?.unite ?? "piece", singulier: reference?.unite ?? "", pluriel: reference?.unite ?? "" };
  const tous = { ...attributs, ...(reference?.attributs ?? {}) };
  const aChoisir = !!produit && !!reference && produit.caracteristiques.some((c) => c.importance !== "recommandee" && !reference.attributs[c.attribut]);
  const complet = !produit || produit.caracteristiques.every((c) => c.importance === "recommandee" || tous[c.attribut]);
  const lu = lireNombreFr(saisie);
  const verdict = verdictQuantiteGroupe(lu, unite);
  const q = lu ?? 0;
  const pas = reference ? pasDuType(reference.type) : 1;
  const lieuOk = !!codePostalDuLieu(lieu);
  const manque = !complet ? "Choisis les caractéristiques." : !verdict.ok ? (saisie.trim() ? "Corrige la quantité." : null) : !lieuOk ? "Indique le code postal du chantier." : !etat.verification.complete ? "Complète ton entreprise ci-dessus." : null;
  const pret = complet && verdict.ok && lieuOk && etat.verification.complete;
  const nom = reference ? nomDArticle(reference.libelle) : null;

  const choisirFamille = (f: FamilleGroupe) => {
    setFamille(f);
    setAutre(false);
    if (f.references.length === 1) choisirReference(f.references[0]!);
  };
  function choisirReference(r: ReferenceGroupe) {
    setReference(r);
    setAttributs(r.attributs);
    setErreur(null);
  }
  const retour = () => {
    setErreur(null);
    if (autre) return setAutre(false);
    if (reference && (famille?.references.length ?? 0) > 1) return setReference(null);
    if (famille && !seule) {
      setReference(null);
      return setFamille(null);
    }
    onFermer();
  };

  async function proposer() {
    if (texteAutre.trim().length < 3) return;
    setPending(true);
    setErreur(null);
    try {
      await api("/v1/ag/propositions", { method: "POST", body: { texte: texteAutre.trim() }, idempotencyKey: newActionKey() });
      setAutreEnvoye(true);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }

  const fini = (cloture: string | null) => {
    proposerInstallation("premiere-action");
    onAjoute(cloture ? `Ajouté au groupé du ${dateCourte(cloture)}.` : "Ajouté au groupé.");
  };

  async function ajouter() {
    if (!pret || pending || !reference) return;
    setPending(true);
    setErreur(null);
    const dateBesoin = jourDans(30);
    try {
      const c = await api<CompatibiliteV1>("/v1/ag/compatibilite", { method: "POST", body: { type: reference.type, attributs: tous, reception: "livraison", dateBesoin } });
      if (!c.compatible && !c.ouverture.possible) {
        setErreur(c.ouverture.message);
        return setPending(false);
      }
      const besoin: BesoinAValider = { type: reference.type, attributs: tous, quantite: q, unite: unite.code, parUnite: null, conversionConfirmee: false, reception: "livraison", lieu: lieu.trim(), contraintes: null, dateBesoin, achatId: null, clotureAttendue: null };
      // Rien à confirmer (le portable est déjà validé, la quantité est habituelle) : c'est ajouté, sans autre écran.
      const apercu = await api<{ sms: { actif: boolean }; lignes: { inhabituelle: boolean }[] }>("/v1/ag/validation/apercu", { method: "POST", body: { besoins: [besoin] } });
      if (apercu.sms.actif || apercu.lignes.some((l) => l.inhabituelle)) {
        setAValider([besoin]);
        return setPending(false);
      }
      const r = await api<{ besoins: BesoinV1[] }>("/v1/ag/besoins", { method: "POST", idempotencyKey: cle, body: { confirmation: true, cleIdempotence: cle, besoins: [besoin] } });
      fini(r.besoins[0]?.session?.clotureLe ?? famille?.prochaineCloture ?? null);
    } catch (e) {
      setErreur(e instanceof ApiError && e.reason === "besoin_identique" ? "Tu as déjà cet article dans le groupé : change sa quantité dans « Ma part »." : messageErreur(e));
      setPending(false);
    }
  }

  const titre = autre ? "Autre chose ?" : etape === 1 ? "Tu ajoutes quoi ?" : etape === 2 ? `Quel produit ?` : "Combien ?";
  const GROS = "pressable flex min-h-[4.5rem] w-full items-center justify-between gap-3 rounded-[20px] border border-line bg-surface px-5 text-left shadow-card";

  return (
    <div className="voile-fondu fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label="Ajouter au groupé" onClick={(e) => e.stopPropagation()} className="feuille-monte flex max-h-[92dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-ground p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:rounded-[28px] lg:p-6">
        <div className="flex items-center gap-2">
          {etape > 1 || autre ? (
            <button type="button" onClick={retour} aria-label="Retour" className="grid size-11 shrink-0 place-items-center rounded-full">
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          ) : null}
          <h2 className="min-w-0 flex-1 text-[26px] leading-tight font-extrabold tracking-[-0.02em]">{titre}</h2>
          <button data-focus-initial type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {autre ? (
          autreEnvoye ? (
            <p role="status" className="inline-flex items-start gap-2 rounded-2xl bg-ok-bg p-3 text-[16px] font-semibold text-ok">
              <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" /> C&apos;est noté. On démarre avec l&apos;ardoise et le bois ; on te dit dès que ton article arrive.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <label htmlFor="ag-autre" className="text-[16px] leading-snug">
                Pour l&apos;instant, le groupé prend l&apos;ardoise et le bois. Dis-nous ce que tu voudrais y voir.
              </label>
              <textarea {...TEXTE_LIBRE} id="ag-autre" value={texteAutre} onChange={(e) => setTexteAutre(e.target.value)} rows={3} maxLength={300} placeholder="Par exemple : écran sous-toiture, zinc en feuilles…" className="w-full rounded-2xl border border-line bg-surface p-3 text-[16px] outline-none focus:border-accent" />
              <Button className="w-full" pending={pending} disabled={texteAutre.trim().length < 3} onClick={() => void proposer()}>
                Envoyer
              </Button>
            </div>
          )
        ) : etape === 1 ? (
          <ul className="flex flex-col gap-3" aria-label="Familles">
            {familles.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => choisirFamille(f)} className={GROS}>
                  <span className="text-[24px] font-extrabold tracking-[-0.02em]">{f.nom}</span>
                  <span className="text-[14px] text-muted">envoi le {dateCourte(f.prochaineCloture)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : etape === 2 && famille ? (
          <ul className="flex flex-col gap-2.5" aria-label={`Produits : ${famille.nom}`}>
            {famille.references.map((r) => {
              const n = nomDArticle(r.libelle);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => choisirReference(r)} className={GROS}>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[20px] leading-tight font-extrabold tracking-[-0.01em] break-words">{n.materiau}</span>
                      {n.precision ? <span className="text-[14.5px] text-muted">{n.precision}</span> : null}
                    </span>
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" onClick={() => setAutre(true)} className="pressable min-h-12 w-full rounded-full border border-dashed border-line px-5 text-[16px] font-semibold">
                Autre
              </button>
            </li>
          </ul>
        ) : reference && nom ? (
          <>
            <p className="text-[17px] leading-snug">
              <span className="font-extrabold">{nom.materiau}</span>
              {nom.precision ? <span className="text-muted"> · {nom.precision}</span> : null}
            </p>
            {aChoisir && produit ? <ChoixCaracteristiques produit={produit} attributs={tous} onChange={setAttributs} /> : null}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <button type="button" aria-label={`Enlever ${nf(pas)}`} onClick={() => setSaisie(nf(Math.max(0, q - pas)))} className="pressable grid size-14 shrink-0 place-items-center rounded-full border border-line bg-surface">
                  <Minus size={22} aria-hidden="true" />
                </button>
                <label className="flex min-w-0 flex-1 flex-col rounded-2xl border border-line bg-surface px-4 py-2 focus-within:border-accent">
                  <span className="sr-only">Combien de {unite.pluriel} ?</span>
                  <input
                    id="ag-direct-quantite"
                    data-focus-ordinateur
                    inputMode={uniteSeCompte(unite.code) ? "numeric" : "decimal"}
                    enterKeyHint="done"
                    value={saisie}
                    onChange={(e) => setSaisie(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void ajouter();
                      }
                    }}
                    aria-invalid={!!saisie.trim() && !verdict.ok}
                    placeholder="0"
                    className="min-h-11 w-full min-w-0 bg-transparent text-[30px] leading-none font-extrabold tabular-nums outline-none"
                  />
                  <span className="text-[14px] font-semibold text-muted">{unite.pluriel}</span>
                </label>
                <button type="button" aria-label={`Ajouter ${nf(pas)}`} onClick={() => setSaisie(nf(q + pas))} className="pressable grid size-14 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
                  <Plus size={22} aria-hidden="true" />
                </button>
              </div>
              {saisie.trim() && !verdict.ok ? (
                <p role="alert" className="text-[14px] font-semibold text-danger">
                  {verdict.phrase}
                </p>
              ) : null}
            </div>

            {/* La zone est automatique : le lieu déjà connu, modifiable d'un toucher ; jamais une liste de zones. */}
            {changerLieu || !lieuOk ? (
              <AgCodePostal id="ag-direct-lieu" valeur={lieu} onChange={setLieu} />
            ) : (
              <p className="flex flex-wrap items-center gap-x-2 text-[15px]">
                <span className="text-muted">Livraison :</span> <span className="font-semibold">{lieu}</span>
                <button type="button" onClick={() => setChangerLieu(true)} className="min-h-11 font-semibold underline underline-offset-4">
                  Changer
                </button>
              </p>
            )}

            {!etat.verification.complete ? <VerificationEntreprise etat={etat} onChange={setEtat} /> : null}

            {erreur ? (
              <p role="alert" className="text-[15px] font-semibold text-danger">
                {erreur}
              </p>
            ) : manque ? (
              <p role="status" className="text-center text-[14px] font-semibold">
                {manque}
              </p>
            ) : null}
            <Button className="w-full" pending={pending} disabled={!pret} onClick={() => void ajouter()}>
              Ajouter au groupé
            </Button>
            <p className="text-center text-[14px] leading-snug text-muted">Tu ne commandes rien : tu décides quand tes prix arrivent.</p>
          </>
        ) : null}
        {erreur && (autre || etape < 3) ? (
          <p role="alert" className="text-[15px] font-semibold text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
      {aValider ? (
        <FeuilleValidation<{ besoins: BesoinV1[] }>
          besoins={aValider}
          cleIdempotence={cle}
          onFermer={() => setAValider(null)}
          onCorriger={() => {
            setAValider(null);
            window.setTimeout(() => {
              const champ = document.getElementById("ag-direct-quantite") as HTMLInputElement | null;
              champ?.focus();
              champ?.select();
            }, 50);
          }}
          onPublie={(r) => {
            setAValider(null);
            fini(r.besoins[0]?.session?.clotureLe ?? famille?.prochaineCloture ?? null);
          }}
        />
      ) : null}
    </div>
  );
}

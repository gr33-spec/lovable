"use client";

import { FeuilleValidation, type BesoinAValider } from "@/components/ag-validation";
import { useDateSession } from "@/lib/date-session";
import { Minus, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { AgCodePostal, codePostalDuLieu } from "@/components/ag-code-postal";
import { ChoixCaracteristiques } from "@/components/ag-v1-choix";
import { VerificationEntreprise } from "@/components/ag-v1-commun";
import { pasDuType } from "@/components/ag-v1-mes-besoins";
import { Button } from "@/components/ui";
import { proposerInstallation } from "@/lib/installation";
import { api, ApiError, messageErreur, newActionKey } from "@/lib/api";
import { CASE_BESOIN_REEL, dansNJours, jourDans, nomDArticle, photoArticle, titreCourt, type BesoinV1, type CompatibiliteV1, type EtatV1 } from "@/lib/ag-v1";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { lireNombreFr, uniteSeCompte, verdictQuantiteGroupe } from "@baticlair/domain";

const nf = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/ | /g, " ");

/** Une référence du catalogue actif, telle que l'onglet « Groupés » la reçoit. */
export interface ReferenceCatalogue {
  id: string;
  libelle: string;
  type: string;
  attributs: Record<string, string>;
  unite: string;
}

/**
 * AJOUTER SA QUANTITÉ, EN UN ÉCRAN (Greg, 7 décembre 2026 : « moins de texte, moins d'étapes, aucune usine à gaz »).
 * L'article vient du catalogue : il est déjà précis, rien à choisir. On dit combien (– / + ou au clavier), où livrer (la
 * commune, jamais montrée aux autres), on coche « besoin réel », et c'est ajouté. RÈGLE CHANGÉE : avant, le parcours en
 * cinq écrans (caractéristiques, livraison, « un achat groupé correspond », raison, confirmation). Le serveur ne change
 * pas : la même compatibilité, puis la même confirmation (la session, son minimum, l'anonymat restent les siens).
 */
export function AjoutRapide({ reference, cloture, etat: etat0, lieuConnu, precisions = {}, onFermer, onAjoute }: { reference: ReferenceCatalogue; cloture: string | null; etat: EtatV1; lieuConnu: string | null; /** Les caractéristiques venues d'un lien (« Rejoindre »), pour une référence ouverte. */ precisions?: Record<string, string>; onFermer: () => void; onAjoute: (b: BesoinV1, texte: string) => void }) {
  useFermerAuRetour(true, onFermer);
  const dateSession = useDateSession();
  const [etat, setEtat] = useState(etat0);
  const produit = etat.produits.find((p) => p.type === reference.type) ?? null;
  const unite = produit?.unite ?? { code: reference.unite, singulier: reference.unite, pluriel: reference.unite };
  const pas = pasDuType(reference.type);
  // Une référence du catalogue fixe d'habitude tout le produit ; une référence « ouverte » (sans valeur) laisse choisir ce
  // qui manque, et seulement ça.
  const [attributs, setAttributs] = useState<Record<string, string>>(() => {
    const venus = Object.fromEntries((produit?.caracteristiques ?? []).map((c) => [c.attribut, precisions[c.attribut] ?? ""]).filter(([, v]) => v));
    return { ...venus, ...reference.attributs };
  });
  const aChoisir = !!produit && produit.caracteristiques.some((c) => c.importance !== "recommandee" && !reference.attributs[c.attribut]);
  const complet = !produit || produit.caracteristiques.every((c) => c.importance === "recommandee" || attributs[c.attribut]);
  const [saisie, setSaisie] = useState("");
  // LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : le code postal du chantier, le retrait se choisit après le choix du négoce.
  const reception = "livraison" as const;
  const [lieu, setLieu] = useState(lieuConnu ?? etat0.lieuConnu ?? "");
  const [reel, setReel] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cle] = useState(newActionKey);
  const [aValider, setAValider] = useState<BesoinAValider[] | null>(null);
  // Le clavier (25 décembre 2026) : le focus entre dans la feuille, Tab y reste, Échap ne ferme que la fenêtre du dessus.
  const feuille = useRef<HTMLDivElement>(null);
  usePiegeAFocus(feuille, { onEchap: onFermer });

  // UN SEUL lecteur de nombre et UN SEUL contrôle, les mêmes que le serveur (25 décembre 2026) : « 1.000 » = 1000, un
  // entier d'au moins 1 pour ce qui se compte, 2 décimales au plus pour ce qui se mesure. Avant : « 0,0001 » passait.
  const lu = lireNombreFr(saisie);
  const verdict = verdictQuantiteGroupe(lu, unite);
  const q = lu ?? 0;
  const qOk = verdict.ok;
  const uniteSeCompteIci = uniteSeCompte(unite.code);
  const lieuOk = !!codePostalDuLieu(lieu);
  const photo = photoArticle(reference.type, reference.attributs);
  const nom = nomDArticle(reference.libelle);
  const manque = !complet ? "Choisis les caractéristiques." : !verdict.ok ? (saisie.trim() ? "Corrige la quantité." : "Écris ta quantité.") : !lieuOk ? "Indique le code postal du chantier." : !etat.verification.complete ? "Complète ton entreprise ci-dessus." : !reel ? "Coche la case pour ajouter." : null;

  async function ajouter() {
    if (manque || pending) return;
    setPending(true);
    setErreur(null);
    const dateBesoin = jourDans(30);
    try {
      // La même suite que le parcours d'avant, sans ses écrans : le regroupement de la session (ou l'ouverture), puis l'ajout.
      const c = await api<CompatibiliteV1>("/v1/ag/compatibilite", { method: "POST", body: { type: reference.type, attributs, reception, dateBesoin } });
      if (!c.compatible && !c.ouverture.possible) {
        setErreur(c.ouverture.message);
        setPending(false);
        return;
      }
      // « Tu t'apprêtes à valider » (Greg, 18 décembre 2026) : la feuille de validation (code SMS, quantité inhabituelle).
      setAValider([{ type: reference.type, attributs, quantite: q, unite: unite.code, parUnite: null, conversionConfirmee: false, reception, lieu: lieu.trim(), contraintes: null, dateBesoin, achatId: c.compatible?.id ?? null, clotureAttendue: c.session?.clotureLe ?? null }]);
      setPending(false);
    } catch (e) {
      setErreur(e instanceof ApiError && e.reason === "besoin_identique" ? "Tu as déjà cet article dans le groupé : change sa quantité dans « Mes besoins »." : messageErreur(e));
      setPending(false);
    }
  }

  return (
    <div className="voile-fondu fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label={`Ajouter : ${titreCourt(reference.libelle)}`} onClick={(e) => e.stopPropagation()} className="feuille-monte flex max-h-[92dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-ground p-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-ink lg:rounded-[28px]">
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- photo locale déjà réduite, sans optimiseur */}
          {photo ? <img src={photo} alt="" width={56} height={56} className="size-14 shrink-0 rounded-2xl object-cover" /> : null}
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-[22px] leading-tight font-extrabold tracking-[-0.02em] break-words">{nom.materiau}</p>
            {nom.precision ? <p className="mt-0.5 text-[15px] font-semibold">{nom.precision}</p> : null}
            {cloture ? <p className="mt-1 text-[14px] text-muted">{`Groupé du ${dateSession(cloture)} · ${dansNJours(cloture)}`}</p> : null}
          </div>
          <button data-focus-initial type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Ce qu'engage « Ajouter », en une phrase, en tête (Greg, 8 décembre 2026 ; avant : tout en bas, sous la case). */}
        <p className="text-[15px] leading-snug text-muted">Tu ne commandes rien : tu dis ce qu&apos;il te faut, les négoces font un prix pour le groupe, et tu décides à l&apos;offre.</p>

        {aChoisir && produit ? <ChoixCaracteristiques produit={produit} attributs={attributs} onChange={setAttributs} /> : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="ag-rapide-quantite" className="text-[15px] font-bold">
            Combien ?
          </label>
          <div className="flex items-center gap-2">
            <button type="button" aria-label={`Enlever ${nf(pas)}`} onClick={() => setSaisie(nf(Math.max(0, q - pas)))} className="pressable grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface">
              <Minus size={20} aria-hidden="true" />
            </button>
            <span className="flex min-w-0 flex-1 items-baseline gap-1.5 rounded-xl border border-line bg-surface px-3 focus-within:border-accent">
              <input
                id="ag-rapide-quantite"
                data-focus-ordinateur
                inputMode={uniteSeCompteIci ? "numeric" : "decimal"}
                enterKeyHint="done"
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
                // Entrée valide, comme le bouton (25 décembre 2026 ; avant : rien).
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void ajouter();
                  }
                }}
                aria-invalid={!!saisie.trim() && !verdict.ok}
                aria-describedby={saisie.trim() && !verdict.ok ? "ag-rapide-quantite-erreur" : undefined}
                placeholder="0" className="min-h-12 w-full min-w-0 bg-transparent text-[20px] font-extrabold tabular-nums outline-none" />
              <span className="shrink-0 text-[14px] font-semibold text-muted">{unite.pluriel}</span>
            </span>
            <button type="button" aria-label={`Ajouter ${nf(pas)}`} onClick={() => setSaisie(nf(q + pas))} className="pressable grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface">
              <Plus size={20} aria-hidden="true" />
            </button>
          </div>
          {/* « 0 » ou « 0,0001 » : la raison se lit sous la case, pas seulement un bouton grisé (25 décembre 2026). */}
          {saisie.trim() && !verdict.ok ? (
            <p id="ag-rapide-quantite-erreur" role="alert" className="text-[14px] font-semibold text-danger">
              {verdict.phrase}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <AgCodePostal id="ag-rapide-lieu" valeur={lieu} onChange={setLieu} />
        </div>

        {!etat.verification.complete ? <VerificationEntreprise etat={etat} onChange={setEtat} /> : null}

        <label className="flex min-h-11 items-start gap-3 py-1 text-[15px] leading-snug">
          <input type="checkbox" checked={reel} onChange={(e) => setReel(e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-accent" />
          {CASE_BESOIN_REEL}
        </label>

        {erreur ? (
          <p role="alert" className="text-[15px] font-semibold text-danger">
            {erreur}
          </p>
        ) : manque ? (
          // Sous un bouton grisé, toujours une phrase qui dit ce qui manque (Greg, 8 décembre 2026).
          <p role="status" className="text-center text-[14px] font-semibold">
            {manque}
          </p>
        ) : null}
        <Button className="w-full" pending={pending} disabled={!!manque} onClick={() => void ajouter()}>
          {qOk ? `Ajouter ${nf(q)} ${q >= 2 ? unite.pluriel : unite.singulier}` : "Ajouter au groupé"}
        </Button>
      </div>
      {aValider ? (
        <FeuilleValidation<{ besoins: BesoinV1[] }>
          besoins={aValider}
          cleIdempotence={cle}
          onFermer={() => setAValider(null)}
          onCorriger={() => {
            setAValider(null);
            window.setTimeout(() => {
              const champ = document.getElementById("ag-rapide-quantite") as HTMLInputElement | null;
              champ?.focus();
              champ?.select();
            }, 50);
          }}
          onPublie={(r) => {
            setAValider(null);
            proposerInstallation("premiere-action");
            onAjoute(r.besoins[0]!, `Ajouté : ${nf(q)} ${q >= 2 ? unite.pluriel : unite.singulier}. Tu peux changer la quantité jusqu'à la clôture.`);
          }}
        />
      ) : null}
    </div>
  );
}

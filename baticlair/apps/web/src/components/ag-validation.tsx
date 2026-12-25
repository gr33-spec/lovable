"use client";

// « TU T'APPRÊTES À VALIDER » (Greg, 18 décembre 2026) : à chaque publication dans un groupé, une feuille monte du bas.
// Une ligne par article (quantité en gras, unité, équivalent seulement s'il est fiable, code postal) ; une ligne se touche
// pour corriger ; une quantité inhabituelle passe en orange avec une case ; le code SMS (6 cases, remplissage automatique)
// et « Valider », dans la même feuille. Rien ne part sans le code quand la validation par SMS est active.
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronRight, X } from "lucide-react";
import { PHRASE_QUANTITE_INHABITUELLE } from "@baticlair/domain";
import { api, ApiError, messageErreur } from "@/lib/api";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { usePiegeAFocus } from "@/lib/piege-a-focus";

export interface BesoinAValider {
  type: string;
  attributs: Record<string, string>;
  quantite: number;
  unite: string;
  parUnite: null;
  conversionConfirmee: false;
  reception: "livraison" | "retrait";
  lieu: string;
  contraintes: string | null;
  dateBesoin: string;
  achatId: string | null;
  clotureAttendue?: string | null;
  projectId?: string | null;
  articleKey?: string | null;
}

interface Apercu {
  sms: { actif: boolean; telephone: string };
  lignes: { nom: string; quantite: number; unite: string; equivalent: string | null; lieu: string; inhabituelle: boolean; rapport: number | null }[];
}

const nf = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);

export function FeuilleValidation<R>({
  besoins,
  cleIdempotence,
  onFermer,
  onCorriger,
  onPublie,
}: {
  besoins: BesoinAValider[];
  cleIdempotence: string;
  onFermer: () => void;
  /** La ligne touchée : la feuille se ferme et le champ de sa quantité s'ouvre, sélectionné. */
  onCorriger: (index: number) => void;
  onPublie: (r: R) => void;
}) {
  // Après la publication, l'écran suivant peut s'ouvrir : l'étape de la feuille ne doit pas le défaire (`quitter`).
  const { quitter } = useFermerAuRetour(true, onFermer);
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cochees, setCochees] = useState<Set<number>>(new Set());
  const [code, setCode] = useState("");
  const [envoi, setEnvoi] = useState<{ telephone: string; codeDeTest?: string } | null>(null);
  const [attente, setAttente] = useState(0);
  const [pending, setPending] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  // Le clavier (25 décembre 2026) : Échap ne ferme que cette feuille (avant : aussi la feuille « Ajouter » derrière, et la
  // saisie était perdue) ; le focus entre dans la feuille et Tab y reste.
  const feuille = useRef<HTMLDivElement>(null);
  usePiegeAFocus(feuille, { onEchap: onFermer });

  useEffect(() => {
    let annule = false;
    api<Apercu>("/v1/ag/validation/apercu", { method: "POST", body: { besoins } })
      .then((a) => !annule && setApercu(a))
      .catch((e) => !annule && setErreur(messageErreur(e)));
    return () => {
      annule = true;
    };
  }, [besoins]);

  const demanderCode = useCallback(async () => {
    setErreur(null);
    try {
      const r = await api<{ telephone: string; renvoiDansSecondes: number; codeDeTest?: string }>("/v1/ag/validation/code-sms", { method: "POST" });
      setEnvoi({ telephone: r.telephone, ...(r.codeDeTest ? { codeDeTest: r.codeDeTest } : {}) });
      setAttente(r.renvoiDansSecondes);
      champ.current?.focus();
    } catch (e) {
      // Un code part déjà depuis moins d'une minute : il reste bon, on le dit sans alarme.
      if (e instanceof ApiError && e.reason === "renvoi_trop_tot") {
        setAttente(Number(e.donnees?.secondes ?? 60));
        setEnvoi((v) => v ?? { telephone: String(e.donnees?.telephone ?? ""), ...(e.donnees?.codeDeTest ? { codeDeTest: String(e.donnees.codeDeTest) } : {}) });
        return;
      }
      setErreur(messageErreur(e));
    }
  }, []);

  // Le code part dès que la feuille est prête (un seul geste pour l'artisan).
  const demande = useRef(false);
  useEffect(() => {
    if (!apercu?.sms.actif || demande.current) return;
    demande.current = true;
    const t = window.setTimeout(() => void demanderCode(), 0);
    return () => window.clearTimeout(t);
  }, [apercu, demanderCode]);

  useEffect(() => {
    if (attente <= 0) return;
    const t = window.setTimeout(() => setAttente((a) => a - 1), 1000);
    return () => window.clearTimeout(t);
  }, [attente]);

  const inhabituelles = apercu?.lignes.map((l, i) => (l.inhabituelle ? i : -1)).filter((i) => i >= 0) ?? [];
  const toutesCochees = inhabituelles.every((i) => cochees.has(i));
  const pret = !!apercu && toutesCochees && (!apercu.sms.actif || code.length === 6);

  async function valider() {
    setPending(true);
    setErreur(null);
    try {
      const r = await api<R>("/v1/ag/besoins", {
        method: "POST",
        idempotencyKey: cleIdempotence,
        body: { confirmation: true, cleIdempotence, ...(apercu?.sms.actif ? { codeSms: code } : {}), besoins: besoins.map((b, i) => ({ ...b, ...(cochees.has(i) ? { quantiteInhabituelleConfirmee: true } : {}) })) },
      });
      quitter();
      onPublie(r);
    } catch (e) {
      if (e instanceof ApiError && e.reason === "quantite_inhabituelle") {
        const lignes = (e.donnees?.lignes ?? []) as number[];
        setApercu((a) => (a ? { ...a, lignes: a.lignes.map((l, i) => (lignes.includes(i) ? { ...l, inhabituelle: true } : l)) } : a));
      }
      if (e instanceof ApiError && (e.reason === "code_sms_faux" || e.reason === "code_sms_expire" || e.reason === "code_sms_bloque")) setCode("");
      setErreur(messageErreur(e));
      setPending(false);
    }
  }

  return (
    <div className="voile-fondu fixed top-0 left-0 z-[70] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={(e) => { e.stopPropagation(); onFermer(); }}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label="Tu t'apprêtes à valider" onClick={(e) => e.stopPropagation()} className="feuille-monte flex max-h-[92dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-ground p-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-ink lg:rounded-[28px]">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-line lg:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[22px] leading-tight font-extrabold tracking-[-0.02em]">Tu t&apos;apprêtes à valider</h2>
          <button data-focus-initial type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {!apercu ? (
          <p className="text-[15px] text-muted">{erreur ?? "Un instant…"}</p>
        ) : (
          <>
            <ul className="flex flex-col gap-2" aria-label="Lignes à valider">
              {apercu.lignes.map((l, i) => (
                <li key={i} className={`flex flex-col gap-2 rounded-2xl border p-3 ${l.inhabituelle ? "border-warn bg-warn-bg" : "border-line bg-surface"}`}>
                  <button type="button" onClick={() => onCorriger(i)} aria-label={`Corriger : ${l.nom}`} className="pressable flex min-h-11 items-center gap-2 text-left">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[14.5px] leading-snug font-semibold break-words">{l.nom}</span>
                      <span className="text-[16px] leading-snug">
                        <strong className="font-extrabold">{nf(l.quantite)}</strong> {l.unite}
                        {l.equivalent ? <span className="text-muted"> {l.equivalent}</span> : null}
                      </span>
                      <span className="text-[13px] text-muted">{l.lieu}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
                  </button>
                  {l.inhabituelle ? (
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14.5px] font-semibold">
                      <input
                        type="checkbox"
                        checked={cochees.has(i)}
                        onChange={(e) => setCochees((c) => { const n = new Set(c); if (e.target.checked) n.add(i); else n.delete(i); return n; })}
                        className="mt-0.5 size-6 shrink-0 accent-accent"
                      />
                      <span className="flex flex-col">
                        <span className="inline-flex items-center gap-1.5"><AlertTriangle size={16} aria-hidden="true" /> {PHRASE_QUANTITE_INHABITUELLE}</span>
                        {l.rapport ? <span className="text-[13px] font-normal text-muted">{nf(l.rapport)} fois ce que ton quantitatif avait calculé.</span> : null}
                      </span>
                    </label>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="text-[15px] font-semibold">Vérifie bien tes quantités avant de valider.</p>
            {apercu.sms.actif ? (
              <div className="flex flex-col gap-2">
                <label htmlFor="ag-code-sms" className="text-[15px] font-bold">
                  Code reçu par SMS {envoi ? `au ${envoi.telephone}` : ""}
                </label>
                <CasesCode id="ag-code-sms" inputRef={champ} valeur={code} onChange={setCode} />
                {envoi?.codeDeTest ? <p className="text-[13px] text-muted">Site de test : aucun SMS n&apos;est envoyé, le code est {envoi.codeDeTest}.</p> : null}
                <button type="button" disabled={attente > 0} onClick={() => void demanderCode()} className="min-h-11 self-start text-[14px] font-semibold underline underline-offset-4 disabled:text-muted disabled:no-underline">
                  {attente > 0 ? `Renvoyer le code dans ${attente} s` : envoi ? "Renvoyer le code" : "Recevoir le code"}
                </button>
              </div>
            ) : null}
            {erreur ? <p role="alert" className="rounded-xl bg-warn-bg px-3 py-2 text-[14px] font-semibold">{erreur}</p> : null}
            <button type="button" disabled={!pret || pending} onClick={() => void valider()} className="pressable min-h-12 rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent disabled:opacity-50">
              {pending ? "Validation…" : "Valider"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Six cases, un seul champ réel (`autocomplete="one-time-code"` : iOS propose le code reçu au-dessus du clavier, Android
 * le lit par la ligne « @domaine #code » du SMS). Les cases ne sont qu'un dessin.
 */
function CasesCode({ id, valeur, onChange, inputRef }: { id: string; valeur: string; onChange: (v: string) => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  return (
    <div className="relative" onClick={() => inputRef.current?.focus()}>
      <input
        ref={inputRef}
        id={id}
        value={valeur}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        className="absolute inset-0 h-full w-full opacity-0"
        aria-describedby={`${id}-aide`}
      />
      <div className="flex justify-between gap-2" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`grid h-14 flex-1 place-items-center rounded-xl border-2 bg-surface text-[24px] font-extrabold ${i === valeur.length ? "border-accent" : "border-line"}`}>
            {valeur[i] ?? ""}
          </span>
        ))}
      </div>
      <span id={`${id}-aide`} className="sr-only">6 chiffres</span>
    </div>
  );
}

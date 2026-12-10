"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { api, messageErreur, type Abonnement, type Periodicite } from "@/lib/api";
import { useMissionsActif, useSitePayant } from "@/lib/missions";

/**
 * « MOBIIZ PRO » (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, trois présentations différentes : les cartes de formules
 * de « Mon abonnement », le panneau « Ton site est prêt ! » de Mon site et le paywall « Je continue » du quantitatif) : UN
 * seul composant, partout où un paiement est proposé, un seul message, « Débloque tout Mobiiz. ».
 *
 * Style de l'onboarding validé : noir #111111, jaune #FED206, crème. Les prix viennent du serveur (offre de lancement et
 * prix normal barré) ; la liste du Pro ne dit que ce que le code réserve vraiment au Pro :
 * - la lecture des devis et des photos de devis par l'IA (au-delà des analyses offertes : `analysis-meter`) ;
 * - la compréhension des corrections dites ou écrites par l'IA (`ComprehensionService`, dans les droits du compte) ;
 * - le site en ligne, seulement quand sa publication est réservée (`SITE_PUBLICATION_PAYANTE`) ;
 * - tout l'historique de « Mes prix » (3 mois en Gratuit : `debutHistorique`).
 * `retour` : où revenir après le paiement (« mon-site » publie le site tout seul).
 */
const NOIR = "#111111";
const JAUNE = "#FED206";
const CREME = "#FBF8F3";

/** « 19,90 € HT par mois » → { montant: « 19,90 € », unite: « HT/mois » }. */
function decouper(prix: string | null | undefined): { montant: string; unite: string } | null {
  if (!prix) return null;
  const m = /^(.*?)\s+HT par (mois|an)$/.exec(prix.trim());
  return m ? { montant: m[1]!, unite: `HT/${m[2]}` } : { montant: prix, unite: "" };
}

/** Un code fondateur vérifié par le serveur (10 décembre 2026) : « 3 mois offerts, puis 19,90 € HT/mois à vie ». */
export interface CodeApplique {
  code: string;
  mois: number;
  phrase: string;
}

export function OffrePro({ abonnement: a, retour = "abonnement", titreId = "offre-pro-titre", bandeauTest = true, codeInitial = null }: { abonnement: Abonnement; retour?: "abonnement" | "mon-site"; titreId?: string; /** Faux là où l'écran dit déjà « Mode test » (Mon abonnement). */ bandeauTest?: boolean; /** Le code du lien magique, déjà vérifié. */ codeInitial?: CodeApplique | null }) {
  const pro = a.offres.find((o) => o.formule === "pro") ?? null;
  const annuelOuvert = a.annuelDisponible !== false && !!pro?.annuel;
  // « Mensuel » choisi d'office (Greg, 8 décembre 2026 ; avant : « Annuel »), « Annuel · 2 mois offerts » juste à côté.
  const [periodicite, setPeriodicite] = useState<Periodicite>("mensuel");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // CODES FONDATEURS (Greg, 10 décembre 2026) : le code appliqué (lien magique, ou tapé après « J'ai un code »).
  const [code, setCode] = useState<CodeApplique | null>(codeInitial);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [verif, setVerif] = useState(false);
  const missions = useMissionsActif() === true;
  const sitePayant = useSitePayant();
  const annuel = periodicite === "annuel" && annuelOuvert ? pro!.annuel! : null;
  const prix = decouper(annuel ? annuel.prix : pro?.prix);
  const barre = decouper(annuel ? annuel.prixBarre : pro?.prixBarre);

  // La liste courte (Greg, 9 décembre 2026 ; avant : quatre lignes dont « Mes prix » et les corrections).
  const debloque = ["Mobiiz lit tes devis et ta voix", "Ton site en ligne", "Toutes les fonctions à venir"];
  void sitePayant;

  async function passer() {
    if (envoi) return;
    setEnvoi(true);
    setErreur(null);
    try {
      // Un code fondateur : Pro au mois, au prix de lancement ; Stripe offre les mois et prélève ensuite tout seul.
      const { url } = await api<{ url: string }>("/v1/abonnement/payer", { method: "POST", body: code ? { formule: "pro", periodicite: "mensuel", retour, code: code.code } : { formule: "pro", periodicite, retour } });
      window.location.assign(url);
    } catch (e) {
      setErreur(messageErreur(e));
      setEnvoi(false);
    }
  }

  async function verifierCode() {
    if (verif || !saisie?.trim()) return;
    setVerif(true);
    setErreur(null);
    try {
      setCode(await api<CodeApplique>("/v1/abonnement/code", { method: "POST", body: { code: saisie } }));
      setSaisie(null);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setVerif(false);
    }
  }

  if (code) {
    const [offert, ...suite] = code.phrase.split(", puis ");
    return (
      <section aria-labelledby={titreId} data-testid="offre-pro" data-code-fondateur={code.code} className="flex flex-col rounded-[28px] px-6 pt-7 pb-6 sm:px-9 sm:pt-9 sm:pb-8" style={{ background: NOIR, color: CREME, boxShadow: `inset 0 0 0 1px ${CREME}14` }}>
        <p className="text-[15px] font-bold" style={{ color: `${CREME}B3` }}>
          Mobiiz Pro · code {code.code}
        </p>
        <h2 id={titreId} className="mt-1 text-[clamp(34px,9vw,46px)] leading-[1.02] font-extrabold tracking-[-0.035em]" style={{ color: JAUNE }}>
          {offert}
        </h2>
        {suite.length ? (
          <p className="mt-3 text-[19px] leading-snug font-bold" data-testid="phrase-code">
            puis {suite.join(", puis ")}
          </p>
        ) : null}
        <ul aria-label="Ce que débloque le Pro" className="mt-7 flex flex-col gap-3.5 border-t pt-6" style={{ borderColor: `${CREME}1A` }}>
          {debloque.map((d) => (
            <li key={d} className="flex items-start gap-3 text-[16px] leading-snug">
              <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full" style={{ background: JAUNE, color: NOIR }}>
                <Check size={13} strokeWidth={3.5} />
              </span>
              <span>{d}</span>
            </li>
          ))}
        </ul>
        {erreur ? (
          <p role="alert" className="mt-5 rounded-xl px-4 py-3 text-[15px] font-bold" style={{ background: `${CREME}14`, color: CREME }}>
            {erreur}
          </p>
        ) : null}
        <button type="button" onClick={() => void passer()} disabled={envoi} className="pressable mt-7 min-h-15 w-full rounded-full px-6 text-[18px] font-extrabold disabled:opacity-60" style={{ background: JAUNE, color: NOIR }}>
          {envoi ? "Un instant…" : "Activer"}
        </button>
        <p className="mt-3 text-center text-[13px]" style={{ color: `${CREME}80` }}>
          Ta carte est demandée, rien n&apos;est prélevé avant la fin des mois offerts. Résiliable à tout moment.
        </p>
        {a.modeTest && bandeauTest ? (
          <p className="mt-1 text-center text-[12px]" style={{ color: `${CREME}66` }}>
            Mode test : aucun paiement réel.
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-labelledby={titreId} data-testid="offre-pro" className="flex flex-col rounded-[28px] px-6 pt-7 pb-6 sm:px-9 sm:pt-9 sm:pb-8" style={{ background: NOIR, color: CREME, boxShadow: `inset 0 0 0 1px ${CREME}14` }}>
      <p className="text-[15px] font-bold" style={{ color: `${CREME}B3` }}>
        Mobiiz Pro
      </p>
      <h2 id={titreId} className="mt-1 text-[clamp(32px,8vw,44px)] leading-[1.02] font-extrabold tracking-[-0.035em]" style={{ color: JAUNE }}>
        Débloque tout Mobiiz
      </h2>

      {pro?.annuel ? (
        <div role="radiogroup" aria-label="Paiement" className="mt-7 grid grid-cols-2 gap-2">
          {(["mensuel", "annuel"] as const).map((p) => {
            const choisi = periodicite === p;
            const ferme = p === "annuel" && !annuelOuvert;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={choisi}
                disabled={ferme}
                onClick={() => setPeriodicite(p)}
                className="pressable flex min-h-13 flex-col items-center justify-center rounded-2xl px-2 py-2 text-[16px] font-extrabold transition-colors duration-150 disabled:opacity-40"
                style={choisi ? { background: JAUNE, color: NOIR } : { background: "transparent", color: CREME, boxShadow: `inset 0 0 0 1.5px ${CREME}33` }}
              >
                {p === "mensuel" ? "Mensuel" : "Annuel"}
                {p === "annuel" ? (
                  <span className="text-[12px] font-bold" style={{ color: choisi ? NOIR : JAUNE }}>
                    2 mois offerts
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="mt-7" data-testid="prix-pro">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[clamp(48px,13vw,60px)] leading-none font-extrabold tracking-[-0.045em]">{prix?.montant ?? " "}</span>
          <span className="text-[17px] font-semibold" style={{ color: `${CREME}B3` }}>
            {prix?.unite}
          </span>
        </p>
        {barre ? (
          <p className="mt-2 text-[16px]" style={{ color: `${CREME}80` }}>
            <s>
              {barre.montant} {barre.unite}
            </s>
          </p>
        ) : null}
        {pro?.garantie ? (
          <p className="mt-3 flex items-center gap-2 text-[15px] font-bold" style={{ color: JAUNE }}>
            <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: JAUNE }} />
            Prix de lancement garanti à vie
          </p>
        ) : null}
      </div>

      <ul aria-label="Ce que débloque le Pro" className="mt-7 flex flex-col gap-3.5 border-t pt-6" style={{ borderColor: `${CREME}1A` }}>
        {debloque.map((d) => (
          <li key={d} className="flex items-start gap-3 text-[16px] leading-snug">
            <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full" style={{ background: JAUNE, color: NOIR }}>
              <Check size={13} strokeWidth={3.5} />
            </span>
            <span>{d}</span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[14px] leading-snug" style={{ color: `${CREME}8C` }}>
        Toujours gratuit : achats groupés{missions ? ", Mission" : ""} et ta liste de matériaux saisie à la main
      </p>

      {erreur ? (
        <p role="alert" className="mt-5 rounded-xl px-4 py-3 text-[15px] font-bold" style={{ background: `${CREME}14`, color: CREME }}>
          {erreur}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void passer()}
        disabled={!pro || envoi}
        className="pressable mt-7 min-h-15 w-full rounded-full px-6 text-[18px] font-extrabold disabled:opacity-60"
        style={{ background: JAUNE, color: NOIR }}
      >
        {envoi ? "Un instant…" : "Passer en Pro"}
      </button>
      <p className="mt-3 text-center text-[13px]" style={{ color: `${CREME}80` }}>
        Sans engagement, résiliable à tout moment.
      </p>
      {saisie === null ? (
        <button type="button" onClick={() => setSaisie("")} className="mx-auto mt-2 min-h-11 px-2 text-[14px] font-semibold underline underline-offset-4" style={{ color: `${CREME}99` }}>
          J&apos;ai un code
        </button>
      ) : (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void verifierCode();
          }}
        >
          <label className="sr-only" htmlFor={`${titreId}-code`}>
            Ton code
          </label>
          <input id={`${titreId}-code`} value={saisie} onChange={(e) => setSaisie(e.target.value)} autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={20} placeholder="MBZ-…" className="min-h-12 min-w-0 flex-1 rounded-full px-4 text-[17px] font-bold tracking-wide uppercase" style={{ background: `${CREME}14`, color: CREME, boxShadow: `inset 0 0 0 1.5px ${CREME}33` }} />
          <button type="submit" disabled={verif || !saisie.trim()} className="pressable min-h-12 shrink-0 rounded-full px-5 text-[16px] font-extrabold disabled:opacity-50" style={{ background: CREME, color: NOIR }}>
            {verif ? "…" : "Valider"}
          </button>
        </form>
      )}
      {a.modeTest && bandeauTest ? (
        <p className="mt-1 text-center text-[12px]" style={{ color: `${CREME}66` }}>
          Mode test : aucun paiement réel.
        </p>
      ) : null}
    </section>
  );
}

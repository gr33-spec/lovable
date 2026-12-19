"use client";

import { useState } from "react";
import { api, messageErreur, type Abonnement, type Periodicite } from "@/lib/api";
import { ContenuPro } from "@/components/contenu-pro";
import { useMissionsActif } from "@/lib/missions";
import { CONTENU_PRO, ETIQUETTE_PRIX_GARANTI } from "../../../../packages/domain/src/groupe/tarifs";

/**
 * « MOBIIZ PRO » (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, trois présentations différentes : les cartes de formules
 * de « Mon abonnement », le panneau « Ton site est prêt ! » de Mon site et le paywall « Je continue » du quantitatif) : UN
 * seul composant, partout où un paiement est proposé, un seul message, « Débloque tout Mobiiz. ».
 *
 * « ACCÈS COMPLET À MOBIIZ » (Greg, 12 décembre 2026 : « un maximum de choses, même ce qui est gratuit », « 100 % »,
 * « vraiment sexy, tendance » ; RÈGLE CHANGÉE : avant, « Débloque tout Mobiiz », trois lignes et « Toujours gratuit : … ») :
 * noir #111111, jaune #FED206, crème ; « 100 % » en très grand, le choix Mensuel / Annuel en interrupteur glissant, le prix
 * du serveur (offre de lancement et prix normal barré), « Passer en Pro », puis TOUT ce que comprend Pro, rangé par usage
 * (`CONTENU_PRO`, la même liste que la landing et la page Tarifs).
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

/** Un code fondateur vérifié par le serveur (10 décembre 2026) : « 3 mois offerts, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif ». */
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
  const annuel = periodicite === "annuel" && annuelOuvert ? pro!.annuel! : null;
  const prix = decouper(annuel ? annuel.prix : pro?.prix);
  const barre = decouper(annuel ? annuel.prixBarre : pro?.prixBarre);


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

  const enTete = (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full px-3 py-1 text-[13px] font-extrabold" style={{ background: `${CREME}14`, color: CREME }}>
          Mobiiz Pro{code ? ` · code ${code.code}` : ""}
        </span>
        {!code && pro?.garantie ? (
          <span className="rounded-full px-3 py-1 text-[13px] font-extrabold" style={{ boxShadow: `inset 0 0 0 1.5px ${JAUNE}`, color: JAUNE }}>
            Offre de lancement
          </span>
        ) : null}
      </div>
      <p className="mt-5 whitespace-nowrap text-[clamp(92px,27vw,136px)] leading-[0.82] font-extrabold tracking-[-0.065em]" style={{ color: JAUNE }}>
        {CONTENU_PRO.pourcent}
      </p>
      <h2 id={titreId} className="mt-3 text-[clamp(28px,7.4vw,36px)] leading-[1.04] font-extrabold tracking-[-0.035em]">
        {CONTENU_PRO.titre}
      </h2>
      <p className="mt-2 max-w-[34ch] text-[16px] leading-snug" style={{ color: `${CREME}B3` }}>
        {CONTENU_PRO.sousTitre}
      </p>
    </div>
  );

  const inclus = (
    <div className="relative mt-8 border-t pt-7" style={{ borderColor: `${CREME}1A` }}>
      <p className="mb-5 text-[13px] font-extrabold" style={{ color: `${CREME}99` }}>
        Tout ce qui est inclus
      </p>
      <ContenuPro mission={missions} />
    </div>
  );

  const alerte = erreur ? (
    <p role="alert" className="mt-5 rounded-xl px-4 py-3 text-[15px] font-bold" style={{ background: `${CREME}14`, color: CREME }}>
      {erreur}
    </p>
  ) : null;

  const modeTest =
    a.modeTest && bandeauTest ? (
      <p className="relative mt-4 text-center text-[12px]" style={{ color: `${CREME}66` }}>
        Mode test : aucun paiement réel.
      </p>
    ) : null;

  const cadre = "relative isolate flex flex-col overflow-hidden rounded-[28px] px-6 pt-7 pb-6 sm:px-9 sm:pt-9 sm:pb-8";
  const fond = { background: NOIR, color: CREME, boxShadow: `inset 0 0 0 1px ${CREME}14` };
  // Une seule lumière, douce, derrière « 100 % » ; rien qui bouge.
  const lueur = <span aria-hidden="true" className="pointer-events-none absolute -top-28 -left-20 -z-10 size-80 rounded-full" style={{ background: `radial-gradient(closest-side, ${JAUNE}2E, ${JAUNE}00)` }} />;

  if (code) {
    const [offert, ...suite] = code.phrase.split(", puis ");
    return (
      <section aria-labelledby={titreId} data-testid="offre-pro" data-code-fondateur={code.code} className={cadre} style={fond}>
        {lueur}
        {enTete}
        <div className="relative mt-7 rounded-[20px] px-5 py-4" style={{ background: `${CREME}0D` }}>
          <p className="text-[24px] leading-tight font-extrabold tracking-[-0.02em]" style={{ color: JAUNE }}>
            {offert}
          </p>
          {suite.length ? (
            <p className="mt-1 text-[17px] leading-snug font-bold" data-testid="phrase-code">
              puis {suite.join(", puis ")}
            </p>
          ) : null}
        </div>
        {alerte}
        <button type="button" onClick={() => void passer()} disabled={envoi} className="pressable relative mt-6 min-h-15 w-full rounded-full px-6 text-[18px] font-extrabold disabled:opacity-60" style={{ background: JAUNE, color: NOIR, boxShadow: `0 14px 36px ${JAUNE}33` }}>
          {envoi ? "Un instant…" : "Activer"}
        </button>
        <p className="relative mt-3 text-center text-[13px]" style={{ color: `${CREME}80` }}>
          Ta carte est demandée, rien n&apos;est prélevé avant la fin des mois offerts. Résiliable à tout moment.
        </p>
        {inclus}
        {modeTest}
      </section>
    );
  }

  return (
    <section aria-labelledby={titreId} data-testid="offre-pro" className={cadre} style={fond}>
      {lueur}
      {enTete}

      {pro?.annuel ? (
        <div role="radiogroup" aria-label="Paiement" className="relative mt-7 grid grid-cols-2 rounded-full p-1" style={{ background: `${CREME}12` }}>
          <span aria-hidden="true" className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ background: JAUNE, transform: periodicite === "annuel" && annuelOuvert ? "translateX(100%)" : "none" }} />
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
                className="pressable relative z-10 flex min-h-12 flex-col items-center justify-center rounded-full px-2 py-1.5 text-[16px] leading-tight font-extrabold transition-colors duration-200 disabled:opacity-40"
                style={{ color: choisi ? NOIR : CREME }}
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

      <div className="relative mt-6" data-testid="prix-pro">
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="text-[clamp(46px,12.5vw,58px)] leading-none font-extrabold tracking-[-0.045em]">{prix?.montant ?? " "}</span>
          <span className="text-[17px] font-semibold" style={{ color: `${CREME}B3` }}>
            {prix?.unite}
          </span>
          {barre ? (
            <s className="text-[16px] font-semibold" style={{ color: `${CREME}73` }}>
              {barre.montant} {barre.unite}
            </s>
          ) : null}
        </p>
        {pro?.garantie ? (
          <p className="mt-3 flex items-center gap-2 text-[15px] font-bold" style={{ color: JAUNE }}>
            <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: JAUNE }} />
            {ETIQUETTE_PRIX_GARANTI}
          </p>
        ) : null}
      </div>

      {alerte}
      <button
        type="button"
        onClick={() => void passer()}
        disabled={!pro || envoi}
        className="pressable relative mt-6 min-h-15 w-full rounded-full px-6 text-[18px] font-extrabold disabled:opacity-60"
        style={{ background: JAUNE, color: NOIR, boxShadow: `0 14px 36px ${JAUNE}33` }}
      >
        {envoi ? "Un instant…" : "Passer en Pro"}
      </button>
      <p className="relative mt-3 text-center text-[13px]" style={{ color: `${CREME}80` }}>
        Sans engagement, résiliable à tout moment.
      </p>
      {saisie === null ? (
        <button type="button" onClick={() => setSaisie("")} className="relative mx-auto mt-1 min-h-11 px-2 text-[14px] font-semibold underline underline-offset-4" style={{ color: `${CREME}99` }}>
          J&apos;ai un code
        </button>
      ) : (
        <form
          className="relative mt-3 flex gap-2"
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

      {inclus}
      {modeTest}
    </section>
  );
}

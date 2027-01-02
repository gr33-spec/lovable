"use client";

import { useRef, useState } from "react";
import { api, ApiError, messageErreur, type Abonnement, type Periodicite } from "@/lib/api";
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

export function OffrePro({ abonnement: a, retour = "abonnement", titreId = "offre-pro-titre", bandeauTest = true, codeInitial = null, actionCollee = false }: { abonnement: Abonnement; retour?: "abonnement" | "mon-site"; titreId?: string; /** Faux là où l'écran dit déjà « Mode test » (Mon abonnement). */ bandeauTest?: boolean; /** Le code du lien magique, déjà vérifié. */ codeInitial?: CodeApplique | null; /** Dans une fenêtre : « Passer en Pro » reste collé en bas de l'écran tant qu'il n'est pas atteint (petit iPhone, zoom). */ actionCollee?: boolean }) {
  const pro = a.offres.find((o) => o.formule === "pro") ?? null;
  const annuelOuvert = a.annuelDisponible !== false && !!pro?.annuel;
  // « Mensuel » choisi d'office (Greg, 8 décembre 2026 ; avant : « Annuel »), « Annuel · 2 mois offerts » juste à côté.
  const [periodicite, setPeriodicite] = useState<Periodicite>(a.premierPaiementRefuse && a.periodicite === "annuel" ? "annuel" : "mensuel");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Un abonnement Stripe encore vivant (paiement refusé, renouvellement en cours) : le serveur refuse d'en vendre un second
  // et l'écran propose de mettre la carte à jour (recette du 25 décembre 2026, D5).
  const [carte, setCarte] = useState(false);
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
      setCarte(e instanceof ApiError && (e.reason === "carte_a_mettre_a_jour" || e.reason === "renouvellement_en_cours"));
      setEnvoi(false);
    }
  }

  async function mettreCarteAJour() {
    try {
      window.location.assign((await api<{ url: string }>("/v1/abonnement/portail", { method: "POST" })).url);
    } catch (e) {
      setErreur(messageErreur(e));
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

  const refuse = a.premierPaiementRefuse ?? null;
  const texteAlerte = erreur ?? refuse?.phrase ?? null;
  const alerte = texteAlerte ? (
    <div role="alert" className="relative mt-5 flex flex-col gap-3 rounded-xl px-4 py-3 text-[15px] font-bold" style={{ background: `${CREME}14`, color: CREME }}>
      <p>{texteAlerte}</p>
      {carte ? (
        <button type="button" onClick={() => void mettreCarteAJour()} className="pressable min-h-12 self-start rounded-full px-5 text-[15px] font-extrabold" style={{ background: CREME, color: NOIR }}>
          Mettre à jour ma carte
        </button>
      ) : null}
    </div>
  ) : null;

  const modeTest =
    a.modeTest && bandeauTest ? (
      <p className="relative mt-4 text-center text-[12px]" style={{ color: `${CREME}66` }}>
        Mode test : aucun paiement réel.
      </p>
    ) : null;

  // Dans une fenêtre (recette du 25 décembre 2026, D9), le cadre coupe sans devenir une zone qui défile (`overflow-clip`) :
  // le bouton principal peut alors rester collé en bas de la fenêtre, visible sans défiler sur un petit écran ou zoomé.
  const cadre = `relative isolate flex flex-col ${actionCollee ? "overflow-clip" : "overflow-hidden"} rounded-[28px] px-6 pt-7 pb-6 sm:px-9 sm:pt-9 sm:pb-8`;
  const collee = actionCollee ? "sticky bottom-0 z-20 -mx-6 mt-3 px-6 pt-3 pb-3 sm:-mx-9 sm:px-9" : "relative mt-6";
  const fondColle = actionCollee ? { background: NOIR, boxShadow: `0 -1px 0 ${CREME}14` } : undefined;
  // Mensuel / Annuel au clavier (D11) : les flèches changent le choix, comme pour tout groupe de boutons radio.
  const radios = useRef<HTMLDivElement>(null);
  function fleches(e: React.KeyboardEvent) {
    if (!annuelOuvert || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const suivant: Periodicite = periodicite === "mensuel" ? "annuel" : "mensuel";
    setPeriodicite(suivant);
    radios.current?.querySelector<HTMLElement>(`[data-periodicite="${suivant}"]`)?.focus();
  }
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
        <div className={collee} style={fondColle}>
          <button type="button" onClick={() => void passer()} disabled={envoi} className="pressable relative min-h-15 w-full rounded-full px-6 text-[18px] font-extrabold disabled:opacity-60" style={{ background: JAUNE, color: NOIR, boxShadow: `0 14px 36px ${JAUNE}33` }}>
            {envoi ? "Un instant…" : (refuse?.bouton ?? "Activer")}
          </button>
        </div>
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
        <div ref={radios} role="radiogroup" aria-label="Paiement" onKeyDown={fleches} className="relative mt-7 grid grid-cols-2 rounded-full p-1" style={{ background: `${CREME}12` }}>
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
                data-periodicite={p}
                tabIndex={choisi || (!annuelOuvert && p === "mensuel") ? 0 : -1}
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
      <div className={collee} style={fondColle}>
        <button
          type="button"
          onClick={() => void passer()}
          disabled={!pro || envoi}
          className="pressable relative min-h-15 w-full rounded-full px-6 text-[18px] font-extrabold disabled:opacity-60"
          style={{ background: JAUNE, color: NOIR, boxShadow: `0 14px 36px ${JAUNE}33` }}
        >
          {envoi ? "Un instant…" : (refuse?.bouton ?? "Passer en Pro")}
        </button>
      </div>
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
          <input id={`${titreId}-code`} value={saisie} onChange={(e) => setSaisie(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSaisie(null)} autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={20} placeholder="MBZ-…" className="min-h-12 min-w-0 flex-1 rounded-full px-4 text-[17px] font-bold tracking-wide uppercase" style={{ background: `${CREME}14`, color: CREME, boxShadow: `inset 0 0 0 1.5px ${CREME}33` }} />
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

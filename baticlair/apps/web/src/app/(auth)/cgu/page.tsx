import type { Metadata } from "next";

import Link from "next/link";
import { Fragment } from "react";
import { styleLegal as s } from "@/components/legal-style";
import { PageTitle } from "@/components/ui";
import { ARTICLES_CGU } from "@/lib/cgu-texte";
import { VERSION_CGU } from "@/lib/legal";
import { NOM_APP } from "@/lib/nom";

export const metadata: Metadata = {
  title: { absolute: `Conditions générales d'utilisation et de vente · ${NOM_APP}` },
  description: `Les conditions générales d'utilisation et de vente de ${NOM_APP}, entre professionnels.`,
  alternates: { canonical: "/cgu" },
};

/** « **mot** » en gras ; le reste tel quel. */
function Texte({ t }: { t: string }) {
  return (
    <>
      {t.split("**").map((morceau, i) => (i % 2 ? <strong key={i}>{morceau}</strong> : <Fragment key={i}>{morceau}</Fragment>))}
    </>
  );
}

/**
 * LES CGU / CGV ARTISAN (Greg, 19 décembre 2026, paquet 2 de l'audit). RÈGLE CHANGÉE : avant, la version du 27 octobre
 * 2026 (49 € par mois, commande commune, commission) → le texte relu par Greg (`docs/legal-2026-12.md`, partie 1), rangé
 * dans `lib/cgu-texte.ts`. Version majeure : chaque compte l'accepte à sa prochaine connexion (`CguAJour`).
 */
export default function CguPage() {
  return (
    <article className="flex flex-col gap-5">
      <PageTitle>Conditions générales d&apos;utilisation et de vente</PageTitle>
      <p className="text-sm text-muted">
        Version du {VERSION_CGU.split("-").reverse().join("/")}. Entre professionnels. Une nouvelle version importante vous est présentée dans l&apos;application et
        doit être acceptée pour continuer ; la date et la version acceptées sont enregistrées. Voir aussi les{" "}
        <Link href="/mentions-legales" className="font-semibold underline">
          mentions légales
        </Link>{" "}
        et la{" "}
        <Link href="/confidentialite" className="font-semibold underline">
          politique de confidentialité
        </Link>
        .
      </p>
      {ARTICLES_CGU.map((a) => (
        <section key={a.titre} className="flex flex-col gap-2">
          <h2 className={s.h2}>{a.titre}</h2>
          {a.blocs.map((b, i) =>
            b.p ? (
              <p key={i} className={s.p}>
                <Texte t={b.p} />
              </p>
            ) : (
              <ul key={i} className={s.ul}>
                {b.ul?.map((l) => (
                  <li key={l.t}>
                    <Texte t={l.t} />
                    {l.sous ? (
                      <ul className="list-[circle] pl-5">
                        {l.sous.map((x) => (
                          <li key={x}>
                            <Texte t={x} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
      <Link href="/" className="min-h-11 self-start py-2 text-sm font-bold text-accent-text">
        Retour à l&apos;accueil
      </Link>
    </article>
  );
}

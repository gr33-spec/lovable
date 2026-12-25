import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Lien expiré", robots: { index: false, follow: false } };

/**
 * UN LIEN D'E-MAIL QUI NE MARCHE PLUS (recette « nouvel artisan », 25 décembre 2026 ; RÈGLE CHANGÉE : avant, un lien de
 * confirmation faux, coupé par la messagerie ou expiré ramenait à l'accueil, sans un mot : `/?error=INVALID_TOKEN`).
 * Le proxy (`src/proxy.ts`) amène ici : une phrase claire, et la connexion, d'où l'on redemande un lien.
 */
export default function LienExpire() {
  return (
    <section className="flex flex-col gap-4" aria-labelledby="t-lien">
      <h1 id="t-lien" className="text-[30px] leading-tight font-extrabold tracking-tight">
        Ce lien n&apos;est plus valable.
      </h1>
      <p className="text-[16px] leading-relaxed">Connecte-toi et demande un nouveau lien.</p>
      <p className="text-[15px] leading-relaxed text-muted">
        Un lien d&apos;e-mail ne sert qu&apos;une fois et expire au bout d&apos;un moment. Il arrive aussi que la messagerie le coupe : ouvre-le depuis l&apos;e-mail le plus récent.
      </p>
      <Link href="/connexion" className="pressable inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-5 text-[16px] font-bold text-on-accent">
        Me connecter
      </Link>
    </section>
  );
}

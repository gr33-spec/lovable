"use client";

import { Suspense } from "react";
import { AdminSessionsGroupees } from "@/components/admin-sessions-groupees";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Skeleton } from "@/components/ui";

/** Admin › Achats groupés (Greg, 29 novembre 2026) : le catalogue par métier et département, les sessions, les réglages. */
export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/sessions-groupees" />
      <PorteAdmin>
        {/* L'onglet et la session ouverte se lisent dans l'adresse : la lecture de l'adresse demande cette limite. */}
        <Suspense fallback={<Skeleton card="h-40" label="Chargement…" />}>
          <AdminSessionsGroupees />
        </Suspense>
      </PorteAdmin>
    </div>
  );
}

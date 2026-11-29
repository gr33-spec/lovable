"use client";

import { AdminSessionsGroupees } from "@/components/admin-sessions-groupees";
import { PorteAdmin } from "@/components/admin-achat-groupe";
import { BackButton, PageTitle } from "@/components/ui";

/** Admin › Achats groupés (Greg, 29 novembre 2026) : le catalogue par métier et département, les sessions, les réglages. */
export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <PageTitle>Achats groupés</PageTitle>
      <PorteAdmin>
        <AdminSessionsGroupees />
      </PorteAdmin>
    </div>
  );
}

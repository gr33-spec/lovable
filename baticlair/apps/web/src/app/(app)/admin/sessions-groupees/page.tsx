"use client";

import { AdminSessionsGroupees } from "@/components/admin-sessions-groupees";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton } from "@/components/ui";

/** Admin › Achats groupés (Greg, 29 novembre 2026) : le catalogue par métier et département, les sessions, les réglages. */
export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/sessions-groupees" />
      <PorteAdmin>
        <AdminSessionsGroupees />
      </PorteAdmin>
    </div>
  );
}

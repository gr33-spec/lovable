"use client";

import { Users } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";

/** Les achats groupés en panne : une phrase et « Réessayer », la même partout (Groupés, Demandes › Groupées, fiche d'un besoin). */
export function GroupeNeRepondPas({ recharger }: { recharger: () => void }) {
  return (
    <EmptyState icon={<Users size={28} />} title="Les achats groupés ne répondent pas">
      <p className="text-[16px] text-muted">Réessaie dans un instant.</p>
      <Button onClick={recharger}>Réessayer</Button>
    </EmptyState>
  );
}

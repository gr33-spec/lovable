"use client";

import { useEffect, useState, type DragEvent } from "react";

const porteDesFichiers = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

/**
 * GLISSER-DÉPOSER UNE IMAGE (recette « nouvel artisan », 25 décembre 2026 ; RÈGLE CHANGÉE : avant, sur ordinateur, une
 * image lâchée sur la zone du logo ou de la photo n'était pas prise, et le navigateur l'ouvrait à la place de Mobiiz).
 * La zone qui porte ces gestes prend le fichier lâché et le donne à `prendre`, la MÊME fonction que le bouton (mêmes
 * contrôles, même recadrage). Tant que la zone est à l'écran, un fichier lâché à côté n'ouvre jamais rien : il est
 * simplement ignoré.
 */
export function useDepotImage(prendre: (fichier: File) => void, actif = true) {
  const [survol, setSurvol] = useState(false);
  useEffect(() => {
    const neutraliser = (e: globalThis.DragEvent) => {
      if (!porteDesFichiers(e)) return;
      e.preventDefault();
      if (e.type === "dragover" && e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", neutraliser);
    window.addEventListener("drop", neutraliser);
    return () => {
      window.removeEventListener("dragover", neutraliser);
      window.removeEventListener("drop", neutraliser);
    };
  }, []);
  return {
    survol,
    zone: {
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (!porteDesFichiers(e.nativeEvent)) return;
        e.preventDefault();
        // La page, elle, refuse le dépôt : la zone l'accepte, et l'événement ne remonte pas jusqu'au refus.
        e.stopPropagation();
        e.dataTransfer.dropEffect = actif ? "copy" : "none";
        if (actif) setSurvol(true);
      },
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(false);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        if (!porteDesFichiers(e.nativeEvent)) return;
        e.preventDefault();
        e.stopPropagation();
        setSurvol(false);
        const f = e.dataTransfer.files?.[0];
        if (actif && f) prendre(f);
      },
    },
  };
}

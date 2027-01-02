import {
  Check,
  Globe,
  Handshake,
  Mic,
  Sparkles,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { CONTENU_PRO } from "../../../../packages/domain/src/groupe/tarifs";

/**
 * TOUT CE QUE COMPREND PRO (Greg, 12 décembre 2026) : la liste complète, rangée par usage, la même dans le panneau
 * « Mobiiz Pro » de l'appli, sur la carte Pro de la landing et sur la page Tarifs. Toujours sur fond sombre : une pastille
 * jaune par usage, puis ses lignes cochées ; deux colonnes dès que le cadre fait 32 rem (requête de conteneur, pas d'écran :
 * le panneau tient aussi dans une fenêtre étroite).
 */
const ICONES: Record<string, LucideIcon> = {
  quantitatif: Mic,
  achats: Truck,
  site: Globe,
  plus: Sparkles,
  mission: Handshake,
};

export function ContenuPro({
  mission = false,
  className = "",
}: {
  mission?: boolean;
  className?: string;
}) {
  const groupes = mission
    ? [
        ...CONTENU_PRO.groupes.slice(0, 3),
        CONTENU_PRO.groupeMission,
        ...CONTENU_PRO.groupes.slice(3),
      ]
    : CONTENU_PRO.groupes;
  return (
    <div data-testid="contenu-pro" className={`@container ${className}`}>
      <div className="grid gap-x-8 gap-y-6 @lg:grid-cols-2">
        {groupes.map((g) => {
          const Icone = ICONES[g.cle] ?? Sparkles;
          return (
            <section
              key={g.cle}
              aria-labelledby={`pro-${g.cle}`}
              className="flex flex-col gap-3"
            >
              <h3
                id={`pro-${g.cle}`}
                className="flex items-center gap-2.5 text-[15px] font-extrabold tracking-[-0.01em] text-[#FBF8F3]"
              >
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[#FED206] text-[#111111]"
                >
                  <Icone size={17} strokeWidth={2.4} />
                </span>
                {g.titre}
              </h3>
              <ul aria-label={g.titre} className="flex flex-col gap-2.5 pl-1">
                {g.points.map((p) => (
                  <li
                    key={p}
                    className="flex items-start gap-2.5 text-[15px] leading-snug text-[#FBF8F3]/85"
                  >
                    <Check
                      aria-hidden="true"
                      size={16}
                      strokeWidth={3}
                      className="mt-[3px] shrink-0 text-[#FED206]"
                    />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

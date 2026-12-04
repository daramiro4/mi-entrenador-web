import type { FatigueRecommendation } from "@/lib/types";
import { fatigueView } from "@/lib/dashboard-v2";
import { meterPosition, meterSegmentIndex, meterSegmentRanges } from "@/lib/fatigue-meter";

const FILL: Record<FatigueRecommendation, string> = {
  normal: "var(--success-fill)",
  precaucion: "var(--warning-fill)",
  descanso: "var(--danger-fill)",
};

/**
 * Medidor lineal de fatiga: barra de 3 tramos (5:3:2, al 30 % de opacidad), marcador vertical y etiquetas.
 * El estado va SIEMPRE también en texto (etiqueta activa en negrita); el ACWR solo coloca el marcador y no se
 * muestra (decisión 6).
 */
export function FatigueMeter({ recommendation, acwr }: { recommendation: FatigueRecommendation | null; acwr: number | null }) {
  const view = fatigueView(recommendation);
  const ranges = meterSegmentRanges();
  const pos = meterPosition(recommendation, acwr);
  const active = recommendation ? meterSegmentIndex(recommendation) : null;
  const label = view
    ? `Estado: ${view.word}. Marcador en el tramo «${ranges[active!].label}» de la escala Recuperado, Cuidado, Descanso.`
    : "Estado de fatiga: sin datos";

  return (
    <div>
      <div role="img" aria-label={label} className="relative flex h-3.5 gap-1">
        {ranges.map((r, i) => (
          <div
            key={r.key}
            className={`${i === 0 ? "rounded-l-[7px]" : ""} ${i === ranges.length - 1 ? "rounded-r-[7px]" : ""}`}
            style={{ flexGrow: r.end - r.start, background: `color-mix(in srgb, ${FILL[r.key]} 30%, transparent)` }}
          />
        ))}
        {pos != null && (
          <div
            aria-hidden="true"
            className="absolute -top-[9px] h-8 w-1.5 -translate-x-1/2 rounded-[3px] bg-label"
            style={{ left: `${pos * 100}%`, boxShadow: "0 0 0 3px var(--bg)" }}
          />
        )}
      </div>
      <div className="mt-2.5 flex justify-between text-xs text-label-2" aria-hidden="true">
        {ranges.map((r, i) => (
          <span
            key={r.key}
            className={i === active ? "font-semibold" : ""}
            style={i === active ? { color: view!.color } : undefined}
          >
            {r.label}
          </span>
        ))}
      </div>
    </div>
  );
}

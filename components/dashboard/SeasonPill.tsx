import { seasonPillLabel } from "@/lib/dashboard-v2";
import type { GoalType } from "@/lib/types";

/** Pill con la temporada activa: objetivo y fecha objetivo (en mono). `goalLabel` pisa la etiqueta del tipo (p. ej. "Mejora de FTP y VO2max"). */
export function SeasonPill({ goalType, targetDate, goalLabel }: { goalType: GoalType; targetDate: string | null; goalLabel?: string }) {
  const label = seasonPillLabel(goalType, targetDate, goalLabel);
  return (
    <span
      className="inline-flex min-h-11 items-center rounded-full border border-separator bg-surface px-4 font-mono text-xs uppercase tracking-wide text-label"
      aria-label={`Temporada activa: ${label}`}
    >
      {label}
    </span>
  );
}

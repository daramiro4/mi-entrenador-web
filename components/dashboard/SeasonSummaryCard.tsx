import { GOAL_TYPE_LABEL, FOCUS_AREA_LABEL } from "@/lib/labels";
import { describeSeasonGoal } from "@/lib/goals";
import type { ProgressSignal } from "@/lib/progress";
import type { Season } from "@/lib/types";

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

/** Temporada y FTP: FTP actual → objetivo y la señal de progreso del bloque (decisión 8, solo informativa). */
export function SeasonSummaryCard({
  season,
  currentFtpWatts,
  progress,
}: {
  season: Season;
  currentFtpWatts: number | null;
  progress: ProgressSignal | null;
}) {
  const daysLeft = season.target_date ? daysUntil(season.target_date) : null;
  const focus = (season.focus_areas ?? []).map((a) => FOCUS_AREA_LABEL[a]).filter(Boolean);

  return (
    <section aria-labelledby="temporada-title" className="data-surface h-full sm:!p-7">
      <h2 id="temporada-title" className="eyebrow">
        {season.name} · {describeSeasonGoal(season, GOAL_TYPE_LABEL)}
      </h2>

      {season.target_ftp != null ? (
        <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-[44px] font-bold leading-none tracking-[-0.03em]">
            {currentFtpWatts != null ? Math.round(currentFtpWatts) : "—"}
            <span className="text-xl font-medium text-label-2"> W</span>
          </p>
          <p className="text-[17px] text-label-2">→ {Math.round(season.target_ftp)} W objetivo</p>
        </div>
      ) : (
        currentFtpWatts != null && (
          <p className="mt-2.5 text-[44px] font-bold leading-none tracking-[-0.03em]">
            {Math.round(currentFtpWatts)}
            <span className="text-xl font-medium text-label-2"> W</span>
          </p>
        )
      )}

      {progress?.pct != null && (
        <div className="mt-[18px]">
          <div className="flex items-baseline justify-between text-sm text-label-2">
            <span>Progreso del bloque</span>
            <span className="text-label">
              {Math.round(progress.completedTss)} / {Math.round(progress.targetTss)} TSS
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="TSS del bloque cumplido"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round(progress.pct * 100))}
            className="mt-2 h-2 overflow-hidden rounded-full bg-fill"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.round(progress.pct * 100))}%` }} />
          </div>
        </div>
      )}

      {(daysLeft !== null || focus.length > 0) && (
        <p className="mt-4 text-sm text-label-2">
          {daysLeft !== null && <>{daysLeft} días restantes</>}
          {daysLeft !== null && focus.length > 0 && " · "}
          {focus.length > 0 && <>Foco: {focus.join(", ")}</>}
        </p>
      )}
    </section>
  );
}

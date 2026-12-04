import { weekHeadline } from "@/lib/dashboard-stats";

/** Cabecera de "Esta semana": TSS cumplido / objetivo, racha, barra en acento y avisos del objetivo. */
export function WeekHeader({
  completedTss,
  targetTss,
  targetIsEstimate = false,
  blockPct = null,
  streak,
  redistribution,
}: {
  completedTss: number;
  targetTss: number;
  /** El objetivo incluye sesiones estimadas (fuerza o reaclimatación, sin TSS planificado). */
  targetIsEstimate?: boolean;
  /** Fracción (0-1) del TSS del bloque cumplido desde el último test de FTP, o null si no aplica. */
  blockPct?: number | null;
  streak: number;
  redistribution: string | null;
}) {
  const pct = targetTss > 0 ? Math.min(100, Math.max(0, (completedTss / targetTss) * 100)) : 0;
  return (
    <div className="mb-4 sm:mb-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1 sm:px-0">
        <h2 className="text-[17px] sm:text-[22px]">Esta semana</h2>
        <p className="text-sm text-label-2 sm:text-[15px]">
          <span className="font-bold text-label sm:text-[22px]">{completedTss}</span> / {targetIsEstimate ? "≈" : ""}
          {targetTss} TSS
          {streak > 0 && <span className="hidden sm:inline"> · racha de {streak} {streak === 1 ? "semana" : "semanas"}</span>}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="TSS completado de la semana"
        aria-valuemin={0}
        aria-valuemax={targetTss}
        aria-valuenow={Math.round(completedTss)}
        className="mx-1 mb-3.5 mt-2.5 h-1.5 overflow-hidden rounded-full bg-fill sm:mx-0 sm:mb-[18px] sm:mt-3.5 sm:h-2"
      >
        <div className="anim-bar h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <p className="-mt-1.5 mb-3 hidden text-sm text-label-2 sm:block">
        {weekHeadline(completedTss, targetTss)}
        {blockPct != null && <> · Bloque: {Math.round(blockPct * 100)} % del TSS cumplido</>}
      </p>
      {targetIsEstimate && (
        <p className="mb-3 px-1 text-xs text-label-2 sm:px-0">
          Objetivo estimado: incluye sesiones sin TSS planificado (fuerza, reaclimatación). El test de rampa no cuenta.
        </p>
      )}
      {redistribution && <p className="mb-3 px-1 text-xs text-label-2 sm:px-0">{redistribution}</p>}
    </div>
  );
}

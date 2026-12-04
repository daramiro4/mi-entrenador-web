import type { DailyMetricsRow } from "@/lib/types";
import { HRV_ENABLED, summarizeHealthMetrics, type HealthMetricKey } from "@/lib/health-metrics";
import { deltaVsAverage, lastValues } from "@/lib/dashboard-v2";
import { Sparkline } from "@/components/ui/Sparkline";
import { MIN_POINTS } from "./MetricSparkline";

const KPIS: { key: HealthMetricKey; pick: (r: DailyMetricsRow) => number | null; color: string }[] = [
  { key: "sleep", pick: (r) => r.sleep_score, color: "var(--m-sleep)" },
  { key: "hrv", pick: (r) => r.hrv_ms, color: "var(--m-hrv)" },
  { key: "rhr", pick: (r) => r.resting_hr, color: "var(--m-rhr)" },
  { key: "bodyBattery", pick: (r) => r.body_battery_max, color: "var(--m-battery)" },
];

const MISSING_NOTE: Partial<Record<HealthMetricKey, string>> = {
  hrv: "Garmin no está enviando la VFC",
};

function contextLine(delta: number | null, ageLabel: string | null): string {
  const parts: string[] = [];
  if (delta != null) parts.push(delta === 0 ? "Igual que tu media de 14 días" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} frente a tu media de 14 días`);
  else parts.push("Aún sin tendencia");
  if (ageLabel) parts.push(`dato de ${ageLabel}`);
  return parts.join(" · ");
}

/**
 * Señales del cuerpo (Sueño, VFC, FC en reposo, Body Battery): valor, diferencia con la media de 14 días y
 * sparkline. Una métrica sin ningún dato en la base NO se pinta (no se inventa): se dice en una línea aparte.
 */
export function DailyHealthCard({
  history,
  today,
  showHrv = HRV_ENABLED,
}: {
  history: DailyMetricsRow[];
  today: string;
  /** Con la VFC apagada (HRV_ENABLED) no hay ni tarjeta ni aviso de que falta. */
  showHrv?: boolean;
}) {
  const metrics = summarizeHealthMetrics(history, today);
  const kpis = showHrv ? KPIS : KPIS.filter(({ key }) => key !== "hrv");
  const shown = kpis.filter(({ key }) => metrics.find((m) => m.key === key)!.text !== null);
  const missing = kpis.filter(({ key }) => metrics.find((m) => m.key === key)!.text === null);
  const hasToday = metrics.some((m) => m.isToday);

  return (
    <section aria-labelledby="salud-title" className="flex flex-col gap-3">
      <h2 id="salud-title" className="mx-1 mt-2 text-[22px]">Señales de hoy</h2>
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {shown.map(({ key, pick, color }) => {
            const metric = metrics.find((m) => m.key === key)!;
            const series = lastValues(history, pick, today, 14);
            const [value, ...unitParts] = (metric.text ?? "—").split(" ");
            const unit = unitParts.join(" ");
            return (
              <div key={key} className="data-surface flex min-w-0 flex-[1_1_150px] flex-col !rounded-[24px] !p-4 sm:!p-5">
                <p className="eyebrow">{metric.label}</p>
                <p className="mt-1 text-[28px] font-bold leading-[1.1] tracking-[-0.03em] sm:text-[34px]">
                  {value}
                  {unit && <span className="text-[15px] font-medium tracking-normal text-label-2"> {unit}</span>}
                </p>
                <p className="mt-0.5 text-[13px] text-label-2">{contextLine(deltaVsAverage(series), metric.ageLabel)}</p>
                {series.length >= MIN_POINTS && (
                  <div className="mt-3">
                    <Sparkline values={series} width={200} height={40} color={color} endDot={false} label={`Tendencia de ${metric.label}, últimos 14 días`} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="mx-1 text-sm text-label-2">Aún no hay datos de salud sincronizados.</p>
      ) : (
        missing.length > 0 && (
          <p className="mx-1 text-sm text-label-2">
            Sin datos de {missing.map(({ key }) => metrics.find((m) => m.key === key)!.label).join(", ")}
            {missing.some(({ key }) => MISSING_NOTE[key]) && <>: {missing.map(({ key }) => MISSING_NOTE[key]).filter(Boolean).join(". ")}</>}.
          </p>
        )
      )}
      {shown.length > 0 && !hasToday && (
        <p className="mx-1 text-xs text-label-2">Garmin aún no ha sincronizado los datos de hoy; se muestra el último valor disponible.</p>
      )}
    </section>
  );
}

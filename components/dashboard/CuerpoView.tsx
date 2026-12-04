import type { DailyMetricsRow } from "@/lib/types";
import { ageLabel, HRV_ENABLED } from "@/lib/health-metrics";
import { DailyHealthCard } from "./DailyHealthCard";
import { HrvBandChart } from "./HrvBandChart";

/** Contenido de /cuerpo (compartido con la vista previa): cabecera, las señales y la VFC contra tu normal (apagada mientras HRV_ENABLED sea false). */
export function CuerpoView({ history, today }: { history: DailyMetricsRow[]; today: string }) {
  const last = history.length > 0 ? history[history.length - 1].date : null;
  const age = last ? ageLabel(last, today) : null;
  const hrvRows = history.map((r) => ({ date: r.date, hrv_ms: r.hrv_ms }));
  const hasHrv = HRV_ENABLED && hrvRows.some((r) => r.hrv_ms != null && r.hrv_ms > 0);

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="px-1 pb-1 pt-1">
        <p className="text-[13px] font-medium text-label-2">
          {last ? `Actualizado ${age ?? "hoy"} · Garmin` : "Sin datos de Garmin todavía"}
        </p>
        <h1 className="title-lg mt-0.5">Tu cuerpo</h1>
      </header>
      <DailyHealthCard history={history} today={today} />
      {/* Sin ningún dato de VFC no se dibuja el gráfico: no hay nada que comparar (lo dice la línea de arriba). */}
      {hasHrv && <HrvBandChart rows={hrvRows} today={today} />}
    </div>
  );
}

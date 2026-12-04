import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { CuerpoView } from "@/components/dashboard/CuerpoView";
import { demoHrv } from "@/lib/demo-data";
import { addDays } from "@/lib/week";
import type { DailyMetricsRow } from "@/lib/types";
import * as fx from "../fixtures";

/** Vista previa de /cuerpo. ?vfc=0 reproduce el estado real actual (Garmin no envía VFC). */
export default async function PreviewCuerpo({ searchParams }: { searchParams: Promise<{ vfc?: string }> }) {
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  const withHrv = (await searchParams).vfc !== "0";
  const hrv = new Map(demoHrv(fx.today, 90).map((r) => [r.date, r.hrv_ms]));
  const history = Array.from({ length: 90 }, (_, i) => {
    const date = addDays(fx.today, -(89 - i));
    return {
      ...fx.metrics, id: i, user_id: "u", created_at: "", source: "garmin", date,
      sleep_score: 70 + ((i * 7) % 18), hrv_ms: withHrv ? hrv.get(date) ?? null : null, resting_hr: 46 + ((i * 3) % 6),
      body_battery_max: 60 + ((i * 11) % 35), body_battery_min: 8,
    } as DailyMetricsRow;
  });
  return (
    <AppShell active="cuerpo">
      <CuerpoView history={history} today={fx.today} />
    </AppShell>
  );
}

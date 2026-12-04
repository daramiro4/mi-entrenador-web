import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusCard } from "@/components/dashboard/StatusCard";
import { TodayHeader } from "@/components/dashboard/TodayHeader";
import { TodaySessionCard } from "@/components/dashboard/TodaySessionCard";
import { WeeklyStrip } from "@/components/dashboard/WeeklyStrip";
import { WeekHeader } from "@/components/dashboard/WeekHeader";
import { SeasonSummaryCard } from "@/components/dashboard/SeasonSummaryCard";
import { WeeklyNarrativeCard } from "@/components/dashboard/WeeklyNarrativeCard";
import { greeting, redistributionLine } from "@/lib/dashboard-stats";
import type { FatigueIndexRow } from "@/lib/types";
import * as fx from "../fixtures";

/** Vista previa de Hoy con datos de ejemplo. ?estado=precaucion|descanso para ver los otros tramos del medidor. */
export default async function PreviewHoy({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  const estado = (await searchParams).estado;
  const fatigue: FatigueIndexRow =
    estado === "precaucion"
      ? ({ ...fx.fatigue, acwr_ratio: 1.38, recommendation: "precaucion", notes: "La carga de los últimos 7 días sube rápido respecto a tu media de 4 semanas." } as FatigueIndexRow)
      : estado === "descanso"
        ? ({ ...fx.fatigue, acwr_ratio: 1.62, recommendation: "descanso", notes: "Carga muy por encima de lo habitual y VFC un 18 % por debajo de tu media." } as FatigueIndexRow)
        : fx.fatigue;
  // La semana de ejemplo depende del día real; hoy siempre es una Z2 prevista para ver la tarjeta completa.
  const sessions = fx.sessions.map((s) =>
    s.date === fx.today ? { ...s, session_type: "z2" as const, planned_tss: 55, status: "planned" as const, notes: { duration_minutes: 55 } } : s
  ) as typeof fx.sessions;
  const todaySession = sessions.find((s) => s.date === fx.today)!;
  const dateLabel = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${fx.today}T12:00:00`));
  return (
    <AppShell active="hoy">
      <TodayHeader dateLabel={dateLabel} greeting={greeting(9, "David")} />
      <div className="flex flex-col gap-3 sm:gap-4">
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <div className="min-w-0 flex-[5_1_320px]">
            <StatusCard fatigueIndex={fatigue} />
          </div>
          <div className="min-w-0 flex-[7_1_400px]">
            <TodaySessionCard
              todaySession={todaySession}
              weekSessions={sessions}
              activities={[]}
              strengthSessions={[]}
              today={fx.today}
              adaptation="Sin cambios sobre el plan."
              power={{ pctLow: 65, pctHigh: 75, wattsLow: 135, wattsHigh: 156 }}
            />
          </div>
        </div>
        <WeeklyStrip
          sessions={sessions}
          activities={[]}
          strengthSessions={[]}
          today={fx.today}
          weekStartDate={fx.monday}
          header={<WeekHeader completedTss={142} targetTss={250} streak={3} blockPct={0.76} redistribution={redistributionLine(sessions)} />}
        />
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <div className="min-w-0 flex-[7_1_400px]">
            <WeeklyNarrativeCard narrative={{ narrative: "Semana sólida: cumpliste casi todo el TSS aun con un día de descanso extra. Sigue así." }} />
          </div>
          <div className="min-w-0 flex-[5_1_320px]">
            <SeasonSummaryCard season={fx.season} currentFtpWatts={221} progress={{ targetTss: 800, completedTss: 612, pct: 0.765 }} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}

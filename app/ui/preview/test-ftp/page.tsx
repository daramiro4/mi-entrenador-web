import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { FtpSuggestionCard } from "@/components/dashboard/FtpSuggestionCard";
import { HoursPerWeekForm } from "@/components/settings/HoursPerWeekForm";
import type { PlannedSession } from "@/lib/types";

const session = (date: string, session_type: PlannedSession["session_type"]) =>
  ({ id: "demo", date, session_type, planned_tss: 60, status: "planned", actual_activity_id: null, notes: null }) as PlannedSession;

/** Vista previa del aviso de repetir el test (con hueco, ya programado, sin hueco) y del campo de horas de Ajustes. */
export default function PreviewTestFtp() {
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  const retest = { kind: "retest" as const, daysSinceMeasured: 42 };
  const today = "2027-01-13";
  return (
    <AppShell active="hoy">
      <div className="flex flex-col gap-4 pb-28">
        <FtpSuggestionCard proposal={retest} measuredFtp={215} today={today} rampSlot={{ kind: "suggest", session: session("2027-01-15", "quality") }} />
        <FtpSuggestionCard proposal={retest} measuredFtp={215} today={today} rampSlot={{ kind: "scheduled", session: session("2027-01-13", "quality") }} />
        <FtpSuggestionCard proposal={retest} measuredFtp={215} today={today} rampSlot={{ kind: "none" }} />
        <GlassCard>
          <h2 className="mb-1 text-lg font-semibold">Volumen semanal</h2>
          <p className="mb-4 text-sm text-label-2">Cuánto tiempo puedes dedicar a la bici. El plan reparte el TSS de la semana a partir de aquí.</p>
          <HoursPerWeekForm initialHours={4} />
        </GlassCard>
      </div>
    </AppShell>
  );
}

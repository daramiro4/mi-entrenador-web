import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { SpinningButton } from "@/components/dashboard/SpinningButton";
import type { GarminWorkoutPreview } from "@/lib/garmin";

// Resúmenes reales de mi-entrenador-garmin (summarize_workout(build_spinning_workout(...))).
const Z2: GarminWorkoutPreview = {
  workout_name: "Spinning Z2 + picante 2026-12-05",
  estimated_duration_minutes: 60,
  steps: [
    { label: "Intervalo", duration_minutes: 22, target_hr_zone: 2 },
    { label: "Intervalo x3", duration_minutes: 2, target_hr_zone: 4 },
    { label: "Recuperación x3", duration_minutes: 3, target_hr_zone: 2 },
    { label: "Intervalo", duration_minutes: 23, target_hr_zone: 2 },
  ],
};

const QUALITY: GarminWorkoutPreview = {
  workout_name: "Spinning calidad 2026-12-05",
  estimated_duration_minutes: 43,
  steps: [
    { label: "Calentamiento", duration_minutes: 10, target_hr_zone: 2 },
    { label: "Intervalo x4", duration_minutes: 4, target_hr_zone: 4 },
    { label: "Recuperación x4", duration_minutes: 3, target_hr_zone: 2 },
    { label: "Enfriamiento", duration_minutes: 5, target_hr_zone: 1 },
  ],
};

/** Vista previa de "Hacerla en spinning (por pulso)": botón y tarjeta de la Z2 y de la calidad. */
export default function PreviewSpinning() {
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  return (
    <AppShell active="hoy">
      <div className="flex flex-col gap-4 pb-28">
        <GlassCard>
          <SpinningButton plannedSessionId="demo" />
        </GlassCard>
        <GlassCard>
          <SpinningButton plannedSessionId="demo" initialPreview={Z2} />
        </GlassCard>
        <GlassCard>
          <SpinningButton plannedSessionId="demo" initialPreview={QUALITY} />
        </GlassCard>
      </div>
    </AppShell>
  );
}

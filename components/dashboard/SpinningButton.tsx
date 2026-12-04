"use client";

import { useState, useTransition } from "react";
import { previewSpinningAction, sendSpinningAction } from "@/app/dashboard/garmin-actions";
import { Button } from "@/components/ui/Button";
import type { GarminWorkoutPreview } from "@/lib/garmin";
import { formatStepMinutes } from "@/lib/garmin-preview-detail";

type State = { mode: "idle" } | { mode: "previewing"; preview: GarminWorkoutPreview } | { mode: "sent" };

/**
 * "Hacerla en spinning (por pulso)": la sesión de bici de hoy, en una bici de spinning del gimnasio sin
 * potenciómetro (lib/spinning.ts). Vista previa con las zonas de pulso y confirmación; se envía al reloj en
 * lugar de la versión con vatios. No cambia la sesión del plan.
 */
export function SpinningButton({
  plannedSessionId,
  initialPreview,
}: {
  plannedSessionId: string;
  /** Solo para las vistas previas de /ui/preview: abre ya la tarjeta con este resumen. */
  initialPreview?: GarminWorkoutPreview;
}) {
  const [isPending, startTransition] = useTransition();
  const [state, setState] = useState<State>(initialPreview ? { mode: "previewing", preview: initialPreview } : { mode: "idle" });
  const [error, setError] = useState<string | null>(null);

  const handlePreview = () => {
    setError(null);
    startTransition(async () => {
      const result = await previewSpinningAction(plannedSessionId);
      if (!result.ok || !result.preview) {
        setError(result.error ?? "No se pudo generar la vista previa.");
        return;
      }
      setState({ mode: "previewing", preview: result.preview });
    });
  };

  const handleConfirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await sendSpinningAction(plannedSessionId);
      if (!result.ok) {
        setError(result.error ?? "No se pudo enviar.");
        return;
      }
      setState({ mode: "sent" });
    });
  };

  if (state.mode === "sent") {
    return (
      <span className="inline-flex min-h-11 items-center text-sm text-accent" role="status">
        Versión de spinning enviada al reloj
      </span>
    );
  }

  return (
    <div className="flex w-full flex-col items-start gap-1">
      {state.mode === "idle" && (
        <Button type="button" variant="secondary" onClick={handlePreview} disabled={isPending}>
          {isPending ? "Preparando..." : "Hacerla en spinning (por pulso)"}
        </Button>
      )}
      {error && (
        <span className="text-xs text-danger" role="alert">
          {error}
        </span>
      )}

      {state.mode === "previewing" && (
        <div className="tile w-full max-w-sm space-y-2 text-left">
          <div>
            <p className="text-sm font-semibold text-paper">{state.preview.workout_name}</p>
            <p className="text-xs text-label-2">{state.preview.estimated_duration_minutes} min en total · por pulso, sin vatios</p>
            <p className="mt-1 text-xs text-label-2">
              Sustituye en el reloj a la versión con vatios. Manda el pulso: si se pasa de la zona, baja la resistencia.
            </p>
          </div>
          <ul className="space-y-1">
            {state.preview.steps.map((step, index) => (
              <li key={index} className="text-xs text-paper">
                {step.label} · {formatStepMinutes(step.duration_minutes)}
                {step.target_hr_zone != null && ` · Z${step.target_hr_zone} de pulso`}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" variant="secondary" disabled={isPending} onClick={handleConfirm}>
              {isPending ? "Enviando..." : "Enviar al reloj"}
            </Button>
            <Button type="button" variant="ghost" disabled={isPending} onClick={() => setState({ mode: "idle" })}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

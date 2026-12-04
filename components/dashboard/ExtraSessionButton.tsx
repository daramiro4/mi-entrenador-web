"use client";

import { useState, useTransition } from "react";
import {
  previewExtraSessionAction,
  sendExtraSessionAction,
  suggestExtraSessionAction,
} from "@/app/dashboard/extra-session-actions";
import { Button } from "@/components/ui/Button";
import { defaultSpice, type ExtraSessionVariant } from "@/lib/extra-session";
import type { GarminWorkoutPreview } from "@/lib/garmin";
import { formatStepMinutes } from "@/lib/garmin-preview-detail";

type State =
  | { mode: "idle" }
  | { mode: "no_session"; reason: string }
  | { mode: "previewing"; variant: ExtraSessionVariant; reason: string; preview: GarminWorkoutPreview; spice: boolean }
  | { mode: "sent" };

/**
 * "¿Hago bici extra?" — sesión voluntaria por pulso en el gimnasio
 * (lib/extra-session.ts). Mismo flujo que SendToGarminButton: vista previa
 * primero, envío solo tras confirmar.
 */
export function ExtraSessionButton() {
  const [isPending, startTransition] = useTransition();
  const [state, setState] = useState<State>({ mode: "idle" });
  const [error, setError] = useState<string | null>(null);

  const handleSuggest = () => {
    setError(null);
    startTransition(async () => {
      const result = await suggestExtraSessionAction();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.suggestion.type === "none" || !result.preview) {
        setState({ mode: "no_session", reason: result.suggestion.reason });
        return;
      }
      setState({
        mode: "previewing",
        variant: result.suggestion.variant,
        reason: result.suggestion.reason,
        preview: result.preview,
        spice: defaultSpice(result.suggestion.variant),
      });
    });
  };

  // "Picante" opcional (solo en la Z2): vuelve a pedir la vista previa con los bloques en Z4.
  const handleSpiceChange = (variant: ExtraSessionVariant, reason: string, spice: boolean) => {
    setError(null);
    startTransition(async () => {
      const result = await previewExtraSessionAction(variant, spice);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setState({ mode: "previewing", variant, reason, preview: result.preview, spice });
    });
  };

  const handleConfirm = (variant: ExtraSessionVariant, spice: boolean) => {
    setError(null);
    startTransition(async () => {
      const result = await sendExtraSessionAction(variant, spice);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setState({ mode: "sent" });
    });
  };

  const handleCancel = () => {
    setError(null);
    setState({ mode: "idle" });
  };

  if (state.mode === "sent") {
    return <span className="inline-flex min-h-11 items-center text-sm text-accent" role="status">Bici extra enviada al reloj</span>;
  }

  return (
    <div className="flex flex-col items-center sm:items-start gap-1">
      {state.mode !== "previewing" && (
        <Button
          type="button"
          variant="volt"
          onClick={handleSuggest}
          disabled={isPending}
        >
          {isPending ? "Pensando..." : "¿Hago bici extra?"}
        </Button>
      )}
      {state.mode === "no_session" && <span className="text-xs text-label-2">{state.reason}</span>}
      {error && <span className="text-xs text-danger">{error}</span>}

      {state.mode === "previewing" && (
        <div className="tile space-y-2 text-left w-full max-w-xs">
          <div>
            <p className="text-sm text-paper font-semibold">{state.preview.workout_name}</p>
            <p className="text-xs text-label-2">
              {state.preview.estimated_duration_minutes} min en total · por pulso
            </p>
            <p className="text-xs text-fog mt-1">{state.reason}</p>
          </div>
          <ul className="space-y-1">
            {state.preview.steps.map((step, index) => (
              <li key={index} className="text-xs text-paper">
                {step.label} · {formatStepMinutes(step.duration_minutes)}
                {step.target_hr_zone != null && ` · Z${step.target_hr_zone}`}
              </li>
            ))}
          </ul>
          {state.variant === "hr_z2" && (
            <label className="flex min-h-11 items-center gap-2 text-xs text-paper">
              <input
                type="checkbox"
                checked={state.spice}
                disabled={isPending}
                onChange={(e) => handleSpiceChange(state.variant, state.reason, e.target.checked)}
              />
              Añadir picante (3 × 2 min en Z4)
            </label>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" variant="secondary" disabled={isPending} onClick={() => handleConfirm(state.variant, state.spice)}>
              {isPending ? "Enviando..." : "Enviar al reloj"}
            </Button>
            <Button type="button" variant="ghost" disabled={isPending} onClick={handleCancel}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

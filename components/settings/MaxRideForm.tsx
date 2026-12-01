"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveMaxRideMinutesAction } from "@/app/ajustes/actions";
import { Button } from "@/components/ui/Button";
import { NumberInput } from "@/components/ui/TextInput";
import { RIDE_LIMITS } from "@/lib/ride-limits";

/** Duración máxima de una salida de rodillo (Z2): las sesiones del plan y lo que se envía a Garmin no la superan. */
export function MaxRideForm({ initialMinutes }: { initialMinutes: number }) {
  const [value, setValue] = useState(String(initialMinutes));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await saveMaxRideMinutesAction(value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setValue(String(result.value));
      setSaved(true);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label className="block text-sm text-label-2" htmlFor="max-ride">
        Duración máxima (min)
      </label>
      <NumberInput
        id="max-ride"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        min={RIDE_LIMITS.min}
        max={RIDE_LIMITS.max}
        step={5}
      />
      {error && <p className="text-sm text-fatiga">{error}</p>}
      {saved && <p className="text-sm text-label-2">Guardado.</p>}
      <Button type="submit" variant="secondary" disabled={isPending}>
        {isPending ? "Guardando..." : "Guardar duración"}
      </Button>
    </form>
  );
}

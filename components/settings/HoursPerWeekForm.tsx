"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveHoursPerWeekAction } from "@/app/ajustes/actions";
import { Button } from "@/components/ui/Button";
import { NumberInput } from "@/components/ui/TextInput";
import { HOURS_LIMITS, validateHoursPerWeek, weeklyBikeTssForHours } from "@/lib/weekly-hours";

/** Horas de bici por semana: fijan el TSS de bici que reparte el plan (horas · 55). Se aplica desde la próxima semana. */
export function HoursPerWeekForm({ initialHours }: { initialHours: number | null }) {
  const [value, setValue] = useState(initialHours != null ? String(initialHours) : "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  const parsed = validateHoursPerWeek(value);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await saveHoursPerWeekAction(value);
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
      <label className="block text-sm text-label-2" htmlFor="hours-per-week">
        Horas de bici por semana
      </label>
      <NumberInput
        id="hours-per-week"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setSaved(false);
        }}
        min={HOURS_LIMITS.min}
        max={HOURS_LIMITS.max}
        step={HOURS_LIMITS.step}
      />
      {parsed.ok && (
        <p className="text-sm text-label-2">
          Unos <span className="metric font-mono font-semibold text-label">{weeklyBikeTssForHours(parsed.value)}</span> TSS de bici a la
          semana, más la fuerza.
        </p>
      )}
      {error && <p className="text-sm text-fatiga">{error}</p>}
      {saved && <p className="text-sm text-label-2">Guardado. Se aplica desde la próxima semana; la actual no cambia.</p>}
      <Button type="submit" variant="secondary" disabled={isPending}>
        {isPending ? "Guardando..." : "Guardar horas"}
      </Button>
    </form>
  );
}

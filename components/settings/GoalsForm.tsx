"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveGoalsAction } from "@/app/ajustes/actions";
import { Button } from "@/components/ui/Button";
import { DateInput, NumberInput, TextInput } from "@/components/ui/TextInput";
import type { GoalsInput } from "@/lib/goals";

/** Objetivos de la temporada: FTP y/o VO2max (no excluyentes) y una fecha de carrera/evento opcional. */
export function GoalsForm({ initial }: { initial: GoalsInput }) {
  const [form, setForm] = useState<GoalsInput>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function update<K extends keyof GoalsInput>(key: K, value: GoalsInput[K]) {
    setSaved(false);
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await saveGoalsAction(form);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <fieldset className="space-y-2">
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={form.wantsFtp} onChange={(e) => update("wantsFtp", e.target.checked)} />
          Mejorar el FTP
        </label>
        {form.wantsFtp && (
          <div className="space-y-1 pl-7">
            <label className="block text-sm text-label-2" htmlFor="goal-ftp">
              FTP objetivo (W), opcional
            </label>
            <NumberInput
              id="goal-ftp"
              value={form.targetFtp}
              onChange={(e) => update("targetFtp", e.target.value)}
              placeholder="p. ej. 250"
              min={80}
              max={500}
              step={1}
            />
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={form.wantsVo2max} onChange={(e) => update("wantsVo2max", e.target.checked)} />
          Mejorar el VO2max
        </label>
        {form.wantsVo2max && (
          <div className="space-y-1 pl-7">
            <label className="block text-sm text-label-2" htmlFor="goal-vo2">
              VO2max objetivo, opcional
            </label>
            <NumberInput
              id="goal-vo2"
              value={form.targetVo2max}
              onChange={(e) => update("targetVo2max", e.target.value)}
              placeholder="p. ej. 55"
              min={25}
              max={85}
              step={0.5}
            />
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm">Fecha objetivo (carrera o evento), opcional</legend>
        <DateInput
          aria-label="Fecha objetivo"
          value={form.eventDate}
          onChange={(e) => update("eventDate", e.target.value)}
        />
        {form.eventDate && (
          <TextInput
            aria-label="Nombre del evento"
            value={form.eventName}
            onChange={(e) => update("eventName", e.target.value)}
            placeholder="Nombre del evento (opcional)"
            maxLength={80}
          />
        )}
      </fieldset>

      {error && <p className="text-sm text-fatiga">{error}</p>}
      {saved && <p className="text-sm text-label-2">Guardado.</p>}
      <Button type="submit" variant="secondary" disabled={isPending}>
        {isPending ? "Guardando..." : "Guardar objetivos"}
      </Button>
    </form>
  );
}

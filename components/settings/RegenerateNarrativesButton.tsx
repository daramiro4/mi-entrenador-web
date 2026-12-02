"use client";

import { useState, useTransition } from "react";
import { regenerateWeeklyNarrativesAction } from "@/app/ajustes/actions";
import { Button } from "@/components/ui/Button";

/** Regenera las narrativas semanales guardadas con el prompt actual. Pide confirmación: sobrescribe el texto. */
export function RegenerateNarrativesButton() {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await regenerateWeeklyNarrativesAction();
      setConfirming(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const parts = [`${result.regenerated} regenerada(s) con Gemini`];
      if (result.fallback > 0) parts.push(`${result.fallback} con el resumen sin IA (Gemini falló o inventó cifras)`);
      if (result.skipped > 0) parts.push(`${result.skipped} sin sesiones, sin tocar`);
      setMessage(parts.join(" · "));
    });
  }

  return (
    <div className="space-y-3">
      {!confirming ? (
        <Button type="button" variant="secondary" onClick={() => setConfirming(true)} disabled={isPending}>
          Regenerar narrativas anteriores
        </Button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-label-2">Esto sobrescribe el texto de todas las narrativas guardadas. ¿Seguimos?</p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" onClick={run} disabled={isPending}>
              {isPending ? "Regenerando…" : "Sí, regenerar"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)} disabled={isPending}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
      {message && <p role="status" className="text-sm text-accent">{message}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
